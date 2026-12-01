begin;

create table public.prf_agency_users (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 100),
  role text not null check (role in ('agency_admin','agency_staff')),
  branches text[] not null check (cardinality(branches)>0),
  active boolean not null default true
);
create table public.prf_employees (
  id uuid primary key default gen_random_uuid(),
  employee_code text unique,
  first_name text not null check(length(btrim(first_name)) between 1 and 100),
  middle_name text,
  last_name text not null check(length(btrim(last_name)) between 1 and 100),
  birthday date,
  hired_on date,
  department text,
  position text,
  status text not null default 'onboarding' check(status in ('onboarding','active','inactive'))
);
create table public.prf_employee_branches (
  employee_id uuid references public.prf_employees(id),
  branch_id text references public.branches(id),
  primary key(employee_id,branch_id)
);
create index prf_employee_branches_scope_idx on public.prf_employee_branches(branch_id,employee_id);
create table public.prf_employee_history (
  id bigint generated always as identity primary key,
  employee_id uuid not null references public.prf_employees(id),
  branch_id text not null references public.branches(id),
  request_id uuid references public.requests(id) on delete set null,
  prf_number text,
  event text not null,
  effective_on date,
  recorded_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null default auth.uid(),
  remarks text check(length(remarks)<=1000),
  share_with_client boolean not null default false
);
create index prf_employee_history_lookup_idx on public.prf_employee_history(employee_id,id desc);
create table public.prf_employee_deployments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  employee_id uuid not null references public.prf_employees(id),
  slot integer not null check(slot>0),
  kind text not null check(kind in ('deployment','substitution','relief')),
  starts_on date not null,
  ends_on date check(ends_on>=starts_on)
);
create index prf_employee_deployments_request_idx on public.prf_employee_deployments(request_id,slot);
create table public.prf_substitution_requests (
  id uuid primary key default gen_random_uuid(),
  deployment_id uuid not null references public.prf_employee_deployments(id) on delete cascade,
  kind text not null check(kind in ('substitution','relief')),
  instructions text not null check(length(btrim(instructions)) between 1 and 1000),
  requested_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  resolved_deployment_id uuid references public.prf_employee_deployments(id) on delete set null
);
create unique index prf_one_open_substitution on public.prf_substitution_requests(deployment_id) where resolved_deployment_id is null;
create table public.prf_candidate_pool (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  candidate_name text not null check(length(btrim(candidate_name)) between 1 and 160),
  remarks text check(length(remarks)<=1000)
);
create index prf_candidate_pool_request_idx on public.prf_candidate_pool(request_id);
create table public.prf_workforce_permissions (
  subject text primary key check(subject in ('employee','coordinator','supervisor','hrd','other','agency_admin','agency_staff')
    or subject ~ '^user:[0-9a-f-]{36}$'),
  fields text[] not null check(fields <@ array['first_name','middle_name','last_name','birthday','hired_on','branches','department','position']),
  actions text[] not null check(actions <@ array['history','request_change','onboard','deploy','status','pool','share'])
);
insert into public.prf_workforce_permissions
select role, array['first_name','middle_name','last_name','hired_on','branches','department','position'],array['history']
from unnest(array['employee','coordinator','supervisor','hrd']) role;
insert into public.prf_workforce_permissions values
  ('agency_admin','{}',array['history','onboard','deploy','status','pool','share']),
  ('agency_staff','{}',array['history','onboard','deploy','status','pool','share']);

do $$
declare t text;
begin
  foreach t in array array['prf_agency_users','prf_employees','prf_employee_branches','prf_employee_history',
    'prf_employee_deployments','prf_substitution_requests','prf_candidate_pool','prf_workforce_permissions']
  loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
  end loop;
end $$;

create function public.prf_workforce_role()
returns text language sql stable set search_path='' as $$
  select coalesce((select role from public.prf_agency_users where id=auth.uid() and active),
    (select account_role from public.staff where id=auth.uid() and active));
$$;

create function public.prf_workforce_branch(branch text)
returns boolean language sql stable set search_path='' as $$
  select public.prf_is_super_admin()
    or exists(select 1 from public.prf_agency_users a where a.id=auth.uid() and a.active and branch=any(a.branches))
    or exists(select 1 from public.staff s where s.id=auth.uid() and s.active and public.prf_has_branch(s.id,branch));
