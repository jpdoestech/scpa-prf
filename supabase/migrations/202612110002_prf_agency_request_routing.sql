begin;

alter table public.requests
  add column notified_officer_ids uuid[] not null default '{}',
  add column read_officer_ids uuid[] not null default '{}';
update public.requests set officer_ids = array[officer_id],
  notified_officer_ids = array[officer_id], read_officer_ids = array[officer_id]
where officer_id is not null and cardinality(officer_ids) <= 1;
alter table public.requests add constraint prf_request_officer_ids_consistent
  check (officer_id is not distinct from officer_ids[1] and array_position(officer_ids, null) is null);
create index prf_request_notified_officers_idx on public.requests using gin(notified_officer_ids);

alter policy request_participants on public.requests using (
  exists (select 1 from public.staff where id = (select auth.uid()) and active)
  and ((select auth.uid()) = requester_id or (
    public.prf_own_branch_access(branch_id) and exists (
      select 1 from public.staff s where s.id = (select auth.uid()) and (
        s.account_role in ('supervisor', 'hrd') or
        (s.account_role = 'employee' and notified_officer_ids @> array[s.id])
      )
    )
  ))
);

create function public.prf_officer_label(ids uuid[])
returns text language sql stable security definer set search_path = '' as $$
  select case when cardinality(ids) = 1 then min(s.name)
    else regexp_replace(string_agg(s.officer_code, ', ' order by item.ordinal), ', ([^,]+)$', ' & \1')
    end
  from unnest(ids) with ordinality as item(id, ordinal)
  join public.staff s on s.id = item.id;
$$;
revoke execute on function public.prf_officer_label(uuid[]) from public, anon, authenticated;

create or replace function public.prf_sync_requester_name()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.requests r
  set requester_name = requester.name || coalesce(' (' || r.officer_name || ')', ''),
      version = r.version + 1, updated_at = now()
  from public.staff requester
  where requester.id = r.requester_id and r.requester_id = new.id and r.status <> 'approved'
    and r.requester_name is distinct from requester.name || coalesce(' (' || r.officer_name || ')', '');
  update public.requests r
  set requester_name = requester.name || ' (' || new.name || ')', officer_name = new.name,
      version = r.version + 1, updated_at = now()
  from public.staff requester
  where requester.id = r.requester_id and r.officer_id = new.id and cardinality(r.officer_ids) = 1
    and r.status <> 'approved' and r.officer_name is distinct from new.name;
  return new;
end
$$;

