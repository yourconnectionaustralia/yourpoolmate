-- File: supabase/migrations/033_iaqualink_connection.sql
-- Connect my iAquaLink (beta, Dec 2026).
--
-- A member links their Zodiac iAquaLink account once. The iaqualink edge function
-- signs in to Zodiac for them and keeps an encrypted login token, never the
-- password. Each time they start a test, the app pulls the chlorinator's latest
-- readings into device_readings and pre-fills the test.
--
--   equipment_connections         one row per member. Members can read their own
--                                 row. Only the edge function (service role) writes.
--   equipment_connection_secrets  the encrypted token. Service role only: no
--                                 member, guest or browser can ever read it.
--   device_readings               each pull. Members can read and delete their own.
--   iaqualink_calls               rate-limit log. Service role only.
--   water_tests.device_reading_id which pull a saved test used, if any.
--
-- Deleting the account removes all of it (on delete cascade from auth.users).

-- ── Connections ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.equipment_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'iaqualink' CHECK (provider = 'iaqualink'),
  account_email text,
  status text NOT NULL DEFAULT 'choose_device'
    CHECK (status IN ('choose_device', 'connected', 'needs_login')),
  devices jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(devices) = 'array' AND length(devices::text) <= 4000),
  device_serial text,
  device_name text,
  device_type text CHECK (device_type IS NULL OR device_type IN ('exo', 'iaqua')),
  last_synced_at timestamptz,
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.equipment_connections IS
  'Linked iAquaLink account per member. Members read their own row; only the iaqualink edge function writes.';

ALTER TABLE public.equipment_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "equipment_connections_select_own" ON public.equipment_connections;
CREATE POLICY "equipment_connections_select_own" ON public.equipment_connections
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
-- No insert, update or delete policies: changes go through the edge function.

REVOKE ALL ON public.equipment_connections FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.equipment_connections FROM authenticated;
GRANT SELECT ON public.equipment_connections TO authenticated;

-- ── Secrets (encrypted tokens) ──────────────────────────────
CREATE TABLE IF NOT EXISTS public.equipment_connection_secrets (
  connection_id uuid PRIMARY KEY REFERENCES public.equipment_connections(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_ciphertext text NOT NULL CHECK (char_length(token_ciphertext) <= 20000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.equipment_connection_secrets IS
  'AES-GCM encrypted iAquaLink login tokens (key in the IAQUALINK_TOKEN_KEY edge secret). Service role only.';

ALTER TABLE public.equipment_connection_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.equipment_connection_secrets FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS equipment_connection_secrets_user_id_idx
  ON public.equipment_connection_secrets (user_id);

-- ── Readings ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.device_readings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES public.equipment_connections(id) ON DELETE SET NULL,
  pool_id uuid REFERENCES public.pool_profiles(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'iaqualink' CHECK (source = 'iaqualink'),
  device_name text,
  taken_at timestamptz NOT NULL DEFAULT now(),
  ph numeric CHECK (ph IS NULL OR ph BETWEEN 0 AND 14),
  orp integer CHECK (orp IS NULL OR orp BETWEEN 0 AND 1200),
  water_temp numeric CHECK (water_temp IS NULL OR water_temp BETWEEN -5 AND 50),
  salt integer CHECK (salt IS NULL OR salt BETWEEN 0 AND 20000),
  output_percent smallint CHECK (output_percent IS NULL OR output_percent BETWEEN 0 AND 100),
  production_on boolean,
  boost_on boolean,
  pump_on boolean,
  ph_setpoint numeric CHECK (ph_setpoint IS NULL OR ph_setpoint BETWEEN 0 AND 14),
  orp_setpoint integer CHECK (orp_setpoint IS NULL OR orp_setpoint BETWEEN 0 AND 1200),
  error_code integer
);
COMMENT ON TABLE public.device_readings IS
  'Chlorinator readings pulled from iAquaLink. Written by the iaqualink edge function; members read and delete their own.';

ALTER TABLE public.device_readings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "device_readings_select_own" ON public.device_readings;
CREATE POLICY "device_readings_select_own" ON public.device_readings
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "device_readings_delete_own" ON public.device_readings;
CREATE POLICY "device_readings_delete_own" ON public.device_readings
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);
-- No insert or update policies: readings come only from the edge function,
-- so a member can't fake a "from your chlorinator" value.

REVOKE ALL ON public.device_readings FROM anon;
REVOKE INSERT, UPDATE ON public.device_readings FROM authenticated;
GRANT SELECT, DELETE ON public.device_readings TO authenticated;

CREATE INDEX IF NOT EXISTS device_readings_user_taken_idx
  ON public.device_readings (user_id, taken_at DESC);
CREATE INDEX IF NOT EXISTS device_readings_connection_id_idx
  ON public.device_readings (connection_id);
CREATE INDEX IF NOT EXISTS device_readings_pool_id_idx
  ON public.device_readings (pool_id);

-- ── Rate-limit log ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.iaqualink_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('connect', 'pull')),
  ok boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.iaqualink_calls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.iaqualink_calls FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS iaqualink_calls_user_kind_idx
  ON public.iaqualink_calls (user_id, kind, created_at DESC);

-- ── Link a saved test to the pull it used ───────────────────
ALTER TABLE public.water_tests
  ADD COLUMN IF NOT EXISTS device_reading_id uuid
  REFERENCES public.device_readings(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.water_tests.device_reading_id IS
  'The iAquaLink pull this test was pre-filled from. Null = no chlorinator data used.';
CREATE INDEX IF NOT EXISTS water_tests_device_reading_id_idx
  ON public.water_tests (device_reading_id);

-- Keep updated_at fresh on connections.
CREATE OR REPLACE FUNCTION public.touch_equipment_connections()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS equipment_connections_touch ON public.equipment_connections;
CREATE TRIGGER equipment_connections_touch
  BEFORE UPDATE ON public.equipment_connections
  FOR EACH ROW EXECUTE FUNCTION public.touch_equipment_connections();
