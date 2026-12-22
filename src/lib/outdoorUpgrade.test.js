import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildPlan, planContext } from './plan.js';
import { planAfterRain, rainEventFor, rainSince } from './rain.js';
import { barrierNote, isSafetyCheck, yardList, YARD_CHECKS } from './yardChecks.js';
import { careEventFor } from './equipmentCare.js';
import { volumeIssue } from './volumeCheck.js';
import { eventLabel } from './recordExport.js';
import { SEASONAL_TIPS } from '../app/data/season.js';

const now = new Date('2026-12-15T07:00:00Z');
const ago = (days) => new Date(now.getTime() - days * 864e5);
const ctx = planContext({ pool: { volumeL: 50000, sanitiser: 'Chlorine (granular/liquid)' }, postcode: '3144', now });
const planFor = (r) => buildPlan({ createdAt: ago(1).toISOString(), freeChlor: 2.5, pH: 7.4, alkalinity: 100, ...r }, ctx, now);

test('rain counts only when it is newer than the last test, and a new test clears it', () => {
  const rain = rainEventFor(ago(0.5));
  assert.equal(rainSince([rain], ago(1).toISOString(), now), rain);
  assert.equal(rainSince([rain], ago(0.1).toISOString(), now), null);
  assert.equal(rainSince([rainEventFor(ago(20))], ago(30).toISOString(), now), null);
  assert.equal(rainSince([], null, now), null);
});

test('rain turns a safe call into test first, and never softens a no-swim', () => {
  const rain = rainEventFor(ago(0.5));
  const safe = planFor({});
  assert.equal(safe.swim.tone, 'good');
  assert.equal(planAfterRain(safe, rain).swim.tone, 'stale');
  const bad = planFor({ freeChlor: 0.4 });
  assert.equal(bad.swim.tone, 'wait');
  assert.deepEqual(planAfterRain(bad, rain).swim, bad.swim);
  assert.equal(planAfterRain(safe, null), safe);
});

test('yard checks come back when due, and a gate check is labelled in the record', () => {
  assert.equal(yardList([], now).todo.length, YARD_CHECKS.length);
  const gate = YARD_CHECKS[0];
  assert.deepEqual(yardList([careEventFor(gate, ago(2))], now).done.map((r) => r.task.key), ['gate']);
  assert.ok(yardList([careEventFor(gate, ago(31))], now).todo.some((r) => r.task.key === 'gate'));
  // "Emptied the skimmer basket" ticked after a test counts here too.
  const note = { type: 'job_note', title: 'Scrubbed the walls · Emptied the skimmer basket', date: ago(1).toISOString() };
  assert.ok(yardList([note], now).done.some((r) => r.task.key === 'skimmer_basket'));
  assert.equal(isSafetyCheck('care_gate'), true);
  assert.equal(eventLabel('care_gate'), 'Gate and fence check');
  assert.equal(eventLabel('care_water_level'), 'Pool check');
  assert.equal(eventLabel('care_backwash'), 'Equipment care');
  assert.equal(eventLabel('heavy_rain'), 'Heavy rain');
});

test('only Victoria gets a certificate date; nothing claims the fence complies', () => {
  assert.equal(barrierNote('VIC', '2026-03-01', now).tone, 'quiet');
  assert.match(barrierNote('VIC', '2026-03-01', now).text, /March 2030/);
  assert.equal(barrierNote('VIC', '2023-02-01', now).tone, 'soon');
  assert.equal(barrierNote('VIC', '2021-02-01', now).tone, 'overdue');
  assert.equal(barrierNote('VIC', '', now).askDate, true);
  assert.match(barrierNote('QLD', '2021-02-01', now).text, /differ by state/);
  for (const s of ['VIC', 'NSW', null]) assert.doesNotMatch(barrierNote(s, '2026-03-01', now).text, /compliant|complies/i);
});

test('volume typos are caught before they become a dose', () => {
  assert.deepEqual([volumeIssue('50').block, volumeIssue('50').suggest], [true, 50000]);
  assert.deepEqual([volumeIssue('500000').block, volumeIssue('500000').suggest], [false, 50000]);
  for (const ok of ['', 0, '20000', 50000, '120000', null]) assert.equal(volumeIssue(ok), null, String(ok));
  assert.equal(volumeIssue('-5').block, true);
  assert.equal(volumeIssue('9000000').block, true);
});

test('no seasonal tip tells owners to run under the 1 ppm the swim call needs', () => {
  const text = JSON.stringify(SEASONAL_TIPS);
  assert.doesNotMatch(text, /0\.5 ppm/);
  assert.doesNotMatch(text, /3× faster/);
});

test('the next job says what to add, big, before the button that records it', () => {
  const plan = readFileSync(new URL('../components/PlanPage.jsx', import.meta.url), 'utf8');
  assert.ok(plan.indexOf('className="plan-qty"') > 0);
  assert.ok(plan.indexOf('className="plan-qty"') < plan.indexOf('plan-dose-btn" disabled={busy}'));
  // Today names the first job and its amount on the button that opens the list.
  assert.match(readFileSync(new URL('../components/HomeCards.jsx', import.meta.url), 'utf8'), /First up: \$\{first\}/);
});

test('screens open at the top, averages are gone from Home, and the bar adds the home-bar space', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.match(read('../App.jsx'), /useLayoutEffect\(\(\) => \{ window\.scrollTo[^\n]*\[activeView\]\)/);
  for (const f of ['../components/HomeCards.jsx', '../app/pages/HealthScorePage.jsx']) assert.doesNotMatch(read(f), /climate\.(summary|sourceNote|advice)/);
  assert.match(read('../index.css'), /--mobile-nav-h: calc\(\d+px \+ env\(safe-area-inset-bottom, 0px\)\)/);
});
