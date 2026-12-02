-- Your Pool Mate — faster RLS checks and missing foreign-key indexes (2 Dec 2026)
-- Run AFTER 028_water_tests_water_level_cover.sql (Deploy Supabase → Run workflow).
--
-- Performance only. Nobody gains or loses access to anything.
--
-- 1. Every owner-only policy called auth.uid() (or auth.jwt()) once per row.
--    Wrapped in (select ...), Postgres works it out once per query instead.
--    Same rule, same policy names, same roles: ALTER POLICY changes only the
--    expression. Fixes the 34 "Auth RLS Initialization Plan" advisor warnings.
--    UPDATE policies that had no WITH CHECK keep none, so they still fall back
--    to USING, exactly as before.
-- 2. Indexes for the six foreign keys the performance advisor flagged, so
--    loading and deleting a member's data doesn't scan whole tables.
--
-- Safe to run more than once: ALTER POLICY sets the expression outright, and
-- the indexes use IF NOT EXISTS.

-- ── 1. RLS policies ──────────────────────────────────────────
alter policy "Owners read their chat messages" on public.chat_messages
  using (((select auth.uid()) = user_id));

alter policy "Owners read their chats" on public.chat_sessions
  using (((select auth.uid()) = user_id));

alter policy "Users can view their own equipment" on public.equipment
  using (((select auth.uid()) = user_id));

alter policy "Users can insert their own equipment" on public.equipment
  with check (((select auth.uid()) = user_id));

alter policy "Users can update their own equipment" on public.equipment
  using (((select auth.uid()) = user_id));

alter policy "Users can delete their own equipment" on public.equipment
  using (((select auth.uid()) = user_id));

alter policy "Users can view their own events" on public.pool_events
  using (((select auth.uid()) = user_id));

alter policy "Users can insert their own events" on public.pool_events
  with check (((select auth.uid()) = user_id));

alter policy "Users can update their own events" on public.pool_events
  using (((select auth.uid()) = user_id));

alter policy "Users can delete their own events" on public.pool_events
  using (((select auth.uid()) = user_id));

alter policy "Users can view their own pool profile" on public.pool_profiles
  using (((select auth.uid()) = user_id));

alter policy "Users can insert their own pool profile" on public.pool_profiles
  with check (((select auth.uid()) = user_id));

alter policy "Users can update their own pool profile" on public.pool_profiles
  using (((select auth.uid()) = user_id));

alter policy "Users can delete their own pool profile" on public.pool_profiles
  using (((select auth.uid()) = user_id));

alter policy "Users can view their own water tests" on public.water_tests
  using (((select auth.uid()) = user_id));

alter policy "Users can insert their own water tests" on public.water_tests
  with check (((select auth.uid()) = user_id));

alter policy "Users can update their own water tests" on public.water_tests
  using (((select auth.uid()) = user_id));

alter policy "Users can delete their own water tests" on public.water_tests
  using (((select auth.uid()) = user_id));

alter policy "Users can view their own shed" on public.shed_items
  using (((select auth.uid()) = user_id));

alter policy "Users can insert their own shed" on public.shed_items
  with check (((select auth.uid()) = user_id));

alter policy "Users can update their own shed" on public.shed_items
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));

alter policy "Users can delete their own shed" on public.shed_items
  using (((select auth.uid()) = user_id));

alter policy "Users can view their own shopping list" on public.shop_items
  using (((select auth.uid()) = user_id));

alter policy "Users can insert their own shopping list" on public.shop_items
  with check (((select auth.uid()) = user_id));

alter policy "Users can update their own shopping list" on public.shop_items
  using (((select auth.uid()) = user_id))
  with check (((select auth.uid()) = user_id));

alter policy "Users can delete their own shopping list" on public.shop_items
  using (((select auth.uid()) = user_id));

alter policy "Users can view their own profile" on public.user_profiles
  using (((select auth.uid()) = id));

alter policy "Users can update their own profile details" on public.user_profiles
  using (((select auth.uid()) = id))
  with check (((select auth.uid()) = id));

alter policy "suggestions: read own" on public.suggestions
  using ((user_id = (select auth.uid())));

alter policy "suggestions: admin read all" on public.suggestions
  using (coalesce((((select auth.jwt()) -> 'app_metadata') ->> 'role') = 'admin', false));

alter policy "suggestions: admin update" on public.suggestions
  using (coalesce((((select auth.jwt()) -> 'app_metadata') ->> 'role') = 'admin', false))
  with check (true);

alter policy "Users read own profile" on public.profiles
  using (((select auth.uid()) = id));

alter policy "Users insert own profile" on public.profiles
  with check (((select auth.uid()) = id));

alter policy "Users update own profile" on public.profiles
  using (((select auth.uid()) = id));

-- ── 2. Foreign-key indexes ───────────────────────────────────
create index if not exists chat_messages_user_id_idx on public.chat_messages (user_id);
create index if not exists feedback_user_id_idx       on public.feedback (user_id);
create index if not exists pool_events_pool_id_idx    on public.pool_events (pool_id);
create index if not exists pool_events_test_id_idx    on public.pool_events (test_id);
create index if not exists shop_items_test_id_idx     on public.shop_items (test_id);
create index if not exists water_tests_pool_id_idx    on public.water_tests (pool_id);
