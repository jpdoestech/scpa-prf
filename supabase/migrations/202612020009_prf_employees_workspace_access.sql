begin;

alter table public.prf_workforce_permissions
  add column can_open_workspace boolean;

create function public.prf_can_access_employees()
returns boolean
language sql stable set search_path = '' as $$
  select case
    when public.prf_is_super_admin() then coalesce((
      select can_open_workspace from public.prf_workforce_permissions
      where subject = 'user:' || auth.uid()::text
    ), false)
    when caller.role is null then false
    else coalesce((public.prf_workforce_policy()).can_open_workspace,
      role_policy.can_open_workspace, caller.role in ('agency_admin', 'agency_staff'))
  end
  from (select public.prf_workforce_role() as role) caller
  left join public.prf_workforce_permissions role_policy on role_policy.subject = caller.role;
$$;
revoke execute on function public.prf_can_access_employees() from public, anon, authenticated, service_role;

alter function public.prf_workforce_view(text, uuid, text) rename to prf_workforce_view_internal;
revoke execute on function public.prf_workforce_view_internal(text, uuid, text)
  from public, anon, authenticated, service_role;

create function public.prf_workforce_view(view_name text, item_id uuid default null, search_query text default '')
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if view_name <> 'permissions' and (public.prf_workforce_role() is not null or public.prf_is_super_admin())
    and not public.prf_can_access_employees() then
    raise insufficient_privilege using message = 'Employees access is unavailable.';
  end if;
  result := public.prf_workforce_view_internal(view_name, item_id, search_query);
  if view_name = 'permissions' then
    result := jsonb_set(result, '{users}', (result->'users') || (
      select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'role', 'super_admin',
        'label', concat('Super Admin / ', u.email)) order by u.email), '[]'::jsonb)
      from auth.users u
      where u.email_confirmed_at is not null and u.raw_app_meta_data->'prf_super_admin' = 'true'::jsonb
    ));
  end if;
  return result;
end;
$$;
revoke execute on function public.prf_workforce_view(text, uuid, text) from public, anon;
grant execute on function public.prf_workforce_view(text, uuid, text) to authenticated;

alter function public.prf_workforce_write(text, jsonb) rename to prf_workforce_write_internal;
revoke execute on function public.prf_workforce_write_internal(text, jsonb)
  from public, anon, authenticated, service_role;

create function public.prf_workforce_write(action text, input jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  result uuid;
begin
  if action not in ('save_permission', 'delete_permission')
    and (public.prf_workforce_role() is not null or public.prf_is_super_admin())
    and not public.prf_can_access_employees() then
    raise insufficient_privilege using message = 'Employees access is unavailable.';
  end if;
  result := public.prf_workforce_write_internal(action, input);

  if action = 'save_permission' and input ? 'can_open_workspace' then
    if jsonb_typeof(input->'can_open_workspace') is distinct from 'boolean' then
      raise exception 'Choose whether this account or role can open Employees.';
    end if;
    update public.prf_workforce_permissions
      set can_open_workspace = (input->>'can_open_workspace')::boolean
      where subject = input->>'subject';
  end if;

  return result;
end;
$$;
revoke execute on function public.prf_workforce_write(text, jsonb) from public, anon;
grant execute on function public.prf_workforce_write(text, jsonb) to authenticated;

create or replace function public.prf_context()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',s.id,'name',s.name,'branch',b.name,'role',s.account_role,'canOverrideApproval',s.can_override_approval,
    'canManageOptions',s.account_role in ('supervisor','hrd'),'canManageScpaUsers',s.can_manage_scpa_users,
    'canAccessEmployees',public.prf_can_access_employees(),
    'approver',s.account_role in ('supervisor','hrd') or (s.account_role='employee' and (
        exists(select 1 from public.prf_coordinator_officers c where c.officer_id=s.id)
        or exists(select 1 from public.requests r where r.officer_id=s.id))))
  from public.staff s join public.branches b on b.id=s.branch_id
  where s.id=auth.uid() and s.active
  union all
  select jsonb_build_object('id', auth.uid(), 'adminOnly', true, 'canAccessEmployees', public.prf_can_access_employees())
  where public.prf_is_super_admin()
    and not exists (select 1 from public.staff where id = auth.uid() and active);
$$;

create or replace function public.prf_agency_context()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',id,'name',name,'role',role,'agency',true,
    'canAccessEmployees',public.prf_can_access_employees())
  from public.prf_agency_users where id=auth.uid() and active
    and not exists(select 1 from public.staff where id=auth.uid());
$$;

commit;
