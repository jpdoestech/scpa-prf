begin;

create table public.prf_departments (
  id text primary key default gen_random_uuid()::text,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  active boolean not null default true
);
create unique index prf_departments_name_idx on public.prf_departments (lower(name));
insert into public.prf_departments (id, name) values
  ('sales', 'Sales'), ('production', 'Production'), ('logistics', 'Logistics'),
  ('warehouse', 'Warehouse'), ('office', 'Office');

create table public.prf_staff_departments (
  staff_id uuid not null references public.staff(id) on delete cascade,
  branch_id text not null references public.branches(id) on delete cascade,
  department_id text not null references public.prf_departments(id),
  primary key (staff_id, branch_id, department_id)
);
create index prf_staff_departments_route_idx on public.prf_staff_departments (branch_id, department_id, staff_id);

alter table public.prf_departments enable row level security;
alter table public.prf_staff_departments enable row level security;
revoke all on public.prf_departments, public.prf_staff_departments from public, anon, authenticated, service_role;
grant select on public.prf_departments, public.prf_staff_departments to service_role;

alter table public.staff add column agency_team_leader boolean not null default false;
alter table public.requests add column department_id text references public.prf_departments(id);

create function public.prf_add_department(department_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  department public.prf_departments;
begin
  if not public.prf_is_super_admin() then
    raise insufficient_privilege using message = 'Only System Admin can add departments.';
  end if;
  department_name := btrim(coalesce(department_name, ''));
  if char_length(department_name) not between 1 and 100 then
    raise exception 'Enter a department name of 1 to 100 characters.';
  end if;
  insert into public.prf_departments (name) values (department_name) returning * into department;
  return to_jsonb(department);
exception when unique_violation then
  raise exception 'This department already exists.';
end;
$$;
revoke execute on function public.prf_add_department(text) from public, anon, authenticated;
grant execute on function public.prf_add_department(text) to authenticated;

create function public.prf_department_directory()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prf_is_super_admin() then
    raise insufficient_privilege using message = 'Only System Admin can manage departments.';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(d) order by d.active desc, lower(d.name), d.id), '[]')
    from public.prf_departments d);
end;
$$;

create function public.prf_edit_department(department_key text, department_action text, department_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.prf_is_super_admin() then
    raise insufficient_privilege using message = 'Only System Admin can manage departments.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  if department_action = 'rename' and char_length(btrim(department_name)) between 1 and 100 then
    update public.prf_departments set name = btrim(department_name) where id = department_key;
  elsif department_action in ('activate', 'deactivate') then
    if department_action = 'deactivate' and exists (
      select 1 from public.requests where department_id = department_key and status in ('officer','supervisor','hrd','returned')
    ) then raise exception 'This department has open PRFs.'; end if;
    update public.prf_departments set active = department_action = 'activate' where id = department_key;
  else
    raise exception 'Choose a valid department action.';
  end if;
  if not found then raise exception 'Department unavailable.'; end if;
exception when unique_violation then
  raise exception 'This department already exists.';
end;
$$;
revoke execute on function public.prf_department_directory(),
  public.prf_edit_department(text,text,text) from public, anon, authenticated;
grant execute on function public.prf_department_directory(),
  public.prf_edit_department(text,text,text) to authenticated;

create function public.prf_has_department(staff_key uuid, branch_key text, department_key text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.prf_staff_departments d where d.staff_id = staff_key
      and d.branch_id = branch_key and d.department_id = department_key
      and public.prf_has_branch(staff_key, branch_key)
  );
$$;

create function public.prf_department_approvers(branch_key text, department_key text, role_name text, requester uuid, preferred uuid[])
returns uuid[] language sql stable set search_path = '' as $$
  select array(
    select s.id from public.prf_staff_departments d join public.staff s on s.id = d.staff_id
    where d.branch_id = branch_key and d.department_id = department_key
      and s.active and s.account_role = role_name and s.id <> requester
      and public.prf_has_branch(s.id, branch_key)
      and (cardinality(preferred) = 0 or s.id = any(preferred))
    order by lower(s.name), s.id
  );
$$;
revoke execute on function public.prf_has_department(uuid,text,text),
  public.prf_department_approvers(text,text,text,uuid,uuid[]) from public, anon, authenticated, service_role;

create function public.prf_save_staff_departments(staff_key uuid, assignments jsonb)
returns void language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(assignments) is distinct from 'array' or jsonb_array_length(assignments) > 500 then
    raise exception 'Choose valid branch and department assignments.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(assignments) a
    where not coalesce(public.prf_has_branch(staff_key, a->>'branch_id'), false)
      or not exists (select 1 from public.prf_departments d where d.id = a->>'department_id' and (d.active
        or public.prf_has_department(staff_key, a->>'branch_id', d.id)))
  ) then raise exception 'Choose departments for branches assigned to this account.'; end if;

  if exists (
    select 1 from public.requests r
    where r.department_id is not null and r.status in ('officer', 'supervisor', 'hrd', 'returned')
      and (r.requester_id = staff_key or staff_key = any(r.officer_ids || r.supervisor_ids || r.hrd_ids))
      and not exists (
        select 1 from jsonb_array_elements(assignments) a
        where a->>'branch_id' = r.branch_id and a->>'department_id' = r.department_id
      )
  ) then raise exception 'Keep the departments used by open PRFs for this account.'; end if;

  delete from public.prf_staff_departments where staff_id = staff_key;
  insert into public.prf_staff_departments (staff_id, branch_id, department_id)
    select distinct staff_key, a->>'branch_id', a->>'department_id' from jsonb_array_elements(assignments) a;
end;
$$;
revoke execute on function public.prf_save_staff_departments(uuid,jsonb) from public, anon, authenticated, service_role;

create function public.prf_check_department_branches(staff_key uuid)
returns void language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.prf_staff_departments d
    where d.staff_id = staff_key and not public.prf_has_branch(staff_key, d.branch_id)
  ) then raise exception 'System Admin must update the department assignments before removing this branch.'; end if;
