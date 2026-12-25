// File: supabase/functions/iaqualink/index.ts
// Deno runtime — NOT Node.js
//
// Connect my iAquaLink (beta, Dec 2026).
//
// iAquaLink (Zodiac / Fluidra) has no public API. This uses the same cloud calls
// as the iAquaLink app, as documented by the open-source iaqualink-py library.
// Zodiac can change or block them without notice, so the app labels this beta
// and every failure falls back to "type the readings in".
//
// One POST endpoint, body { action, ... }:
//   status                      → the member's connection (no secrets)
//   connect  { email, password } → signs in to Zodiac, keeps an encrypted token,
//                                  lists their chlorinators. The password is used
//                                  once and never stored.
//   choose   { serial }          → picks which chlorinator to read
//   pull                         → latest readings, saved to device_readings
//   disconnect                   → deletes the connection and its token
//
// Security:
//   - Auth required (valid Supabase JWT). Guests (anonymous sign-ins) can't connect.
//   - Members and live trials only, same as scanning.
//   - Tokens encrypted with AES-GCM (IAQUALINK_TOKEN_KEY secret) in
//     equipment_connection_secrets, which only the service role can read.
//   - Rate limits: 5 sign-in attempts an hour per member (stops anyone using us
//     to guess Zodiac passwords), 30 pulls an hour, and a pull within 60 seconds
//     of the last one returns the saved reading instead of calling Zodiac again
//     (Zodiac throttles eXO units polled faster than about every 50 seconds).
//
// Required secrets (Supabase dashboard → Edge Functions → Secrets):
//   IAQUALINK_TOKEN_KEY — any long random passphrase (32+ characters), or 32
//                         random bytes in base64 (openssl rand -base64 32).
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY — auto-provided
// Optional:
//   IAQUALINK_API_KEY   — overrides the app key below if Zodiac changes it.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts"
import { withCors } from "../_shared/cors.js"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2"
import { canUseMemberFeatures } from "../_shared/paid-features.js"
import { parseDeviceList, parseExoShadow, parseIaquaHome } from "../_shared/iaqualink-parse.js"

const JSON_HEADERS = { "Content-Type": "application/json" }

// The public key the iAquaLink mobile app sends (from iaqualink-py).
const DEFAULT_API_KEY = "EOOEMOW4YR6QNB07"
const LOGIN_URL = "https://prod.zodiac-io.com/users/v1/login"
const REFRESH_URL = "https://prod.zodiac-io.com/users/v1/refresh"
const DEVICES_URL = "https://r-api.iaqualink.net/devices.json"
const EXO_URL = "https://prod.zodiac-io.com/devices/v1"
const IAQUA_URL = "https://r-api.iaqualink.net/v2/mobile/session.json"
const ZODIAC_HEADERS = { "user-agent": "okhttp/3.14.7", "content-type": "application/json" }
const ZODIAC_TIMEOUT_MS = 10_000

const CONNECT_LIMIT = 5        // sign-in attempts an hour
const PULL_LIMIT = 30          // pulls an hour
const PULL_MIN_SECONDS = 60    // reuse the last reading inside this window

type AuthState = {
  username: string
  session_id: string
  authentication_token: string
  user_id: string
  id_token: string
  refresh_token: string
}

type Reading = Record<string, number | boolean | null>

class ZodiacError extends Error {
  constructor(public kind: "unauthorized" | "throttled" | "offline" | "unavailable", msg: string = kind) {
    super(msg)
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })
}

const fail = (error: string, code: string, status: number) => jsonResponse({ error, code }, status)

// ── Encryption ─────────────────────────────────────────────────
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

// Accepts 32 random bytes in base64, or any passphrase of 32+ characters
// (hashed to a 256-bit key), so the secret can be typed straight into the
// Supabase dashboard. Changing it later signs every member out of iAquaLink.
async function tokenKey(): Promise<CryptoKey | null> {
  const raw = (Deno.env.get("IAQUALINK_TOKEN_KEY") ?? "").trim()
  if (raw.length < 32) return null
  let bytes: Uint8Array | null = null
  try {
    const decoded = unb64(raw)
    if (decoded.length === 32) bytes = decoded
  } catch { /* not base64: treat as a passphrase */ }
  if (!bytes) bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)))
  return crypto.subtle.importKey("raw", bytes as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"])
}

