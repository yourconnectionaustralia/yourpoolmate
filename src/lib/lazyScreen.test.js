import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement, Suspense } from 'react';
import { renderToString } from 'react-dom/server';
import { lazyScreen, whenIdle } from './lazyScreen.js';

const show = (Screen, props) =>
  renderToString(createElement(Suspense, { fallback: 'waiting' }, createElement(Screen, props)));

test('once fetched, a screen opens straight away with its props', async () => {
  const Screen = lazyScreen(async () => ({ Page: ({ name }) => `hello ${name}` }), 'Page');
  await Screen.preload();
  assert.equal(show(Screen, { name: 'pool' }).includes('hello pool'), true);
});

test('a screen that has not arrived shows the placeholder, and is fetched once', async () => {
  let calls = 0;
  const Screen = lazyScreen(async () => { calls += 1; return { default: () => 'ready' }; });
  assert.equal(show(Screen).includes('waiting'), true);
  await Screen.preload();
  await Screen.preload();
  assert.equal(calls, 1);
});

test('a failed background fetch is tried again next time', async () => {
  let calls = 0;
  const Screen = lazyScreen(async () => {
    calls += 1;
    if (calls === 1) throw new Error('no signal');
    return { default: () => 'ready' };
  });
  await assert.rejects(Screen.preload(), /no signal/);
  await Screen.preload();
  assert.equal(show(Screen).includes('ready'), true);
});

test('every on-demand screen is also fetched in the background', () => {
  const src = readFileSync(new URL('../app/lazy/screens.js', import.meta.url), 'utf8');
  const declared = [...src.matchAll(/^export const (\w+) = lazyScreen\(/gm)].map((m) => m[1]);
  const listed = src.match(/const ALL_SCREENS = \[([^\]]+)\]/)[1].match(/\w+/g);
  assert.equal(declared.length > 0, true);
  assert.deepEqual([...listed].sort(), [...declared].sort());
});

test('older phones without requestIdleCallback use a timer that can be cancelled', () => {
  const log = [];
  const cancel = whenIdle(() => {}, { setTimeout: () => 7, clearTimeout: (id) => log.push(id) });
  cancel();
  assert.deepEqual(log, [7]);
});
