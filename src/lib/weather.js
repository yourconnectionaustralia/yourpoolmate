// File: src/lib/weather.js
//
// What the weather means for the pool. Days come from the pool-weather edge
// function: past days from Bureau of Meteorology station readings (through
// SILO), today onward from MET Norway's forecast. Neither is a gauge in the
// owner's yard, so the app asks before it acts: rain on the chart never
// puts a test on hold by itself, the owner's tap does (src/lib/rain.js). The
// weather never changes a dose.

// UNSOURCED: waiting on the same professional sign-off as the dosing figures.
// They only decide which sentence is shown, never an amount or a swim call.
export const HEAVY_RAIN_MM = 20;
export const HOT_DAY_C = 35;

const dayOf = (d) => new Date(`${d}T12:00:00Z`);
const fmt = (date, opts) => new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', ...opts }).format(dayOf(date));
export const weekday = (date) => fmt(date, { weekday: 'long' });
export const shortDay = (date) => fmt(date, { weekday: 'short' });
export const longDate = (date) => fmt(date, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');

// Calendar day in the pool's own time zone, as YYYY-MM-DD.
export function localDay(when, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(when));
}

// Past rain is measured over the 24 hours to 9am, as the Bureau records it, so
// a reading dated Wednesday is mostly Tuesday's rain. Say the morning, not the day.
export const rainUpTo = (date) => `${weekday(date)} morning`;

// WMO weather code → the picture and the word.
export function sky(code) {
  if (code === null || code === undefined) return { icon: 'cloud', word: 'No detail' };
  if (code <= 1) return { icon: 'sun', word: 'Sunny' };
  if (code === 2) return { icon: 'partly', word: 'Partly cloudy' };
  if (code === 3) return { icon: 'cloud', word: 'Cloudy' };
  if (code <= 48) return { icon: 'cloud', word: 'Fog' };
  if (code <= 57) return { icon: 'rain', word: 'Drizzle' };
  if (code <= 67) return { icon: 'rain', word: 'Rain' };
  if (code <= 77) return { icon: 'cloud', word: 'Snow' };
  if (code <= 82) return { icon: 'rain', word: 'Showers' };
  if (code <= 86) return { icon: 'cloud', word: 'Snow showers' };
  return { icon: 'storm', word: 'Thunderstorm' };
}

export function splitDays(days, today) {
  return {
    past: (days || []).filter((d) => d.date < today).slice(-7),
    next: (days || []).filter((d) => d.date >= today).slice(0, 7),
  };
}

// The wettest day since the last test. The test's own day is left out: a daily
// total can't say whether the rain came before or after it.
export function heavyRainSince(days, testedDay, today) {
  const wet = (Array.isArray(days) ? days : [])
    .filter((d) => d.date < today && (!testedDay || d.date > testedDay) && d.rain >= HEAVY_RAIN_MM)
    .sort((a, b) => b.rain - a.rain)[0];
  return wet ?? null;
}

const mm = (n) => `${Math.max(1, Math.round(n))} mm`;

// One line at the top of the card: the thing worth knowing today.
export function weatherLine({ days, today, testedDay }) {
  const { next } = splitDays(days, today);
  const fell = heavyRainSince(days, testedDay, today);
  if (fell) {
    return { kind: 'fell', title: `About ${mm(fell.rain)} of rain up to ${rainUpTo(fell.date)}`, body: testedDay ? 'That was after your last test, so the readings may have moved.' : 'Test before anyone swims.' };
  }
  const soon = next.find((d) => d.rain >= HEAVY_RAIN_MM);
  if (soon) {
    const when = soon.date === today ? 'today' : `on ${weekday(soon.date)}`;
    return { kind: 'coming', title: `Heavy rain forecast ${when}`, body: `About ${mm(soon.rain)}. Check the water level can take it, and test once it has passed.` };
  }
  const hot = next.find((d) => d.max >= HOT_DAY_C);
  if (hot) {
    return { kind: 'hot', title: `${hot.max}° forecast ${hot.date === today ? 'today' : `on ${weekday(hot.date)}`}`, body: 'Heat, sun and swimmers all use up chlorine. Test before the pool gets busy.' };
  }
  return { kind: 'settled', title: 'No heavy rain or extreme heat in sight', body: 'Keep to your usual test day.' };
}

// Plain sentence for one day: the tap detail, and what a screen reader hears.
export function dayText(d, today) {
  const isPast = d.date < today;
  const bits = d.code === null || d.code === undefined ? [] : [sky(d.code).word];
  if (d.max !== null) bits.push(`${d.max}°`);
  const wet = d.rain >= 0.5;
  if (d.rain === null) bits.push('rain not known');
  else if (isPast) bits.push(wet ? `about ${mm(d.rain)} of rain in the 24 hours to 9am` : 'no rain in the 24 hours to 9am');
  else if (d.date === today) bits.push(wet ? `${mm(d.rain)} of rain still to come` : 'no more rain forecast');
  else bits.push(wet ? `${mm(d.rain)} of rain forecast` : 'no rain forecast');
  return bits.join(', ');
}
