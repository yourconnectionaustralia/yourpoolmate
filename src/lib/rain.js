// File: src/lib/rain.js
//
// "It's rained heavily": the owner tells the app, and the app stops trusting
// the last test until there is a new one.
//
// Heavy rain dilutes chlorine, moves pH and washes dirt in, so a swim call or
// a dose worked out from a test before the rain is out of date. The app may
// ask, when the weather for their postcode shows heavy rain (src/lib/weather.js),
// but only the owner's tap counts: rain can miss a street. It is saved as a pool
// event (type 'heavy_rain', no new table), and the next test clears it.

export const RAIN_TYPE = 'heavy_rain';
const GIVE_UP_AFTER_DAYS = 14; // after this the plain "last tested" banner takes over

export function rainEventFor(when = new Date()) {
  return { type: RAIN_TYPE, title: 'Heavy rain', notes: 'Test again before swimming or adding anything', date: when.toISOString() };
}

// The rain the last test does not know about, or null.
export function rainSince(events, lastTestIso, now = new Date()) {
  const tested = lastTestIso ? new Date(lastTestIso).getTime() : -Infinity;
  const nowMs = now.getTime();
  return (events || [])
    .filter((e) => e.type === RAIN_TYPE)
    .map((e) => ({ event: e, at: new Date(e.date).getTime() }))
    .filter((e) => Number.isFinite(e.at) && e.at <= nowMs && e.at > tested && nowMs - e.at <= GIVE_UP_AFTER_DAYS * 864e5)
    .sort((a, b) => b.at - a.at)[0]?.event ?? null;
}

export const RAIN_STEPS = [
  { key: 'clear', title: 'Clear it out', body: 'Scoop the leaves and empty the skimmer basket.' },
  { key: 'level', title: 'Check the water level', body: 'It should sit about halfway up the skimmer opening. If it is over the top, lower it before you add anything.' },
  { key: 'pump', title: 'Run the pump', body: 'Rainwater sits on top. Let it mix through for a few hours first.' },
  { key: 'test', title: 'Test, then follow the new plan', body: 'Chlorine and pH are the two that matter most before a swim.' },
];

export const FLOOD_LINE = 'If floodwater or muddy run-off got in, keep everyone out and get advice from your council or a pool professional first.';

export const RAIN_PROMPT = {
  kind: 'rain',
  title: 'Test again after the rain',
  body: 'This plan was worked out before it rained. A new test gives you amounts you can trust.',
};

// The plan as it should be shown while rain is waiting on a test. A "don't
// swim" call is never softened; anything milder becomes "test first".
export function planAfterRain(plan, rain) {
  if (!plan || !rain) return plan;
  const swim = plan.swim.tone === 'wait' ? plan.swim : {
    tone: 'stale',
    why: 'rain',
    title: 'Test before anyone swims',
    detail: 'Heavy rain can dilute the chlorine and wash dirt in, so your last test may be out of date.',
  };
  return { ...plan, swim, rain };
}
