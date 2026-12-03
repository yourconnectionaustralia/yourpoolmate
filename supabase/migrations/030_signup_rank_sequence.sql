-- Your Pool Mate — signup numbers from a sequence (3 Dec 2026)
-- Run AFTER 029_rls_initplan_fk_indexes.sql (Deploy Supabase → Run workflow).
--
-- handle_new_user() numbered each new member with count(*) + 1. Two sign-ups
-- at the same moment could both read the same count and get the same number,
-- and a deleted account let the next person reuse a number. A sequence hands
-- out each number once, however many people sign up at once.
--
-- Founding places are NOT decided by this number (since 023 they're counted on
-- payment in stripe-checkout), so nobody's price changes. signup_rank is kept
-- for reporting ("member #42").
--
-- Existing numbers are left alone, including any old duplicate. The sequence
-- starts after the highest number used so far. Safe to run more than once.
-- No new table, so no new RLS or grants.

create sequence if not exists public.user_profiles_signup_rank_seq as integer;

select setval(
  'public.user_profiles_signup_rank_seq',
  greatest(
    coalesce((select max(signup_rank) from public.user_profiles), 0),
    (select last_value from public.user_profiles_signup_rank_seq)
  ),
  true
);

-- Same as 023 except the rank line.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer
set search_path = public
as $$
declare
  v_paid integer;
begin
  select count(*) into v_paid from public.user_profiles where plan = 'founding_lifetime';

  insert into public.user_profiles (id, trial_ends_at, signup_rank, founding_member)
  values (
    new.id,
    greatest(now() + interval '30 days', public.beta_trial_until()),
    nextval('public.user_profiles_signup_rank_seq'),
    (v_paid < 300)
  );
  return new;
end;
$$;

-- ─── Verify (run each on its own) ────────────────────────────────
-- 1. select last_value from public.user_profiles_signup_rank_seq;
--    → the highest signup_rank so far
-- 2. Sign up a fresh test account, then:
--    select signup_rank from public.user_profiles order by created_at desc limit 1;
--    → one more than (1)