$$;

create function public.prf_workforce_policy()
returns public.prf_workforce_permissions language sql stable set search_path='' as $$
  select p from public.prf_workforce_permissions p
  where p.subject in ('user:'||auth.uid()::text,public.prf_workforce_role())
  order by (p.subject like 'user:%') desc limit 1;
$$;

create function public.prf_workforce_allowed(capability text)
returns boolean language sql stable set search_path='' as $$
  select public.prf_is_super_admin() or coalesce(capability=any((public.prf_workforce_policy()).actions),false);
$$;

create function public.prf_workforce_agency()
returns boolean language sql stable set search_path='' as $$
  select public.prf_is_super_admin() or coalesce(public.prf_workforce_role() in ('agency_admin','agency_staff'),false);
$$;

create function public.prf_workforce_request(r public.requests)
returns boolean language sql stable set search_path='' as $$
  select public.prf_is_super_admin() or coalesce(public.prf_workforce_branch(r.branch_id) and (
    (public.prf_workforce_agency() and r.status in ('officer','supervisor','hrd','approved'))
    or (not public.prf_workforce_agency() and
      (auth.uid()=r.requester_id
        or (public.prf_workforce_role()='employee' and auth.uid()=r.officer_id)
        or (public.prf_workforce_role()='supervisor' and auth.uid()=any(r.supervisor_ids))
        or (public.prf_workforce_role()='hrd' and auth.uid()=any(r.hrd_ids))))),false);
$$;

create function public.prf_workforce_employee(employee public.prf_employees)
returns jsonb language sql stable set search_path='' as $$
  select case when public.prf_workforce_agency() then to_jsonb(employee)
    ||jsonb_build_object('branches',visible.names,'branch_ids',visible.ids)
  else jsonb_build_object('id',employee.id)||coalesce((
    select jsonb_object_agg(k,v) from jsonb_each(to_jsonb(employee)||jsonb_build_object('branches',visible.names)) as field(k,v)
    where k=any((public.prf_workforce_policy()).fields)
  ),'{}'::jsonb) end
  from lateral (
    select coalesce(jsonb_agg(b.name order by b.name),'[]') names,coalesce(jsonb_agg(b.id order by b.name),'[]') ids
    from public.prf_employee_branches eb join public.branches b on b.id=eb.branch_id
    where eb.employee_id=employee.id and public.prf_workforce_branch(eb.branch_id)
  ) visible;
$$;

create function public.prf_agency_context()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',id,'name',name,'role',role,'agency',true)
  from public.prf_agency_users where id=auth.uid() and active
    and not exists(select 1 from public.staff where id=auth.uid());
$$;

create function public.prf_guard_agency_staff_profile()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from auth.users where id=new.id and raw_app_meta_data->'prf_agency_account'='true'::jsonb) then
    raise exception 'Manage agency accounts from Employees.';
  end if;
  return new;
end;
$$;
create trigger prf_agency_accounts_use_workforce_profile before insert on public.staff
  for each row execute function public.prf_guard_agency_staff_profile();
revoke execute on function public.prf_guard_agency_staff_profile() from public,anon,authenticated;

create function public.prf_agency_account_scope()
returns jsonb language sql stable security definer set search_path='' as $$
  select case when public.prf_is_super_admin() then jsonb_build_object('super_admin',true)
    else (select jsonb_build_object('super_admin',false,'branches',branches)
      from public.prf_agency_users where id=auth.uid() and active and role='agency_admin') end;
$$;

