import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Only the live addresses may send to Google Analytics. Each page sets
// Google's opt-out flag before the Google tag loads. These tests run the
// page's own script against a range of addresses, so a new page copied
// without the check, or with it in the wrong place, fails here.

const ROOT = new URL('../../', import.meta.url);
const FLAG = 'ga-disable-G-ETWSG20K0R';
const LIVE = ['yourpoolmate.com.au', 'www.yourpoolmate.com.au', 'app.yourpoolmate.com.au'];
const NOT_LIVE = [
  'localhost',
  '127.0.0.1',
  '192.168.1.20',
  'poolconnection.pages.dev',
  'poolconnection-app.pages.dev',
  'abc123.poolconnection-app.pages.dev',
  'staging.yourpoolmate.com.au',
  'yourpoolmate.com.au.example.com',
  '',
];

const pages = [
  'index.html',
  ...readdirSync(new URL('marketing/', ROOT), { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.html'))
    .map((f) => `marketing/${f}`),
];

/** Is Analytics switched off by the time the Google tag starts to load? */
function switchedOff(html, hostname) {
  const beforeTag = html.slice(0, html.search(/<script[^>]*googletagmanager\.com/));
  const window = {};
  const context = vm.createContext({ window, location: { hostname } });
  for (const [, code] of beforeTag.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(code, context);
  return window[FLAG] === true;
}

const tagged = pages
  .map((file) => ({ file, html: readFileSync(new URL(file, ROOT), 'utf8') }))
  .filter(({ html }) => /googletagmanager\.com|google-analytics\.com|gtag\(/.test(html));

test('the app and the marketing pages are all being checked', () => {
  assert.ok(tagged.some(({ file }) => file === 'index.html'));
  assert.ok(tagged.length >= 15, `only found ${tagged.length} pages with the Google tag`);
});

test('Analytics is off everywhere except the live addresses', () => {
  for (const { file, html } of tagged) {
    for (const host of NOT_LIVE) assert.equal(switchedOff(html, host), true, `${file} would count visits on "${host}"`);
    for (const host of LIVE) assert.equal(switchedOff(html, host), false, `${file} would not count visits on ${host}`);
  }
});