end;
$$;
revoke execute on function public.prf_check_department_branches(uuid) from public, anon, authenticated, service_role;

alter function public.prf_save_employee_branches(uuid,text[]) rename to prf_save_employee_branches_internal;
revoke execute on function public.prf_save_employee_branches_internal(uuid,text[]) from public, anon, authenticated;
create function public.prf_save_employee_branches(employee_id uuid, branch_ids text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.prf_save_employee_branches_internal(employee_id, branch_ids);
  perform public.prf_check_department_branches(employee_id);
end;
$$;
revoke execute on function public.prf_save_employee_branches(uuid,text[]) from public, anon;
grant execute on function public.prf_save_employee_branches(uuid,text[]) to authenticated;

create function public.prf_can_read_department_request(requester uuid, branch_key text, department_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select requester = auth.uid() or public.prf_agency_can_read_request(branch_key)
    or public.prf_has_department(auth.uid(), branch_key, department_key);
$$;
revoke execute on function public.prf_can_read_department_request(uuid,text,text) from public, anon;
grant execute on function public.prf_can_read_department_request(uuid,text,text) to authenticated;
create policy prf_department_scope on public.requests as restrictive for select to authenticated
  using (department_id is null or public.prf_can_read_department_request(requester_id, branch_id, department_id));


create or replace function public.prf_save_staff(user_id uuid, profile jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  code text := nullif(upper(btrim(profile->>'officer_code')), '');
begin
  if code is not null and code !~ '^[A-Z0-9]{1,16}$' then
    raise exception 'Use 1 to 16 letters or digits for the Officer/Agent code.';
  end if;
  perform public.prf_save_staff_profile(user_id, case when profile->>'role' in ('agency_supervisor', 'agency_team_leader')
    then jsonb_set(profile, '{role}', '"coordinator"') else profile end);
  update public.staff set agency_team_leader = profile->>'role' = 'agency_team_leader',
    agency_supervisor = profile->>'role' = 'agency_supervisor',
    officer_auto_approve = profile->>'role' = 'employee'
      and coalesce((profile->>'officer_auto_approve')::boolean, officer_auto_approve)
  where id = user_id;
  if profile ? 'departments' then
    perform public.prf_save_staff_departments(user_id, profile->'departments');
  else
    perform public.prf_check_department_branches(user_id);
  end if;
  if code is not null and profile->>'role' = 'employee' then
    begin
      update public.staff set officer_code = code where id = user_id;
    exception when unique_violation then
      raise exception 'That Officer/Agent code is already in use.';
    end;
  end if;
end;
$$;

create or replace function public.prf_save_scpa_account(actor_id uuid,user_id uuid,profile jsonb,creating boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  top_admin boolean;
  existing public.staff;
  selected_branches text[];
  role_name text:=profile->>'role';
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff',0));
  select exists(select 1 from auth.users u where u.id=actor_id and u.email_confirmed_at is not null
    and u.raw_app_meta_data->'prf_super_admin'='true'::jsonb) into top_admin;
  if not top_admin then
    if creating and role_name in ('coordinator','agency_supervisor','agency_team_leader') then
      raise insufficient_privilege using message='Only Super Admin can create agency requester accounts.';
    end if;
    if not exists(select 1 from public.staff where id=actor_id and active and can_manage_scpa_users)
      or role_name is null or role_name not in ('employee','coordinator','agency_supervisor','agency_team_leader')
      or user_id=actor_id or profile ?| array['can_manage_scpa_users','departments']
      or profile->'can_override_approval'='true'::jsonb then
      raise insufficient_privilege using message='Client account management is outside your permission.';
    end if;
    if not exists(select 1 from auth.users u where u.id=user_id and u.email_confirmed_at is not null
      and coalesce(u.raw_app_meta_data->'prf_super_admin','false'::jsonb)<>'true'::jsonb
      and coalesce(u.raw_app_meta_data->'prf_agency_account','false'::jsonb)<>'true'::jsonb) then
      raise insufficient_privilege using message='Choose an eligible client account.';
    end if;
    select * into existing from public.staff where id=user_id for update;
    if (creating and existing.id is not null)
      or (not creating and (existing.id is null or existing.account_role not in ('employee','coordinator')
        or not public.prf_has_branch(actor_id,existing.branch_id)
        or exists(select 1 from public.staff_branch_memberships m
          where m.staff_id=user_id and not public.prf_has_branch(actor_id,m.branch_id)))) then
      raise insufficient_privilege using message='This client account is outside your management scope.';
    end if;
    if not creating and (existing.account_role = 'coordinator') <> (role_name in ('coordinator','agency_supervisor','agency_team_leader')) then
      raise insufficient_privilege using message='Only Super Admin can move an account between client and agency roles.';
    end if;
    if not creating and existing.account_role = 'coordinator' and (
      btrim(profile->>'name') is distinct from existing.name or
      role_name is distinct from case when existing.agency_team_leader then 'agency_team_leader' when existing.agency_supervisor then 'agency_supervisor' else 'coordinator' end
    ) then
      raise insufficient_privilege using message='An agency requesterâ€™s full name and role can only be changed by Super Admin.';
    end if;
    selected_branches:=array(select distinct jsonb_array_elements_text(profile->'branch_ids'));
    if cardinality(selected_branches)=0 or not public.prf_has_branch(actor_id,profile->>'branch_id')
      or exists(select 1 from unnest(selected_branches) b where not public.prf_has_branch(actor_id,b)) then
      raise insufficient_privilege using message='Choose branches within your assigned scope.';
    end if;
    if existing.account_role = 'coordinator' then
      profile := profile || jsonb_build_object(
        'supervisor_ids', public.prf_staff_approver_ids(existing.supervisor_overrides, existing.supervisor_override),
        'hrd_ids', public.prf_staff_approver_ids(existing.hrd_overrides, existing.hrd_override));
    end if;
  end if;
  perform public.prf_save_staff(user_id,profile);
  if top_admin and profile ? 'can_manage_scpa_users' then
    update public.staff set can_manage_scpa_users=account_role in ('supervisor','hrd')
      and profile->'can_manage_scpa_users'='true'::jsonb where id=user_id;
  end if;
end;
$$;

create or replace function public.prf_context()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',s.id,'name',s.name,'branch',b.name,'role',case when s.agency_team_leader then 'agency_team_leader' when s.agency_supervisor then 'agency_supervisor' else s.account_role end,
    'branchIds',array(select m.branch_id from public.staff_branch_memberships m where m.staff_id = s.id),
    'officerAutoApprove',s.officer_auto_approve,'canOverrideApproval',s.can_override_approval,
    'canManageOptions',s.account_role in ('supervisor','hrd'),'canManageScpaUsers',s.can_manage_scpa_users,
    'canAccessEmployees',public.prf_can_access_employees(),
    'canCreateRequest',public.prf_role_can_create_request(s.account_role),
    'approver',s.account_role in ('supervisor','hrd') or s.account_role='employee')
  from public.staff s join public.branches b on b.id=s.branch_id
  where s.id=auth.uid() and s.active
  union all
  select jsonb_build_object('id', auth.uid(), 'adminOnly', true, 'canAccessEmployees', public.prf_can_access_employees(),
    'canCreateRequest', false)
  where public.prf_is_super_admin()
    and not exists (select 1 from public.staff where id = auth.uid() and active);
$$;

create or replace function public.prf_scpa_user_directory()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.staff where id=auth.uid() and active and can_manage_scpa_users) then
    raise insufficient_privilege using message='Client account management is unavailable.';
  end if;
  return (
    with allowed as (
      select b.id,b.name,b.active from public.branches b where public.prf_has_branch(auth.uid(),b.id)
    ), scoped as (
      select s.*,u.email,
        array(select a.id from public.staff_branch_memberships m join allowed a on a.id=m.branch_id
          where m.staff_id=s.id order by a.name,a.id) visible_branches,
        not exists(select 1 from public.staff_branch_memberships m
          where m.staff_id=s.id and not exists(select 1 from allowed a where a.id=m.branch_id)) manageable
      from public.staff s join auth.users u on u.id=s.id
      where coalesce(u.raw_app_meta_data->'prf_super_admin','false'::jsonb)<>'true'::jsonb
        and coalesce(u.raw_app_meta_data->'prf_agency_account','false'::jsonb)<>'true'::jsonb
    )
    select jsonb_build_object(
      'branches',(select coalesce(jsonb_agg(to_jsonb(a) order by a.name,a.id),'[]') from allowed a),
      'approvers',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'account_role',s.account_role) order by s.name,s.id),'[]')
        from public.staff s where s.active and s.account_role in ('supervisor','hrd') and exists(
          select 1 from public.staff_branch_memberships m join allowed a on a.id=m.branch_id where m.staff_id=s.id)),
      'accounts',(select coalesce(jsonb_agg(jsonb_build_object(
        'id',s.id,'name',s.name,'role',case when s.agency_team_leader then 'agency_team_leader' when s.agency_supervisor then 'agency_supervisor' else s.account_role end,
        'officer_code',s.officer_code,'active',s.active,'manageable',s.manageable,
        'email',case when s.manageable then s.email end,
        'branch_id',case when s.branch_id=any(s.visible_branches) then s.branch_id end,'branch_ids',s.visible_branches,
        'supervisor_ids',case when s.manageable then public.prf_staff_approver_ids(s.supervisor_overrides,s.supervisor_override) end,
        'hrd_ids',case when s.manageable then public.prf_staff_approver_ids(s.hrd_overrides,s.hrd_override) end,
        'officer_ids',case when s.manageable then array(select c.officer_id from public.prf_coordinator_officers c where c.coordinator_id=s.id) end,
        'require_officer_approval',case when s.manageable then s.require_officer_approval end
      ) order by s.name,s.id),'[]') from scoped s
        where cardinality(s.visible_branches)>0 and (s.account_role='employee' or (s.account_role='coordinator' and s.manageable)))
    )
  );
