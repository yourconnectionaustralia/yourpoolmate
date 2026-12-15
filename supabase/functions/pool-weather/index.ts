// File: supabase/functions/pool-weather/index.ts
// Deno runtime — NOT Node.js
//
// The weather for a member's postcode: the last 7 days, today and the next 6.
// GET or POST, no body. The postcode comes from the member's own profile, never
// from the request, so nobody can use this as a free weather service.
//
// Free sources, both CC BY 4.0 and fine for a paid app (no key, no bill):
//   past days   SILO, Queensland Government: Bureau of Meteorology station
//               readings, updated each night.
//   forecast    MET Norway (api.met.no), worldwide.
// The Bureau's own free feed can't be used here: its terms rule out commercial
// use. The app shows the credits both licences ask for.
//
// What leaves our servers: a map point for the postcode (about 1 km for MET
// Norway, 5 km for SILO). Never a name, email, address, postcode or account id.
//
// Limits: one answer per postcode is shared by every member there for 3 hours,
// and each member can trigger at most 10 fresh lookups an hour. If the forecast
// is down, the last answer is used for up to 24 hours. MET Norway requires
// caching, so with no cache table (migration 035 not run) weather stays off.
//
// Secret: SILO_CONTACT_EMAIL, a business email SILO asks for with each request.
// Without it the app shows the forecast and no past week. SUPABASE_* are automatic.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts"
import { withCors } from "../_shared/cors.js"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2"
import { pointFor } from "../_shared/postcode-points.js"
import { addDays, cleanPostcode, dayIn, forecastUrl, parseForecast, parsePast, PAST_DAYS, pastUrl, USER_AGENT, zoneOf } from "../_shared/weather-parse.js"

type Day = { date: string; code: number | null; max: number | null; min: number | null; rain: number | null; seen?: boolean }

const FRESH_MS = 3 * 3600_000
const STALE_OK_MS = 24 * 3600_000
const LOOKUPS_PER_HOUR = 10
const TIMEOUT_MS = 8_000

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
const fail = (error: string, code: string, status: number) => json({ error, code }, status)

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  // The SILO URL holds our contact email, so log the host and status only.
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`)
  return res.json()
}

// A finished day's reading doesn't change much, so SILO is asked only when
// yesterday is missing. If it doesn't answer, the readings we hold are used.
async function pastDays(place: { lat: number; lon: number }, today: string, old: Day[]): Promise<Day[]> {
  const held = old.filter((d) => d.seen && d.date < today && d.date >= addDays(today, -PAST_DAYS))
  const email = (Deno.env.get("SILO_CONTACT_EMAIL") ?? "").trim()
  if (!email || held.some((d) => d.date === addDays(today, -1))) return held
  try {
    const fresh: Day[] = parsePast(await getJson(pastUrl(place, today, email)), today)
    return fresh.length ? fresh : held
  } catch (e) {
    console.error("pool-weather past days:", e instanceof Error ? e.message : "failed")
    return held
  }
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
    const postcode = cleanPostcode(prof.data?.postcode)
    // The cache comes first: the app only asks for a postcode once weather is switched on.
    const cached = await admin.from("weather_cache").select("postcode, lat, lon, days, fetched_at").eq("postcode", postcode ?? "0000").maybeSingle()
    if (cached.error) {
      console.error("pool-weather cache read:", cached.error.message)
      return fail("Weather isn't available yet.", "NOT_CONFIGURED", 503)
    }
    if (!postcode) return fail("Add your postcode in Profile to see your weather.", "NO_POSTCODE", 400)
    const hit = cached.data

    const age = hit?.fetched_at ? Date.now() - new Date(hit.fetched_at).getTime() : Infinity
    const answer = (days: unknown, fetched_at: string) => json({ postcode, days, fetched_at })
    if (hit?.days && age < FRESH_MS) return answer(hit.days, hit.fetched_at)
    const orLast = (code: string, status: number) =>
      hit?.days && age < STALE_OK_MS ? answer(hit.days, hit.fetched_at) : fail("The weather isn't available right now.", code, status)

    const since = new Date(Date.now() - 3600_000).toISOString()
    const { count } = await admin.from("weather_calls").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since)
    if ((count ?? 0) >= LOOKUPS_PER_HOUR) return orLast("RATE_LIMITED", 429)
    await admin.from("weather_calls").insert({ user_id: user.id })

    const place = pointFor(postcode)
    if (!place) return fail("We couldn't find that postcode.", "PLACE_NOT_FOUND", 404)
    try {
      const timeZone = zoneOf(postcode)
      const now = Date.now()
      const today = dayIn(now, timeZone)
      const old: Day[] = Array.isArray(hit?.days) ? hit.days : []
      const [next, past] = await Promise.all([
        getJson(forecastUrl(place)).then((j) => parseForecast(j, timeZone, now, old.find((d) => d.date === today && !d.seen))),
        pastDays(place, today, old),
      ])
      if (!next) throw new Error("no usable days in the forecast")
      const days = [...past, ...next]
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