create or replace function public.prf_submit_internal(request_id uuid, input jsonb, expected_version integer default null)
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  me public.staff;
  officer public.staff;
  routing_staff public.staff;
  selected_officers uuid[] := '{}';
  notified_officers uuid[] := '{}';
  officer_label text;
  auto_officer public.staff;
  mixed_routes boolean := false;
  requires_review boolean := false;
  skip_supervisor boolean := false;
  previously_skipped boolean := false;
  next_status text := 'supervisor';
  submitted_by text;
  office public.branches;
  supervisor public.staff;
  hrd public.staff;
  req public.requests;
  previous_status text;
  previous_fields jsonb;
  clean_form jsonb;
  serial text;
  approved_number text;
  supervisors uuid[];
  hrd_approvers uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  select * into me from public.staff where id = auth.uid() and active;
  if not found then raise exception 'Your PRF account is inactive or unavailable.'; end if;
  if request_id is null then raise exception 'Missing request ID.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(request_id::text, 0));
  select * into req from public.requests where id = request_id for update;
  if found then
    if req.requester_id <> me.id then raise exception 'Request unavailable.'; end if;
    if expected_version is null then return req; end if;
    if req.version is distinct from expected_version or not (
      req.status = 'returned' or
      ((req.status in ('officer', 'supervisor') or (req.status = 'hrd' and req.supervisor_review_skipped))
        and req.supervisor_at is null and req.hrd_at is null)
    ) then
      raise exception 'This request has changed. Refresh it before submitting.';
    end if;
    previous_status := req.status;
    previously_skipped := req.supervisor_review_skipped;
    previous_fields := req.form || jsonb_build_object('requester_name', req.requester_name, 'branch_name', req.branch_name);
  elsif expected_version is not null then raise exception 'Request unavailable.';
  end if;

  -- A cached form only sends its one date. Retain a saved end when that date is unchanged.
  if req.id is not null and not (input ? 'needed_to') and req.form ? 'needed_to'
    and input->>'needed' = req.form->>'needed' then
    input := jsonb_set(input, '{needed_to}', req.form->'needed_to');
  end if;
  -- Older forms can revise a request without sending the new assignment fields.
  if req.id is not null and jsonb_typeof(input) = 'object'
    and input->>'assignment' = req.form->>'assignment' then
    input := jsonb_build_object(
      'assignment_description', req.form->'assignment_description',
      'assignment_remarks', req.form->'assignment_remarks'
    ) || input;
  end if;
  clean_form := public.prf_validate_form(input);
  if input ? 'branch' then
    if jsonb_typeof(input->'branch') is distinct from 'string' then
      raise exception 'Choose an existing branch.';
    end if;
    select * into office from public.branches where name = input->>'branch' and active;

    if not exists (select 1 from public.prf_request_option_names
      where kind = 'position' and name_key = lower(clean_form->>'position') and active) then
      raise exception 'Choose an active position title.';
    end if;
    if not exists (select 1 from public.prf_request_option_names
      where kind = 'area' and name_key = lower(clean_form->>'area') and active) then
      raise exception 'Choose an active assigned area.';
    end if;
  else
    if me.account_role = 'coordinator' and req.id is null then raise exception 'Choose an assigned branch.'; end if;
    select * into office from public.branches where id = coalesce(req.branch_id, me.branch_id) and active;
  end if;
  if office.id is null or not public.prf_has_branch(me.id, office.id) then
    raise exception 'Choose an active branch assigned to you.';
  end if;
  submitted_by := me.name;
  routing_staff := me;
  if me.account_role = 'coordinator' then
    if req.id is not null then
      selected_officers := req.officer_ids;
      if office.id = req.branch_id then notified_officers := req.notified_officer_ids; end if;
    else
      if input ? 'officer_ids' then
        if jsonb_typeof(input->'officer_ids') is distinct from 'array' or jsonb_array_length(input->'officer_ids') > 100 then
          raise exception 'Choose valid Officer/Agent accounts.';
        end if;
        select coalesce(array_agg(id order by first_position), '{}') into selected_officers
        from (select value::uuid as id, min(position) as first_position
          from jsonb_array_elements_text(input->'officer_ids') with ordinality as selected(value, position)
          group by value::uuid) deduplicated;
      elsif nullif(input->>'officer_id', '') is not null then
        selected_officers := array[(input->>'officer_id')::uuid];
      end if;
    end if;
    if exists (select 1 from unnest(selected_officers) as selected(id) where not exists (
      select 1 from public.staff s where s.id = selected.id and s.active and s.account_role = 'employee'
        and public.prf_has_branch(s.id, office.id)
        and (req.id is not null or exists (select 1 from public.prf_coordinator_officers c
          where c.coordinator_id = me.id and c.officer_id = s.id))
    )) then raise exception 'Choose Officer/Agents assigned to you in this branch.'; end if;

    if req.id is null or office.id <> req.branch_id then
      select coalesce(array_agg(s.id), '{}') into notified_officers from public.staff s
      where s.active and s.account_role = 'employee' and public.prf_has_branch(s.id, office.id);
    end if;
    if cardinality(selected_officers) > 0 then
      select * into officer from public.staff where id = selected_officers[1];
      officer_label := public.prf_officer_label(selected_officers);
      submitted_by := me.name || ' (' || officer_label || ')';
      requires_review := coalesce(req.officer_approval_required, me.require_officer_approval);
      select s.* into auto_officer from unnest(selected_officers) with ordinality as selected(id, position)
      join public.staff s on s.id = selected.id where s.officer_auto_approve order by selected.position limit 1;
      if requires_review and auto_officer.id is null then next_status := 'officer'; end if;
      routing_staff := officer;
      mixed_routes := exists (select 1 from public.staff s where s.id = any(selected_officers)
        and (not (public.prf_staff_approver_ids(s.supervisor_overrides, s.supervisor_override)
               @> public.prf_staff_approver_ids(officer.supervisor_overrides, officer.supervisor_override)
               and public.prf_staff_approver_ids(s.supervisor_overrides, s.supervisor_override)
               <@ public.prf_staff_approver_ids(officer.supervisor_overrides, officer.supervisor_override))
          or not (public.prf_staff_approver_ids(s.hrd_overrides, s.hrd_override)
               @> public.prf_staff_approver_ids(officer.hrd_overrides, officer.hrd_override)
               and public.prf_staff_approver_ids(s.hrd_overrides, s.hrd_override)
               <@ public.prf_staff_approver_ids(officer.hrd_overrides, officer.hrd_override))));
    end if;
  elsif input ? 'officer_id' or input ? 'officer_ids' or req.officer_id is not null then
    raise exception 'Only agency requesters can submit on behalf of an Officer/Agent.';
  end if;

  if req.id is null and me.account_role = 'hrd' then
    serial := nextval('public.prf_number_seq')::text;
    approved_number := 'PRF-' || to_char(now() at time zone 'Asia/Manila', 'YYYY') || '-' ||
      lpad(serial, greatest(5, length(serial)), '0');

    insert into public.requests (id, number, requester_id, requester_name, branch_id, branch_name,
      status, form, hrd_at, hrd_submission_auto_approved)
    values (request_id, approved_number, me.id, me.name, office.id, office.name,
      'approved', clean_form, now(), true)
    returning * into req;

    perform public.prf_record_event(req, me.name, 'requester', 'submitted', null, '', null);
    perform public.prf_record_event(req, 'System', 'hrd', 'auto_approved', null, '', me.id);
    return req;
  end if;

  if me.account_role = 'coordinator' and (officer.id is null or mixed_routes) then
    supervisors := '{}';
    hrd_approvers := '{}';
  else
    supervisors := public.prf_eligible_approvers(office.id, 'supervisor', me.id,
      public.prf_staff_approver_ids(routing_staff.supervisor_overrides, routing_staff.supervisor_override));
    hrd_approvers := public.prf_eligible_approvers(office.id, 'hrd', me.id,
      public.prf_staff_approver_ids(routing_staff.hrd_overrides, routing_staff.hrd_override));

    if officer.id is not null and (
      (cardinality(supervisors) = 0 and cardinality(public.prf_staff_approver_ids(officer.supervisor_overrides, officer.supervisor_override)) > 0)
      or (cardinality(hrd_approvers) = 0 and cardinality(public.prf_staff_approver_ids(officer.hrd_overrides, officer.hrd_override)) > 0)
    ) then raise exception 'The selected Officer/Agent needs eligible Supervisor and HRD approvers for this branch.'; end if;

    if me.account_role <> 'coordinator' and officer.id is null and req.branch_id = office.id then
      if cardinality(supervisors) = 0 then
        supervisors := public.prf_eligible_approvers(office.id, 'supervisor', me.id, req.supervisor_ids);
      end if;
      if cardinality(hrd_approvers) = 0 then
        hrd_approvers := public.prf_eligible_approvers(office.id, 'hrd', me.id, req.hrd_ids);
      end if;
    end if;
  end if;
  if cardinality(supervisors) = 0 then
    supervisor := public.prf_branch_approver(office.id, 'supervisor', me.id, null, office.supervisor_id);
    supervisors := array_remove(array[supervisor.id], null);
  else
    select * into supervisor from public.staff where id = supervisors[1];
  end if;
  if me.account_role = 'supervisor' and supervisor.id is null then
    -- A missing branch default is not the same as having no eligible supervisors.
    select array_agg(s.id order by lower(s.name), s.id) into supervisors
    from public.staff s
    where s.account_role = 'supervisor' and s.active and s.id <> me.id
      and public.prf_has_branch(s.id, office.id);
    supervisors := coalesce(supervisors, '{}'::uuid[]);
    if cardinality(supervisors) > 0 then
      select * into supervisor from public.staff where id = supervisors[1];
    else
      skip_supervisor := true;
      next_status := 'hrd';
    end if;
  end if;
  if cardinality(hrd_approvers) = 0 then
    hrd := public.prf_branch_approver(office.id, 'hrd', me.id, null, office.hrd_id);
    hrd_approvers := array_remove(array[hrd.id], null);
  else
    select * into hrd from public.staff where id = hrd_approvers[1];
  end if;
  if skip_supervisor and hrd.id is null then
    select array_agg(s.id order by lower(s.name), s.id) into hrd_approvers
    from public.staff s
    where s.account_role = 'hrd' and s.active and s.id <> me.id
      and public.prf_has_branch(s.id, office.id);
    hrd_approvers := coalesce(hrd_approvers, '{}'::uuid[]);
    if cardinality(hrd_approvers) = 0 then
      raise exception 'This branch needs an active HRD approver. Contact the PRF administrator.';
    end if;
    select * into hrd from public.staff where id = hrd_approvers[1];
  end if;
  if (supervisor.id is null and not skip_supervisor) or hrd.id is null then
    raise exception 'This branch needs an assigned supervisor and HRD approver. Contact the PRF administrator.';
  end if;
  if req.id is not null then
    update public.requests set form = clean_form, branch_id = office.id, branch_name = office.name, status = next_status,
      requester_name = submitted_by, officer_name = officer_label, notified_officer_ids = notified_officers,
      read_officer_ids = case when branch_id = office.id then read_officer_ids else '{}'::uuid[] end,
      supervisor_review_skipped = skip_supervisor,
      officer_at = case when officer.id is not null and next_status <> 'officer' then now() end,
      supervisor_id = supervisor.id, hrd_id = hrd.id, supervisor_name = supervisor.name, hrd_name = hrd.name,
      supervisor_ids = supervisors, hrd_ids = hrd_approvers, supervisor_at = null, hrd_at = null, version = version + 1, updated_at = now()
      where id = request_id returning * into req;
    perform public.prf_record_event(req, me.name, 'requester',
      case when previous_status = 'returned' then 'resubmitted' else 'edited' end, previous_status, '',
      case when next_status = 'officer' then officer.id when skip_supervisor then req.hrd_id else req.supervisor_id end, previous_fields);
  else
    insert into public.requests (id, requester_id, requester_name, branch_id, branch_name,
      supervisor_id, hrd_id, supervisor_name, hrd_name, supervisor_ids, hrd_ids, status, form,
      officer_id, officer_name, officer_approval_required, officer_at, supervisor_review_skipped, officer_ids, notified_officer_ids)
    values (request_id, me.id, submitted_by, office.id, office.name,
      supervisor.id, hrd.id, supervisor.name, hrd.name, supervisors, hrd_approvers, next_status, clean_form,
      officer.id, officer_label, requires_review, case when officer.id is not null and next_status <> 'officer' then now() end, skip_supervisor, selected_officers, notified_officers)
    returning * into req;
    perform public.prf_record_event(req, me.name, 'requester', 'submitted', null, '',
      case when next_status = 'officer' then officer.id when skip_supervisor then req.hrd_id else req.supervisor_id end);
  end if;
  if skip_supervisor and (not previously_skipped or previous_status = 'returned') then
    perform public.prf_record_event(req, 'System', 'supervisor', 'supervisor_review_skipped', null,
      'No other active Supervisor could review this request in its branch.', null);
  end if;
  if officer.id is not null and next_status <> 'officer' then
    perform public.prf_record_event(req, 'System', 'officer', 'auto_approved', null,
      case when requires_review then auto_officer.name || ' enabled automatic Officer/Agent approval.' else '' end, null);
  end if;
  return req;