end;
$$;

create or replace function public.prf_user_page(directory text, search_query text default '', role_filter text default '',
  page_offset integer default 0, page_size integer default 25)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  top_admin boolean := public.prf_is_super_admin();
  delegated boolean := exists (select 1 from public.staff where id = auth.uid() and active and can_manage_scpa_users);
  agency_manager boolean := not top_admin and public.prf_agency_account_scope() is not null;
  scope text[];
  term text := lower(left(btrim(coalesce(search_query, '')), 100));
begin
  if directory = 'agency' and not (top_admin or delegated or agency_manager) then
    raise insufficient_privilege using message = 'Agency user management is unavailable.';
  elsif directory = 'client' and not (top_admin or delegated or exists (select 1 from public.prf_manager_branches())) then
    raise insufficient_privilege using message = 'Client user management is unavailable.';
  elsif directory is null or directory not in ('client','agency') then
    raise exception 'Choose a user directory.';
  end if;

  scope := case when top_admin then array(select id from public.branches)
    when delegated then array(select branch_id from public.staff_branch_memberships where staff_id = auth.uid())
    when agency_manager then (select branches from public.prf_agency_users where id = auth.uid() and active)
    else array(select public.prf_manager_branches()) end;

  return (
    with client_profiles as (
      select u.id, coalesce(s.name, '') name,
        case when top_admin or (delegated and visible.manageable) then coalesce(u.email, '') else '' end email,
        case when s.agency_team_leader then 'agency_team_leader' when s.agency_supervisor then 'agency_supervisor' else coalesce(s.account_role, '') end role,
        case when top_admin or delegated then s.active end active, u.raw_app_meta_data->'prf_super_admin' is not distinct from 'true'::jsonb as "superAdmin",
        visible.manageable, visible.branch_ids, visible.branch, s.account_role = 'coordinator' as requester
      from auth.users u left join public.staff s on s.id = u.id
      cross join lateral (
        select coalesce(array_agg(b.id order by b.name, b.id) filter (where b.id = any(scope)), '{}') branch_ids,
          coalesce(string_agg(b.name, ', ' order by b.name, b.id) filter (where b.id = any(scope)), '') branch,
          coalesce(bool_and(b.id = any(scope)), true) manageable
        from public.staff_branch_memberships m join public.branches b on b.id = m.branch_id where m.staff_id = s.id
      ) visible
      where u.raw_app_meta_data->'prf_agency_account' is distinct from 'true'::jsonb and (
        (directory = 'client' and s.account_role is distinct from 'coordinator' and
         (top_admin or (s.account_role = 'employee' and cardinality(visible.branch_ids) > 0
           and u.raw_app_meta_data->'prf_super_admin' is distinct from 'true'::jsonb)))
        or (directory = 'agency' and s.account_role = 'coordinator'
          and (top_admin or (delegated and visible.manageable and cardinality(visible.branch_ids) > 0
            and u.raw_app_meta_data->'prf_super_admin' is distinct from 'true'::jsonb)))
      )
    ), scoped as (
      select * from client_profiles
      union all
      select a.id, a.name, coalesce(u.email, ''), a.role, a.active, false, true, a.branches,
        coalesce((select string_agg(b.name, ', ' order by b.name, b.id) from public.branches b where b.id = any(a.branches)), ''),
        false
      from public.prf_agency_users a join auth.users u on u.id = a.id
      where directory = 'agency' and (top_admin or (agency_manager and a.role = 'agency_staff' and a.branches <@ scope))
    ), matched as materialized (
      select * from scoped s where
        (coalesce(role_filter, '') = '' or (top_admin and case when s."superAdmin" then 'super_admin' else coalesce(nullif(s.role, ''), 'unassigned') end = role_filter))
        and (term = '' or strpos(lower(concat_ws(' ', s.name, s.email, s.branch,
          case when top_admin then case s.role when 'employee' then 'Recruitment Officer' when 'supervisor' then 'Recruitment Supervisor'
            when 'hrd' then 'HRD Approver' when 'other' then 'Other staff' else replace(s.role, '_', ' ') end end)), term) > 0)
    ), page as (
      select * from matched order by "superAdmin" desc nulls last, lower(coalesce(nullif(name, ''), email)), id
      limit least(greatest(coalesce(page_size, 25), 1), 50) offset greatest(coalesce(page_offset, 0), 0)
    )
    select jsonb_build_object('accounts', (select coalesce(jsonb_agg(to_jsonb(page)
      order by "superAdmin" desc nulls last, lower(coalesce(nullif(name, ''), email)), id), '[]') from page),
      'total', (select count(*) from matched),
      'branches', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'active', b.active)
        order by b.name, b.id), '[]') from public.branches b where b.id = any(scope)))
  );
