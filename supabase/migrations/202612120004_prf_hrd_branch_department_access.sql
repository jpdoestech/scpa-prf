begin;

create or replace function public.prf_has_department(staff_key uuid, branch_key text, department_key text)
returns boolean language sql stable set search_path = '' as $$
  select public.prf_has_branch(staff_key, branch_key) and exists (
    select 1 from public.prf_departments d where d.id = department_key and (
      exists (select 1 from public.staff s where s.id = staff_key and s.active and s.account_role = 'hrd')
      or exists (select 1 from public.prf_staff_departments a where a.staff_id = staff_key
        and a.branch_id = branch_key and a.department_id = department_key)
    )
  );
$$;

create or replace function public.prf_department_approvers(branch_key text, department_key text, role_name text, requester uuid, preferred uuid[])
returns uuid[] language sql stable set search_path = '' as $$
  select array(
    select s.id from public.staff s
    where s.active and s.account_role = role_name and s.id <> requester
      and (cardinality(preferred) = 0 or s.id = any(preferred))
      and public.prf_has_department(s.id, branch_key, department_key)
    order by lower(s.name), s.id
  );
$$;

create or replace function public.prf_save_staff_departments(staff_key uuid, assignments jsonb)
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
      and not (
        public.prf_has_branch(staff_key, r.branch_id)
        and exists (select 1 from public.staff s where s.id = staff_key and s.account_role = 'hrd')
      )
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
      from public.staff me
      join public.staff_branch_memberships m on m.staff_id = me.id
      join public.branches b on b.id = m.branch_id and b.active
      join public.prf_departments d on d.active and public.prf_has_department(me.id, b.id, d.id)
      where me.id = auth.uid() and me.active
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

commit;
