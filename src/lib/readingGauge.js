// Where a reading sits on its small bar on Today. The middle third of every bar
// is the range to aim for, so "in the green" looks the same for pH and calcium.
// Below or above the range the marker slides towards the end of the bar.
const THIRD = 100 / 3;
const clamp = (n) => Math.min(97, Math.max(3, n));

// Returns { left, from, to } in percent, or null when there is nothing to place.
export function readingGauge(value, { lo, hi } = {}) {
  if (value == null || !Number.isFinite(value) || !Number.isFinite(lo) || !(hi > lo)) return null;
  const from = lo > 0 ? THIRD : 0;
  const to = 2 * THIRD;
  let left;
  if (value < lo) left = (value / lo) * THIRD * 0.92;
  else if (value <= hi) left = from + ((value - lo) / (hi - lo)) * (to - from);
  else left = to + 3 + Math.min(1, (value - hi) / (hi - lo)) * (THIRD - 3);
  return { left: Math.round(clamp(left) * 10) / 10, from: Math.round(from * 10) / 10, to: Math.round(to * 10) / 10 };
}