end;
$$;

create or replace function public.prf_account_view_choices()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prf_is_super_admin() then
    raise insufficient_privilege using message = 'Super Admin access is required.';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(c) order by lower(c.name), c.id), '[]')
    from (
      select u.id, u.email, coalesce(a.name, s.name) name, coalesce(a.role,
        case when s.agency_team_leader then 'agency_team_leader' when s.agency_supervisor then 'agency_supervisor' else s.account_role end) role
      from auth.users u
      left join public.staff s on s.id = u.id and s.active
      left join public.prf_agency_users a on a.id = u.id and a.active
      where u.id <> auth.uid() and u.email_confirmed_at is not null
        and u.raw_app_meta_data->'prf_super_admin' is distinct from 'true'::jsonb
        and (s.id is not null or a.id is not null)
        and (u.banned_until is null or u.banned_until <= now())
    ) c
  );
end;
$$;

create or replace function public.prf_request_options()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prf_can_manage_request_options() then
    raise insufficient_privilege using message = 'An active PRF profile is required.';
  end if;
  return jsonb_build_object(
    'branch', (select coalesce(jsonb_agg(name order by lower(name), name), '[]') from public.branches where active and public.prf_has_branch(auth.uid(), id)),
    'departments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'name', d.name, 'branch', b.name,
        'supervisors', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by lower(s.name), s.id), '[]')
          from public.staff s where s.id = any(public.prf_department_approvers(
            b.id, d.id, 'supervisor', me.id, public.prf_staff_approver_ids(me.supervisor_overrides, me.supervisor_override)))),
        'hrd', (select coalesce(jsonb_agg(s.name order by lower(s.name), s.id), '[]')
          from public.staff s where s.id = any(public.prf_department_approvers(
            b.id, d.id, 'hrd', me.id, public.prf_staff_approver_ids(me.hrd_overrides, me.hrd_override))))
      ) order by lower(b.name), lower(d.name)), '[]')
      from public.prf_staff_departments a join public.staff me on me.id = a.staff_id and me.active
      join public.branches b on b.id = a.branch_id and b.active
      join public.prf_departments d on d.id = a.department_id and d.active
      where a.staff_id = auth.uid() and public.prf_has_branch(a.staff_id, b.id)
    ),
    'officers', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'code', s.officer_code, 'branches', shared.names,
      'departments', (select coalesce(jsonb_agg(jsonb_build_object('id', d.department_id, 'branch', b.name)), '[]')
        from public.prf_staff_departments d join public.branches b on b.id = d.branch_id
        where d.staff_id = s.id and b.name = any(shared.names)))
      order by lower(s.name), s.id), '[]')
      from public.prf_coordinator_officers c join public.staff s on s.id = c.officer_id
      cross join lateral (select array_agg(b.name order by b.name) as names from public.branches b
        where b.active and public.prf_has_branch(s.id, b.id) and public.prf_has_branch(auth.uid(), b.id)) shared
      where c.coordinator_id = auth.uid() and s.active and s.account_role = 'employee' and shared.names is not null),
    'position', (select coalesce(jsonb_agg(name order by name_key), '[]') from public.prf_request_option_names where kind = 'position' and active),
    'area', (select coalesce(jsonb_agg(name order by name_key), '[]') from public.prf_request_option_names where kind = 'area' and active)
  );
