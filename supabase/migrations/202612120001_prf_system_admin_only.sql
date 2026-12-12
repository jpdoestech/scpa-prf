begin;

-- Leave the staff row and its foreign keys in place for past PRFs and audit history.
update public.staff s
set active = false
from auth.users u
where u.id = s.id and u.raw_app_meta_data->'prf_super_admin' = 'true'::jsonb and s.active;

alter policy prf_read_own_drafts on public.prf_request_drafts using (
  owner_id = (select auth.uid()) and expires_at > now()
  and exists (select 1 from public.staff s where s.id = owner_id and s.active)
);
alter policy prf_delete_own_drafts on public.prf_request_drafts using (
  owner_id = (select auth.uid()) and expires_at > now()
  and exists (select 1 from public.staff s where s.id = owner_id and s.active)
);

create function public.prf_guard_system_admin_staff()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.active and exists (
    select 1 from auth.users u where u.id = new.id and u.raw_app_meta_data->'prf_super_admin' = 'true'::jsonb
  ) then
    raise insufficient_privilege using message = 'Super Admin accounts cannot have an active PRF staff role.';
  end if;
  return new;
end;
$$;
revoke execute on function public.prf_guard_system_admin_staff() from public, anon, authenticated;
create trigger prf_guard_system_admin_staff before insert or update of active on public.staff
for each row execute function public.prf_guard_system_admin_staff();

create function public.prf_deactivate_staff_on_admin_promotion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.staff set active = false where id = new.id and active;
  return new;
end;
$$;
revoke execute on function public.prf_deactivate_staff_on_admin_promotion() from public, anon, authenticated;
create trigger prf_deactivate_staff_on_admin_promotion after update of raw_app_meta_data on auth.users
for each row when (
  new.raw_app_meta_data->'prf_super_admin' = 'true'::jsonb
  and old.raw_app_meta_data->'prf_super_admin' is distinct from 'true'::jsonb
) execute function public.prf_deactivate_staff_on_admin_promotion();

commit;
