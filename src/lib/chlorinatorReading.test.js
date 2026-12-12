import assert from 'node:assert/strict';
import test from 'node:test';
import { fillTestForm, phMismatch, readingLines, syncedAgo } from './chlorinatorReading.js';

const READING = {
  ph: 7.5, orp: 780, water_temp: 29, salt: null, output_percent: 50,
  production_on: true, boost_on: false, pump_on: true,
};
const EMPTY = { freeChlor: '', pH: '', alkalinity: '', salt: '' };

test('readingLines lists what the chlorinator reported, skips the rest', () => {
  const keys = readingLines(READING).map((l) => l.key);
  assert.deepEqual(keys, ['output', 'ph', 'orp', 'temp', 'pump']);
  assert.equal(readingLines(READING)[0].value, '50%');
  assert.equal(readingLines({ ...READING, production_on: false })[0].value, '50% (not producing)');
  assert.deepEqual(readingLines(null), []);
});

test('fillTestForm fills only empty boxes, salt only for salt pools', () => {
  const r = { ...READING, salt: 4200 };
  assert.deepEqual(fillTestForm(EMPTY, r, { saltPool: true }), {
    form: { ...EMPTY, pH: '7.5', salt: '4200' }, filled: ['pH', 'salt'],
  });
  assert.deepEqual(fillTestForm(EMPTY, r).filled, ['pH']);
  const typed = { ...EMPTY, pH: '7.8' };
  assert.deepEqual(fillTestForm(typed, r, { saltPool: true }).form.pH, '7.8', 'never overwrites what the owner typed');
  assert.deepEqual(fillTestForm(EMPTY, { ...READING, ph: null }).filled, []);
});

test('phMismatch speaks up only past 0.3', () => {
  assert.equal(phMismatch('7.6', 7.5), null);
  assert.match(phMismatch('7.9', 7.4), /calibration/);
  assert.equal(phMismatch('', 7.4), null);
  assert.equal(phMismatch('7.4', null), null);
});

test('syncedAgo', () => {
  const now = Date.parse('2026-12-12T10:00:00Z');
  assert.equal(syncedAgo(null, now), 'not yet');
  assert.equal(syncedAgo('2026-12-12T09:59:40Z', now), 'just now');
  assert.equal(syncedAgo('2026-12-12T09:48:00Z', now), '12 min ago');
  assert.equal(syncedAgo('2026-12-12T07:00:00Z', now), '3 hr ago');
});
