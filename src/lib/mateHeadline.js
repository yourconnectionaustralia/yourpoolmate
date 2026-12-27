// The big line on Today, the way a mate would say it.
//
// When the app is opened it asks after the pool, or says it's time for a test
// (openingHeadline). It does not bring up what was wrong last time (James,
// 26 Dec 2026). Straight after a new test it gives the result: "Hey Sam, the
// chlorine's a little low." (mateHeadline).
//
// Neither replaces the swim call: "Don't swim yet" always shows in its own label.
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

// One of these each time the app is opened, in turn. They sit beside whatever the
// swim call is, so none of them may say or hint that the water is fine.
export const LOOK_LINES = [
  ["how's the pool looking?", "Have a look at the water, then see what's on today."],
  ["how's the water today?", 'Clear water is a good start. A test tells you the rest.'],
  ['good to see you.', "Here's where the pool's at."],
  ['been out to the pool today?', "Check the skimmer basket while you're there."],
];
export const TEST_LINES = [
  ['time for a test.', "Two minutes and you'll know where you stand."],
  ["let's check the water.", 'A quick test tells you what to add, if anything.'],
  ['got two minutes for a test?', 'Take a photo, say it or type it in.'],
  ["the pool's due for a test.", 'The numbers drift from week to week.'],
];

// Is a new test the thing to ask for? Not in the day after a dose, while it mixes.
export function testIsDue({ plan = null, prompt = null, retest = null } = {}) {
  if (retest) return retest.kind === 'now';
  return ['stale', 'no-chlorine', 'none'].includes(plan?.swim?.why)
    || prompt?.kind === 'stale' || (prompt?.kind === 'upcoming' && prompt.days <= 0);
}

export function openingHeadline({ plan = null, name = '', due = false, turn = 0 } = {}) {
  const lines = due ? TEST_LINES : LOOK_LINES;
  // Rain since the last test is news, not an old reading, so it goes first.
  const [say, next] = plan?.rain ? words({ swim: { why: 'rain' } }) : lines[turn % lines.length];
  return { title: `Hey ${firstNameFromDisplayName(name) || 'there'}, ${say}`, next };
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
