begin;

-- This table is service-only; neither request access nor mutation policies change.
create table public.prf_push_devices (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references auth.sessions(id) on delete cascade,
  p256dh text not null,
  auth_key text not null,
  last_event integer not null default 0,
  lease uuid,
  next_check timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
alter table public.prf_push_devices enable row level security;
revoke all on public.prf_push_devices from public, anon, authenticated;
grant select, insert, update, delete on public.prf_push_devices to service_role;
create index prf_push_devices_due on public.prf_push_devices(next_check);
create index prf_push_devices_owner on public.prf_push_devices(user_id);

create function public.prf_push_session_valid(owner_id uuid, session_key uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    join public.staff st on st.id=u.id and st.active
    where s.id=session_key and u.id=owner_id
      and (s.not_after is null or s.not_after > now())
      and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until <= now())
      and u.raw_app_meta_data->'prf_super_admin' is distinct from 'true'::jsonb
  )
$$;

-- The server receives verified user/session IDs; browser roles cannot call this.
create function public.prf_push_register(owner_id uuid, session_key uuid, device_endpoint text, device_p256dh text, device_auth text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.prf_push_session_valid(owner_id,session_key) then
    raise insufficient_privilege using message='Push is unavailable for this account.';
  end if;
  -- Serialise the per-user limit, including simultaneous enables.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 0));
  delete from public.prf_push_devices where user_id=owner_id and expires_at <= now();
  if exists(select 1 from public.prf_push_devices d where d.endpoint=device_endpoint and (d.user_id<>owner_id or d.session_id<>session_key)) then
    raise exception 'Remove the previous subscription before enabling this device.';
  end if;
  if (select count(*) from public.prf_push_devices where user_id=owner_id) >= 5
    and not exists(select 1 from public.prf_push_devices where endpoint=device_endpoint) then
    raise exception 'Maximum five devices. Disable an existing device first.';
  end if;
  insert into public.prf_push_devices(endpoint,user_id,session_id,p256dh,auth_key,last_event)
  values(device_endpoint,owner_id,session_key,device_p256dh,device_auth,
    coalesce((select max(id) from public.request_events),0))
  on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key,
    expires_at=now()+interval '30 days'
  where prf_push_devices.user_id=owner_id and prf_push_devices.session_id=session_key;
  if not found then raise exception 'Remove the previous subscription before enabling this device.'; end if;
end
$$;

-- Only current own requests or assigned/unread pending requests inside the
-- existing branch and department scope qualify. No request contents leave SQL.
create function public.prf_push_claim()
returns table(endpoint text,p256dh text,auth_key text,lease uuid,event_id integer,should_send boolean)
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.prf_push_devices d where d.expires_at <= now()
    or not public.prf_push_session_valid(d.user_id,d.session_id);
  return query
    with due as (
      select d.endpoint from public.prf_push_devices d where d.next_check <= now()
      order by d.next_check,d.endpoint limit 50 for update skip locked
    ), leased as (
      update public.prf_push_devices d set lease=pg_catalog.gen_random_uuid(),next_check=now()+interval '3 minutes'
      from due where d.endpoint=due.endpoint returning d.*
    )
    select d.endpoint,d.p256dh,d.auth_key,d.lease,eligible.event_id,eligible.event_id>d.last_event
    from leased d cross join lateral (
      select coalesce(max(e.id),d.last_event) event_id
      from public.request_events e join public.requests r on r.id=e.request_id
      join public.staff s on s.id=d.user_id and s.active
      where e.id>d.last_event and (r.requester_id=d.user_id or (
        public.prf_has_branch(d.user_id,r.branch_id)
        and (r.department_id is null or public.prf_has_department(d.user_id,r.branch_id,r.department_id))
        and ((s.account_role='employee' and d.user_id=any(r.notified_officer_ids)
              and (not d.user_id=any(r.read_officer_ids)
                or (r.status='officer' and d.user_id=any(r.officer_ids))))
          or (s.account_role='supervisor' and r.status='supervisor' and d.user_id=any(r.supervisor_ids))
          or (s.account_role='hrd' and r.status='hrd' and d.user_id=any(r.hrd_ids)))
      ))
    ) eligible;
end
$$;
revoke execute on function public.prf_push_session_valid(uuid,uuid), public.prf_push_register(uuid,uuid,text,text,text),
  public.prf_push_claim() from public, anon, authenticated;
grant execute on function public.prf_push_session_valid(uuid,uuid), public.prf_push_register(uuid,uuid,text,text,text),
  public.prf_push_claim() to service_role;
commit;
