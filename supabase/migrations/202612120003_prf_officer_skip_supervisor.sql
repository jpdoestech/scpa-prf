begin;

alter table public.staff
  add column can_skip_supervisor_approval boolean not null default false;

alter table public.requests
  add column officer_skipped_supervisor boolean not null default false,
  drop constraint prf_officer_request,
  add constraint prf_officer_request check (
    (officer_id is not null or (officer_name is null and not officer_approval_required and officer_at is null))
    and (officer_id is null or ((officer_name is not null or department_id is not null) and officer_id <> requester_id
      and not (officer_id = any(supervisor_ids) or officer_id = any(hrd_ids))))
    and (status <> 'officer' or (officer_id is not null and officer_approval_required and officer_at is null))
    and (officer_id is null or status not in ('supervisor','hrd','approved') or officer_at is not null)
  ),
  add constraint prf_officer_skip_requires_hrd check (
    not officer_skipped_supervisor or (
      status in ('hrd', 'returned', 'disapproved', 'approved')
      and officer_at is not null and supervisor_at is null and not supervisor_review_skipped
    )
  );

-- Retain the original Supervisor roster so corrections can restart all review stages.
create function public.prf_reset_officer_skip()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.officer_skipped_supervisor := false;
  return new;
end;
$$;
revoke execute on function public.prf_reset_officer_skip() from public, anon, authenticated, service_role;
create trigger prf_reset_officer_skip before update of status on public.requests
for each row when (old.officer_skipped_supervisor and new.status in ('officer','supervisor'))
execute function public.prf_reset_officer_skip();

