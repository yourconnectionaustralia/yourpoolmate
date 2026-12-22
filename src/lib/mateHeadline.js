// The big line on Today, the way a mate would say it: "Hey Sam, the chlorine's
// a little low." with "Let's get that sorted first." under it (James, 22 Dec 2026).
// It is worked out from the same swim call and readings as everything else, and
// it never replaces the call: "Don't swim yet" always shows in its own label.
import { firstNameFromDisplayName } from './greeting.js';

const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

const TICKED_OFF = ['chlorine-low', 'look', 'ph', 'score'];

function words(plan, test, allIn) {
  // The swim call beside it still says to stay out until a new test.
  if (allIn && TICKED_OFF.includes(plan?.swim?.why)) return ["that's today's jobs done.", 'Give it time to mix, then test again before anyone gets in.'];
  const fc = num(test?.freeChlor);
  const ph = num(test?.pH);
  const fix = "Let's get that sorted first.";
  switch (plan?.swim?.why) {
    case 'chlorine-low': return [`the chlorine's ${fc < 0.5 ? 'too low' : 'a little low'}.`, fix];
    case 'chlorine-high': return ["the chlorine's too high.", 'Give it time to come down before anyone gets in.'];
    case 'look': return [`the water's looking ${test?.poolLook === 'green' ? 'green' : 'cloudy'}.`, "Let's clear that up first."];
    case 'no-chlorine': return ["we're missing a chlorine reading.", 'Test that before anyone gets in.'];
    case 'ph': {
      const small = ph >= 7 && ph <= 7.8;
      return [`the pH is ${small ? 'a little' : 'too'} ${ph < 7.2 ? 'low' : 'high'}.`, fix];
    }
    case 'score': return ['the water needs some work.', "Let's take it one job at a time."];
    case 'stale': return ["it's time for another test.", 'The numbers may have drifted since the last one.'];
    case 'rain': return ['that rain changes things.', "Let's test before anyone gets in."];
    case 'good': return ["the water's looking good.", plan.steps?.length && !allIn ? 'A small job or two will keep it that way.' : 'Nothing to add today.'];
    default: return ["let's check the water.", 'A two-minute test tells you where you stand.'];
  }
}

// allIn: every step has been added or skipped, and something really went in.
export function mateHeadline({ plan = null, test = null, name = '', allIn = false, fresh = false } = {}) {
  const first = firstNameFromDisplayName(name);
  // A new member with no test yet. Never said over a reading.
  const [say, next] = fresh && !plan?.swim && !test ? ['welcome aboard.', 'A two-minute test tells you where you stand.'] : words(plan, test, allIn);
  return {
    title: `Hey ${first || 'there'}, ${say}`,
    // On hold for rain, whatever was wrong before it.
    next: plan?.rain && plan.swim.why !== 'rain' ? 'The rain may have changed it, so test again first.' : next,
  };
}
