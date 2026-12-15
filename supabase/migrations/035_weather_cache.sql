-- File: supabase/migrations/035_weather_cache.sql
-- Local weather (Dec 2026): the last 7 days and the next 7 for a postcode.
--
--   weather_cache  one row per postcode, shared by every member there. Holds no
--                  member data: a postcode, a point rounded to about 1 km, and the
--                  daily weather.
--   weather_calls  rate-limit log, removed with the account.
--
-- Both are for the pool-weather edge function only (service role). No member,
-- guest or browser can read or write them, so there are no policies on purpose.

CREATE TABLE IF NOT EXISTS public.weather_cache (
  postcode text PRIMARY KEY CHECK (postcode ~ '^[0-9]{4}$'),
  lat numeric NOT NULL CHECK (lat BETWEEN -44.5 AND -9),
  lon numeric NOT NULL CHECK (lon BETWEEN 112 AND 160),
  days jsonb NOT NULL CHECK (jsonb_typeof(days) = 'array' AND length(days::text) <= 8000),
  fetched_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.weather_cache IS
  'Daily weather per postcode from SILO and MET Norway (both CC BY 4.0), refreshed every 3 hours by the pool-weather edge function. Service role only.';
ALTER TABLE public.weather_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.weather_cache FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.weather_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.weather_calls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.weather_calls FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS weather_calls_user_idx ON public.weather_calls (user_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE ON public.weather_cache TO service_role;
GRANT SELECT, INSERT, DELETE ON public.weather_calls TO service_role;