create function public.prf_agency_save_account(target uuid, account_name text, account_role text, branch_ids text[], enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare old_account public.prf_agency_users;
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_agency_accounts',0));
  if public.prf_agency_account_scope() is null or
    (not public.prf_is_super_admin() and (account_role is distinct from 'agency_staff' or target=auth.uid())) then
    raise insufficient_privilege using message='Agency account management is unavailable.';
  end if;
  if not exists(select 1 from auth.users where id=target and email_confirmed_at is not null
    and raw_app_meta_data->'prf_agency_account'='true'::jsonb
    and coalesce(raw_app_meta_data->'prf_super_admin','false'::jsonb)<>'true'::jsonb)
    or exists(select 1 from public.staff where id=target) then
    raise insufficient_privilege using message='Choose an agency account.';
  end if;
  select * into old_account from public.prf_agency_users where id=target;
  if not public.prf_is_super_admin() and old_account.id is not null
    and (old_account.role<>'agency_staff' or exists(select 1 from unnest(old_account.branches) b where not public.prf_workforce_branch(b))) then
    raise insufficient_privilege using message='This account is outside your scope.';
  end if;
  if coalesce(cardinality(branch_ids),0)=0 or exists(select 1 from unnest(branch_ids) b
    where not public.prf_workforce_branch(b) or not exists(select 1 from public.branches where id=b and active)) then
    raise exception 'Choose active branches within your access.';
  end if;
  insert into public.prf_agency_users(id,name,role,branches,active)
  values(target,btrim(account_name),account_role,array(select distinct b from unnest(branch_ids) b order by b),enabled)
  on conflict(id) do update set name=excluded.name,role=excluded.role,branches=excluded.branches,active=excluded.active;
end;
$$;

create function public.prf_workforce_view(view_name text, item_id uuid default null, search_query text default '')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  r public.requests;
  e public.prf_employees;
  agency boolean := public.prf_workforce_agency();
  staff_role text := public.prf_workforce_role();
begin
  if staff_role is null and not public.prf_is_super_admin() then
    raise insufficient_privilege using message='An active workforce account is required.';
  end if;
  if view_name='history' then
    if not public.prf_workforce_allowed('history') or not exists(
      select 1 from public.prf_employee_branches b where b.employee_id=item_id and public.prf_workforce_branch(b.branch_id)
    ) then raise insufficient_privilege using message='Employee history is unavailable.'; end if;
    select * into strict e from public.prf_employees where id=item_id;
    return jsonb_build_object('employee',public.prf_workforce_employee(e),'can_share',agency and public.prf_workforce_allowed('share'),
      'history',(select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'event',h.event,'effective_on',h.effective_on,
          'recorded_at',h.recorded_at,'branch',h.branch,'prf_number',h.prf_number,
          'remarks',case when agency or h.share_with_client then h.remarks end,
          'shared',case when agency then h.share_with_client end) order by h.id desc),'[]')
        from (select h.*,b.name branch from public.prf_employee_history h join public.branches b on b.id=h.branch_id
          where h.employee_id=item_id and public.prf_workforce_branch(h.branch_id)
            and (search_query='' or h.id<nullif(search_query,'')::bigint)
          order by h.id desc limit 51) h));
  elsif view_name='request' then
    select * into r from public.requests where id=item_id;
    if r.id is null or not public.prf_workforce_request(r) then
      raise insufficient_privilege using message='Request staffing is unavailable.';
    end if;
    return jsonb_build_object(
      'request',jsonb_build_object('id',r.id,'number',r.number,'branch',r.branch_name,'branch_id',r.branch_id,
        'position',r.form->>'position','needed',r.form->>'needed','needed_to',r.form->>'needed_to','status',r.status,'headcount',r.form->>'headcount'),
      'can_history',public.prf_workforce_allowed('history'),
      'can_request_change',(not agency or public.prf_is_super_admin()) and public.prf_workforce_allowed('request_change'),
      'can_deploy',agency and public.prf_workforce_allowed('deploy') and r.status='approved',
      'can_pool',agency and public.prf_workforce_allowed('pool'),
      'can_share',agency and public.prf_workforce_allowed('share'),
      'deployments',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'slot',d.slot,'kind',d.kind,'starts_on',d.starts_on,'ends_on',d.ends_on,
        'employee',public.prf_workforce_employee(emp)) order by d.slot,d.starts_on,d.id),'[]')
        from public.prf_employee_deployments d join public.prf_employees emp on emp.id=d.employee_id where d.request_id=r.id),
      'changes',(select coalesce(jsonb_agg(to_jsonb(c)-'requested_by' order by c.created_at desc),'[]')
        from public.prf_substitution_requests c join public.prf_employee_deployments d on d.id=c.deployment_id
        where d.request_id=r.id and (agency or c.requested_by=auth.uid())),
      'candidates',case when agency and public.prf_workforce_allowed('pool') then
        (select coalesce(jsonb_agg(to_jsonb(c) order by c.candidate_name,c.id),'[]') from public.prf_candidate_pool c where c.request_id=r.id)
        else '[]'::jsonb end);
  elsif view_name='workspace' then
    return jsonb_build_object('agency',agency,'role',staff_role,
      'branches',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name) order by b.name),'[]')
        from public.branches b where b.active and public.prf_workforce_branch(b.id)),
      'can_onboard',agency and public.prf_workforce_allowed('onboard'),
      'can_status',agency and public.prf_workforce_allowed('status'),
      'can_history',public.prf_workforce_allowed('history'),
      'can_share',agency and public.prf_workforce_allowed('share'),
      'can_manage_accounts',public.prf_agency_account_scope() is not null,
      'employees',(select coalesce(jsonb_agg(projected),'[]') from (
        select public.prf_workforce_employee(employee) projected from public.prf_employees employee
        where (agency or public.prf_workforce_allowed('history') or coalesce(cardinality((public.prf_workforce_policy()).fields),0)>0)
          and exists(select 1 from public.prf_employee_branches b where b.employee_id=employee.id and public.prf_workforce_branch(b.branch_id))
          and (item_id is null or (employee.status='active' and exists(
            select 1 from public.prf_employee_branches eb join public.requests req on req.branch_id=eb.branch_id
            where eb.employee_id=employee.id and req.id=item_id and public.prf_workforce_request(req))))
          and (search_query='' or exists(select 1 from jsonb_each_text(public.prf_workforce_employee(employee)) f
            where f.key in ('first_name','middle_name','last_name','employee_code') and strpos(lower(f.value),lower(search_query))>0))
        order by employee.last_name,employee.first_name,employee.id limit 100
      ) emp),
      'requests',case when agency then (select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (
        select q.id,q.number,q.branch_name,q.status,q.form->>'position' position,q.form->>'headcount' headcount
        from public.requests q where q.status in ('officer','supervisor','hrd','approved') and public.prf_workforce_branch(q.branch_id)
          and (search_query='' or strpos(lower(concat_ws(' ',q.number,q.branch_name,q.form->>'position')),lower(search_query))>0)
        order by q.submitted_at desc,q.id limit 100
      ) q) else '[]'::jsonb end,
      'accounts',case when public.prf_agency_account_scope() is not null then (
        select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('email',u.email) order by a.name),'[]')
        from public.prf_agency_users a join auth.users u on u.id=a.id
        where public.prf_is_super_admin() or (a.role='agency_staff'
          and not exists(select 1 from unnest(a.branches) b where not public.prf_workforce_branch(b)))
      ) else '[]'::jsonb end);
  elsif view_name='permissions' and public.prf_is_super_admin() then
    return jsonb_build_object(
      'rules',(select coalesce(jsonb_agg(to_jsonb(p) order by p.subject),'[]') from public.prf_workforce_permissions p),
      'users',(select coalesce(jsonb_agg(to_jsonb(account) order by account.label,account.id),'[]') from (
        select u.id,coalesce(a.role,s.account_role) role,concat_ws(' · ',coalesce(a.name,s.name),u.email) label
        from auth.users u left join public.staff s on s.id=u.id left join public.prf_agency_users a on a.id=u.id
        where coalesce(a.role,s.account_role) is not null and coalesce(u.raw_app_meta_data->'prf_super_admin','false'::jsonb)<>'true'::jsonb
      ) account));
  end if;
  raise insufficient_privilege using message='Workforce view is unavailable.';
