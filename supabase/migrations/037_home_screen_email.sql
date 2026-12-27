-- File: supabase/migrations/037_home_screen_email.sql
-- Your Pool Mate: let the "add it to your home screen" email (L13) be recorded (Dec 2026)
-- Run AFTER 036_lifecycle_sweep_timer.sql.
--
-- email_sends only accepts the template keys named in its check. Until this has
-- run, the sweep cannot claim L13, so it is never sent. No other email changes.
-- L8 to L12 are left free for the engagement emails drafted in Nov 2026.

alter table public.email_sends
  drop constraint if exists email_sends_template_key_check;

alter table public.email_sends
  add constraint email_sends_template_key_check
  check (template_key in ('L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L13'));

comment on table public.email_sends is
  'Once-only lifecycle sends (L1-L7, L13). Writes are service-role only. S1-S3 are not stored here.';
