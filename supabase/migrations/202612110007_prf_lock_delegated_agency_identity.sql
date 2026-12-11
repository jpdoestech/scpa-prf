begin;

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
    if creating and role_name in ('coordinator','agency_supervisor') then
      raise insufficient_privilege using message='Only Super Admin can create agency requester accounts.';
    end if;
    if not exists(select 1 from public.staff where id=actor_id and active and can_manage_scpa_users)
      or role_name is null or role_name not in ('employee','coordinator','agency_supervisor')
      or user_id=actor_id or profile ? 'can_manage_scpa_users'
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
    if not creating and (existing.account_role = 'coordinator') <> (role_name in ('coordinator','agency_supervisor')) then
      raise insufficient_privilege using message='Only Super Admin can move an account between client and agency roles.';
    end if;
    if not creating and existing.account_role = 'coordinator' and (
      btrim(profile->>'name') is distinct from existing.name or
      role_name is distinct from case when existing.agency_supervisor then 'agency_supervisor' else 'coordinator' end
    ) then
      raise insufficient_privilege using message='An agency requester’s full name and role can only be changed by Super Admin.';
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

commit;
