begin;

create table public.prf_approver_request_settings (
  singleton boolean primary key default true check (singleton),
  supervisor_can_request boolean not null default false,
  hrd_can_request boolean not null default false
);
alter table public.prf_approver_request_settings enable row level security;
revoke all on public.prf_approver_request_settings from public, anon, authenticated;
insert into public.prf_approver_request_settings default values;

create function public.prf_get_approver_request_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prf_is_super_admin() then
    raise insufficient_privilege using message = 'Only Super Admin can manage request permissions.';
  end if;
  return (select jsonb_build_object('supervisor_can_request', supervisor_can_request, 'hrd_can_request', hrd_can_request)
    from public.prf_approver_request_settings where singleton);
end;
$$;

create function public.prf_save_approver_request_settings(allow_supervisor boolean, allow_hrd boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.prf_is_super_admin() then
    raise insufficient_privilege using message = 'Only Super Admin can manage request permissions.';
  end if;
  update public.prf_approver_request_settings
  set supervisor_can_request = allow_supervisor, hrd_can_request = allow_hrd
  where singleton;
end;
$$;
revoke execute on function public.prf_get_approver_request_settings(),
  public.prf_save_approver_request_settings(boolean, boolean) from public, anon;
grant execute on function public.prf_get_approver_request_settings(),
  public.prf_save_approver_request_settings(boolean, boolean) to authenticated;

create function public.prf_role_can_create_request(role_name text)
returns boolean language sql stable set search_path = '' as $$
  select case
    when role_name is null then false
    when role_name = 'supervisor' then coalesce((select supervisor_can_request from public.prf_approver_request_settings where singleton), false)
    when role_name = 'hrd' then coalesce((select hrd_can_request from public.prf_approver_request_settings where singleton), false)
    else true
  end;
$$;
revoke execute on function public.prf_role_can_create_request(text) from public, anon, authenticated, service_role;

alter function public.prf_submit(uuid, jsonb, integer) rename to prf_submit_internal;
revoke execute on function public.prf_submit_internal(uuid, jsonb, integer) from public, anon, authenticated, service_role;

create function public.prf_submit(request_id uuid, input jsonb, expected_version integer default null)
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  role_name text;
begin
  select account_role into role_name from public.staff where id = auth.uid() and active;
  if expected_version is null and role_name in ('supervisor', 'hrd')
    and not public.prf_role_can_create_request(role_name)
    and not exists (select 1 from public.requests where id = request_id and requester_id = auth.uid()) then
    raise insufficient_privilege using message = 'New requests are disabled for your approver role.';
  end if;
  return public.prf_submit_internal(request_id, input, expected_version);
end;
$$;
revoke execute on function public.prf_submit(uuid, jsonb, integer) from public, anon;
grant execute on function public.prf_submit(uuid, jsonb, integer) to authenticated;

create function public.prf_guard_approver_draft()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.prf_role_can_create_request((select account_role from public.staff where id = new.owner_id and active)) then
    raise insufficient_privilege using message = 'New requests are disabled for your approver role.';
  end if;
  return new;
end;
$$;
revoke execute on function public.prf_guard_approver_draft() from public, anon, authenticated, service_role;
create trigger prf_guard_approver_draft before insert or update of form on public.prf_request_drafts
for each row execute function public.prf_guard_approver_draft();

create or replace function public.prf_context()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',s.id,'name',s.name,'branch',b.name,'role',s.account_role,'canOverrideApproval',s.can_override_approval,
    'canManageOptions',s.account_role in ('supervisor','hrd'),'canManageScpaUsers',s.can_manage_scpa_users,
    'canAccessEmployees',public.prf_can_access_employees(),
    'canCreateRequest',public.prf_role_can_create_request(s.account_role),
    'approver',s.account_role in ('supervisor','hrd') or (s.account_role='employee' and (
        exists(select 1 from public.prf_coordinator_officers c where c.officer_id=s.id)
        or exists(select 1 from public.requests r where r.officer_id=s.id))))
  from public.staff s join public.branches b on b.id=s.branch_id
  where s.id=auth.uid() and s.active
  union all
  select jsonb_build_object('id', auth.uid(), 'adminOnly', true, 'canAccessEmployees', public.prf_can_access_employees(),
    'canCreateRequest', false)
  where public.prf_is_super_admin()
    and not exists (select 1 from public.staff where id = auth.uid() and active);
$$;

commit;
