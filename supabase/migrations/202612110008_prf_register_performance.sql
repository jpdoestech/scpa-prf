begin;

-- Match the equality filters and stable ordering used by the request registers.
create index requests_requester_submitted_idx on public.requests (requester_id, submitted_at desc, id);
create index requests_branch_submitted_idx on public.requests (branch_id, submitted_at desc, id);

create function public.prf_portal_context()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(public.prf_context(), public.prf_agency_context());
$$;

create function public.prf_my_request_summary()
returns integer[] language sql stable set search_path = '' as $$
  select array[count(*)::integer,
    (count(*) filter (where status in ('officer','supervisor','hrd')))::integer,
    (count(*) filter (where status = 'approved'))::integer,
    (count(*) filter (where status in ('returned','disapproved')))::integer]
  from public.requests where requester_id = (select auth.uid());
$$;

create function public.prf_user_page(directory text, search_query text default '', role_filter text default '',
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
        case when s.agency_supervisor then 'agency_supervisor' else coalesce(s.account_role, '') end role,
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
          case when top_admin then case s.role when 'employee' then 'Officer/Agent' when 'supervisor' then 'Supervisor Approver'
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

create function public.prf_workforce_page(search_query text default '', employee_offset integer default 0,
  request_offset integer default 0, page_size integer default 25)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  agency boolean := public.prf_workforce_agency();
  scope text[] := array(select id from public.branches where public.prf_workforce_branch(id));
  fields text[] := coalesce((public.prf_workforce_policy()).fields, '{}');
  can_history boolean := public.prf_workforce_allowed('history');
  term text := lower(left(btrim(coalesce(search_query, '')), 100));
  size integer := least(greatest(coalesce(page_size, 25), 1), 50);
begin
  if not public.prf_can_access_employees() then
    raise insufficient_privilege using message = 'Employees access is unavailable.';
  end if;
  return (
    with employee_matches as materialized (
      select e.id, e.last_name, e.first_name from public.prf_employees e
      where (agency or can_history or cardinality(fields) > 0)
        and exists (select 1 from public.prf_employee_branches eb where eb.employee_id = e.id and eb.branch_id = any(scope))
        and (term = '' or exists (
          select 1 from (values ('first_name', e.first_name), ('middle_name', e.middle_name),
            ('last_name', e.last_name), ('employee_code', e.employee_code)) as field(key, value)
          where (agency or field.key = any(fields)) and strpos(lower(field.value), term) > 0
        ))
    ), employee_page as (
      select * from employee_matches order by last_name, first_name, id
      limit size offset greatest(coalesce(employee_offset, 0), 0)
    ), request_matches as materialized (
      select r.id, r.submitted_at from public.requests r
      where agency and r.branch_id = any(scope) and r.status in ('officer','supervisor','hrd','approved')
        and (term = '' or strpos(lower(concat_ws(' ', r.number, r.branch_name, r.form->>'position')), term) > 0)
    ), request_page as (
      select * from request_matches order by submitted_at desc, id
      limit size offset greatest(coalesce(request_offset, 0), 0)
    )
    select jsonb_build_object('agency', agency,
      'can_onboard', agency and public.prf_workforce_allowed('onboard'),
      'can_status', agency and public.prf_workforce_allowed('status'),
      'can_history', can_history, 'can_share', agency and public.prf_workforce_allowed('share'),
      'branches', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name, b.id), '[]')
        from public.branches b where b.active and b.id = any(scope)),
      'employees', (select coalesce(jsonb_agg(public.prf_workforce_employee(e) order by p.last_name, p.first_name, p.id), '[]')
        from employee_page p join public.prf_employees e on e.id = p.id),
      'employee_total', (select count(*) from employee_matches),
      'requests', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'number', r.number, 'branch_name', r.branch_name, 'status', r.status,
        'position', r.form->>'position', 'headcount', r.form->>'headcount') order by p.submitted_at desc, p.id), '[]')
        from request_page p join public.requests r on r.id = p.id),
      'request_total', (select count(*) from request_matches)
    )
  );
end;
$$;

create function public.prf_account_view_choices()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prf_is_super_admin() then
    raise insufficient_privilege using message = 'Super Admin access is required.';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(c) order by lower(c.name), c.id), '[]')
    from (
      select u.id, u.email, coalesce(a.name, s.name) name, coalesce(a.role,
        case when s.agency_supervisor then 'agency_supervisor' else s.account_role end) role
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
revoke execute on function public.prf_account_view_choices() from public, anon;
grant execute on function public.prf_account_view_choices() to authenticated;

revoke execute on function public.prf_portal_context(), public.prf_my_request_summary(),
  public.prf_user_page(text,text,text,integer,integer), public.prf_workforce_page(text,integer,integer,integer) from public, anon;
grant execute on function public.prf_portal_context(), public.prf_my_request_summary(),
  public.prf_user_page(text,text,text,integer,integer), public.prf_workforce_page(text,integer,integer,integer) to authenticated;

commit;
