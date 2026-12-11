begin;

create function public.prf_agency_can_read_request(branch_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.prf_agency_users a
    where a.id = auth.uid() and a.active and a.role in ('agency_admin', 'agency_staff')
      and branch_key = any(a.branches)
  );
$$;

revoke execute on function public.prf_agency_can_read_request(text) from public, anon;
grant execute on function public.prf_agency_can_read_request(text) to authenticated;

-- Timeline access follows the existing request_event_participants policy.
create policy prf_agency_read_requests on public.requests for select to authenticated
  using (public.prf_agency_can_read_request(branch_id));

create or replace function public.prf_agency_context()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'name', name, 'role', role, 'agency', true,
    'branchIds', branches, 'canAccessEmployees', public.prf_can_access_employees())
  from public.prf_agency_users where id = auth.uid() and active
    and not exists (select 1 from public.staff where id = auth.uid());
$$;

commit;
