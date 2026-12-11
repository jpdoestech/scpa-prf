begin;

alter table public.staff add column officer_code text,
  add column officer_auto_approve boolean not null default false,
  add column agency_supervisor boolean not null default false;

alter table public.requests add column officer_ids uuid[] not null default '{}';
update public.requests set officer_ids = array[officer_id] where officer_id is not null;
create index prf_request_officers_idx on public.requests using gin(officer_ids);
alter table public.staff add constraint prf_officer_code_format
  check (officer_code is null or officer_code ~ '^[A-Z0-9]{1,16}$');
create unique index prf_officer_code_unique on public.staff (officer_code) where officer_code is not null;

create function public.prf_next_officer_code(staff_id uuid, staff_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  base text;
  candidate text;
  suffix integer := 1;
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  select left(string_agg(left(word, 1), '' order by position), 16) into base
  from regexp_split_to_table(upper(staff_name), '[^A-Z0-9]+') with ordinality as words(word, position)
  where word <> '';
  base := coalesce(nullif(base, ''), 'OA');
  candidate := base;
  while exists (select 1 from public.staff s where s.officer_code = candidate and s.id <> staff_id) loop
    suffix := suffix + 1;
    candidate := left(base, 16 - length(suffix::text)) || suffix::text;
  end loop;
  return candidate;
end;
$$;

create function public.prf_fill_officer_code()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_role = 'employee' and new.officer_code is null then
    select s.officer_code into new.officer_code from public.staff s where s.id = new.id;
    new.officer_code := coalesce(new.officer_code, public.prf_next_officer_code(new.id, new.name));
  end if;
  return new;
end;
$$;
create trigger prf_fill_officer_code before insert or update of account_role on public.staff
for each row execute function public.prf_fill_officer_code();

do $$
declare
  officer record;
begin
  for officer in select id, name from public.staff where account_role = 'employee' order by lower(name), id loop
    update public.staff set officer_code = public.prf_next_officer_code(officer.id, officer.name) where id = officer.id;
  end loop;
end;
$$;

alter table public.staff add constraint prf_officer_code_required check (account_role <> 'employee' or officer_code is not null);

create or replace function public.prf_save_staff_profile(user_id uuid, profile jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  role_name text := profile ->> 'role';
  branch_name text := btrim(profile ->> 'branch');
  branch_key text;
  branch_enabled boolean;
  assignments text[];
  assigned_officers uuid[];
  require_officer boolean := coalesce((profile->>'require_officer_approval')::boolean, true);
  supervisor uuid := (profile ->> 'supervisor_id')::uuid;
  hrd uuid := (profile ->> 'hrd_id')::uuid;
  supervisors uuid[];
  hrd_approvers uuid[];
  existing public.staff;
  enabled boolean := coalesce((profile ->> 'active')::boolean, true);
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  if role_name is null or role_name not in ('employee', 'coordinator', 'supervisor', 'hrd', 'other')
    or (nullif(profile->>'branch_id', '') is null and (branch_name is null or branch_name = '')) then
    raise exception 'Enter a valid role and branch.';
  end if;
  if profile ?| array['supervisor_ids','hrd_ids'] then
    if jsonb_typeof(profile->'supervisor_ids') is distinct from 'array'
      or jsonb_typeof(profile->'hrd_ids') is distinct from 'array' then
      raise exception 'Choose an approver list for each stage.';
    end if;
    if jsonb_array_length(profile->'supervisor_ids') > 100 or jsonb_array_length(profile->'hrd_ids') > 100 then
      raise exception 'Choose up to 100 approvers per stage.';
    end if;
    supervisors := array(select distinct value::uuid from jsonb_array_elements_text(profile->'supervisor_ids') order by value::uuid);
    hrd_approvers := array(select distinct value::uuid from jsonb_array_elements_text(profile->'hrd_ids') order by value::uuid);
  else
    select * into existing from public.staff where id = user_id;
    if existing.id is not null and existing.supervisor_override is not distinct from supervisor
      and existing.hrd_override is not distinct from hrd then
      supervisors := public.prf_staff_approver_ids(existing.supervisor_overrides, supervisor);
      hrd_approvers := public.prf_staff_approver_ids(existing.hrd_overrides, hrd);
    else
      if (supervisor is null) <> (hrd is null) then
        raise exception 'Assign two distinct approvers who are different from the requester.';
      end if;
      supervisors := array_remove(array[supervisor], null);
      hrd_approvers := array_remove(array[hrd], null);
    end if;
  end if;
  if user_id = any(supervisors) or user_id = any(hrd_approvers) or supervisors && hrd_approvers
    or array_position(supervisors, null) is not null or array_position(hrd_approvers, null) is not null then
    raise exception 'Assign distinct approvers who are different from the requester.';
  end if;
  if enabled and (exists (
    select 1 from unnest(supervisors) as a(id) where not exists (
      select 1 from public.staff where id = a.id and active and account_role = 'supervisor'))
    or exists (
    select 1 from unnest(hrd_approvers) as a(id) where not exists (
      select 1 from public.staff where id = a.id and active and account_role = 'hrd'))
  ) then raise exception 'Choose active approvers for the correct stages.'; end if;
  if (not enabled or role_name <> 'supervisor') and (
    exists (select 1 from public.staff where (supervisor_override = user_id or supervisor_overrides @> array[user_id]) and active)
    or exists (select 1 from public.branches where supervisor_id = user_id)
    or exists (select 1 from public.requests where supervisor_ids @> array[user_id] and status in ('officer','supervisor','hrd','returned'))
  ) then
    raise exception 'This supervisor is still assigned to staff or open requests. Reassign those first.';
  end if;
  if (not enabled or role_name <> 'hrd') and (
    exists (select 1 from public.staff where (hrd_override = user_id or hrd_overrides @> array[user_id]) and active)
    or exists (select 1 from public.branches where hrd_id = user_id)
    or exists (select 1 from public.requests where hrd_ids @> array[user_id] and status in ('officer','supervisor','hrd','returned'))
  ) then
    raise exception 'This HRD approver is still assigned to staff or open requests. Reassign those first.';
  end if;

  select id, active into branch_key, branch_enabled from public.branches
    where case when nullif(profile->>'branch_id', '') is not null then id = profile->>'branch_id' else name = branch_name end;
  if not found then raise exception 'Choose an existing branch.'; end if;
  if profile ? 'branch_ids' then
    if jsonb_typeof(profile->'branch_ids') is distinct from 'array' then raise exception 'Choose branches.'; end if;
    assignments := array(select distinct value from jsonb_array_elements_text(profile->'branch_ids'));
    if not coalesce(branch_key = any(assignments), false) or exists (
      select 1 from unnest(assignments) as a(id) left join public.branches b on b.id = a.id
      where b.id is null or (not b.active and not public.prf_has_branch(user_id, b.id))
    ) then raise exception 'Choose active branches.'; end if;
  else
    if not branch_enabled and not public.prf_has_branch(user_id, branch_key) then raise exception 'Choose an active branch.'; end if;
    assignments := array(select branch_id from public.staff_extra_branches where staff_id = user_id union select branch_key);
  end if;
  if exists (
    select 1 from public.requests r where r.status in ('officer','supervisor','hrd','returned')
      and (r.supervisor_ids @> array[user_id] or r.hrd_ids @> array[user_id])
      and public.prf_has_branch(user_id, r.branch_id) and not r.branch_id = any(assignments)
  ) then raise exception 'This branch has open requests assigned to this approver.'; end if;

  if role_name = 'coordinator' then
    if jsonb_typeof(profile->'officer_ids') is distinct from 'array'
      or jsonb_array_length(profile->'officer_ids') > 100 then
      raise exception 'Choose at most 100 Officer/Agent accounts.';
    end if;
    assigned_officers := array(select distinct value::uuid from jsonb_array_elements_text(profile->'officer_ids'));
    if exists (
      select 1 from unnest(assigned_officers) a(id)
      where not exists (select 1 from public.staff s where s.id = a.id and s.id <> user_id
        and s.active and s.account_role = 'employee'
        and exists (select 1 from public.staff_branch_memberships m join public.branches b on b.id = m.branch_id
          where m.staff_id = s.id and m.branch_id = any(assignments) and b.active))
    ) then raise exception 'Choose active Officer/Agent accounts with at least one shared branch.'; end if;
  elsif exists (select 1 from public.requests where requester_id = user_id and officer_id is not null
    and status in ('officer','supervisor','hrd','returned')) then
    raise exception 'This agency requester has open requests submitted on behalf of an Officer/Agent.';
  end if;
  if (not enabled or role_name <> 'employee') and (
    exists (select 1 from public.prf_coordinator_officers where officer_id = user_id)
    or exists (select 1 from public.requests where (officer_id = user_id or officer_ids @> array[user_id]) and status in ('officer','supervisor','hrd','returned'))
  ) then raise exception 'This Officer/Agent is assigned to an agency requester or an open request.'; end if;
  if exists (select 1 from public.requests where (officer_id = user_id or officer_ids @> array[user_id])
    and status in ('officer','supervisor','hrd','returned') and not branch_id = any(assignments))
  then raise exception 'Keep branches with open requests assigned to this Officer/Agent.'; end if;

  insert into public.staff (id, name, branch_id, active, supervisor_override, hrd_override, account_role, can_override_approval, supervisor_overrides, hrd_overrides, require_officer_approval)
  values (user_id, btrim(profile ->> 'name'), branch_key, enabled, supervisors[1], hrd_approvers[1], role_name,
    role_name in ('supervisor','hrd') and coalesce(profile->'can_override_approval' = 'true'::jsonb, false), supervisors, hrd_approvers, require_officer)
  on conflict (id) do update set
    name = excluded.name, branch_id = excluded.branch_id, active = excluded.active,
    supervisor_override = excluded.supervisor_override, hrd_override = excluded.hrd_override,
    account_role = excluded.account_role, require_officer_approval = excluded.require_officer_approval,
    supervisor_overrides = excluded.supervisor_overrides, hrd_overrides = excluded.hrd_overrides,
    can_override_approval = case
      when excluded.account_role not in ('supervisor','hrd') then false
      when profile ? 'can_override_approval' or public.staff.account_role is distinct from excluded.account_role
        then excluded.can_override_approval
      else public.staff.can_override_approval
    end;
  delete from public.staff_extra_branches where staff_id = user_id;
  insert into public.staff_extra_branches (staff_id, branch_id)
    select user_id, id from unnest(assignments) as b(id) where id <> branch_key;

  delete from public.prf_coordinator_officers where coordinator_id = user_id;
  if role_name = 'coordinator' then
    insert into public.prf_coordinator_officers(coordinator_id, officer_id)
    select user_id, id from unnest(assigned_officers) a(id);
  end if;
end;
$$;
revoke execute on function public.prf_save_staff_profile(uuid, jsonb) from public, anon, authenticated, service_role;

create or replace function public.prf_save_staff(user_id uuid, profile jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  code text := nullif(upper(btrim(profile->>'officer_code')), '');
begin
  if code is not null and code !~ '^[A-Z0-9]{1,16}$' then
    raise exception 'Use 1 to 16 letters or digits for the Officer/Agent code.';
  end if;
  perform public.prf_save_staff_profile(user_id, case when profile->>'role' = 'agency_supervisor'
    then jsonb_set(profile, '{role}', '"coordinator"') else profile end);
  update public.staff set agency_supervisor = profile->>'role' = 'agency_supervisor',
    officer_auto_approve = profile->>'role' = 'employee'
      and coalesce((profile->>'officer_auto_approve')::boolean, officer_auto_approve)
  where id = user_id;
  if code is not null and profile->>'role' = 'employee' then
    begin
      update public.staff set officer_code = code where id = user_id;
    exception when unique_violation then
      raise exception 'That Officer/Agent code is already in use.';
    end;
  end if;
end;
$$;
revoke execute on function public.prf_next_officer_code(uuid, text), public.prf_fill_officer_code(), public.prf_save_staff(uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.prf_save_staff(uuid, jsonb) to service_role;

commit;