end
$$;

create or replace function public.prf_sync_requester_name()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.requests r
  set requester_name = new.name || coalesce(' (' || r.officer_name || ')', ''),
      version = r.version + 1, updated_at = now()
  where r.requester_id = new.id and r.status <> 'approved'
    and r.requester_name is distinct from new.name || coalesce(' (' || r.officer_name || ')', '');
  update public.requests r
  set requester_name = requester.name || ' (' || new.name || ')', officer_name = new.name,
      version = r.version + 1, updated_at = now()
  from public.staff requester
  where requester.id = r.requester_id and r.status <> 'approved' and r.officer_name is distinct from new.name
    and ((r.department_id is null and r.officer_id = new.id and cardinality(r.officer_ids) = 1)
      or r.form->'on_behalf_of_ids' = jsonb_build_array(new.id));
  return new;
end;
$$;

create or replace function public.prf_submit_internal(request_id uuid, input jsonb, expected_version integer default null)
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  me public.staff;
  officer public.staff;
  routing_staff public.staff;
  selected_officers uuid[] := '{}';
  notified_officers uuid[] := '{}';
  officer_label text;
  auto_officer public.staff;
  mixed_routes boolean := false;
  requires_review boolean := false;
  skip_supervisor boolean := false;
  previously_skipped boolean := false;
  next_status text := 'supervisor';
  submitted_by text;
  office public.branches;
  supervisor public.staff;
  hrd public.staff;
  req public.requests;
  previous_status text;
  previous_fields jsonb;
  clean_form jsonb;
  serial text;
  approved_number text;
  department public.prf_departments;
  scoped_supervisors uuid[];
  on_behalf_of uuid[] := '{}';
  supervisors uuid[];
  hrd_approvers uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  select * into me from public.staff where id = auth.uid() and active;
  if not found then raise exception 'Your PRF account is inactive or unavailable.'; end if;
  if request_id is null then raise exception 'Missing request ID.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(request_id::text, 0));
  select * into req from public.requests where id = request_id for update;
  if found then
    if req.requester_id <> me.id then raise exception 'Request unavailable.'; end if;
    if expected_version is null then return req; end if;
    if req.version is distinct from expected_version or not (
      req.status = 'returned' or
      ((req.status in ('officer', 'supervisor') or (req.status = 'hrd' and req.supervisor_review_skipped))
        and req.supervisor_at is null and req.hrd_at is null)
    ) then
      raise exception 'This request has changed. Refresh it before submitting.';
    end if;
    previous_status := req.status;
    previously_skipped := req.supervisor_review_skipped;
    previous_fields := req.form || jsonb_build_object('requester_name', req.requester_name, 'branch_name', req.branch_name);
  elsif expected_version is not null then raise exception 'Request unavailable.';
  end if;

  -- A cached form only sends its one date. Retain a saved end when that date is unchanged.
  if req.id is not null and not (input ? 'needed_to') and req.form ? 'needed_to'
    and input->>'needed' = req.form->>'needed' then
    input := jsonb_set(input, '{needed_to}', req.form->'needed_to');
  end if;
  -- Older forms can revise a request without sending the new assignment fields.
  if req.id is not null and jsonb_typeof(input) = 'object'
    and input->>'assignment' = req.form->>'assignment' then
    input := jsonb_build_object(
      'assignment_description', req.form->'assignment_description',
      'assignment_remarks', req.form->'assignment_remarks'
    ) || input;
  end if;
  clean_form := public.prf_validate_form(input);
  if input ? 'branch' then
    if jsonb_typeof(input->'branch') is distinct from 'string' then
      raise exception 'Choose an existing branch.';
    end if;
    select * into office from public.branches where name = input->>'branch' and active;

    if not exists (select 1 from public.prf_request_option_names
      where kind = 'position' and name_key = lower(clean_form->>'position') and active) then
      raise exception 'Choose an active position title.';
    end if;
    if not exists (select 1 from public.prf_request_option_names
      where kind = 'area' and name_key = lower(clean_form->>'area') and active) then
      raise exception 'Choose an active assigned area.';
    end if;
  else
    if me.account_role = 'coordinator' and req.id is null then raise exception 'Choose an assigned branch.'; end if;
    select * into office from public.branches where id = coalesce(req.branch_id, me.branch_id) and active;
  end if;
  if office.id is null or not public.prf_has_branch(me.id, office.id) then
    raise exception 'Choose an active branch assigned to you.';
  end if;
  -- An in-flight PRF keeps its original route type. New PRFs require a department.
  if req.id is null or req.department_id is not null then
    select * into department from public.prf_departments d
      where d.id = coalesce(req.department_id, input->>'department_id') and (d.active or req.id is not null);
    if department.id is null or not public.prf_has_department(me.id, office.id, department.id) then
      raise exception 'Choose a department assigned to you in this branch. Contact System Admin if none are available.';
    end if;
    if req.id is not null and req.branch_id <> office.id then
      raise exception 'Keep the branch and department of the original request.';
    end if;
    clean_form := clean_form || jsonb_build_object('department_id', department.id,
      'department_name', coalesce(req.form->>'department_name', department.name));
  end if;

  submitted_by := me.name;
  routing_staff := me;
  if me.account_role = 'coordinator' then
    if req.id is not null then
      if department.id is null then
        selected_officers := req.officer_ids;
      else
        selected_officers := array(select value::uuid from jsonb_array_elements_text(req.form->'on_behalf_of_ids'));
      end if;
      if office.id = req.branch_id then notified_officers := req.notified_officer_ids; end if;
    else
      if input ? 'officer_ids' then
        if jsonb_typeof(input->'officer_ids') is distinct from 'array' or jsonb_array_length(input->'officer_ids') > 100 then
          raise exception 'Choose valid Officer/Agent accounts.';
        end if;
        select coalesce(array_agg(id order by first_position), '{}') into selected_officers
        from (select value::uuid as id, min(position) as first_position
          from jsonb_array_elements_text(input->'officer_ids') with ordinality as selected(value, position)
          group by value::uuid) deduplicated;
      elsif nullif(input->>'officer_id', '') is not null then
        selected_officers := array[(input->>'officer_id')::uuid];
      end if;
    end if;
    if exists (select 1 from unnest(selected_officers) as selected(id) where not exists (
      select 1 from public.staff s where s.id = selected.id and s.active and s.account_role = 'employee'
        and public.prf_has_branch(s.id, office.id)
        and (department.id is null or public.prf_has_department(s.id, office.id, department.id))
        and (req.id is not null or exists (select 1 from public.prf_coordinator_officers c
          where c.coordinator_id = me.id and c.officer_id = s.id))
    )) then raise exception 'Choose Officer/Agents assigned to you in this branch.'; end if;

    if req.id is null or office.id <> req.branch_id then
      select coalesce(array_agg(s.id), '{}') into notified_officers from public.staff s
      where s.active and s.account_role = 'employee' and public.prf_has_branch(s.id, office.id);
    end if;
    if cardinality(selected_officers) > 0 then
      select * into officer from public.staff where id = selected_officers[1];
      officer_label := public.prf_officer_label(selected_officers);
      submitted_by := me.name || ' (' || officer_label || ')';
      requires_review := coalesce(req.officer_approval_required, me.require_officer_approval);
      select s.* into auto_officer from unnest(selected_officers) with ordinality as selected(id, position)
      join public.staff s on s.id = selected.id where s.officer_auto_approve order by selected.position limit 1;
      if requires_review and auto_officer.id is null then next_status := 'officer'; end if;
      routing_staff := officer;
      mixed_routes := exists (select 1 from public.staff s where s.id = any(selected_officers)
        and (not (public.prf_staff_approver_ids(s.supervisor_overrides, s.supervisor_override)
               @> public.prf_staff_approver_ids(officer.supervisor_overrides, officer.supervisor_override)
               and public.prf_staff_approver_ids(s.supervisor_overrides, s.supervisor_override)
               <@ public.prf_staff_approver_ids(officer.supervisor_overrides, officer.supervisor_override))
          or not (public.prf_staff_approver_ids(s.hrd_overrides, s.hrd_override)
               @> public.prf_staff_approver_ids(officer.hrd_overrides, officer.hrd_override)
               and public.prf_staff_approver_ids(s.hrd_overrides, s.hrd_override)
               <@ public.prf_staff_approver_ids(officer.hrd_overrides, officer.hrd_override))));
    end if;
  elsif input ? 'officer_id' or input ? 'officer_ids' or req.officer_id is not null then
    raise exception 'Only agency requesters can submit on behalf of an Officer/Agent.';
  end if;

  if department.id is not null and me.account_role = 'coordinator' then
    on_behalf_of := selected_officers;
    clean_form := clean_form || jsonb_build_object('on_behalf_of_ids', on_behalf_of);
    selected_officers := case when req.id is not null then req.officer_ids
      else public.prf_department_approvers(office.id, department.id, 'employee', me.id, '{}') end;
    if cardinality(selected_officers) = 0 then
      raise exception 'This department needs an assigned Recruitment Officer. Contact System Admin.';
    end if;
    officer_label := case when cardinality(on_behalf_of) > 0 then officer_label end;
    select * into officer from public.staff where id = selected_officers[1];
    notified_officers := selected_officers;
    requires_review := true;
    next_status := 'officer';
  end if;

  if req.id is null and me.account_role = 'hrd' then
    serial := nextval('public.prf_number_seq')::text;
    approved_number := 'PRF-' || to_char(now() at time zone 'Asia/Manila', 'YYYY') || '-' ||
      lpad(serial, greatest(5, length(serial)), '0');

    insert into public.requests (id, number, requester_id, requester_name, branch_id, branch_name,
      status, form, hrd_at, hrd_submission_auto_approved, department_id)
    values (request_id, approved_number, me.id, me.name, office.id, office.name,
      'approved', clean_form, now(), true, department.id)
    returning * into req;

    perform public.prf_record_event(req, me.name, 'requester', 'submitted', null, '', null);
    perform public.prf_record_event(req, 'System', 'hrd', 'auto_approved', null, '', me.id);
    return req;
  end if;

  if department.id is not null then
    scoped_supervisors := public.prf_department_approvers(office.id, department.id, 'supervisor', me.id,
      public.prf_staff_approver_ids(me.supervisor_overrides, me.supervisor_override));
    hrd_approvers := public.prf_department_approvers(office.id, department.id, 'hrd', me.id,
      public.prf_staff_approver_ids(me.hrd_overrides, me.hrd_override));
    if req.id is not null then
      supervisors := req.supervisor_ids;
      hrd_approvers := req.hrd_ids;
      skip_supervisor := req.supervisor_review_skipped;
    elsif me.account_role = 'supervisor' then
      supervisors := '{}';
      skip_supervisor := true;
    elsif input ? 'department_supervisor_ids' then
      if jsonb_typeof(input->'department_supervisor_ids') is distinct from 'array'
        or jsonb_array_length(input->'department_supervisor_ids') not between 1 and 100 then
        raise exception 'Choose at least one Recruitment Supervisor for this department.';
      end if;
      supervisors := array(select distinct value::uuid from jsonb_array_elements_text(input->'department_supervisor_ids'));
      if array_position(supervisors, null) is not null or not supervisors <@ scoped_supervisors then
        raise insufficient_privilege using message = 'Choose Recruitment Supervisors assigned to this branch and department.';
      end if;
      supervisors := array(select id from unnest(scoped_supervisors) id where id = any(supervisors));
    else
      supervisors := scoped_supervisors;
    end if;
    if skip_supervisor then next_status := 'hrd'; end if;
    select * into supervisor from public.staff where id = supervisors[1];
    select * into hrd from public.staff where id = hrd_approvers[1];
    if (supervisor.id is null and not skip_supervisor) or hrd.id is null then
      raise exception 'This department needs assigned Recruitment Supervisor and HRD approvers. Contact System Admin.';
    end if;
  else
    if me.account_role = 'coordinator' and (officer.id is null or mixed_routes) then
      supervisors := '{}';
      hrd_approvers := '{}';
    else
      supervisors := public.prf_eligible_approvers(office.id, 'supervisor', me.id,
        public.prf_staff_approver_ids(routing_staff.supervisor_overrides, routing_staff.supervisor_override));
      hrd_approvers := public.prf_eligible_approvers(office.id, 'hrd', me.id,
        public.prf_staff_approver_ids(routing_staff.hrd_overrides, routing_staff.hrd_override));

      if officer.id is not null and (
        (cardinality(supervisors) = 0 and cardinality(public.prf_staff_approver_ids(officer.supervisor_overrides, officer.supervisor_override)) > 0)
        or (cardinality(hrd_approvers) = 0 and cardinality(public.prf_staff_approver_ids(officer.hrd_overrides, officer.hrd_override)) > 0)
      ) then raise exception 'The selected Officer/Agent needs eligible Supervisor and HRD approvers for this branch.'; end if;

      if me.account_role <> 'coordinator' and officer.id is null and req.branch_id = office.id then
        if cardinality(supervisors) = 0 then
          supervisors := public.prf_eligible_approvers(office.id, 'supervisor', me.id, req.supervisor_ids);
        end if;
        if cardinality(hrd_approvers) = 0 then
          hrd_approvers := public.prf_eligible_approvers(office.id, 'hrd', me.id, req.hrd_ids);
        end if;
      end if;
    end if;
    if cardinality(supervisors) = 0 then
      supervisor := public.prf_branch_approver(office.id, 'supervisor', me.id, null, office.supervisor_id);
      supervisors := array_remove(array[supervisor.id], null);
    else
      select * into supervisor from public.staff where id = supervisors[1];
    end if;
    if me.account_role = 'supervisor' and supervisor.id is null then
      -- A missing branch default is not the same as having no eligible supervisors.
      select array_agg(s.id order by lower(s.name), s.id) into supervisors
      from public.staff s
      where s.account_role = 'supervisor' and s.active and s.id <> me.id
        and public.prf_has_branch(s.id, office.id);
      supervisors := coalesce(supervisors, '{}'::uuid[]);
      if cardinality(supervisors) > 0 then
        select * into supervisor from public.staff where id = supervisors[1];
      else
        skip_supervisor := true;
        next_status := 'hrd';
      end if;
    end if;
    if cardinality(hrd_approvers) = 0 then
      hrd := public.prf_branch_approver(office.id, 'hrd', me.id, null, office.hrd_id);
      hrd_approvers := array_remove(array[hrd.id], null);
    else
      select * into hrd from public.staff where id = hrd_approvers[1];
    end if;
    if skip_supervisor and hrd.id is null then
      select array_agg(s.id order by lower(s.name), s.id) into hrd_approvers
      from public.staff s
      where s.account_role = 'hrd' and s.active and s.id <> me.id
        and public.prf_has_branch(s.id, office.id);
      hrd_approvers := coalesce(hrd_approvers, '{}'::uuid[]);
      if cardinality(hrd_approvers) = 0 then
        raise exception 'This branch needs an active HRD approver. Contact the PRF administrator.';
      end if;
      select * into hrd from public.staff where id = hrd_approvers[1];
    end if;
    if (supervisor.id is null and not skip_supervisor) or hrd.id is null then
      raise exception 'This branch needs an assigned supervisor and HRD approver. Contact the PRF administrator.';
    end if;
  end if;
  if req.id is not null then
    update public.requests set form = clean_form, branch_id = office.id, branch_name = office.name, status = next_status,
      requester_name = submitted_by, officer_name = officer_label, notified_officer_ids = notified_officers,
      read_officer_ids = case when branch_id = office.id then read_officer_ids else '{}'::uuid[] end,
      supervisor_review_skipped = skip_supervisor,
      officer_at = case when officer.id is not null and next_status <> 'officer' then now() end,
      supervisor_id = supervisor.id, hrd_id = hrd.id, supervisor_name = supervisor.name, hrd_name = hrd.name,
      supervisor_ids = supervisors, hrd_ids = hrd_approvers, supervisor_at = null, hrd_at = null, version = version + 1, updated_at = now()
      where id = request_id returning * into req;
    perform public.prf_record_event(req, me.name, 'requester',
      case when previous_status = 'returned' then 'resubmitted' else 'edited' end, previous_status, '',
      case when next_status = 'officer' then officer.id when skip_supervisor then req.hrd_id else req.supervisor_id end, previous_fields);
  else
    insert into public.requests (id, requester_id, requester_name, branch_id, branch_name,
      supervisor_id, hrd_id, supervisor_name, hrd_name, supervisor_ids, hrd_ids, status, form,
      officer_id, officer_name, officer_approval_required, officer_at, supervisor_review_skipped, officer_ids, notified_officer_ids, department_id)
    values (request_id, me.id, submitted_by, office.id, office.name,
      supervisor.id, hrd.id, supervisor.name, hrd.name, supervisors, hrd_approvers, next_status, clean_form,
      officer.id, officer_label, requires_review, case when officer.id is not null and next_status <> 'officer' then now() end, skip_supervisor, selected_officers, notified_officers, department.id)
    returning * into req;
    perform public.prf_record_event(req, me.name, 'requester', 'submitted', null, '',
      case when next_status = 'officer' then officer.id when skip_supervisor then req.hrd_id else req.supervisor_id end);
  end if;
  if skip_supervisor and (not previously_skipped or previous_status = 'returned') then
    perform public.prf_record_event(req, 'System', 'supervisor', 'supervisor_review_skipped', null,
      case when department.id is not null then 'Requester holds the Recruitment Supervisor role.'
        else 'No other active Supervisor could review this request in its branch.' end, null);
  end if;
  if officer.id is not null and next_status <> 'officer' then
    perform public.prf_record_event(req, 'System', 'officer', 'auto_approved', null,
      case when requires_review then auto_officer.name || ' enabled automatic Officer/Agent approval.' else '' end, null);
  end if;
  return req;
