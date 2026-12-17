begin;

alter table public.prf_approver_request_settings
  add column date_needed_text_enabled boolean not null default false;

create function public.prf_get_date_needed_settings()
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prf_is_super_admin() then
    raise insufficient_privilege using message = 'Only System Admin can manage the Date needed format.';
  end if;
  return (select date_needed_text_enabled from public.prf_approver_request_settings where singleton);
end;
$$;

create function public.prf_save_date_needed_settings(allow_text boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.prf_is_super_admin() then
    raise insufficient_privilege using message = 'Only System Admin can manage the Date needed format.';
  end if;
  update public.prf_approver_request_settings set date_needed_text_enabled = allow_text where singleton;
end;
$$;

revoke execute on function public.prf_get_date_needed_settings(), public.prf_save_date_needed_settings(boolean)
  from public, anon;
grant execute on function public.prf_get_date_needed_settings(), public.prf_save_date_needed_settings(boolean)
  to authenticated;

-- Existing free-text requests and drafts retain their format after an admin switches it off.
create function public.prf_guard_date_needed_text()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not (new.form ? 'needed_text') then return new; end if;
  if tg_op = 'UPDATE' then
    if old.form ? 'needed_text' then return new; end if;
  end if;
  if exists (select 1 from public.prf_approver_request_settings where singleton and date_needed_text_enabled) then
    return new;
  end if;
  if tg_table_name = 'requests' and tg_op = 'INSERT' then
    if exists (
      select 1 from public.prf_request_drafts
      where id = new.id and owner_id = auth.uid() and expires_at > now() and form ? 'needed_text'
    ) then return new; end if;
  end if;
  raise exception 'Free-text dates are off. Reopen the request to use the current Date needed format.';
end;
$$;

revoke execute on function public.prf_guard_date_needed_text() from public, anon, authenticated, service_role;
create trigger prf_guard_date_needed_text before insert or update of form on public.requests
for each row execute function public.prf_guard_date_needed_text();
create trigger prf_guard_date_needed_text before insert or update of form on public.prf_request_drafts
for each row execute function public.prf_guard_date_needed_text();

create or replace function public.prf_validate_form(input jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  limits jsonb := '{"position":100,"needed":10,"needed_to":10,"needed_text":120,"area":100,"headcount":4,"service":20,"service_other":650,"assignment":20,"assignment_description":650,"assignment_remarks":650,"requisition":20,"reason":500,"schedule":120,"salary":36,"allowance":40,"qualifications":650}';
  field text;
  value text;
  normalized jsonb := '{}'::jsonb;
  start_on date;
begin
  if jsonb_typeof(input) is distinct from 'object' then
    raise exception 'Enter the request details.';
  end if;
  for field in select jsonb_object_keys(limits) loop
    if coalesce(jsonb_typeof(input->field), 'string') not in ('string', 'null') then
      raise exception 'Invalid value for %.', field;
    end if;
    value := btrim(coalesce(input->>field, ''));
    if field in ('service_other', 'assignment_description', 'assignment_remarks') then
      value := btrim(value, E' \t\r\n');
    end if;
    if char_length(value) > (limits->>field)::integer then
      raise exception 'The % field is too long.', field;
    end if;
    normalized := normalized || jsonb_build_object(field, value);
  end loop;
  if normalized->>'position' = '' or normalized->>'area' = '' or normalized->>'schedule' = '' then
    raise exception 'Enter the position, assigned area, and work schedule.';
  end if;
  if input ? 'needed_text' then
    if normalized->>'needed_text' !~ '[^[:space:]]' or normalized->>'needed_text' ~ '[[:cntrl:]]' then
      raise exception 'Enter the dates needed as a single line.';
    end if;
    if normalized->>'needed' <> '' or normalized->>'needed_to' <> '' then
      raise exception 'Use one format for Date needed.';
    end if;
    normalized := normalized - 'needed' - 'needed_to';
  else
    normalized := normalized - 'needed_text';
    if normalized->>'needed' !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Enter a valid date needed.';
    end if;
    start_on := (normalized->>'needed')::date;
    if not (input ? 'needed_to') then
      normalized := jsonb_set(normalized, '{needed_to}', normalized->'needed');
    end if;
    if normalized->>'needed_to' <> '' then
      if normalized->>'needed_to' !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'Enter a valid end date for Date needed.';
      end if;
      if (normalized->>'needed_to')::date < start_on then
        raise exception 'The Date needed end must be on or after the start.';
      end if;
    end if;
  end if;
  if normalized->>'headcount' !~ '^[1-9][0-9]{0,3}$' then
    raise exception 'Enter a headcount from 1 to 9999.';
  end if;
  if normalized->>'service' not in ('continuous','year','six_months','three_months','other')
    or normalized->>'assignment' not in ('full_time','part_time','on_call')
    or normalized->>'requisition' not in ('new','replacement','additional','other') then
    raise exception 'Choose a service time frame, work assignment, and requisition type.';
  end if;
  if normalized->>'service' = 'other' and normalized->>'service_other' = '' then
    raise exception 'Describe the service time frame.';
  end if;
  if normalized->>'requisition' <> 'new' and normalized->>'reason' = '' then
    raise exception 'Enter the details for this requisition type.';
  end if;
  if normalized->>'service' <> 'other' then
    normalized := normalized || '{"service_other":""}'::jsonb;
  end if;
  if normalized->>'requisition' = 'new' then
    normalized := normalized || '{"reason":""}'::jsonb;
  end if;
  return normalized;
end
$$;

create or replace function public.prf_request_options()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prf_can_manage_request_options() then
    raise insufficient_privilege using message = 'An active PRF profile is required.';
  end if;
  return jsonb_build_object(
    'date_needed_text_enabled', (select date_needed_text_enabled from public.prf_approver_request_settings where singleton),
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

create or replace function public.prf_record_event(
  req public.requests, actor text, stage_name text, action_name text,
  old_status text, comment_text text, notify_id uuid, previous_fields jsonb
)
returns void language plpgsql set search_path = '' as $$
declare
  event_number integer;
  notify_email text;
  event_changes jsonb;
  original_fields jsonb := previous_fields;
  return_snapshot jsonb;
  delivery_snapshot jsonb;
begin
  if action_name = 'resubmitted' then
    select q.snapshot into return_snapshot
    from public.request_events e join public.delivery_queue q on q.event_id = e.id
    where e.request_id = req.id and e.action = 'returned'
    order by e.id desc limit 1;

    if return_snapshot ? 'returned_form' then
      original_fields := return_snapshot->'returned_form' || jsonb_build_object(
        'requester_name', return_snapshot->>'requester', 'branch_name', return_snapshot->>'branch');
    end if;
  end if;

  if original_fields is not null then
    select coalesce(jsonb_object_agg(key, jsonb_build_object('from', original.value, 'to', edited.value)), '{}'::jsonb)
    into event_changes
    from jsonb_each_text(req.form || jsonb_build_object('requester_name', req.requester_name,
      'branch_name', req.branch_name)) edited
    full join jsonb_each_text(original_fields) original using (key)
    where coalesce(edited.value, '') <> coalesce(original.value, '');
  end if;

  insert into public.request_events
    (request_id, actor_name, stage, action, previous_status, status, note, changes)
  values (req.id, actor, stage_name, action_name, old_status, req.status, comment_text, event_changes)
  returning id into event_number;

  select u.email into notify_email from auth.users u
    join public.staff s on s.id = u.id and s.active where u.id = notify_id;
  delivery_snapshot := jsonb_build_object(
    'number', req.number, 'requester', req.requester_name, 'branch', req.branch_name,
    'position', req.form->>'position', 'headcount', req.form->>'headcount',
    'area', req.form->>'area', 'needed', coalesce(req.form->>'needed_text', req.form->>'needed'),
    'needed_to', req.form->>'needed_to',
    'requisition', req.form->>'requisition', 'assignment', req.form->>'assignment'
  );
  if action_name = 'returned' then
    delivery_snapshot := delivery_snapshot || jsonb_build_object('returned_form', req.form);
  end if;
  insert into public.delivery_queue (event_id, recipient, snapshot)
    values (event_number, notify_email, delivery_snapshot);
end
$$;

commit;
