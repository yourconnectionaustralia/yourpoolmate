// File: src/lib/chlorinatorReading.js
// Pure helpers for readings pulled from a connected chlorinator (iAquaLink beta).
// No React or network, so node can test them.
//
// What a chlorinator can tell us: its output, and pH, ORP and water temperature
// when those probes are fitted. It can never tell us free chlorine, alkalinity,
// stabiliser or hardness, so it fills gaps in a test and never replaces one.

const fmt = (n, digits = 0) => Number(n).toLocaleString('en-AU', { maximumFractionDigits: digits });

// The lines shown on the Test page, in order. Missing readings are left out.
export function readingLines(r) {
  if (!r) return [];
  const lines = [];
  if (r.output_percent !== null && r.output_percent !== undefined) {
    const state = r.production_on === false ? ' (not producing)' : r.boost_on ? ' (boost on)' : '';
    lines.push({ key: 'output', label: 'Output', value: `${fmt(r.output_percent)}%${state}` });
  }
  if (r.ph !== null && r.ph !== undefined) lines.push({ key: 'ph', label: 'pH (probe)', value: fmt(r.ph, 1) });
  if (r.orp !== null && r.orp !== undefined) lines.push({ key: 'orp', label: 'ORP', value: `${fmt(r.orp)} mV` });
  if (r.salt !== null && r.salt !== undefined) lines.push({ key: 'salt', label: 'Salt', value: `${fmt(r.salt)} ppm` });
  if (r.water_temp !== null && r.water_temp !== undefined) lines.push({ key: 'temp', label: 'Water', value: `${fmt(r.water_temp, 1)}°C` });
  if (r.pump_on !== null && r.pump_on !== undefined) lines.push({ key: 'pump', label: 'Pump', value: r.pump_on ? 'Running' : 'Off' });
  return lines;
}

// Fills only the boxes the owner left empty: pH, plus salt for salt pools.
// Returns { form, filled } where filled lists the keys it set.
export function fillTestForm(form, r, { saltPool = false } = {}) {
  const next = { ...form };
  const filled = [];
  if (!r) return { form: next, filled };
  if (next.pH === '' && Number.isFinite(r.ph)) {
    next.pH = String(r.ph);
    filled.push('pH');
  }
  if (saltPool && next.salt === '' && Number.isFinite(r.salt)) {
    next.salt = String(r.salt);
    filled.push('salt');
  }
  return { form: next, filled };
}

// A strip pH and a probe pH more than 0.3 apart usually means the probe needs
// calibrating (or the strip was read in poor light). Null when nothing to say.
export function phMismatch(stripPh, probePh) {
  const a = Number(stripPh);
  const b = Number(probePh);
  if (stripPh === '' || stripPh === null || stripPh === undefined) return null;
  if (probePh === null || probePh === undefined || probePh === '') return null;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (Math.abs(a - b) <= 0.3) return null;
  return `Your chlorinator's pH probe reads ${fmt(b, 1)} but your test says ${fmt(a, 1)}. Trust the test, and check the probe's calibration when you can.`;
}

// "just now", "12 min ago", "3 hr ago", "4 Dec"
export function syncedAgo(iso, now = Date.now()) {
  if (!iso) return 'not yet';
  const mins = Math.round((now - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(mins)) return 'not yet';
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}
