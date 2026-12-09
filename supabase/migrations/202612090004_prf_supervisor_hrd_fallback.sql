begin;

alter table public.requests
  add column supervisor_review_skipped boolean not null default false,
  drop constraint prf_request_has_approval_rosters,
  add constraint prf_request_has_approval_rosters check (
    (hrd_submission_auto_approved and not supervisor_review_skipped and status = 'approved'
      and officer_id is null and supervisor_id is null and supervisor_name is null and supervisor_at is null
      and hrd_id is null and hrd_name is null and hrd_at is not null
      and cardinality(supervisor_ids) = 0 and cardinality(hrd_ids) = 0)
    or (not hrd_submission_auto_approved
      and hrd_id is not null and hrd_name is not null and hrd_id = any(hrd_ids)
      and not (requester_id = any(supervisor_ids) or requester_id = any(hrd_ids) or supervisor_ids && hrd_ids)
      and array_position(supervisor_ids, null) is null and array_position(hrd_ids, null) is null
      and (
        (not supervisor_review_skipped and supervisor_id is not null and supervisor_name is not null
          and supervisor_id = any(supervisor_ids))
        or (supervisor_review_skipped and status in ('hrd', 'returned', 'disapproved', 'approved')
          and officer_id is null and supervisor_id is null and supervisor_name is null
          and supervisor_at is null and cardinality(supervisor_ids) = 0)
      ))
  );

create or replace function public.prf_submit_internal(request_id uuid, input jsonb, expected_version integer default null)
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  me public.staff;
  officer public.staff;
  routing_staff public.staff;
  selected_officer uuid;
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
  if (me.account_role = 'coordinator' and req.id is null) or req.officer_id is not null then
    if me.account_role is distinct from 'coordinator' then raise exception 'A Coordinator account is required.'; end if;
    selected_officer := coalesce(req.officer_id, nullif(input->>'officer_id', '')::uuid);
    if req.officer_id is not null and input ? 'officer_id'
      and (input->>'officer_id')::uuid is distinct from req.officer_id then
      raise exception 'An edit must keep the same Officer/Agent.';
    end if;
    select s.* into officer from public.staff s
    where s.id = selected_officer and s.active and s.account_role = 'employee'
      and public.prf_has_branch(s.id, office.id)
      and (req.id is not null or exists (select 1 from public.prf_coordinator_officers c
        where c.coordinator_id = me.id and c.officer_id = s.id));
    if not found then raise exception 'Choose an assigned Officer/Agent for this branch.'; end if;
    routing_staff := officer;
    submitted_by := me.name || ' (' || officer.name || ')';
    requires_review := case when req.id is null then me.require_officer_approval else req.officer_approval_required end;
    if requires_review then next_status := 'officer'; end if;
  elsif input ? 'officer_id' then
    raise exception 'Only Coordinators can submit on behalf of an Officer/Agent.';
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

  supervisors := public.prf_eligible_approvers(office.id, 'supervisor', me.id,
    public.prf_staff_approver_ids(routing_staff.supervisor_overrides, routing_staff.supervisor_override));
  hrd_approvers := public.prf_eligible_approvers(office.id, 'hrd', me.id,
    public.prf_staff_approver_ids(routing_staff.hrd_overrides, routing_staff.hrd_override));

  if officer.id is not null and (
    (cardinality(supervisors) = 0 and cardinality(public.prf_staff_approver_ids(officer.supervisor_overrides, officer.supervisor_override)) > 0)
    or (cardinality(hrd_approvers) = 0 and cardinality(public.prf_staff_approver_ids(officer.hrd_overrides, officer.hrd_override)) > 0)
  ) then raise exception 'The selected Officer/Agent needs eligible Supervisor and HRD approvers for this branch.'; end if;

  if officer.id is null and req.branch_id = office.id then
    if cardinality(supervisors) = 0 then
      supervisors := public.prf_eligible_approvers(office.id, 'supervisor', me.id, req.supervisor_ids);
    end if;
    if cardinality(hrd_approvers) = 0 then
      hrd_approvers := public.prf_eligible_approvers(office.id, 'hrd', me.id, req.hrd_ids);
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
      requester_name = submitted_by, officer_name = officer.name, supervisor_review_skipped = skip_supervisor,
      officer_at = case when officer.id is not null and not requires_review then now() end,
      supervisor_id = supervisor.id, hrd_id = hrd.id, supervisor_name = supervisor.name, hrd_name = hrd.name,
      supervisor_ids = supervisors, hrd_ids = hrd_approvers, supervisor_at = null, hrd_at = null, version = version + 1, updated_at = now()
      where id = request_id returning * into req;
    perform public.prf_record_event(req, me.name, 'requester',
      case when previous_status = 'returned' then 'resubmitted' else 'edited' end, previous_status, '',
      case when requires_review then officer.id when skip_supervisor then req.hrd_id else req.supervisor_id end, previous_fields);
  else
    insert into public.requests (id, requester_id, requester_name, branch_id, branch_name,
      supervisor_id, hrd_id, supervisor_name, hrd_name, supervisor_ids, hrd_ids, status, form,
      officer_id, officer_name, officer_approval_required, officer_at, supervisor_review_skipped)
    values (request_id, me.id, submitted_by, office.id, office.name,
      supervisor.id, hrd.id, supervisor.name, hrd.name, supervisors, hrd_approvers, next_status, clean_form,
      officer.id, officer.name, requires_review, case when officer.id is not null and not requires_review then now() end, skip_supervisor)
    returning * into req;
    perform public.prf_record_event(req, me.name, 'requester', 'submitted', null, '',
      case when requires_review then officer.id when skip_supervisor then req.hrd_id else req.supervisor_id end);
  end if;
  if skip_supervisor and (not previously_skipped or previous_status = 'returned') then
    perform public.prf_record_event(req, 'System', 'supervisor', 'supervisor_review_skipped', null,
      'No other active Supervisor could review this request in its branch.', null);
  end if;
  if officer.id is not null and not requires_review then
    perform public.prf_record_event(req, 'System', 'officer', 'auto_approved', null, '', null);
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
  if not found or not (me.id = any(req.supervisor_ids) or me.id = any(req.hrd_ids) or me.id is not distinct from req.officer_id) then raise exception 'Request unavailable.'; end if;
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
    if not ((previous_stage = 'officer' and me.id is not distinct from req.officer_id and me.account_role = 'employee')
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

commit;
