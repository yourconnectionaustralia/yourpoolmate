// File: supabase/functions/_shared/iaqualink-parse.js
// Pure helpers for the iAquaLink connection: no Deno or network, so node can test them.
//
// iAquaLink has no public API. These read the same replies the iAquaLink app gets,
// as documented by the open-source iaqualink-py library (BSD-3). Zodiac can change
// them without notice, so every field is optional and anything odd becomes null.

// Plausible bounds. Anything outside is a bad value, not a reading.
const BOUNDS = {
  ph: [0, 14],
  orp: [0, 1200],
  water_temp: [-5, 50],
  salt: [0, 20000],
  output_percent: [0, 100],
}

function num(v) {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}

function bounded(key, v) {
  const n = num(v)
  if (n === null) return null
  const [lo, hi] = BOUNDS[key]
  return n >= lo && n <= hi ? n : null
}

// eXO sends pH as a whole number in tenths (75 = 7.5).
export function fixPh(v) {
  const n = num(v)
  if (n === null) return null
  const ph = n > 14 ? n / 10 : n
  return bounded("ph", Math.round(ph * 100) / 100)
}

const onOff = (v) => {
  if (v && typeof v === "object") v = v.state
  const n = num(v)
  return n === null ? null : n === 1
}

// The device list from r-api.iaqualink.net/devices.json.
// Only eXO chlorinators and iAqua controllers are supported.
export function parseDeviceList(data) {
  if (!Array.isArray(data)) return []
  return data
    .filter((d) => d && typeof d.serial_number === "string" && ["exo", "iaqua"].includes(d.device_type))
    .map((d) => ({
      serial: d.serial_number.slice(0, 64),
      name: typeof d.name === "string" && d.name.trim() ? d.name.trim().slice(0, 80) : "My pool",
      type: d.device_type,
    }))
}

// An eXO chlorinator's shadow, from prod.zodiac-io.com/devices/v1/<serial>/shadow.
export function parseExoShadow(data) {
  const reported = data?.state?.reported
  const swc = reported?.equipment?.swc_0
  if (!swc || typeof swc !== "object") return null

  const out = {
    ph: null, orp: null, water_temp: null, salt: null,
    output_percent: bounded("output_percent", swc.swc),
    production_on: onOff(swc.production),
    boost_on: onOff(swc.boost),
    pump_on: onOff(swc.filter_pump),
    ph_setpoint: fixPh(swc.ph_sp),
    orp_setpoint: bounded("orp", swc.orp_sp),
    error_code: num(swc.error_code),
  }

  // Sensors are sns_1, sns_2 ... each { sensor_type, state, value }.
  for (const [key, s] of Object.entries(swc)) {
    if (!key.startsWith("sns_") || !s || typeof s !== "object") continue
    if (num(s.state) !== 1) continue // probe not fitted or off
    const type = String(s.sensor_type ?? "").toLowerCase()
    if (type === "ph") out.ph = fixPh(s.value)
    else if (type === "orp") out.orp = bounded("orp", s.value)
    else if (type.includes("temp")) out.water_temp = bounded("water_temp", s.value)
    else if (type.includes("salt")) out.salt = bounded("salt", s.value)
  }
  // Some firmware reports salt directly on the chlorinator.
  for (const key of ["salt", "salinity", "salt_level"]) {
    if (out.salt === null && key in swc) out.salt = bounded("salt", swc[key]?.value ?? swc[key])
  }
  if (out.error_code === 0) out.error_code = null
  return out
}

// An iAqua controller's home screen, from r-api.iaqualink.net/v2/mobile/session.json?command=get_home.
// home_screen is a list of one-key objects.
export function parseIaquaHome(data) {
  const list = data?.home_screen
  if (!Array.isArray(list)) return null
  if (list[0]?.status === "Offline") return { offline: true }
  const flat = {}
  for (const item of list) {
    if (item && typeof item === "object") Object.assign(flat, item)
  }
  const celsius = String(flat.temp_scale ?? "C").toUpperCase() !== "F"
  const temp = num(flat.pool_temp)
  return {
    ph: fixPh(flat.ph ?? flat.pool_ph),
    orp: bounded("orp", flat.orp ?? flat.pool_orp),
    water_temp: temp === null ? null : bounded("water_temp", celsius ? temp : Math.round(((temp - 32) * 5) / 9)),
    salt: bounded("salt", flat.pool_salinity ?? flat.salinity),
    output_percent: bounded("output_percent", flat.swc_output ?? flat.pool_swc_output),
    production_on: null,
    boost_on: flat.boost === undefined ? null : onOff(flat.boost),
    pump_on: flat.pool_pump === undefined ? null : onOff(flat.pool_pump),
    ph_setpoint: null,
    orp_setpoint: null,
    error_code: null,
  }
}
