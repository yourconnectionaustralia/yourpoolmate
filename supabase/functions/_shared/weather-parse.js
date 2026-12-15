// Pure helpers for the pool-weather edge function (tested with node --test).
// Answers from outside are checked and trimmed here, so nothing odd reaches the
// cache or the app. Two free sources, both CC BY 4.0 and fine for a paid app:
//
//   SILO (Queensland Government)  past days, from Bureau of Meteorology station
//                                 readings. Rain is the 24 hours to 9am.
//   MET Norway                    today and the next 6 days (ECMWF forecast).
//
// Not the Bureau's own free feed or website: its terms rule out commercial use.

export const PAST_DAYS = 7
export const FORECAST_DAYS = 7 // today and the next 6
export const USER_AGENT = "YourPoolMate/1.0 https://yourpoolmate.com.au" // MET Norway requires one that says who we are

export const cleanPostcode = (v) => (/^\d{4}$/.test(String(v ?? "").trim()) ? String(v).trim() : null)

// Australian postcode → state. Kept in step with stateFromPostcode in src/lib/plan.js (a test compares them).
export function stateOf(postcode) {
  const n = Number(cleanPostcode(postcode) ?? NaN)
  if (!Number.isFinite(n)) return null
  if ((n >= 200 && n <= 299) || (n >= 2600 && n <= 2618) || (n >= 2900 && n <= 2920)) return "ACT"
  if (n >= 800 && n <= 999) return "NT"
  if ((n >= 1000 && n <= 2599) || (n >= 2619 && n <= 2899) || (n >= 2921 && n <= 2999)) return "NSW"
  if ((n >= 3000 && n <= 3999) || (n >= 8000 && n <= 8999)) return "VIC"
  if ((n >= 4000 && n <= 4999) || (n >= 9000 && n <= 9999)) return "QLD"
  if (n >= 5000 && n <= 5999) return "SA"
  if (n >= 6000 && n <= 6999) return "WA"
  if (n >= 7000 && n <= 7999) return "TAS"
  return null
}

const num = (v, lo, hi, places = 0) => {
  if (v === null || v === undefined || v === "") return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < lo || n > hi) return null
  return Math.round(n * 10 ** places) / 10 ** places
}

const ZONES = {
  VIC: "Australia/Melbourne", NSW: "Australia/Sydney", ACT: "Australia/Sydney", QLD: "Australia/Brisbane",
  SA: "Australia/Adelaide", WA: "Australia/Perth", TAS: "Australia/Hobart", NT: "Australia/Darwin",
}
export const zoneOf = (postcode) => ZONES[stateOf(postcode)] ?? "Australia/Sydney"

const HOUR = 3600_000

// A clock for one time zone: the calendar day and the hour (0 to 23.x) of a moment.
function clock(timeZone) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  return (ms) => {
    const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
    return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) + Number(p.minute) / 60 }
  }
}
export const dayIn = (ms, timeZone) => clock(timeZone)(ms).date
export function addDays(date, n) {
  return new Date(Date.parse(`${date}T12:00:00Z`) + n * 24 * HOUR).toISOString().slice(0, 10)
}

// MET Norway's symbol → the WMO weather codes the app already draws.
export function codeOf(symbol) {
  const s = String(symbol ?? "")
  if (!s) return null
  if (s.includes("thunder")) return 95
  if (s.includes("snow") || s.includes("sleet")) return 73
  if (s.includes("showers")) return 80
  if (s.includes("rain")) return s.startsWith("light") ? 51 : 63
  if (s.startsWith("clearsky")) return 0
  if (s.startsWith("fair")) return 1
  if (s.startsWith("partlycloudy")) return 2
  if (s.startsWith("cloudy")) return 3
  if (s.startsWith("fog")) return 45
  return null
}

/**
 * Today and the next 6 days from a Locationforecast answer, or null when it
 * isn't usable. Hourly steps become 6-hourly after about 2 days; each step's
 * rain is shared between the local days it covers. Today's rain is what is
 * still to come. Once the afternoon has started the forecast no longer holds
 * today's top temperature, so `before` (the row from an earlier answer) keeps it.
 * @param {any} json @param {string} timeZone @param {number} now @param {any} [before]
 */
