import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  calciumBand,
  calculateScore,
  includeCalciumInActions,
  isVinylLiner,
} from './healthScore.js';
import { appSource } from '../testing/appSource.js';

const BALANCED = {
  freeChlor: 2,
  pH: 7.4,
  alkalinity: 100,
  cyanuricAcid: 40,
  calciumHardness: 300,
};

test('vinyl is the only soft surface in Setup', () => {
  assert.equal(isVinylLiner('Vinyl liner'), true);
  assert.equal(isVinylLiner('vinyl liner'), true);
  assert.equal(isVinylLiner('Fibreglass'), false);
  assert.equal(isVinylLiner('Pebble / pebblecrete'), false);
  assert.equal(isVinylLiner('Concrete / rendered'), false);
  assert.equal(isVinylLiner('Fully tiled'), false);
  assert.equal(isVinylLiner('Painted concrete'), false);
  assert.equal(isVinylLiner('Other'), false);
  assert.equal(isVinylLiner(''), false);
  assert.equal(isVinylLiner(null), false);
});

test('vinyl widens the low side and keeps the high cap', () => {
  assert.deepEqual(calciumBand('Vinyl liner'), { lo: 0, hi: 400, target: 'up to 400' });
  assert.deepEqual(calciumBand('Pebble / pebblecrete'), { lo: 200, hi: 400, target: '200–400' });
  assert.deepEqual(calciumBand('Fibreglass'), calciumBand('Concrete / rendered'));
});

test('low calcium does not tank a vinyl score and does not raise an action', () => {
  const low = { ...BALANCED, calciumHardness: 80 };
  assert.equal(calculateScore(low, 'Chlorine (granular/liquid)', null, 'Vinyl liner'), 100);
  assert.equal(calculateScore(low, 'Chlorine (granular/liquid)', null, 'Pebble / pebblecrete') < 100, true);
  assert.equal(calculateScore(low, 'Chlorine (granular/liquid)', null, 'Fibreglass'),
    calculateScore(low, 'Chlorine (granular/liquid)', null, 'Concrete / rendered'));
  assert.equal(includeCalciumInActions('low', 'Vinyl liner'), false);
  assert.equal(includeCalciumInActions('low', 'Pebble / pebblecrete'), true);
  assert.equal(includeCalciumInActions('low', 'Fibreglass'), true);
  assert.equal(includeCalciumInActions('ok', 'Vinyl liner'), false);
});

test('high calcium still scores and still actions on vinyl', () => {
  const high = { ...BALANCED, calciumHardness: 520 };
  const vinyl = calculateScore(high, 'Saltwater chlorinator', null, 'Vinyl liner');
  const pebble = calculateScore(high, 'Saltwater chlorinator', null, 'Pebble / pebblecrete');
  assert.equal(vinyl, pebble);
  assert.equal(vinyl < 100, true);
  assert.equal(includeCalciumInActions('high', 'Vinyl liner'), true);
  assert.equal(includeCalciumInActions('high', 'Fully tiled'), true);
});

test('in-range calcium matches across surfaces', () => {
  assert.equal(
    calculateScore(BALANCED, 'Chlorine (granular/liquid)', null, 'Vinyl liner'),
    calculateScore(BALANCED, 'Chlorine (granular/liquid)', null, 'Pebble / pebblecrete'),
  );
});

test('live app greets only on the Health Score header and softens vinyl calcium', () => {
  const app = appSource();
  const chart = readFileSync(new URL('../components/WaterTrendChart.jsx', import.meta.url), 'utf8');

  // A small greeting above the swim call, on both the scored and empty home screens.
  const headers = app.match(/<p className="home-greeting">\{greeting\}<\/p>/g);
  assert.equal(headers?.length, 2);
  assert.match(app, /function formatRelative[\s\S]*?function melbourneGreeting/);
  assert.match(app, /<h1 className="page-title">Water Tests<\/h1>/);
  assert.match(app, /<h1 className="page-title">Chemistry log<\/h1>/);
  assert.match(app, /<h1 className="page-title">Pool setup<\/h1>/);
  assert.match(app, /<h1 className="page-title">Profile<\/h1>/);
  assert.match(app, /<HealthScorePage[\s\S]*?user=\{user\}/);
  assert.match(app, /test\?\.healthScore \?\? calculateScore\(test, sanitiser, saltRange, surface, \{ hasCover \}\)/);
  assert.doesNotMatch(app, /isVinylLiner\(surface\)\) return calculateScore/);
  const plan = readFileSync(new URL('./plan.js', import.meta.url), 'utf8');
  assert.match(plan, /includeCalciumInActions\(statuses\[key\], ctx\.surface\)/);
  assert.match(app, /calculateScore\(data, pool\?\.sanitiser, saltRange, pool\?\.surface, \{ hasCover: pool\?\.hasCover \}\)/);
  assert.match(app, /Enter Test Results/);
  assert.match(app, /Read my test strip/);
  assert.match(app, /Scan test results/);
  assert.match(app, /Speak results/);
  assert.match(chart, /idealLabel: calciumBand\.target/);
});