end;
$$;

create function public.prf_workforce_write(action text, input jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  r public.requests;
  e public.prf_employees;
  d public.prf_employee_deployments;
  previous public.prf_employee_deployments;
  change public.prf_substitution_requests;
  row_data jsonb;
  employee_key uuid;
  branch text:=input->>'branch_id';
  branch_keys text[];
  starts date;
  ends date;
  assignment_kind text;
  slot_no int;
  subject_key text;
  shared boolean:=coalesce((input->>'shared')::boolean,false);
  notes text:=nullif(btrim(input->>'remarks'),'');
  agency boolean:=public.prf_workforce_agency();
  is_admin boolean:=public.prf_is_super_admin();
  today date:=(now() at time zone 'Asia/Manila')::date;
begin
  if public.prf_workforce_role() is null and not is_admin then
    raise insufficient_privilege using message='An active workforce account is required.';
  end if;
  if action in ('save_permission','delete_permission') then
    if not is_admin then raise insufficient_privilege using message='Only the super admin manages workforce permissions.'; end if;
    subject_key:=input->>'subject';
    if action='delete_permission' then
      delete from public.prf_workforce_permissions where subject=subject_key;
    else
      if subject_key like 'user:%' and not exists(select 1 from auth.users where id=substring(subject_key from 6)::uuid) then
        raise exception 'Choose an existing account.';
      end if;
      insert into public.prf_workforce_permissions(subject,fields,actions)
      values(subject_key,array(select jsonb_array_elements_text(input->'fields')),array(select jsonb_array_elements_text(input->'actions')))
      on conflict(subject) do update set fields=excluded.fields,actions=excluded.actions;
    end if;
    return null;
  elsif action='import' then
    if not agency or not public.prf_workforce_allowed('onboard') then raise insufficient_privilege; end if;
    if jsonb_typeof(input->'employees')<>'array' or coalesce(jsonb_array_length(input->'employees'),0) not between 1 and 200 then
      raise exception 'Choose a file with 1 to 200 employee rows.';
    end if;
    for row_data in select * from jsonb_array_elements(input->'employees') loop
      perform public.prf_workforce_write('save_employee',
        (row_data- 'employee_id'-'shared')||jsonb_build_object('branches',input->'branches'));
    end loop;
    return null;
  end if;

  employee_key:=nullif(input->>'employee_id','')::uuid;
  if employee_key is not null then
    select * into e from public.prf_employees where id=employee_key for no key update;
    if e.id is null or not exists(select 1 from public.prf_employee_branches b
      where b.employee_id=e.id and public.prf_workforce_branch(b.branch_id)) then
      raise insufficient_privilege using message='Employee is outside your access.';
    end if;
  end if;
  if shared and (not agency or not public.prf_workforce_allowed('share')) then
    raise insufficient_privilege using message='Sharing employee remarks is unavailable.';
  end if;
  if e.id is not null and action in ('save_employee','status') and exists(
    select 1 from public.prf_employee_branches eb where eb.employee_id=e.id and not public.prf_workforce_branch(eb.branch_id)
  ) then raise insufficient_privilege using message='Editing requires access to all assigned branches.'; end if;

  if action='save_employee' then
    if not agency or not public.prf_workforce_allowed('onboard') then raise insufficient_privilege; end if;
    branch_keys:=array(select distinct jsonb_array_elements_text(input->'branches'));
    if cardinality(branch_keys)=0 or exists(select 1 from unnest(branch_keys) b where
      not public.prf_workforce_branch(b) or not exists(select 1 from public.branches where id=b and active)) then
      raise exception 'Choose an active branch within your access.';
    end if;
    if e.id is null then
      insert into public.prf_employees(employee_code,first_name,middle_name,last_name,birthday,hired_on,department,position)
      values(nullif(btrim(input->>'employee_code'),''),btrim(input->>'first_name'),nullif(btrim(input->>'middle_name'),''),
        btrim(input->>'last_name'),nullif(input->>'birthday','')::date,nullif(input->>'hired_on','')::date,
        nullif(btrim(input->>'department'),''),nullif(btrim(input->>'position'),''))
      returning * into e;
      insert into public.prf_employee_history(employee_id,branch_id,prf_number,event,effective_on,remarks,share_with_client)
      select e.id,b,nullif(btrim(input->>'legacy_prf'),''),case when e.hired_on is null then 'Employee added' else 'Hired' end,e.hired_on,notes,shared
      from unnest(branch_keys) b;
    else
      update public.prf_employees set employee_code=nullif(btrim(input->>'employee_code'),''),
        first_name=btrim(input->>'first_name'),middle_name=nullif(btrim(input->>'middle_name'),''),last_name=btrim(input->>'last_name'),
        birthday=nullif(input->>'birthday','')::date,hired_on=nullif(input->>'hired_on','')::date,
        department=nullif(btrim(input->>'department'),''),position=nullif(btrim(input->>'position'),'') where id=e.id;
      if exists(select 1 from public.prf_employee_deployments a join public.requests req on req.id=a.request_id
        where a.employee_id=e.id and (a.ends_on is null or a.ends_on>=today) and not req.branch_id=any(branch_keys)) then
        raise exception 'Keep branches with active deployments.';
      end if;
      delete from public.prf_employee_branches b where b.employee_id=e.id and not b.branch_id=any(branch_keys);
    end if;
    insert into public.prf_employee_branches(employee_id,branch_id)
      select e.id,b from unnest(branch_keys) b on conflict do nothing;
    return e.id;
  elsif action in ('legacy','status','share_remarks') then
    if not agency or e.id is null then raise insufficient_privilege; end if;
    if action='share_remarks' then
      if not public.prf_workforce_allowed('share') then raise insufficient_privilege; end if;
      if coalesce(jsonb_array_length(input->'changes'),0)>500 then raise exception 'Update up to 500 remarks at a time.'; end if;
      for row_data in select * from jsonb_array_elements(input->'changes') loop
        update public.prf_employee_history h set share_with_client=(row_data->>'shared')::boolean
        where h.id=(row_data->>'id')::bigint and h.employee_id=e.id and h.remarks is not null and public.prf_workforce_branch(h.branch_id);
        if not found then raise exception 'Remark unavailable.'; end if;
      end loop;
    else
      if not exists(select 1 from public.prf_employee_branches b where b.employee_id=e.id
        and b.branch_id=branch and public.prf_workforce_branch(b.branch_id)) then
        raise insufficient_privilege using message='Choose an assigned branch.';
      end if;
      if action='legacy' then
        if not public.prf_workforce_allowed('onboard') or coalesce(btrim(input->>'legacy_prf'),'')='' then
          raise exception 'Enter a legacy PRF number.';
        end if;
        insert into public.prf_employee_history(employee_id,branch_id,prf_number,event,effective_on,remarks,share_with_client)
        values(e.id,branch,btrim(input->>'legacy_prf'),'Legacy PRF recorded',nullif(input->>'effective_on','')::date,notes,shared);
      else
        if not public.prf_workforce_allowed('status') then raise insufficient_privilege; end if;
        update public.prf_employees set status=input->>'status' where id=e.id;
        insert into public.prf_employee_history(employee_id,branch_id,event,remarks,share_with_client)
        values(e.id,branch,'Status changed to '||(input->>'status'),notes,shared);
      end if;
    end if;
    return e.id;
  end if;

  select * into r from public.requests where id=nullif(input->>'request_id','')::uuid for update;
  if r.id is null or not public.prf_workforce_request(r) then
    raise insufficient_privilege using message='Request staffing is unavailable.';
  end if;
  if action in ('pool','remove_candidate') then
    if not agency or not public.prf_workforce_allowed('pool') then raise insufficient_privilege; end if;
    if action='pool' then
      insert into public.prf_candidate_pool(request_id,candidate_name,remarks) values(r.id,btrim(input->>'candidate_name'),notes);
    else
      delete from public.prf_candidate_pool where request_id=r.id and id=(input->>'candidate_id')::uuid;
    end if;
    return r.id;
  end if;
  if r.status<>'approved' then raise exception 'Deployment requires final PRF approval.'; end if;
  if action='request_change' then
    if not is_admin and (agency or not public.prf_workforce_allowed('request_change')) then raise insufficient_privilege; end if;
    select * into previous from public.prf_employee_deployments where id=(input->>'deployment_id')::uuid
      and request_id=r.id and kind<>'relief' and (ends_on is null or ends_on>=today);
    if previous.id is null then raise exception 'Choose a current deployment.'; end if;
    insert into public.prf_substitution_requests(deployment_id,kind,instructions)
      values(previous.id,input->>'kind',btrim(input->>'instructions'));
    return r.id;
  elsif action='deploy' then
    if not agency or not public.prf_workforce_allowed('deploy') then raise insufficient_privilege; end if;
    if e.status is distinct from 'active' or not exists(select 1 from public.prf_employee_branches b
      where b.employee_id=e.id and b.branch_id=r.branch_id) then
      raise exception 'Choose an active employee assigned to this branch.';
    end if;
    starts:=(input->>'starts_on')::date;
    ends:=nullif(input->>'ends_on','')::date;
    assignment_kind:='deployment';
    slot_no:=(input->>'slot')::int;
    if nullif(input->>'change_id','') is not null then
      select c.* into change from public.prf_substitution_requests c join public.prf_employee_deployments old on old.id=c.deployment_id
      where c.id=(input->>'change_id')::uuid and old.request_id=r.id and c.resolved_deployment_id is null;
      if change.id is null then raise exception 'This substitution request is unavailable.'; end if;
      select * into strict previous from public.prf_employee_deployments where id=change.deployment_id;
      if starts is null or starts<previous.starts_on or (previous.ends_on is not null and starts>previous.ends_on)
        or (change.kind='substitution' and starts=previous.starts_on) or e.id=previous.employee_id then
        raise exception 'Choose a different employee and a start date within the existing deployment.';
      end if;
      assignment_kind:=change.kind;
      slot_no:=previous.slot;
      if assignment_kind='relief' and (ends is null or (previous.ends_on is not null and ends>previous.ends_on)) then
        raise exception 'Enter a relief end date within the existing deployment.';
      end if;
      if assignment_kind='substitution' then
        ends:=previous.ends_on;
        if exists(select 1 from public.prf_employee_deployments relief where relief.request_id=r.id
          and relief.slot=slot_no and relief.kind='relief' and relief.ends_on>=starts) then
          raise exception 'Schedule this substitution after existing relief coverage.';
        end if;
        update public.prf_employee_deployments set ends_on=starts-1 where id=previous.id;
      end if;
    end if;
    if slot_no is null or slot_no not between 1 and (r.form->>'headcount')::int or starts is null or ends<starts then
      raise exception 'Choose a valid staffing slot and deployment dates.';
    end if;
    if exists(select 1 from public.prf_employee_deployments x where x.request_id=r.id
      and (x.employee_id=e.id or (x.slot=slot_no and (x.kind='relief')=(assignment_kind='relief')))
      and daterange(x.starts_on,x.ends_on,'[]') && daterange(starts,ends,'[]')
    ) then raise exception 'This employee or staffing slot is already assigned for those dates.'; end if;
    insert into public.prf_employee_deployments(request_id,employee_id,slot,kind,starts_on,ends_on)
    values(r.id,e.id,slot_no,assignment_kind,starts,ends) returning * into d;
    insert into public.prf_employee_history(employee_id,branch_id,request_id,prf_number,event,effective_on,remarks,share_with_client)
    values(e.id,r.branch_id,r.id,r.number,
      case assignment_kind when 'relief' then 'Relief deployed' when 'substitution' then 'Substitute deployed' else 'Deployed' end,starts,notes,shared);
    if change.id is not null then
      update public.prf_substitution_requests set resolved_deployment_id=d.id where id=change.id;
      insert into public.prf_employee_history(employee_id,branch_id,request_id,prf_number,event,effective_on)
      values(previous.employee_id,r.branch_id,r.id,r.number,case assignment_kind when 'relief' then 'Relief arranged' else 'Replaced' end,starts);
    end if;
    return d.id;
  end if;
  raise exception 'Unsupported workforce action.';
end;
$$;

revoke execute on function public.prf_workforce_role(),public.prf_workforce_branch(text),public.prf_workforce_policy(),
  public.prf_workforce_allowed(text),public.prf_workforce_agency(),public.prf_workforce_request(public.requests),
  public.prf_workforce_employee(public.prf_employees) from public,anon,authenticated;
revoke execute on function public.prf_workforce_view(text,uuid,text),public.prf_workforce_write(text,jsonb),
  public.prf_agency_context(),public.prf_agency_account_scope(),public.prf_agency_save_account(uuid,text,text,text[],boolean) from public,anon;
grant execute on function public.prf_workforce_view(text,uuid,text),public.prf_workforce_write(text,jsonb),
  public.prf_agency_context(),public.prf_agency_account_scope(),public.prf_agency_save_account(uuid,text,text,text[],boolean) to authenticated;

commit;
