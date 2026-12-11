begin;

create table public.prf_account_view_sessions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  actor_session uuid not null,
  target_id uuid not null,
  mode text not null default 'read' check (mode in ('read', 'edit')),
  target_token text,
  opened_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz,
  check (actor_id <> target_id)
);

create table public.prf_account_view_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.prf_account_view_sessions(id),
  occurred_at timestamptz not null default now(),
  mode text not null check (mode in ('read', 'edit')),
  operation text not null,
  record_id uuid,
  response_status integer
);

alter table public.prf_account_view_sessions enable row level security;
alter table public.prf_account_view_events enable row level security;
revoke all on public.prf_account_view_sessions, public.prf_account_view_events from public, anon, authenticated, service_role;
grant select, insert, update on public.prf_account_view_sessions, public.prf_account_view_events to service_role;

commit;