test('calcium alone: vinyl low is full marks, hard surface is not', () => {
  const only = { calciumHardness: 50 };
  assert.equal(calculateScore(only, null, null, 'Vinyl liner'), 100);
  assert.equal(calculateScore(only, null, null, 'Pebble / pebblecrete'), 0);
});

test('a cover makes stabiliser optional; high stabiliser still counts', () => {
  const noCya = { ...BALANCED, cyanuricAcid: 0 };
  assert.equal(calculateScore(noCya, 'Chlorine', null, 'Pebblecrete', { hasCover: true }), 100);
  assert.ok(calculateScore(noCya, 'Chlorine', null, 'Pebblecrete') < 100);
  const high = { ...BALANCED, cyanuricAcid: 90 };
  assert.equal(
    calculateScore(high, 'Chlorine', null, 'Pebblecrete', { hasCover: true }),
    calculateScore(high, 'Chlorine', null, 'Pebblecrete'),
  );
  // Chlorine anywhere in 1–3 scores the same, covered or not.
  for (const hasCover of [false, true]) {
    assert.equal(
      calculateScore({ ...BALANCED, freeChlor: 2 }, 'Chlorine', null, 'Pebblecrete', { hasCover }),
      calculateScore({ ...BALANCED, freeChlor: 3 }, 'Chlorine', null, 'Pebblecrete', { hasCover }),
    );
  }
});

test('the edge function mirrors the covered-pool stabiliser rule', () => {
  const src = readFileSync(new URL('../../supabase/functions/calculate-health-score/index.ts', import.meta.url), 'utf8');
  assert.match(src, /function scoreStabiliser\(value: number, hasCover\?: boolean\)/);
  assert.match(src, /has_cover === true/);
});

test('salt up to 5000 scores full marks with no chlorinator band; above it does not', () => {
  const base = { ...BALANCED, salt: 4572 };
  assert.equal(calculateScore(base, 'Saltwater chlorinator', null, 'Pebblecrete'), 100);
  assert.equal(calculateScore({ ...base, salt: 5000 }, 'Saltwater chlorinator', null, 'Pebblecrete'), 100);
  assert.ok(calculateScore({ ...base, salt: 6500 }, 'Saltwater chlorinator', null, 'Pebblecrete') < 100);
  const src = readFileSync(new URL('../../supabase/functions/calculate-health-score/index.ts', import.meta.url), 'utf8');
  assert.match(src, /salt:\s+\{ min: 3000, max: 5000 \}/);
});

test('green or cloudy water holds a perfect score down, and nothing else does', () => {
  const chlorine = 'Chlorine (granular/liquid)';
  assert.equal(calculateScore(BALANCED, chlorine), 100);
  assert.equal(calculateScore({ ...BALANCED, poolLook: 'green' }, chlorine), 55);
  assert.equal(calculateScore({ ...BALANCED, poolLook: 'cloudy' }, chlorine), 69);
  for (const poolLook of ['clear', 'other', 'unsure']) {
    assert.equal(calculateScore({ ...BALANCED, poolLook }, chlorine), 100);
  }
});

test('the cap never raises a score that is already lower', () => {
  const chlorine = 'Chlorine (granular/liquid)';
  const poor = { freeChlor: 0.2, pH: 8.2, alkalinity: 30, cyanuricAcid: 120, calciumHardness: 900 };
  const base = calculateScore(poor, chlorine);
  assert.ok(base < 55);
  assert.equal(calculateScore({ ...poor, poolLook: 'green' }, chlorine), base);
  assert.equal(calculateScore({ ...poor, poolLook: 'cloudy' }, chlorine), base);
});

test('a test with no readings still scores 0 whatever the look', () => {
  assert.equal(calculateScore({ poolLook: 'green' }, 'Chlorine (granular/liquid)'), 0);
});

