create table public.prf_request_drafts (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  form jsonb not null check (jsonb_typeof(form) = 'object' and octet_length(form::text) <= 16384),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  version integer not null default 1
);

create index prf_request_drafts_owner on public.prf_request_drafts (owner_id, updated_at desc);
create index prf_request_drafts_expiry on public.prf_request_drafts (expires_at);
alter table public.prf_request_drafts enable row level security;
revoke all on table public.prf_request_drafts from public, anon, authenticated;
grant select, delete on table public.prf_request_drafts to authenticated;

create policy prf_read_own_drafts on public.prf_request_drafts for select to authenticated
using (owner_id = (select auth.uid()) and expires_at > now());
create policy prf_delete_own_drafts on public.prf_request_drafts for delete to authenticated
using (owner_id = (select auth.uid()) and expires_at > now());

create function public.prf_save_draft(draft_id uuid, input jsonb, expected_version integer)
returns public.prf_request_drafts
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  draft public.prf_request_drafts;
begin
  if not exists (select 1 from public.staff where id = owner and active) then
    raise insufficient_privilege using message = 'An active staff profile is required.';
  end if;
  if draft_id is null or jsonb_typeof(input) is distinct from 'object'
    or octet_length(input::text) > 16384 then
    raise exception 'Invalid draft.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(draft_id::text, 0));
  if exists (select 1 from public.requests where id = draft_id) then
    raise exception 'This request has already been submitted.';
  end if;

  if expected_version is null then
    insert into public.prf_request_drafts (id, owner_id, form)
    values (draft_id, owner, input)
    on conflict (id) do nothing
    returning * into draft;
  else
    update public.prf_request_drafts
    set form = input, updated_at = now(), expires_at = now() + interval '30 days', version = version + 1
    where id = draft_id and owner_id = owner and expires_at > now() and version = expected_version
    returning * into draft;
  end if;

  if draft.id is null then
    raise exception 'This draft has expired or changed. Open it again from Drafts.';
  end if;
  return draft;
end;
$$;

create function public.prf_submit_draft(draft_id uuid, input jsonb, expected_version integer)
returns public.requests
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  draft public.prf_request_drafts;
  req public.requests;
begin
  if not exists (select 1 from public.staff where id = owner and active) then
    raise insufficient_privilege using message = 'An active staff profile is required.';
  end if;
  if draft_id is null then raise exception 'Draft unavailable.'; end if;

  -- Match the lock order used by prf_submit.
  perform pg_advisory_xact_lock(hashtextextended('prf_save_staff', 0));
  perform pg_advisory_xact_lock(hashtextextended(draft_id::text, 0));

  select * into draft from public.prf_request_drafts
  where id = draft_id and owner_id = owner and expires_at > now() for update;
  if not found then
    select * into req from public.requests where id = draft_id and requester_id = owner;
    if found then return req; end if;
    raise exception 'This draft has expired or is unavailable.';
  end if;
  if draft.version is distinct from expected_version then
    raise exception 'This draft has changed. Open it again from Drafts.';
  end if;

  req := public.prf_submit(draft_id, input, null);
  delete from public.prf_request_drafts where id = draft_id and owner_id = owner;
  return req;
end;
$$;

revoke execute on function public.prf_save_draft(uuid,jsonb,integer),
  public.prf_submit_draft(uuid,jsonb,integer) from public, anon;
grant execute on function public.prf_save_draft(uuid,jsonb,integer),
  public.prf_submit_draft(uuid,jsonb,integer) to authenticated;
