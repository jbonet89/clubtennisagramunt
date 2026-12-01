create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- The job remains idle until the production URL and matching Vercel secret
-- have been configured in Vault.
select cron.schedule('booking-push-reminders', '* * * * *', $job$
  select net.http_post(
    url := target.decrypted_secret,
    headers := jsonb_build_object('Authorization', 'Bearer ' || credential.decrypted_secret),
    timeout_milliseconds := 20000
  )
  from vault.decrypted_secrets as target
  cross join vault.decrypted_secrets as credential
  where target.name = 'booking_reminder_job_url'
    and credential.name = 'booking_reminder_job_secret';
$job$);