export function parseForecast(json, timeZone, now, before = null) {
  const series = json?.properties?.timeseries
  if (!Array.isArray(series) || series.length < 8) return null
  const at = clock(timeZone)
  const today = at(now).date
  const rows = new Map(Array.from({ length: FORECAST_DAYS }, (_, i) => [addDays(today, i), { temps: [], rain: 0, hours: 0, codes: [] }]))
  const steps = series.map((e) => ({ ms: Date.parse(e?.time), data: e?.data ?? {} })).filter((e) => Number.isFinite(e.ms)).sort((a, b) => a.ms - b.ms)
  let covered = -Infinity // rain counted up to here, so an hour never counts twice
  for (const { ms, data } of steps) {
    const here = at(ms)
    const temp = num(data.instant?.details?.air_temperature, -40, 60, 1)
    if (temp !== null) rows.get(here.date)?.temps.push(temp)
    const hours = data.next_1_hours ? 1 : data.next_6_hours ? 6 : 0
    if (!hours) continue
    const step = hours === 1 ? data.next_1_hours : data.next_6_hours
    const mid = at(ms + hours * HOUR / 2)
    const row = rows.get(mid.date)
    if (hours === 6 && row) {
      for (const v of [step.details?.air_temperature_max, step.details?.air_temperature_min]) {
        const t = num(v, -40, 60, 1)
        if (t !== null) row.temps.push(t)
      }
    }
    const code = codeOf(step.summary?.symbol_code)
    if (row && code !== null && mid.hour >= 7 && mid.hour <= 20) row.codes.push(code)
    const rain = num(step.details?.precipitation_amount, 0, 1000, 2)
    if (rain === null) continue
    for (let h = 0; h < hours; h += 1) {
      const t = ms + h * HOUR
      if (t < covered || t + HOUR <= now) continue
      const r = rows.get(at(t).date)
      if (r) { r.rain += rain / hours; r.hours += 1 }
      covered = t + HOUR
    }
  }
  const late = at(now).hour >= 14
  const same = before?.date === today ? before : null
  const days = [...rows].map(([date, r]) => {
    let max = r.temps.length ? Math.max(...r.temps) : null
    let min = r.temps.length ? Math.min(...r.temps) : null
    if (date === today && same) {
      if (same.max !== null) max = Math.max(max ?? -99, same.max)
      if (same.min !== null) min = Math.min(min ?? 99, same.min)
    } else if (date === today && late) { max = null; min = null }
    const rain = r.hours ? Math.round(r.rain * 10) / 10 : null
    // The worst sky of the daytime, but a wet picture only on a day with rain to show for it.
    const worst = r.codes.length ? Math.max(...r.codes) : null
    const dry = r.codes.filter((c) => c <= 48)
    const code = worst !== null && worst > 48 && (rain ?? 0) < 0.5 ? (dry.length ? Math.max(...dry) : 3)
      : worst !== null && worst <= 48 ? [...r.codes].sort((a, b) => a - b)[r.codes.length >> 1] : worst
    return { date, code, max: max === null ? null : Math.round(max), min: min === null ? null : Math.round(min), rain }
  })
  // A day the forecast doesn't reach is left out, never drawn as dry.
  const good = days.filter((d) => d.date === today || (d.rain !== null && d.max !== null))
  return good.length >= 3 ? good : null
}

// 75 is SILO's long-term average for the date, used where no station reported.
// The app shows readings, so those are dropped.
const AVERAGE = 75

/** Past days, oldest first: only days SILO has readings for. `seen` marks a reading, not a forecast. */
export function parsePast(json, today) {
  const from = addDays(today, -PAST_DAYS)
  return (Array.isArray(json?.data) ? json.data : []).map((d) => {
    const get = (name, lo, hi, places) => {
      const v = (Array.isArray(d?.variables) ? d.variables : []).find((x) => x?.variable_code === name)
      return !v || Number(v.source) === AVERAGE ? null : num(v.value, lo, hi, places)
    }
    return { date: String(d?.date ?? ""), code: null, max: get("max_temp", -30, 60), min: get("min_temp", -40, 50), rain: get("daily_rain", 0, 2000, 1), seen: true }
  }).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.date >= from && d.date < today && d.rain !== null)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
}

export function forecastUrl({ lat, lon }) {
  return `https://api.met.no/weatherapi/locationforecast/2.0/complete?${new URLSearchParams({ lat: lat.toFixed(2), lon: lon.toFixed(2) })}`
}

// SILO is a 0.05° grid (about 5 km) and asks for a contact email with each request.
export function pastUrl({ lat, lon }, today, email) {
  const grid = (n) => (Math.round(n * 20) / 20).toFixed(2)
  const day = (n) => addDays(today, n).replaceAll("-", "")
  const q = new URLSearchParams({
    lat: grid(lat), lon: grid(lon), start: day(-PAST_DAYS), finish: day(-1),
    format: "json", comment: "RXN", username: email, password: "apirequest",
  })
  return `https://www.longpaddock.qld.gov.au/cgi-bin/silo/DataDrillDataset.php?${q}`
}