create or replace function public.prf_save_staff(user_id uuid, profile jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  code text := nullif(upper(btrim(profile->>'officer_code')), '');
begin
  if code is not null and code !~ '^[A-Z0-9]{1,16}$' then
    raise exception 'Use 1 to 16 letters or digits for the Officer/Agent code.';
  end if;
  perform public.prf_save_staff_profile(user_id, case when profile->>'role' in ('agency_supervisor', 'agency_team_leader')
    then jsonb_set(profile, '{role}', '"coordinator"') else profile end);
  update public.staff set agency_team_leader = profile->>'role' = 'agency_team_leader',
    agency_supervisor = profile->>'role' = 'agency_supervisor',
    can_skip_supervisor_approval = profile->>'role' = 'employee'
      and coalesce((profile->>'can_skip_supervisor_approval')::boolean, can_skip_supervisor_approval),
    officer_auto_approve = profile->>'role' = 'employee'
      and coalesce((profile->>'officer_auto_approve')::boolean, officer_auto_approve)
  where id = user_id;
  if profile ? 'departments' then
    perform public.prf_save_staff_departments(user_id, profile->'departments');
  else
    perform public.prf_check_department_branches(user_id);
  end if;
  if code is not null and profile->>'role' = 'employee' then
    begin
      update public.staff set officer_code = code where id = user_id;
    exception when unique_violation then
      raise exception 'That Officer/Agent code is already in use.';
    end;
  end if;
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
    if creating and role_name in ('coordinator','agency_supervisor','agency_team_leader') then
      raise insufficient_privilege using message='Only Super Admin can create agency requester accounts.';
    end if;
    if not exists(select 1 from public.staff where id=actor_id and active and can_manage_scpa_users)
      or role_name is null or role_name not in ('employee','coordinator','agency_supervisor','agency_team_leader')
      or user_id=actor_id or profile ?| array['can_manage_scpa_users','departments','can_skip_supervisor_approval']
      or profile->'can_override_approval'='true'::jsonb then
      raise insufficient_privilege using message='Client account management is outside your permission.';
    end if;
    if not exists(select 1 from auth.users u where u.id=user_id and u.email_confirmed_at is not null
      and coalesce(u.raw_app_meta_data->'prf_super_admin','false'::jsonb)<>'true'::jsonb
      and coalesce(u.raw_app_meta_data->'prf_agency_account','false'::jsonb)<>'true'::jsonb) then
      raise insufficient_privilege using message='Choose an eligible client account.';
    end if;
    select * into existing from public.staff where id=user_id for update;
    if (creating and existing.id is not null)
      or (not creating and (existing.id is null or existing.account_role not in ('employee','coordinator')
        or not public.prf_has_branch(actor_id,existing.branch_id)
        or exists(select 1 from public.staff_branch_memberships m
          where m.staff_id=user_id and not public.prf_has_branch(actor_id,m.branch_id)))) then
      raise insufficient_privilege using message='This client account is outside your management scope.';
    end if;
    if not creating and (existing.account_role = 'coordinator') <> (role_name in ('coordinator','agency_supervisor','agency_team_leader')) then
      raise insufficient_privilege using message='Only Super Admin can move an account between client and agency roles.';
    end if;
    if not creating and existing.account_role = 'coordinator' and (
      btrim(profile->>'name') is distinct from existing.name or
      role_name is distinct from case when existing.agency_team_leader then 'agency_team_leader' when existing.agency_supervisor then 'agency_supervisor' else 'coordinator' end
    ) then
      raise insufficient_privilege using message='An agency requesterâ€™s full name and role can only be changed by Super Admin.';
    end if;
    selected_branches:=array(select distinct jsonb_array_elements_text(profile->'branch_ids'));
    if cardinality(selected_branches)=0 or not public.prf_has_branch(actor_id,profile->>'branch_id')
      or exists(select 1 from unnest(selected_branches) b where not public.prf_has_branch(actor_id,b)) then
      raise insufficient_privilege using message='Choose branches within your assigned scope.';
    end if;
    if existing.account_role = 'coordinator' then
      profile := profile || jsonb_build_object(
        'supervisor_ids', public.prf_staff_approver_ids(existing.supervisor_overrides, existing.supervisor_override),
        'hrd_ids', public.prf_staff_approver_ids(existing.hrd_overrides, existing.hrd_override));
    end if;
  end if;
  perform public.prf_save_staff(user_id,profile);
  if top_admin and profile ? 'can_manage_scpa_users' then
    update public.staff set can_manage_scpa_users=account_role in ('supervisor','hrd')
      and profile->'can_manage_scpa_users'='true'::jsonb where id=user_id;
  end if;
end;
$$;

create or replace function public.prf_context()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',s.id,'name',s.name,'branch',b.name,'role',case when s.agency_team_leader then 'agency_team_leader' when s.agency_supervisor then 'agency_supervisor' else s.account_role end,
    'branchIds',array(select m.branch_id from public.staff_branch_memberships m where m.staff_id = s.id),
    'officerAutoApprove',s.officer_auto_approve,'canSkipSupervisorApproval',s.can_skip_supervisor_approval,'canOverrideApproval',s.can_override_approval,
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
  if req.requester_id = me.id then
    raise insufficient_privilege using message = 'You cannot approve or review your own request.';
  end if;
  if req.department_id is not null and not public.prf_has_department(me.id, req.branch_id, req.department_id) then
    raise insufficient_privilege using message = 'This request is outside your department access.';
  end if;
  if req.version is distinct from expected_version then raise exception 'This request changed. Refresh it before deciding.'; end if;
  if not public.prf_has_branch(me.id, req.branch_id) then raise insufficient_privilege using message = 'This request is outside your branch access.'; end if;
  if decision is null or decision not in ('approve','return','disapprove','override','approve_skip_supervisor') then raise exception 'Select a decision.'; end if;

  previous_stage := req.status;
  if decision = 'approve_skip_supervisor' then
    if not (me.can_skip_supervisor_approval and me.account_role = 'employee'
      and previous_stage = 'officer' and me.id = any(req.officer_ids)) then
      raise insufficient_privilege using message = 'Only an assigned Recruitment Officer with skip permission can skip Supervisor review.';
    end if;
    stage_name := 'officer';
    next_status := 'hrd';
    action_name := 'supervisor_review_skipped';
  elsif decision = 'override' then
    if req.officer_skipped_supervisor or not me.can_override_approval or not (
      (me.id = any(req.supervisor_ids) and me.account_role = 'supervisor' and previous_stage in ('supervisor','hrd'))
      or (me.id = any(req.hrd_ids) and me.account_role = 'hrd' and previous_stage = 'supervisor')
    ) then raise insufficient_privilege using message = 'Approval override is unavailable for this request.'; end if;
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
    raise exception 'Enter a reason of 1 to 800 characters for a return, disapproval, or skipped approval step.';
  end if;
  if next_status = 'supervisor' and cardinality(public.prf_eligible_approvers(req.branch_id, 'supervisor', req.requester_id, req.supervisor_ids)) = 0 then
    raise exception 'No assigned Supervisor is active in this branch. Contact the PRF administrator.';
  end if;
  if next_status = 'hrd' and (
    cardinality(public.prf_eligible_approvers(req.branch_id, 'hrd', req.requester_id, req.hrd_ids)) = 0
    or (decision = 'approve_skip_supervisor' and req.department_id is not null and
      cardinality(public.prf_department_approvers(req.branch_id, req.department_id, 'hrd', req.requester_id, req.hrd_ids)) = 0)
  ) then
    raise exception 'The assigned HRD approver is inactive. Contact HRD.';
  end if;
  if next_status = 'approved' then
    if decision <> 'override' and req.supervisor_at is null and not req.supervisor_review_skipped and not req.officer_skipped_supervisor then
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
    officer_at = case when stage_name = 'officer' and decision in ('approve','approve_skip_supervisor') then now() else officer_at end,
    officer_skipped_supervisor = req.officer_skipped_supervisor or decision = 'approve_skip_supervisor',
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
