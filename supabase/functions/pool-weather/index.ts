// File: supabase/functions/pool-weather/index.ts
// Deno runtime — NOT Node.js
//
// The weather for a member's postcode: the last 7 days, today and the next 6.
// GET or POST, no body. The postcode comes from the member's own profile, never
// from the request, so nobody can use this as a free weather service.
//
// Source: Open-Meteo (https://open-meteo.com), data under CC BY 4.0. The app
// shows the credit and link its licence asks for. We are a paid product, so this
// only ever calls the paid "customer-" servers with a key. With no key set it
// answers NOT_CONFIGURED and the app leaves the card out.
//
// What leaves our servers: a postcode (once, to find the area) and a point
// rounded to about 1 km. Never a name, email, address or account id.
//
// Limits: one answer per postcode is shared by every member there for 3 hours,
// and each member can trigger at most 10 fresh lookups an hour. If Open-Meteo is
// down, the last answer is used for up to 24 hours.
//
// Secrets: OPEN_METEO_API_KEY (API Standard plan). SUPABASE_* are automatic.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts"
import { withCors } from "../_shared/cors.js"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2"
import { cleanPostcode, forecastUrl, parseDaily, pickPlace, placeUrl } from "../_shared/weather-parse.js"

const FRESH_MS = 3 * 3600_000
const STALE_OK_MS = 24 * 3600_000
const LOOKUPS_PER_HOUR = 10
const TIMEOUT_MS = 8_000

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
const fail = (error: string, code: string, status: number) => json({ error, code }, status)

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  // The URL holds the key, so log the host and status only.
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`)
  return res.json()
}

async function handler(req: Request): Promise<Response> {
  try {
    const authHeader = req.headers.get("Authorization")
    if (!authHeader) return fail("Unauthorised", "AUTH_REQUIRED", 401)
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: { user } } = await userClient.auth.getUser()
    if (!user) return fail("Unauthorised", "INVALID_TOKEN", 401)
    if (user.is_anonymous === true) return fail("Create an account to see your weather.", "GUEST_NOT_ALLOWED", 403)

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
    const prof = await admin.from("user_profiles").select("postcode, is_premium, trial_ends_at").eq("id", user.id).maybeSingle()
    if (prof.error) {
      console.error("pool-weather profile:", prof.error.message)
      return fail("Internal error", "SERVER_ERROR", 500)
    }
    const trialOpen = prof.data?.trial_ends_at && new Date(prof.data.trial_ends_at).getTime() > Date.now()
    if (!prof.data?.is_premium && !trialOpen) return fail("Your free trial has ended.", "NOT_ENTITLED", 403)
    // Key before postcode: the app only asks for a postcode once weather is switched on.
    const key = (Deno.env.get("OPEN_METEO_API_KEY") ?? "").trim()
    if (!key) return fail("Weather isn't available yet.", "NOT_CONFIGURED", 503)
    const postcode = cleanPostcode(prof.data?.postcode)
    if (!postcode) return fail("Add your postcode in Profile to see your weather.", "NO_POSTCODE", 400)

    const { data: hit } = await admin.from("weather_cache").select("postcode, lat, lon, days, fetched_at").eq("postcode", postcode).maybeSingle()
    const age = hit?.fetched_at ? Date.now() - new Date(hit.fetched_at).getTime() : Infinity
    const answer = (days: unknown, fetched_at: string) => json({ postcode, days, fetched_at, source: "Open-Meteo" })
    if (hit?.days && age < FRESH_MS) return answer(hit.days, hit.fetched_at)
    const orLast = (code: string, status: number) =>
      hit?.days && age < STALE_OK_MS ? answer(hit.days, hit.fetched_at) : fail("The weather isn't available right now.", code, status)

    const since = new Date(Date.now() - 3600_000).toISOString()
    const { count } = await admin.from("weather_calls").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since)
    if ((count ?? 0) >= LOOKUPS_PER_HOUR) return orLast("RATE_LIMITED", 429)
    await admin.from("weather_calls").insert({ user_id: user.id })

    try {
      const place = hit?.lat != null && hit?.lon != null
        ? { lat: Number(hit.lat), lon: Number(hit.lon) }
        : pickPlace(await getJson(placeUrl(postcode, key)), postcode)
      if (!place) return fail("We couldn't find that postcode.", "PLACE_NOT_FOUND", 404)
      const days = parseDaily(await getJson(forecastUrl(place, key)))
      if (!days) throw new Error("no usable days in the answer")
      const fetched_at = new Date().toISOString()
      const { error } = await admin.from("weather_cache").upsert({ postcode, lat: place.lat, lon: place.lon, days, fetched_at })
      if (error) console.error("pool-weather cache:", error.message)
      return answer(days, fetched_at)
    } catch (e) {
      console.error("pool-weather lookup:", e instanceof Error ? e.message : "failed")
      return orLast("WEATHER_UNAVAILABLE", 502)
    }
  } catch (e) {
    console.error("pool-weather:", e instanceof Error ? e.message : "failed")
    return fail("Internal error", "SERVER_ERROR", 500)
  }
}

serve(withCors(handler, () => Deno.env.get("ALLOWED_ORIGINS") ?? ""))
