// Today's friendly line (James, 22 Dec 2026) and the Ask Mate ring's rules.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LOOK_LINES, TEST_LINES, mateHeadline, openingHeadline, testIsDue } from './mateHeadline.js';
import { buildPlan, planContext } from './plan.js';
import { planAfterRain, rainEventFor } from './rain.js';
import { RING_SPOTS, barFor, cleanSpot, countVisit, showsName } from './mateRing.js';
import { DEFAULT_NAV } from './navSlots.js';

const now = new Date('2026-12-22T03:00:00Z');
const ctx = planContext({ pool: { volumeL: 50000, sanitiser: 'Chlorine (granular/liquid)' }, postcode: '3144', now });
const say = (r, { days = 0.1, rain = false, ...rest } = {}) => {
  const t = { createdAt: new Date(now - days * 864e5).toISOString(), freeChlor: 2.4, pH: 7.4, alkalinity: 100, ...r };
  const built = buildPlan(t, ctx, now);
  const plan = rain ? planAfterRain(built, rainEventFor(now)) : built;
  return { plan, ...mateHeadline({ plan, test: t, name: 'Sam Taylor', ...rest }) };
};

test("low chlorine reads the way James wrote it", () => {
  const s = say({ freeChlor: 0.8 });
  assert.equal(s.title, "Hey Sam, the chlorine's a little low.");
  assert.equal(s.next, "Let's get that sorted first.");
  assert.equal(s.plan.swim.title, "Don't swim yet");
});

test('it never plays down a bad reading', () => {
  assert.match(say({ freeChlor: 0.2 }).title, /too low/);
  assert.match(say({ freeChlor: 8 }).title, /too high/);
  assert.match(say({ freeChlor: 8 }).next, /before anyone gets in/);
  assert.match(say({ pH: 8.2 }).title, /pH is too high/);
  assert.match(say({ pH: 7.7 }).title, /pH is a little high/);
  assert.match(say({ poolLook: 'green' }).title, /looking green/);
  assert.match(say({ freeChlor: null }).title, /missing a chlorine reading/);
  assert.match(say({}, { days: 20 }).title, /another test/);
  assert.match(say({}, { rain: true }).title, /rain changes things/);
  assert.match(say({ freeChlor: 0.8 }, { rain: true }).next, /test again first/);
});

test('it only sounds happy when the swim call is good', () => {
  for (const fc of [null, 0, 0.5, 0.9, 1, 2, 3, 5, 5.1, 9]) for (const pH of [null, 6.8, 7.1, 7.2, 7.6, 7.7, 8.4]) for (const poolLook of [null, 'green', 'cloudy']) for (const rain of [false, true]) {
    const s = say({ freeChlor: fc, pH, poolLook }, { rain });
    assert.ok(s.plan.swim.why, 'every call says why');
    assert.equal(/looking good/.test(s.title), s.plan.swim.tone === 'good', JSON.stringify({ fc, pH, poolLook, rain }));
  }
});

test('with every job ticked it says so, and still sends them to a new test', () => {
  const s = say({ freeChlor: 0.8 }, { allIn: true });
  assert.match(s.title, /jobs done/);
  assert.match(s.next, /test again before anyone gets in/);
  assert.equal(s.plan.swim.title, "Don't swim yet");
});

test('no name, no test: still a sentence', () => {
  assert.equal(mateHeadline().title, "Hey there, let's check the water.");
});

test('opening the app never brings up the last test, and never sounds like an all-clear', () => {
  for (const r of [{ freeChlor: 0.2 }, { freeChlor: 8 }, { pH: 8.2 }, { poolLook: 'green' }, {}]) for (const due of [true, false]) for (let turn = 0; turn < 8; turn++) {
    const { plan } = say(r);
    const o = openingHeadline({ plan, name: 'Sam Taylor', due, turn });
    assert.match(o.title, /^Hey Sam, /);
    assert.doesNotMatch(`${o.title} ${o.next}`, /chlorine|pH|green|cloudy|too low|too high|looking good|safe|swim|undefined/);
  }
  assert.equal(openingHeadline({ name: 'Sam' }).title, "Hey Sam, how's the pool looking?");
  assert.equal(openingHeadline({ due: true }).title, 'Hey there, time for a test.');
});

test('the opening lines take turns', () => {
  for (const [lines, due] of [[LOOK_LINES, false], [TEST_LINES, true]]) {
    const seen = lines.map((_, turn) => openingHeadline({ due, turn }).title);
    assert.equal(new Set(seen).size, lines.length);
    assert.equal(openingHeadline({ due, turn: lines.length }).title, seen[0]);
  }
});

test('it asks for a test only when one is due', () => {
  const { plan } = say({ freeChlor: 0.8 });
  assert.equal(testIsDue({ plan, prompt: { kind: 'upcoming', days: 3 } }), false);
  assert.equal(testIsDue({ plan, prompt: { kind: 'upcoming', days: 0 } }), true);
  assert.equal(testIsDue({ plan, prompt: { kind: 'stale' } }), true);
  assert.equal(testIsDue({ plan, retest: { kind: 'now' } }), true);
  assert.equal(testIsDue({ plan, prompt: { kind: 'stale' }, retest: { kind: 'wait' } }), false);
  assert.equal(testIsDue({ plan: say({}, { days: 20 }).plan }), true);
  assert.match(openingHeadline({ plan: say({ freeChlor: 0.8 }, { rain: true }).plan }).title, /rain changes things/);
});

test('the swim call is always on Today in full, beside the friendly line', () => {
  const home = readFileSync(new URL('../app/pages/HealthScorePage.jsx', import.meta.url), 'utf8');
  const hero = home.slice(home.indexOf('className={`card swim-hero'), home.indexOf('<NextJob'));
  assert.match(hero, /<h1 className="hero-title">\{say\.title\}<\/h1>/);
  assert.match(hero, /id="swim-title" className=\{`swim-pill swim-pill-\$\{tone\}`\}[\s\S]*?\{plan\.swim\.title\}/);
});

test('a later job shows its safety note before it can be ticked', () => {
  const plan = readFileSync(new URL('../components/PlanPage.jsx', import.meta.url), 'utf8');
  assert.match(plan, /className="tick-box"[^\n]*expanded \? run\([^\n]*: setOpen\(true\)/);
});

test('the ring shows its name for three visits, then shrinks', () => {
  const make = () => { const box = {}; return { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; } }; };
  const store = make();
  assert.deepEqual([1, 2, 3, 4, 5].map(() => showsName(countVisit(store, make()))), [true, true, true, false, false]);
  const sitting = make();
  assert.equal(countVisit(store, sitting), countVisit(store, sitting));
  assert.equal(countVisit({ getItem() { throw new Error('private'); } }), 1);
});

test('Ask Mate is on the bar only when the ring is hidden', () => {
  assert.deepEqual(barFor(DEFAULT_NAV, 'br'), ['health', 'history', 'plan']);
  assert.equal(barFor(DEFAULT_NAV, 'off'), DEFAULT_NAV);
  assert.deepEqual(barFor(['chat', 'plan', 'shed'], 'tr'), ['history', 'plan', 'shed']);
  assert.equal(cleanSpot('middle'), 'br');
  assert.ok(RING_SPOTS.some((s) => s.spot === 'off'));
});
