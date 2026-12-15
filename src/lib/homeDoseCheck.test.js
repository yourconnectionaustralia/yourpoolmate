// The homepage dose check must give the app's own answer, and the page keeps
// the brand rules James set (Dec 2026).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { TOOL_MODULES } from '../../scripts/tool-modules.js';
import { DOSE_CHECK_START, doseCheck } from './doseCheck.js';
import { buildPlan, planContext } from './plan.js';

const html = readFileSync(new URL('../../marketing/index.html', import.meta.url), 'utf8');
const visible = html.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '');
const summer = new Date('2026-12-15T02:00:00Z');

test('every module the dose check needs is mirrored, byte for byte', () => {
  for (const file of TOOL_MODULES) {
    const src = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.equal(readFileSync(new URL(`../../marketing/tools/lib/${file}`, import.meta.url), 'utf8'), src, file);
    for (const [, dep] of src.matchAll(/from '\.\/([\w]+\.js)'/g)) assert.ok(TOOL_MODULES.includes(dep), `${file} needs ${dep}`);
  }
});

test('same call, order and amounts as the app across a spread of pools', () => {
  let checked = 0;
  for (const volumeL of [12000, 50000, 95000]) for (const pH of [6.8, 7.4, 8.2]) for (const freeChlor of [0, 2, 6]) for (const alkalinity of [40, 100]) for (const saltPool of [true, false]) {
    const input = { volumeL, pH, freeChlor, alkalinity, saltPool };
    const ctx = planContext({ pool: { volumeL, sanitiser: saltPool ? 'Saltwater chlorinator' : 'Chlorine (granular/liquid)' }, postcode: '3144', now: summer });
    const plan = buildPlan({ pH, freeChlor, alkalinity, createdAt: summer.toISOString() }, ctx, summer);
    const r = doseCheck(input, summer);
    assert.equal(r.title, plan.swim.title);
    assert.deepEqual(r.steps.map((s) => s.key), plan.steps.map((s) => s.key));
    r.steps.forEach((s, i) => { if (s.amount) assert.equal(s.amount, plan.steps[i].options[0].amount); });
    checked += 1;
  }
  assert.equal(checked, 108);
});

test('high alkalinity never shows one big acid total on the public page', () => {
  const alk = doseCheck({ ...DOSE_CHECK_START, alkalinity: 180, pH: 7 }, summer).steps[0];
  assert.equal(alk.amount, null);
  assert.match(alk.text, /small stages/);
});

test('the page shows the engine\'s own answer before any script runs', () => {
  const r = doseCheck(DOSE_CHECK_START, summer);
  assert.ok(visible.includes(r.title));
  for (const s of r.steps) assert.ok(visible.includes(`<b>${s.amount}</b> ${s.product}`), s.key);
});

test('brand rules: one h1, no emoji, no em or en dashes, no capsules, no gradient fields', () => {
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.doesNotMatch(visible, /[–—]/);
  assert.doesNotMatch(visible, /[\u{1F300}-\u{1FAFF}]/u);
  assert.doesNotMatch(html, /999px|radial-gradient/);
  assert.doesNotMatch(html, /#0E7490|Plus Jakarta|JetBrains/i); // another pool app's teal
  assert.match(visible, /doesn't decide a claim/);
  // Home pools only, and one highlighted phrase per section heading (James, 15 Dec 2026).
  assert.doesNotMatch(html, /lane/i);
  for (const [h] of visible.matchAll(/<h[12] id="(?!check-title)[\s\S]*?<\/h[12]>/g)) assert.equal((h.match(/class="hl"/g) || []).length, 1, h);
  for (const [, src] of html.matchAll(/src="(\/img\/[^"]+)"/g)) assert.ok(existsSync(new URL(`../../marketing${src}`, import.meta.url)), src);
});