async function encrypt(key: CryptoKey, state: AuthState): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(JSON.stringify(state)) as BufferSource,
  ))
  return `v1:${b64(iv)}:${b64(ct)}`
}

async function decrypt(key: CryptoKey, blob: string): Promise<AuthState | null> {
  try {
    const [v, iv, ct] = blob.split(":")
    if (v !== "v1") return null
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) as BufferSource }, key, unb64(ct) as BufferSource)
    return JSON.parse(new TextDecoder().decode(pt))
  } catch {
    return null
  }
}

// ── Zodiac calls ───────────────────────────────────────────────
const apiKey = () => (Deno.env.get("IAQUALINK_API_KEY") ?? "").trim() || DEFAULT_API_KEY

async function zodiac(url: string, init: RequestInit = {}): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(url, {
      ...init,
      headers: { ...ZODIAC_HEADERS, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(ZODIAC_TIMEOUT_MS),
    })
  } catch (e) {
    console.error("iaqualink fetch failed:", url.split("?")[0], String(e))
    throw new ZodiacError("unavailable")
  }
  if (res.status === 401 || res.status === 403) throw new ZodiacError("unauthorized")
  if (res.status === 429) throw new ZodiacError("throttled")
  if (!res.ok) {
    console.error("iaqualink unexpected status:", res.status, url.split("?")[0])
    // devices.json answers 404 when the token is no good.
    if (res.status === 404 && url.startsWith(DEVICES_URL)) throw new ZodiacError("unauthorized")
    throw new ZodiacError("unavailable")
  }
  return res.json()
}

// deno-lint-ignore no-explicit-any
function authFromLogin(data: any, email: string, fallbackRefresh: string): AuthState {
  const oauth = data?.userPoolOAuth ?? {}
  const state = {
    username: email,
    session_id: String(data?.session_id ?? ""),
    authentication_token: String(data?.authentication_token ?? ""),
    user_id: String(data?.id ?? ""),
    id_token: String(oauth.IdToken ?? ""),
    refresh_token: String(oauth.RefreshToken ?? fallbackRefresh ?? ""),
  }
  if (!state.authentication_token || !state.id_token || !state.user_id) {
    throw new ZodiacError("unavailable", "login reply missing fields")
  }
  return state
}

async function login(email: string, password: string): Promise<AuthState> {
  const data = await zodiac(LOGIN_URL, {
    method: "POST",
    body: JSON.stringify({ api_key: apiKey(), email, password }),
  })
  return authFromLogin(data, email, "")
}

async function refresh(state: AuthState): Promise<AuthState> {
  if (!state.refresh_token) throw new ZodiacError("unauthorized")
  const data = await zodiac(REFRESH_URL, {
    method: "POST",
    body: JSON.stringify({ email: state.username, refresh_token: state.refresh_token }),
  })
  return authFromLogin(data, state.username, state.refresh_token)
}

async function listDevices(state: AuthState) {
  const qs = new URLSearchParams({
    api_key: apiKey(),
    authentication_token: state.authentication_token,
    user_id: state.user_id,
  })
  return parseDeviceList(await zodiac(`${DEVICES_URL}?${qs}`))
}

async function readDevice(state: AuthState, serial: string, type: string): Promise<Reading> {
  if (type === "exo") {
    const data = await zodiac(`${EXO_URL}/${encodeURIComponent(serial)}/shadow`, {
      headers: { Authorization: state.id_token },
    })
    const r = parseExoShadow(data)
    if (!r) throw new ZodiacError("offline")
    return r
  }
  const qs = new URLSearchParams({
    actionID: "command", command: "get_home", serial, sessionID: state.session_id,
  })
  const data = await zodiac(`${IAQUA_URL}?${qs}`, {
    headers: { Authorization: `Bearer ${state.id_token}`, api_key: apiKey() },
  })
  const r = parseIaquaHome(data)
  if (!r || "offline" in r) throw new ZodiacError("offline")
  return r as unknown as Reading
}