end
$$;

create or replace function public.prf_decide(request_id uuid, expected_version integer, decision text, remark text default '')
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  me public.staff;
  req public.requests;
  stage_name text;
  record_supervisor boolean;
  record_hrd boolean;
  previous_stage text;
  next_status text;
  action_name text;
  serial text;
  approved_number text;
  comment_text text := btrim(coalesce(remark, ''));
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  select * into me from public.staff where id = auth.uid() and active;
  if not found then raise exception 'Your PRF account is inactive or unavailable.'; end if;
  select * into req from public.requests where id = request_id for update;
  if not found or not (me.id = any(req.supervisor_ids) or me.id = any(req.hrd_ids) or me.id = any(req.officer_ids)) then raise exception 'Request unavailable.'; end if;
  if req.version is distinct from expected_version then raise exception 'This request changed. Refresh it before deciding.'; end if;
  if not public.prf_has_branch(me.id, req.branch_id) then raise insufficient_privilege using message = 'This request is outside your branch access.'; end if;
  if decision is null or decision not in ('approve','return','disapprove','override') then raise exception 'Select a decision.'; end if;

  previous_stage := req.status;
  if decision = 'override' then
    if not me.can_override_approval or not (
      (me.id = any(req.supervisor_ids) and me.account_role = 'supervisor' and previous_stage in ('supervisor','hrd'))
      or (me.id = any(req.hrd_ids) and me.account_role = 'hrd' and previous_stage = 'supervisor')
    ) then raise insufficient_privilege using message = 'Approval override is unavailable for this request.'; end if;
    if me.id = req.requester_id then
      raise insufficient_privilege using message = 'You cannot override approval on your own request.';
    end if;
    stage_name := me.account_role;
    next_status := 'approved';
    action_name := 'approval_override';
  else
    if not ((previous_stage = 'officer' and me.id = any(req.officer_ids) and me.account_role = 'employee')
      or (previous_stage = 'supervisor' and me.id = any(req.supervisor_ids) and me.account_role is not distinct from 'supervisor')
      or (previous_stage = 'hrd' and me.id = any(req.hrd_ids) and me.account_role is not distinct from 'hrd')) then
      raise exception 'This request is not awaiting your decision.';
    end if;
    stage_name := previous_stage;
    next_status := case decision when 'return' then 'returned' when 'disapprove' then 'disapproved'
      when 'approve' then case stage_name when 'officer' then 'supervisor' when 'supervisor' then 'hrd' else 'approved' end end;
    action_name := case decision when 'approve' then 'approved' when 'return' then 'returned' else 'disapproved' end;
  end if;
  if length(comment_text) > 800 or (decision <> 'approve' and comment_text !~ '[^[:space:]]') then
    raise exception 'Enter a reason of 1 to 800 characters for a return, disapproval, or approval override.';
  end if;
  if next_status = 'supervisor' and cardinality(public.prf_eligible_approvers(req.branch_id, 'supervisor', req.requester_id, req.supervisor_ids)) = 0 then
    raise exception 'No assigned Supervisor is active in this branch. Contact the PRF administrator.';
  end if;
  if next_status = 'hrd' and cardinality(public.prf_eligible_approvers(req.branch_id, 'hrd', req.requester_id, req.hrd_ids)) = 0 then
    raise exception 'The assigned HRD approver is inactive. Contact HRD.';
  end if;
  if next_status = 'approved' then
    if decision <> 'override' and req.supervisor_at is null and not req.supervisor_review_skipped then
      raise exception 'Supervisor approval is required before final approval.';
    end if;
    if req.number is null then
      serial := nextval('public.prf_number_seq')::text;
      approved_number := 'PRF-' || to_char(now() at time zone 'Asia/Manila', 'YYYY') || '-' ||
        lpad(serial, greatest(5, length(serial)), '0');
    end if;
  end if;
  record_supervisor := stage_name = 'supervisor' and decision in ('approve','override') and req.supervisor_at is null;
  record_hrd := stage_name = 'hrd' and decision in ('approve','override');
  update public.requests set number = coalesce(approved_number, number), status = next_status, updated_at = now(), version = version + 1,
    officer_at = case when stage_name = 'officer' and decision = 'approve' then now() else officer_at end,
    supervisor_id = case when record_supervisor then me.id else supervisor_id end,
    supervisor_name = case when record_supervisor then me.name else supervisor_name end,
    supervisor_at = case when record_supervisor then now() else supervisor_at end,
    hrd_id = case when record_hrd then me.id else hrd_id end,
    hrd_name = case when record_hrd then me.name else hrd_name end,
    hrd_at = case when record_hrd then now() else hrd_at end
    where id = request_id returning * into req;
  perform public.prf_record_event(req, me.name, stage_name, action_name, previous_stage, comment_text,
    case next_status when 'supervisor' then req.supervisor_id when 'hrd' then req.hrd_id else req.requester_id end);
  return req;
