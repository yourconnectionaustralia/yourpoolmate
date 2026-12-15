// Pure helpers for the pool-weather edge function (tested with node --test).
// Open-Meteo's answers are checked and trimmed here, so nothing odd from an
// outside service reaches the cache or the app.

export const PAST_DAYS = 7
export const FORECAST_DAYS = 7 // today and the next 6

const STATE_NAMES = {
  ACT: "Australian Capital Territory", NSW: "New South Wales", NT: "Northern Territory", QLD: "Queensland",
  SA: "South Australia", TAS: "Tasmania", VIC: "Victoria", WA: "Western Australia",
}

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

const inAustralia = (lat, lon) => lat >= -44.5 && lat <= -9 && lon >= 112 && lon <= 154.5

/**
 * The search result to use. It must be in Australia. One that lists the
 * postcode wins; otherwise one in the postcode's own state. Never a guess from
 * another state: wrong weather is worse than none.
 */
export function pickPlace(json, postcode) {
  const state = stateOf(postcode)
  const list = (Array.isArray(json?.results) ? json.results : [])
    .map((r) => ({ lat: Number(r?.latitude), lon: Number(r?.longitude), country: r?.country_code, admin1: r?.admin1, postcodes: Array.isArray(r?.postcodes) ? r.postcodes.map(String) : [] }))
    .filter((r) => r.country === "AU" && Number.isFinite(r.lat) && Number.isFinite(r.lon) && inAustralia(r.lat, r.lon))
  const hit = list.find((r) => r.postcodes.includes(postcode)) ?? list.find((r) => state && r.admin1 === STATE_NAMES[state])
  // Two decimals is about 1 km: plenty for weather, and never someone's address.
  return hit ? { lat: Math.round(hit.lat * 100) / 100, lon: Math.round(hit.lon * 100) / 100 } : null
}

const num = (v, lo, hi, places = 0) => {
  if (v === null || v === undefined || v === "") return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < lo || n > hi) return null
  return Math.round(n * 10 ** places) / 10 ** places
}

/** Daily rows, oldest first, or null when the answer isn't usable. */
export function parseDaily(json) {
  const d = json?.daily
  if (!d || !Array.isArray(d.time) || d.time.length < 2) return null
  const days = d.time.slice(0, 16).map((date, i) => ({
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    code: num(d.weather_code?.[i], 0, 99),
    max: num(d.temperature_2m_max?.[i], -30, 60),
    min: num(d.temperature_2m_min?.[i], -40, 50),
    rain: num(d.precipitation_sum?.[i], 0, 2000, 1),
    chance: num(d.precipitation_probability_max?.[i], 0, 100),
    uv: num(d.uv_index_max?.[i], 0, 25),
    gust: num(d.wind_gusts_10m_max?.[i], 0, 400),
  })).filter((x) => x.date)
  // Without rain and temperature there is nothing worth drawing.
  return days.some((x) => x.rain !== null) && days.some((x) => x.max !== null) ? days : null
}

const DAILY = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,uv_index_max,wind_gusts_10m_max"

export function forecastUrl({ lat, lon }, key) {
  const q = new URLSearchParams({
    latitude: String(lat), longitude: String(lon), daily: DAILY, timezone: "auto",
    past_days: String(PAST_DAYS), forecast_days: String(FORECAST_DAYS), apikey: key,
  })
  return `https://customer-api.open-meteo.com/v1/forecast?${q}`
}

export function placeUrl(postcode, key) {
  const q = new URLSearchParams({ name: postcode, countryCode: "AU", count: "20", language: "en", format: "json", apikey: key })
  return `https://customer-geocoding-api.open-meteo.com/v1/search?${q}`
}
