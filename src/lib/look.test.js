// The app's look (Dec 2026): the promises that keep it clean and readable, plus
// the two small helpers behind the reading bars and the Ask Mate line.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fixerQuestion, homeQuestion, planQuestion } from './askPrompts.js';
import { readingGauge } from './readingGauge.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the reading marker sits in the green stretch only when the reading is in range', () => {
  const range = { lo: 7.2, hi: 7.6 };
  const at = (v) => readingGauge(v, range);
  for (const v of [7.2, 7.4, 7.6]) assert.ok(at(v).left >= at(v).from && at(v).left <= at(v).to, `${v}`);
  for (const v of [6.2, 7.1]) assert.ok(at(v).left < at(v).from, `${v}`);
  for (const v of [7.7, 9]) assert.ok(at(v).left > at(v).to, `${v}`);
  for (const v of [0, 500]) assert.ok(at(v).left >= 3 && at(v).left <= 97, 'stays on the bar');
});

test('no marker for a reading that was not taken or has no range', () => {
  assert.equal(readingGauge(null, { lo: 1, hi: 3 }), null);
  assert.equal(readingGauge(2, undefined), null);
  assert.equal(readingGauge(2, { lo: 3, hi: 3 }), null);
  assert.equal(readingGauge(50, { lo: 0, hi: 100 }).from, 0);
});

test('Ask Mate offers the question that fits what is on screen', () => {
  assert.match(homeQuestion({ rain: true, tone: 'good' }), /heavy rain/);
  assert.match(homeQuestion({ tone: 'wait' }), /can't we swim/);
  assert.match(homeQuestion({ tone: 'stale' }), /test before we swim/);
  assert.equal(homeQuestion({ tone: 'good', next: { action: 'Raise pH' } }), 'Why do I need to raise pH?');
  assert.match(homeQuestion({ tone: 'good' }), /keep the water/);
  assert.equal(planQuestion({ action: 'Lower pH' }), 'How do I safely lower pH?');
  assert.match(planQuestion(null), /test again/);
  assert.match(fixerQuestion('Green water'), /Green water/);
});

test('a question from another screen fills the box and is never sent for the owner', () => {
  const mate = read('../components/AskMate.jsx');
  assert.match(mate, /useState\(initialDraft\)/);
  assert.doesNotMatch(mate, /ask\(initialDraft/);
});

test('frosted menus stay legible, and turn solid when asked', () => {
  for (const css of [read('../look.css'), read('../../marketing/index.html'), read('../../marketing/site.css')]) {
    const alphas = [...css.matchAll(/--(?:glass|glass-sheet|sheet): rgba\(255, ?255, ?255, ?(0?\.\d+)\)/g)].map((m) => Number(m[1]));
    assert.ok(alphas.length > 0);
    for (const a of alphas) assert.ok(a >= 0.8, `menu white is ${a}`);
    assert.match(css, /prefers-reduced-transparency: reduce/);
    assert.match(css, /@supports not/);
  }
});

test('the app stays plain: no pictures or textures behind its screens', () => {
  for (const f of ['../look.css', '../components/AuthScreen.module.css', '../components/AppSkeleton.module.css']) {
    assert.doesNotMatch(read(f), /url\([^)]*\.(webp|jpe?g|png)/, f);
  }
});

test('the homepage opens on the name, with the start button straight after it', () => {
  const html = read('../../marketing/index.html');
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]+>/g, '');
  assert.equal(h1, 'Your Pool Mate');
  const hero = html.slice(html.indexOf('</h1>'), html.indexOf('id="dose-check"'));
  assert.match(hero, /data-cta="hero"/);
});
