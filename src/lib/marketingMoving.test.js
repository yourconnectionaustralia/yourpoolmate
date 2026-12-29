// The moving drawings on the homepage: they must agree with the app, and
// nobody should be stuck with movement they didn't ask for.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { doseCheck } from './doseCheck.js';

const read = (f) => readFileSync(new URL(`../../marketing/${f}`, import.meta.url), 'utf8');
const html = read('index.html');
const js = read('moving.js');
const summer = new Date('2027-01-15T02:00:00Z');
const at = (freeChlor) => doseCheck({ volumeL: 50000, pH: 7.4, freeChlor, alkalinity: 100 }, summer);

test('the drawings are on the page, with something to see before the script runs', () => {
  assert.match(html, /<script type="module" src="\/moving\.js">/);
  for (const id of ['dip-pool', 'how-film', 'week-pool', 'week']) assert.ok(html.includes(`id="${id}"`), id);
  for (const [, dep] of js.matchAll(/from '\/(tools\/lib\/[^']+)'/g)) assert.ok(existsSync(new URL(`../../marketing/${dep}`, import.meta.url)), dep);
  assert.ok(html.indexOf('class="yard"') < html.indexOf('id="how-film" hidden'));
});

test('amounts come from the dose check, never typed into the drawings', () => {
  assert.match(js, /import \{ doseCheck \} from '\/tools\/lib\/doseCheck\.js'/);
  assert.doesNotMatch(js, /\d (mL|kg|g|L)\b/);
});

test('the hot week tells the truth: fine until Friday, one dose, fine again', () => {
  const ppm = JSON.parse(js.match(/PPM = (\[[^\]]+\])/)[1]);
  assert.deepEqual(ppm.map((v) => at(v).tone), ['good', 'good', 'good', 'good', 'wait', 'good']);
  assert.deepEqual(at(ppm[4]).steps.map((s) => s.key), ['freeChlor']);
  assert.ok(html.includes(`id="week-ppm">${ppm[0].toFixed(1)}<`));
  assert.ok(html.includes(`id="week-call">${at(ppm[0]).title}<`));
  assert.equal((html.match(/name="day"/g) || []).length, ppm.length);
});

test('swimmers only get in on a good call, and someone still has to watch them', () => {
  assert.match(js, /const good = \(\) => verdict\.dataset\.tone === 'good'/);
  assert.match(js, /checks\[day\]\.tone !== 'good' \? \[\]/);
  assert.match(js, /Someone still has to watch them/);
});

test('whatever plays by itself can be paused, and stays still when asked', () => {
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.equal((js.match(/!begun && !calm\.matches/g) || []).length, 2);
  assert.match(html, /data-pause>/);
  assert.match(html, /id="week-play"/);
  assert.doesNotMatch(js.replace(/^\s*\/\/.*$/gm, ''), /[–—]/);
});
