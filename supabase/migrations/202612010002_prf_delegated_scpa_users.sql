begin;

alter table public.staff
  add column can_manage_scpa_users boolean not null default false,
  add constraint prf_staff_scpa_manager_role check (not can_manage_scpa_users or account_role in ('supervisor','hrd'));

create function public.prf_set_initial_scpa_manager()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.account_role not in ('supervisor','hrd') then
    new.can_manage_scpa_users:=false;
  elsif tg_op='INSERT' then
    new.can_manage_scpa_users:=exists(
      select 1 from auth.users where id=new.id and raw_app_meta_data#>'{prf_staff,can_manage_scpa_users}'='true'::jsonb
    );
  end if;
  return new;
end;
$$;
create trigger prf_set_initial_scpa_manager before insert or update of account_role on public.staff
for each row execute function public.prf_set_initial_scpa_manager();
revoke execute on function public.prf_set_initial_scpa_manager() from public,anon,authenticated;

create or replace function public.prf_context()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',s.id,'name',s.name,'branch',b.name,'role',s.account_role,'canOverrideApproval',s.can_override_approval,
    'canManageOptions',s.account_role in ('supervisor','hrd'),'canManageScpaUsers',s.can_manage_scpa_users,
    'approver',s.account_role in ('supervisor','hrd') or (s.account_role='employee' and (
        exists(select 1 from public.prf_coordinator_officers c where c.officer_id=s.id)
        or exists(select 1 from public.requests r where r.officer_id=s.id))))
  from public.staff s join public.branches b on b.id=s.branch_id
  where s.id=auth.uid() and s.active;
$$;

create function public.prf_scpa_user_directory()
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
        'id',s.id,'name',s.name,'role',s.account_role,'active',s.active,'manageable',s.manageable,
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

create function public.prf_save_scpa_account(actor_id uuid,user_id uuid,profile jsonb,creating boolean)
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
      or role_name is null or role_name not in ('employee','coordinator')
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

create function public.prf_agency_user_directory()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if public.prf_agency_account_scope() is null then
    raise insufficient_privilege using message='Agency account management is unavailable.';
  end if;
  return jsonb_build_object(
    'branches',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'active',b.active) order by b.name,b.id),'[]')
      from public.branches b where public.prf_workforce_branch(b.id)
        and (b.active or exists(select 1 from public.prf_agency_users a where b.id=any(a.branches)))),
    'accounts',(select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('email',u.email) order by a.name,a.id),'[]')
      from public.prf_agency_users a join auth.users u on u.id=a.id where public.prf_is_super_admin() or
        (a.role='agency_staff' and not exists(select 1 from unnest(a.branches) b where not public.prf_workforce_branch(b))))
  );
end;
$$;

revoke execute on function public.prf_scpa_user_directory(),public.prf_agency_user_directory() from public,anon;
grant execute on function public.prf_scpa_user_directory(),public.prf_agency_user_directory() to authenticated;
revoke execute on function public.prf_save_scpa_account(uuid,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.prf_save_scpa_account(uuid,uuid,jsonb,boolean) to service_role;

commit;
