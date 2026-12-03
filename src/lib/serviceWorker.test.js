import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ORIGIN = 'https://app.example.test';

// Runs public/sw.js against a fake cache and network, then asks it for one file.
async function ask(path, { saved, answer }) {
  const store = new Map(saved ? [[ORIGIN + path, saved]] : []);
  const handlers = {};
  let fetches = 0;
  const cache = { put: async (req, res) => { store.set(req.url, res); }, addAll: async () => {} };
  vm.runInNewContext(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), {
    URL,
    self: { location: { origin: ORIGIN }, addEventListener: (name, fn) => { handlers[name] = fn; } },
    caches: { open: async () => cache, match: async (req) => store.get(req.url) },
    fetch: async () => { fetches += 1; return answer; },
  });
  let reply;
  handlers.fetch({ request: { method: 'GET', url: ORIGIN + path, mode: 'cors' }, respondWith: (p) => { reply = p; } });
  const response = await reply;
  await new Promise((resolve) => setImmediate(resolve));
  return { response, fetches, stored: store.get(ORIGIN + path) };
}

const reply = (type) => {
  const res = { ok: true, headers: { get: () => type } };
  res.clone = () => res;
  return res;
};

test('the app page sent in place of a missing script is never saved', async () => {
  const page = reply('text/html; charset=utf-8');
  const result = await ask('/assets/ShedPage-old.js', { answer: page });
  assert.equal(result.response, page);
  assert.equal(result.stored, undefined);
});

test('a real script is saved the first time', async () => {
  const script = reply('text/javascript');
  const result = await ask('/assets/ShedPage-new.js', { answer: script });
  assert.equal(result.stored, script);
});

test('a saved fingerprinted file is used without asking the server', async () => {
  const saved = reply('text/javascript');
  const result = await ask('/assets/ShedPage-new.js', { saved, answer: reply('text/javascript') });
  assert.equal(result.response, saved);
  assert.equal(result.fetches, 0);
});

test('other saved files are still refreshed in the background', async () => {
  const saved = reply('image/svg+xml');
  const fresh = reply('image/svg+xml');
  const result = await ask('/logo.svg', { saved, answer: fresh });
  assert.equal(result.response, saved);
  assert.equal(result.fetches, 1);
  assert.equal(result.stored, fresh);
});