end
$$;

create or replace function public.prf_decide(request_id uuid, expected_version integer, decision text, remark text default '')
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  me public.staff;
  req public.requests;
  stage_name text;
  record_supervisor boolean;
  record_hrd boolean;
  previous_stage text;
  next_status text;
  action_name text;
  serial text;
  approved_number text;
  comment_text text := btrim(coalesce(remark, ''));
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  select * into me from public.staff where id = auth.uid() and active;
  if not found then raise exception 'Your PRF account is inactive or unavailable.'; end if;
  select * into req from public.requests where id = request_id for update;
  if not found or not (me.id = any(req.supervisor_ids) or me.id = any(req.hrd_ids) or me.id = any(req.officer_ids)) then raise exception 'Request unavailable.'; end if;
  if req.requester_id = me.id then
    raise insufficient_privilege using message = 'You cannot approve or review your own request.';
  end if;
  if req.department_id is not null and not public.prf_has_department(me.id, req.branch_id, req.department_id) then
    raise insufficient_privilege using message = 'This request is outside your department access.';
  end if;
  if req.version is distinct from expected_version then raise exception 'This request changed. Refresh it before deciding.'; end if;
  if not public.prf_has_branch(me.id, req.branch_id) then raise insufficient_privilege using message = 'This request is outside your branch access.'; end if;
  if decision is null or decision not in ('approve','return','disapprove','override') then raise exception 'Select a decision.'; end if;

  previous_stage := req.status;
  if decision = 'override' then
    if not me.can_override_approval or not (
      (me.id = any(req.supervisor_ids) and me.account_role = 'supervisor' and previous_stage in ('supervisor','hrd'))
      or (me.id = any(req.hrd_ids) and me.account_role = 'hrd' and previous_stage = 'supervisor')
    ) then raise insufficient_privilege using message = 'Approval override is unavailable for this request.'; end if;
    if me.id = req.requester_id then
      raise insufficient_privilege using message = 'You cannot override approval on your own request.';
    end if;
    stage_name := me.account_role;
    next_status := 'approved';
    action_name := 'approval_override';
  else
    if not ((previous_stage = 'officer' and me.id = any(req.officer_ids) and me.account_role = 'employee')
      or (previous_stage = 'supervisor' and me.id = any(req.supervisor_ids) and me.account_role is not distinct from 'supervisor')
      or (previous_stage = 'hrd' and me.id = any(req.hrd_ids) and me.account_role is not distinct from 'hrd')) then
      raise exception 'This request is not awaiting your decision.';
    end if;
    stage_name := previous_stage;
    next_status := case decision when 'return' then 'returned' when 'disapprove' then 'disapproved'
      when 'approve' then case stage_name when 'officer' then 'supervisor' when 'supervisor' then 'hrd' else 'approved' end end;
    action_name := case decision when 'approve' then 'approved' when 'return' then 'returned' else 'disapproved' end;
  end if;
  if length(comment_text) > 800 or (decision <> 'approve' and comment_text !~ '[^[:space:]]') then
    raise exception 'Enter a reason of 1 to 800 characters for a return, disapproval, or approval override.';
  end if;
  if next_status = 'supervisor' and cardinality(public.prf_eligible_approvers(req.branch_id, 'supervisor', req.requester_id, req.supervisor_ids)) = 0 then
    raise exception 'No assigned Supervisor is active in this branch. Contact the PRF administrator.';
  end if;
  if next_status = 'hrd' and cardinality(public.prf_eligible_approvers(req.branch_id, 'hrd', req.requester_id, req.hrd_ids)) = 0 then
    raise exception 'The assigned HRD approver is inactive. Contact HRD.';
  end if;
  if next_status = 'approved' then
    if decision <> 'override' and req.supervisor_at is null and not req.supervisor_review_skipped then
      raise exception 'Supervisor approval is required before final approval.';
    end if;
    if req.number is null then
      serial := nextval('public.prf_number_seq')::text;
      approved_number := 'PRF-' || to_char(now() at time zone 'Asia/Manila', 'YYYY') || '-' ||
        lpad(serial, greatest(5, length(serial)), '0');
    end if;
  end if;
  record_supervisor := stage_name = 'supervisor' and decision in ('approve','override') and req.supervisor_at is null;
  record_hrd := stage_name = 'hrd' and decision in ('approve','override');
  update public.requests set number = coalesce(approved_number, number), status = next_status, updated_at = now(), version = version + 1,
    officer_at = case when stage_name = 'officer' and decision = 'approve' then now() else officer_at end,
    supervisor_id = case when record_supervisor then me.id else supervisor_id end,
    supervisor_name = case when record_supervisor then me.name else supervisor_name end,
    supervisor_at = case when record_supervisor then now() else supervisor_at end,
    hrd_id = case when record_hrd then me.id else hrd_id end,
    hrd_name = case when record_hrd then me.name else hrd_name end,
    hrd_at = case when record_hrd then now() else hrd_at end
    where id = request_id returning * into req;
  perform public.prf_record_event(req, me.name, stage_name, action_name, previous_stage, comment_text,
    case next_status when 'supervisor' then req.supervisor_id when 'hrd' then req.hrd_id else req.requester_id end);
  return req;
end
$$;

commit;
