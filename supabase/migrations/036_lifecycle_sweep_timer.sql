-- File: supabase/migrations/036_lifecycle_sweep_timer.sql
-- Runs the lifecycle email sweeps from the database (Dec 2026).
--
-- Replaces the GitHub Actions timer, which was set to every 15 minutes but ran
-- only a few times a day. pg_cron keeps the time and pg_net makes the call.
--
--   * A random token is made here and kept in Supabase Vault. It is never shown,
--     logged or stored in the repo, and it can only start the two sweeps.
--   * LIFECYCLE_CRON_SECRET is unchanged. It still signs unsubscribe links and
--     covers manual sends.
--   * Sends are still once-only (email_sends), so a repeated sweep can't double up.
--
-- Pause:   select cron.unschedule('lifecycle-sweep'); select cron.unschedule('recurring-sweep');
-- Results: select * from net._http_response order by created desc;   (kept 6 hours)

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- 1. The token
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'lifecycle_sweep_token') then
    perform vault.create_secret(
      'ypmsweep_' || encode(extensions.gen_random_bytes(32), 'hex'),
      'lifecycle_sweep_token',
      'Lets pg_cron start the lifecycle email sweeps (migration 036)'
    );
  end if;
end $$;

-- 2. How the edge function checks it. Service role only.
create or replace function public.lifecycle_sweep_token_ok(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets s
    where s.name = 'lifecycle_sweep_token'
      and extensions.digest(s.decrypted_secret, 'sha256') = extensions.digest(p_token, 'sha256')
  );
$$;
revoke all on function public.lifecycle_sweep_token_ok(text) from public, anon, authenticated;
grant execute on function public.lifecycle_sweep_token_ok(text) to service_role;

-- 3. The timers. Scheduling an existing name updates it.
-- Welcome, trial, paid and referral mail: every 15 minutes.
select cron.schedule('lifecycle-sweep', '*/15 * * * *', $job$
  select net.http_post(
    url := 'https://chmjvbuesynicrmtkrqp.supabase.co/functions/v1/send-lifecycle-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'lifecycle_sweep_token')
    ),
    body := '{"action":"sweep"}'::jsonb,
    timeout_milliseconds := 90000
  );
$job$);

-- Weekly test reminder and monthly report: every 15 minutes, 5 minutes later.
select cron.schedule('recurring-sweep', '5-59/15 * * * *', $job$
  select net.http_post(
    url := 'https://chmjvbuesynicrmtkrqp.supabase.co/functions/v1/send-lifecycle-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'lifecycle_sweep_token')
    ),
    body := '{"action":"recurring_sweep"}'::jsonb,
    timeout_milliseconds := 90000
  );
$job$);

-- pg_cron logs every run and never clears the log. Keep two weeks.
select cron.schedule('cron-log-tidy', '40 16 * * *', $job$
  delete from cron.job_run_details where end_time < now() - interval '14 days';
$job$);