// Runs fn; on an expired token refreshes once and tries again.
// Returns the (possibly new) auth state so the caller can save it.
async function withRefresh<T>(state: AuthState, fn: (s: AuthState) => Promise<T>): Promise<{ result: T; state: AuthState; refreshed: boolean }> {
  try {
    return { result: await fn(state), state, refreshed: false }
  } catch (e) {
    if (!(e instanceof ZodiacError) || e.kind !== "unauthorized") throw e
  }
  const fresh = await refresh(state)
  return { result: await fn(fresh), state: fresh, refreshed: true }
}

// ── Handler ────────────────────────────────────────────────────
serve(withCors(async (req: Request) => {
  if (req.method !== "POST") return fail("Method not allowed", "METHOD_NOT_ALLOWED", 405)

  try {
    // 1. Auth
    const authHeader = req.headers.get("Authorization")
    if (!authHeader) return fail("Unauthorised", "AUTH_REQUIRED", 401)
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    )
    const { data: { user } } = await userClient.auth.getUser()
    if (!user) return fail("Unauthorised", "INVALID_TOKEN", 401)
    if (user.is_anonymous === true) {
      return fail("Create a free account first, then you can connect your chlorinator.", "GUEST_NOT_ALLOWED", 403)
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)

    const body = await req.json().catch(() => null)
    const action = String(body?.action ?? "")

    const loadConnection = async () => {
      const { data, error } = await admin.from("equipment_connections")
        .select("id, status, account_email, devices, device_serial, device_name, device_type, last_synced_at, last_error")
        .eq("user_id", user.id).maybeSingle()
      if (error) throw new Error(`connection lookup: ${error.message}`)
      return data
    }
    const publicView = (c: Record<string, unknown> | null) => c
      ? {
        connected: c.status === "connected",
        status: c.status,
        account_email: c.account_email,
        devices: c.devices,
        device_name: c.device_name,
        device_type: c.device_type,
        last_synced_at: c.last_synced_at,
        last_error: c.last_error,
      }
      : { connected: false, status: "none" }

    // status and disconnect are allowed even after a trial ends, so nobody is
    // left unable to remove their Zodiac login.
    if (action === "status") {
      return jsonResponse({ connection: publicView(await loadConnection()) })
    }
    if (action === "disconnect") {
      const { error } = await admin.from("equipment_connections").delete().eq("user_id", user.id)
      if (error) {
        console.error("iaqualink disconnect:", error.message)
        return fail("Couldn't disconnect right now. Please try again.", "SERVER_ERROR", 500)
      }
      return jsonResponse({ connection: { connected: false, status: "none" } })
    }

    // 2. Members only (and early trials, see _shared/paid-features.js)
    const prof = await admin.from("user_profiles").select("is_premium, trial_ends_at").eq("id", user.id).maybeSingle()
    if (prof.error) {
      console.error("iaqualink profile lookup:", prof.error.message)
      return fail("Internal error", "SERVER_ERROR", 500)
    }
    if (!canUseMemberFeatures({ isPremium: prof.data?.is_premium, trialEndsAt: prof.data?.trial_ends_at, createdAt: user.created_at })) {
      return fail("The chlorinator connection comes with membership.", "NOT_ENTITLED", 403)
    }

    const key = await tokenKey()
    if (!key) {
      console.error("IAQUALINK_TOKEN_KEY secret missing or shorter than 32 characters")
      return fail("Chlorinator connection isn't available right now.", "NOT_CONFIGURED", 503)
    }

    const countCalls = async (kind: "connect" | "pull") => {
      const since = new Date(Date.now() - 3600_000).toISOString()
      const { count } = await admin.from("iaqualink_calls").select("id", { count: "exact", head: true })
        .eq("user_id", user.id).eq("kind", kind).gte("created_at", since)
      return count ?? 0
    }
    const logCall = (kind: "connect" | "pull", ok: boolean) =>
      admin.from("iaqualink_calls").insert({ user_id: user.id, kind, ok })

    const saveToken = async (connectionId: string, state: AuthState) => {
      const { error } = await admin.from("equipment_connection_secrets").upsert({
        connection_id: connectionId,
        user_id: user.id,
        token_ciphertext: await encrypt(key, state),
        updated_at: new Date().toISOString(),
      })
      if (error) throw new Error(`token save: ${error.message}`)
    }
    const loadToken = async (connectionId: string) => {
      const { data } = await admin.from("equipment_connection_secrets")
        .select("token_ciphertext").eq("connection_id", connectionId).maybeSingle()
      return data ? decrypt(key, data.token_ciphertext) : null
    }
    const markNeedsLogin = (id: string) => admin.from("equipment_connections")
      .update({ status: "needs_login", last_error: "Zodiac asked you to sign in again." }).eq("id", id)

    // 3. Connect
    if (action === "connect") {
      const email = String(body?.email ?? "").trim().toLowerCase().slice(0, 200)
      const password = String(body?.password ?? "")
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !password || password.length > 200) {
        return fail("Enter the email and password you use for the iAquaLink app.", "BAD_REQUEST", 400)
      }
      if (await countCalls("connect") >= CONNECT_LIMIT) {
        return fail("Too many sign-in attempts. Try again in an hour.", "RATE_LIMITED", 429)
      }

      let state: AuthState
      try {
        state = await login(email, password)
      } catch (e) {
        await logCall("connect", false)
        if (e instanceof ZodiacError && e.kind === "unauthorized") {
          return fail("iAquaLink didn't accept that email and password. Check them in the iAquaLink app and try again.", "BAD_CREDENTIALS", 401)
        }
        if (e instanceof ZodiacError && e.kind === "throttled") {
          return fail("iAquaLink is busy right now. Try again in a few minutes.", "ZODIAC_THROTTLED", 503)
        }
        return fail("We couldn't reach iAquaLink right now. Try again later.", "ZODIAC_UNAVAILABLE", 502)
      }
      await logCall("connect", true)

      let devices: ReturnType<typeof parseDeviceList> = []
      try {
        devices = await listDevices(state)
      } catch (e) {
        console.error("iaqualink device list:", String(e))
        return fail("Signed in, but we couldn't load your equipment from iAquaLink. Try again later.", "ZODIAC_UNAVAILABLE", 502)
      }
      if (!devices.length) {
        return fail("Signed in, but there's no supported chlorinator on that iAquaLink account yet. Add it in the iAquaLink app first.", "NO_DEVICES", 404)
      }

      const only = devices.length === 1 ? devices[0] : null
      const { data: conn, error } = await admin.from("equipment_connections").upsert({
        user_id: user.id,
        provider: "iaqualink",
        account_email: email,
        devices,
        status: only ? "connected" : "choose_device",
        device_serial: only?.serial ?? null,
        device_name: only?.name ?? null,
        device_type: only?.type ?? null,
        last_error: null,
      }, { onConflict: "user_id" }).select("id, status, account_email, devices, device_serial, device_name, device_type, last_synced_at, last_error").single()
      if (error || !conn) {
        console.error("iaqualink connection save:", error?.message)
        return fail("Internal error", "SERVER_ERROR", 500)
      }
      await saveToken(conn.id, state)
      return jsonResponse({ connection: publicView(conn) })
    }

    // 4. Choose a device
    if (action === "choose") {
      const conn = await loadConnection()
      if (!conn) return fail("Connect your iAquaLink account first.", "NOT_CONNECTED", 409)
      const serial = String(body?.serial ?? "")
      const pick = (conn.devices as { serial: string; name: string; type: string }[]).find((d) => d.serial === serial)
      if (!pick) return fail("That chlorinator isn't on your iAquaLink account.", "BAD_REQUEST", 400)
      const { data, error } = await admin.from("equipment_connections").update({
        device_serial: pick.serial, device_name: pick.name, device_type: pick.type,
        status: conn.status === "needs_login" ? "needs_login" : "connected",
      }).eq("id", conn.id).select("id, status, account_email, devices, device_serial, device_name, device_type, last_synced_at, last_error").single()
      if (error) return fail("Internal error", "SERVER_ERROR", 500)
      return jsonResponse({ connection: publicView(data) })
    }

    // 5. Pull the latest readings
    if (action === "pull") {
      const conn = await loadConnection()
      if (!conn || !conn.device_serial) return fail("Connect your iAquaLink account first.", "NOT_CONNECTED", 409)
      if (conn.status === "needs_login") {
        return fail("iAquaLink needs you to sign in again.", "NEEDS_LOGIN", 401)
      }

      // Recent enough? Hand back the saved reading.
      const { data: last } = await admin.from("device_readings").select("*")
        .eq("user_id", user.id).eq("connection_id", conn.id)
        .order("taken_at", { ascending: false }).limit(1).maybeSingle()
      if (last && Date.now() - new Date(last.taken_at).getTime() < PULL_MIN_SECONDS * 1000) {
        return jsonResponse({ reading: last, cached: true, connection: publicView(conn) })
      }
      if (await countCalls("pull") >= PULL_LIMIT) {
        return last
          ? jsonResponse({ reading: last, cached: true, connection: publicView(conn) })
          : fail("Too many refreshes. Try again later.", "RATE_LIMITED", 429)
      }

      const state = await loadToken(conn.id)
      if (!state) {
        await markNeedsLogin(conn.id)
        return fail("iAquaLink needs you to sign in again.", "NEEDS_LOGIN", 401)
      }

      let out: Awaited<ReturnType<typeof withRefresh<Reading>>>
      try {
        out = await withRefresh(state, (s) => readDevice(s, conn.device_serial!, conn.device_type ?? "exo"))
      } catch (e) {
        await logCall("pull", false)
        const kind = e instanceof ZodiacError ? e.kind : "unavailable"
        if (kind === "unauthorized") {
          await markNeedsLogin(conn.id)
          return fail("iAquaLink needs you to sign in again.", "NEEDS_LOGIN", 401)
        }
        const message = kind === "offline"
          ? "Your chlorinator looks offline in iAquaLink. Check its Wi-Fi, or type the readings in."
          : kind === "throttled"
          ? "iAquaLink is busy right now. Try again in a minute, or type the readings in."
          : "We couldn't reach iAquaLink right now. You can still type the readings in."
        await admin.from("equipment_connections").update({ last_error: message.slice(0, 300) }).eq("id", conn.id)
        return jsonResponse({ error: message, code: `ZODIAC_${kind.toUpperCase()}`, reading: last ?? null }, 502)
      }
      await logCall("pull", true)
      if (out.refreshed) await saveToken(conn.id, out.state)

      const { data: pool } = await admin.from("pool_profiles").select("id").eq("user_id", user.id).maybeSingle()
      const r = out.result
      const { data: saved, error: saveErr } = await admin.from("device_readings").insert({
        user_id: user.id,
        connection_id: conn.id,
        pool_id: pool?.id ?? null,
        device_name: conn.device_name,
        ph: r.ph, orp: r.orp === null ? null : Math.round(Number(r.orp)),
        water_temp: r.water_temp, salt: r.salt === null ? null : Math.round(Number(r.salt)),
        output_percent: r.output_percent, production_on: r.production_on, boost_on: r.boost_on,
        pump_on: r.pump_on, ph_setpoint: r.ph_setpoint, orp_setpoint: r.orp_setpoint,
        error_code: r.error_code,
      }).select("*").single()
      if (saveErr) {
        console.error("iaqualink reading save:", saveErr.message)
        return fail("Internal error", "SERVER_ERROR", 500)
      }

      const now = new Date().toISOString()
      await admin.from("equipment_connections").update({ last_synced_at: now, last_error: null }).eq("id", conn.id)
      // Keep the pool profile's chlorinator setting in step with the real unit.
      if (pool?.id && typeof r.output_percent === "number") {
        await admin.from("pool_profiles").update({ chlorinator_output_percent: r.output_percent }).eq("id", pool.id)
      }
      return jsonResponse({
        reading: saved,
        cached: false,
        connection: publicView({ ...conn, last_synced_at: now, last_error: null }),
      })
    }

    return fail("Unknown action", "BAD_REQUEST", 400)
  } catch (err) {
    console.error("iaqualink error:", err)
    return fail("Internal error", "SERVER_ERROR", 500)
  }
}, () => Deno.env.get("ALLOWED_ORIGINS") ?? ""))