end
$$;

create or replace function public.prf_context()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',s.id,'name',s.name,'branch',b.name,'role',case when s.agency_supervisor then 'agency_supervisor' else s.account_role end,
    'branchIds',array(select m.branch_id from public.staff_branch_memberships m where m.staff_id = s.id),
    'officerAutoApprove',s.officer_auto_approve,'canOverrideApproval',s.can_override_approval,
    'canManageOptions',s.account_role in ('supervisor','hrd'),'canManageScpaUsers',s.can_manage_scpa_users,
    'canAccessEmployees',public.prf_can_access_employees(),
    'canCreateRequest',public.prf_role_can_create_request(s.account_role),
    'approver',s.account_role in ('supervisor','hrd') or s.account_role='employee')
  from public.staff s join public.branches b on b.id=s.branch_id
  where s.id=auth.uid() and s.active
  union all
  select jsonb_build_object('id', auth.uid(), 'adminOnly', true, 'canAccessEmployees', public.prf_can_access_employees(),
    'canCreateRequest', false)
  where public.prf_is_super_admin()
    and not exists (select 1 from public.staff where id = auth.uid() and active);
$$;

create or replace function public.prf_request_options()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prf_can_manage_request_options() then
    raise insufficient_privilege using message = 'An active PRF profile is required.';
  end if;
  return jsonb_build_object(
    'branch', (select coalesce(jsonb_agg(name order by lower(name), name), '[]') from public.branches where active and public.prf_has_branch(auth.uid(), id)),
    'officers', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'code', s.officer_code, 'branches', shared.names)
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

