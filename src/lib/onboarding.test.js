// A new member's first few minutes: the pool questions, then the getting
// started list on Today.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { POOL_SHAPES, POOL_SURFACES, POOL_TYPES, SANITISER_TYPES } from '../app/data/poolOptions.js';
import { mateHeadline } from './mateHeadline.js';
import { showsStartList, startSteps } from './startList.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const done = (o) => startSteps(o).filter((s) => s.done).map((s) => s.id);
const pool = { volumeL: 50000 };
const now = Date.parse('2026-12-22T00:00:00Z');
const ago = (d) => new Date(now - d * 86400000).toISOString();

test('every tick comes from something really saved', () => {
  assert.deepEqual(done({}), []);
  assert.deepEqual(done({ pool }), ['pool']);
  assert.deepEqual(done({ pool, hasTest: true, plan: { swim: { tone: 'wait' }, steps: [{}] } }), ['pool', 'test']);
  assert.deepEqual(done({ pool, hasTest: true, events: [{ type: 'care_gate' }, { type: 'dose' }], equipment: [{}] }), ['pool', 'test', 'job', 'gear']);
});

test('no jobs only counts as done when the water is really good', () => {
  const plan = (tone) => ({ swim: { tone }, steps: [] });
  assert.ok(done({ hasTest: true, plan: plan('good') }).includes('job'));
  for (const tone of ['wait', 'stale', 'unknown']) assert.ok(!done({ hasTest: true, plan: plan(tone) }).includes('job'), tone);
});

test('no litres sends them to Setup, and a job cannot be opened before a test', () => {
  assert.equal(startSteps({ pool: { volumeL: 0 } })[0].view, 'setup');
  assert.equal(startSteps({ pool })[2].view, null);
  assert.equal(startSteps({ pool, hasTest: true })[2].view, 'plan');
});

test('only new members see the list, until it is done or hidden', () => {
  const steps = startSteps({ pool });
  assert.ok(showsStartList({ joined: ago(1), steps, now }));
  assert.ok(!showsStartList({ joined: ago(31), steps, now }));
  assert.ok(!showsStartList({ joined: ago(1), steps, now, hidden: true }));
  assert.ok(!showsStartList({ joined: undefined, steps, now }));
  assert.ok(!showsStartList({ joined: ago(1), steps: steps.map((s) => ({ ...s, done: true })), now }));
});

test('the welcome never covers a reading', () => {
  assert.equal(mateHeadline({ name: 'Sam', fresh: true }).title, 'Hey Sam, welcome aboard.');
  const low = { plan: { swim: { why: 'chlorine-low' }, steps: [{}] }, test: { freeChlor: 0.8 } };
  assert.match(mateHeadline({ ...low, name: 'Sam', fresh: true }).title, /chlorine/);
});

test('every answer has its own picture, and every way of chlorinating is offered', () => {
  const pictures = read('../components/PoolPictures.jsx');
  for (const name of [...POOL_TYPES, ...POOL_SHAPES, ...POOL_SURFACES]) assert.ok(pictures.includes(`'${name}': pic(`) || pictures.includes(`  ${name}: pic(`), name);
  const questions = read('../components/PoolFirstSetup.jsx');
  for (const s of SANITISER_TYPES) assert.ok(questions.includes(`value: '${s}'`), s);
});

test('litres are checked for typos before moving on', () => {
  const questions = read('../components/PoolFirstSetup.jsx');
  assert.match(questions, /volumeIssue\(value\)/);
  assert.match(questions, /<VolumeHint/);
});

test('setting up in the app can be left, and never writes over a saved pool', () => {
  const guest = read('../components/GuestOnboarding.jsx');
  assert.match(guest, />Later<\/button>/);
  assert.match(guest, /'Escape'/);
  assert.match(guest, /if \(!await loadPoolProfile\(user\.id\)\) await savePoolProfile/);
  assert.match(read('../App.jsx'), /db\.loadPoolProfile\(user\.id\)\s*\.then\(\(saved\) => \(saved \? null : db\.savePoolProfile/);
});

test('saving one choice keeps the others', () => {
  const app = read('../App.jsx');
  assert.equal(app.split('db.saveAppPrefs(').length - 1, 1);
  assert.match(app, /const prefs = \{ pins, nav: navSlots, mate: mateSpot, \.\.\.\(startHidden \? \{ start: 'hidden' \} : \{\}\), \.\.\.change \}/);
});

test('help and the tour send people to the swim label, not the score', () => {
  for (const f of ['../app/overlays/HelpSheet.jsx', '../components/AppTour.jsx']) {
    const text = read(f);
    assert.doesNotMatch(text, /swim-ready|if it's green/i, f);
    assert.match(text, /swim label|own label/, f);
  }
});

test('the red password message clears once the new password is good enough', () => {
  const auth = read('../components/AuthScreen.jsx');
  assert.match(auth, /if \(!passwordProblem\(value\)\) setError\(e => \(e === PASSWORD_RULES_ERROR \? '' : e\)\)/);
  assert.match(auth, /typeNewPassword\(e\.target\.value, setPassword\)/);
  assert.match(auth, /typeNewPassword\(e\.target\.value, setNewPassword\)/);
});
