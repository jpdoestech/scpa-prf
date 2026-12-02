create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'prf-delete-expired-request-drafts',
  '*/15 * * * *',
  $job$delete from public.prf_request_drafts where expires_at <= now()$job$
);
