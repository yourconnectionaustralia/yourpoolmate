// File: src/lib/doseCheck.js
//
// The dose check at the top of the marketing homepage. It runs the app's own
// plan (src/lib/plan.js), so a visitor who signs up and enters the same four
// numbers gets the same swim call, the same order and the same amounts.
// Nothing is worked out here: this only picks out what the page shows.

import { buildPlan, everydayName, isBuyable, planContext, POISONS_LINE } from './plan.js';

export { POISONS_LINE };

export const DOSE_CHECK_START = { volumeL: 50000, pH: 7.8, freeChlor: 0.8, alkalinity: 70, saltPool: false };

const EFFECT = {
  alkalinity: { low: 'Brings alkalinity up so pH holds steady', high: 'Brings alkalinity down' },
  pH: { low: 'Brings pH up to the middle of the range', high: 'Brings pH down to the middle of the range' },
  freeChlor: { low: 'Brings chlorine up so the water is sanitised', high: 'Keep everyone out until it is back under 5 ppm' },
};

export function doseCheck({ volumeL, pH, freeChlor, alkalinity, saltPool = false }, now = new Date()) {
  const ctx = planContext({
    pool: { volumeL, sanitiser: saltPool ? 'Saltwater chlorinator' : 'Chlorine (granular/liquid)' },
    now,
  });
  const plan = buildPlan({ pH, freeChlor, alkalinity, createdAt: now.toISOString() }, ctx, now);
  const states = Object.fromEntries(plan.rows.map((r) => [r.key, r.state]));
  const alkOff = states.alkalinity === 'low' || states.alkalinity === 'high';
  return {
    score: plan.score,
    tone: plan.swim.tone,
    title: plan.swim.title,
    detail: plan.swim.detail,
    states,
    steps: plan.steps.map((s) => {
      // High alkalinity comes down over days, not in one pour. A single total on a
      // public page reads as one dose, so the page says how instead of how much.
      if (s.key === 'alkalinity' && s.state === 'high') {
        return { key: s.key, amount: null, product: null, text: 'Lower alkalinity in small stages', why: 'A little acid at a time, re-testing pH in between. Too much at once can crash pH', or: null, retestFirst: false };
      }
      const [first, second] = s.options;
      const buy = isBuyable(first);
      const other = buy ? null : s.options.find(isBuyable);
      return {
        key: s.key,
        amount: buy ? first.amount : null,
        product: buy ? everydayName(first.name) : null,
        text: buy ? null : (s.key === 'freeChlor' && s.state === 'low' ? 'Turn the chlorinator up' : 'Let the sun bring it down'),
        why: EFFECT[s.key]?.[s.state] ?? s.action,
        or: s.state === 'high' && s.key === 'freeChlor' ? null : buy && second && isBuyable(second) ? `${second.amount} ${everydayName(second.name)}` : other ? `${other.amount} ${everydayName(other.name)}` : null,
        retestFirst: s.key === 'pH' && alkOff,
      };
    }),
  };
}