create or replace function public.prf_scpa_user_directory()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.staff where id=auth.uid() and active and can_manage_scpa_users) then
    raise insufficient_privilege using message='SCPA account management is unavailable.';
  end if;
  return (
    with allowed as (
      select b.id,b.name,b.active from public.branches b where public.prf_has_branch(auth.uid(),b.id)
    ), scoped as (
      select s.*,u.email,
        array(select a.id from public.staff_branch_memberships m join allowed a on a.id=m.branch_id
          where m.staff_id=s.id order by a.name,a.id) visible_branches,
        not exists(select 1 from public.staff_branch_memberships m
          where m.staff_id=s.id and not exists(select 1 from allowed a where a.id=m.branch_id)) manageable
      from public.staff s join auth.users u on u.id=s.id
      where coalesce(u.raw_app_meta_data->'prf_super_admin','false'::jsonb)<>'true'::jsonb
        and coalesce(u.raw_app_meta_data->'prf_agency_account','false'::jsonb)<>'true'::jsonb
    )
    select jsonb_build_object(
      'branches',(select coalesce(jsonb_agg(to_jsonb(a) order by a.name,a.id),'[]') from allowed a),
      'approvers',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'account_role',s.account_role) order by s.name,s.id),'[]')
        from public.staff s where s.active and s.account_role in ('supervisor','hrd') and exists(
          select 1 from public.staff_branch_memberships m join allowed a on a.id=m.branch_id where m.staff_id=s.id)),
      'accounts',(select coalesce(jsonb_agg(jsonb_build_object(
        'id',s.id,'name',s.name,'role',case when s.agency_supervisor then 'agency_supervisor' else s.account_role end,
        'officer_code',s.officer_code,'active',s.active,'manageable',s.manageable,
        'email',case when s.manageable then s.email end,
        'branch_id',case when s.branch_id=any(s.visible_branches) then s.branch_id end,'branch_ids',s.visible_branches,
        'supervisor_ids',case when s.manageable then public.prf_staff_approver_ids(s.supervisor_overrides,s.supervisor_override) end,
        'hrd_ids',case when s.manageable then public.prf_staff_approver_ids(s.hrd_overrides,s.hrd_override) end,
        'officer_ids',case when s.manageable then array(select c.officer_id from public.prf_coordinator_officers c where c.coordinator_id=s.id) end,
        'require_officer_approval',case when s.manageable then s.require_officer_approval end
      ) order by s.name,s.id),'[]') from scoped s
        where cardinality(s.visible_branches)>0 and (s.account_role='employee' or (s.account_role='coordinator' and s.manageable)))
    )
  );
