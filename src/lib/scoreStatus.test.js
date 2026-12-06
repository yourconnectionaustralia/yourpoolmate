import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { scoreStatus } from './scoreStatus.js';

test('one status scale: green 80+, amber 60-79, red under 60', () => {
  assert.deepEqual(scoreStatus(100), { tone: 'good', label: 'Great' });
  assert.deepEqual(scoreStatus(80), { tone: 'good', label: 'Great' });
  assert.deepEqual(scoreStatus(79), { tone: 'warn', label: 'Needs attention' });
  assert.deepEqual(scoreStatus(60), { tone: 'warn', label: 'Needs attention' });
  assert.deepEqual(scoreStatus(59), { tone: 'critical', label: 'Act now' });
  assert.deepEqual(scoreStatus(0), { tone: 'critical', label: 'Act now' });
  assert.equal(scoreStatus(null).tone, 'none');
});

test('both score rings use the shared scale', () => {
  const home = readFileSync(new URL('../app/visuals.jsx', import.meta.url), 'utf8');
  const report = readFileSync(new URL('../components/HealthScoreRing.jsx', import.meta.url), 'utf8');
  assert.match(home, /scoreStatus\(score\)/);
  assert.match(report, /scoreStatus\(score\)/);
});
