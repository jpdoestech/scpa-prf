-- Optional deployment after configuring PRF_PUSH_* Edge Function secrets.
-- Vault prf_project_url already exists for Sheets; use a separate push secret.
select cron.schedule('prf-push-delivery', '* * * * *', $job$
  select net.http_post(
    url := rtrim((select decrypted_secret from vault.decrypted_secrets where name='prf_project_url'), '/') || '/functions/v1/prf-push',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-prf-push-secret',(select decrypted_secret from vault.decrypted_secrets where name='prf_push_worker_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 120000
  );
$job$);