end;
$$;

create or replace function public.prf_save_scpa_account(actor_id uuid,user_id uuid,profile jsonb,creating boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  top_admin boolean;
  existing public.staff;
  selected_branches text[];
  role_name text:=profile->>'role';
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff',0));
  select exists(select 1 from auth.users u where u.id=actor_id and u.email_confirmed_at is not null
    and u.raw_app_meta_data->'prf_super_admin'='true'::jsonb) into top_admin;
  if not top_admin then
    if not exists(select 1 from public.staff where id=actor_id and active and can_manage_scpa_users)
      or role_name is null or role_name not in ('employee','coordinator','agency_supervisor')
      or user_id=actor_id or profile ? 'can_manage_scpa_users'
      or profile->'can_override_approval'='true'::jsonb then
      raise insufficient_privilege using message='SCPA account management is outside your permission.';
    end if;
    if not exists(select 1 from auth.users u where u.id=user_id and u.email_confirmed_at is not null
      and coalesce(u.raw_app_meta_data->'prf_super_admin','false'::jsonb)<>'true'::jsonb
      and coalesce(u.raw_app_meta_data->'prf_agency_account','false'::jsonb)<>'true'::jsonb) then
      raise insufficient_privilege using message='Choose an eligible SCPA account.';
    end if;
    select * into existing from public.staff where id=user_id for update;
    if (creating and existing.id is not null)
      or (not creating and (existing.id is null or existing.account_role not in ('employee','coordinator')
        or not public.prf_has_branch(actor_id,existing.branch_id)
        or exists(select 1 from public.staff_branch_memberships m
          where m.staff_id=user_id and not public.prf_has_branch(actor_id,m.branch_id)))) then
      raise insufficient_privilege using message='This SCPA account is outside your management scope.';
    end if;
    selected_branches:=array(select distinct jsonb_array_elements_text(profile->'branch_ids'));
    if cardinality(selected_branches)=0 or not public.prf_has_branch(actor_id,profile->>'branch_id')
      or exists(select 1 from unnest(selected_branches) b where not public.prf_has_branch(actor_id,b)) then
      raise insufficient_privilege using message='Choose branches within your assigned scope.';
    end if;
  end if;
  perform public.prf_save_staff(user_id,profile);
  if top_admin and profile ? 'can_manage_scpa_users' then
    update public.staff set can_manage_scpa_users=account_role in ('supervisor','hrd')
      and profile->'can_manage_scpa_users'='true'::jsonb where id=user_id;
  end if;
end;
$$;

create function public.prf_set_officer_auto_approval(enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  update public.staff set officer_auto_approve = enabled
  where id = auth.uid() and active and account_role = 'employee';
  if not found then raise insufficient_privilege using message = 'An active Officer/Agent account is required.'; end if;
end;
$$;
revoke execute on function public.prf_set_officer_auto_approval(boolean) from public, anon;
grant execute on function public.prf_set_officer_auto_approval(boolean) to authenticated;

create function public.prf_mark_agency_request_read(request_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.requests r set read_officer_ids = array_append(r.read_officer_ids, auth.uid())
  where r.id = request_id and r.notified_officer_ids @> array[auth.uid()]
    and not r.read_officer_ids @> array[auth.uid()]
    and exists (select 1 from public.staff s where s.id = auth.uid() and s.active
      and s.account_role = 'employee' and public.prf_has_branch(s.id, r.branch_id));
$$;
revoke execute on function public.prf_mark_agency_request_read(uuid) from public, anon;
grant execute on function public.prf_mark_agency_request_read(uuid) to authenticated;

create or replace function public.prf_save_employee_branches(employee_id uuid, branch_ids text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  scope text[];
  assignments text[];
  primary_branch text;
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  scope := array(select public.prf_manager_branches());
  if cardinality(scope) = 0 or not exists (
    select 1 from public.staff s join auth.users u on u.id = s.id
    join public.staff_branch_memberships m on m.staff_id = s.id
    where s.id = employee_id and s.account_role = 'employee' and m.branch_id = any(scope)
      and u.raw_app_meta_data->'prf_super_admin' is distinct from 'true'::jsonb
  ) then raise insufficient_privilege using message = 'This Officer/Agent is outside your branch access.'; end if;
  if branch_ids is null or exists (select 1 from unnest(branch_ids) as b(id) where id is null or not id = any(scope)) then
    raise insufficient_privilege using message = 'Choose branches within your own access.';
  end if;

  assignments := array(
    select m.branch_id from public.staff_branch_memberships m where m.staff_id = employee_id and not m.branch_id = any(scope)
    union select unnest(branch_ids)
  );
  if cardinality(assignments) = 0 then raise exception 'Keep at least one branch assigned to the Officer/Agent.'; end if;
  if exists (select 1 from public.requests where officer_ids @> array[employee_id]
    and status in ('officer','supervisor','hrd','returned') and not branch_id = any(assignments))
  then raise exception 'Keep branches with open requests assigned to this Officer/Agent.'; end if;
  select s.branch_id into primary_branch from public.staff s where s.id = employee_id;
  if not primary_branch = any(assignments) then
    -- Prefer an active branch as the new request default.
    select id into primary_branch from public.branches where id = any(assignments) order by active desc, name, id limit 1;
    update public.staff set branch_id = primary_branch where id = employee_id;
  end if;
  delete from public.staff_extra_branches m where m.staff_id = employee_id;
  insert into public.staff_extra_branches (staff_id, branch_id)
  select employee_id, id from unnest(assignments) as b(id) where id <> primary_branch;
end
$$;

create or replace function public.prf_delete_staff_on_auth_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  if old.raw_app_meta_data->'prf_super_admin' = 'true'::jsonb then
    raise insufficient_privilege using message = 'A PRF super administrator cannot be deleted.';
  end if;
  if exists (select 1 from public.requests where requester_id = old.id or officer_ids @> array[old.id]
    or supervisor_ids @> array[old.id] or hrd_ids @> array[old.id]) then
    raise foreign_key_violation using message = 'This account is linked to PRF history.';
  end if;

  if exists (select 1 from public.prf_coordinator_officers where officer_id = old.id) then
    raise foreign_key_violation using message = 'Reassign this Officer/Agent’s Coordinators before deleting the account.';
  end if;
  update public.branches set supervisor_id = null where supervisor_id = old.id;
  update public.branches set hrd_id = null where hrd_id = old.id;
  update public.staff set
    supervisor_overrides = array_remove(public.prf_staff_approver_ids(supervisor_overrides, supervisor_override), old.id),
    hrd_overrides = array_remove(public.prf_staff_approver_ids(hrd_overrides, hrd_override), old.id),
    supervisor_override = (array_remove(public.prf_staff_approver_ids(supervisor_overrides, supervisor_override), old.id))[1],
    hrd_override = (array_remove(public.prf_staff_approver_ids(hrd_overrides, hrd_override), old.id))[1]
    where supervisor_override = old.id or hrd_override = old.id
      or supervisor_overrides @> array[old.id] or hrd_overrides @> array[old.id];
  delete from public.staff where id = old.id;
  return old;
end
$$;

commit;
