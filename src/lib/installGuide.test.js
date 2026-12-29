import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ANDROID_STEPS, HOME_SCREEN_GUIDE_URL, IOS_STEPS, countVisit, installPlatform, openedFromIcon, shouldShowInstallGuide } from './installGuide.js';
import { renderTemplate } from '../../supabase/functions/_shared/lifecycle-templates.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_26 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1';
const IPHONE_FIREFOX = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15';
const IPHONE_FACEBOOK = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 [FBAN/FBIOS;FBAV/470.0.0.40.108;FBBV/600000000;FBDV/iPhone14,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBID/phone;FBLC/en_AU]';
const IPHONE_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 Instagram 340.0.0.12.109 (iPhone14,2; iOS 17_5; en_AU; en-AU; scale=3.00; 1170x2532; 600000000)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const ANDROID_SAMSUNG = 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36';
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0';
const ANDROID_EDGE = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 EdgA/126.0.0.0';
const ANDROID_FACEBOOK = 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/470.0.0.40.108;]';
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

test('iPhone Safari gets the Share steps, old and new iOS alike', () => {
  assert.equal(installPlatform({ userAgent: IPHONE }), 'ios');
  assert.equal(installPlatform({ userAgent: IPHONE_26 }), 'ios');
});

test('Android Chrome gets a one-tap button when the browser offers one, steps when not', () => {
  assert.equal(installPlatform({ userAgent: ANDROID, hasPrompt: true }), 'android-prompt');
  assert.equal(installPlatform({ userAgent: ANDROID }), 'android');
  // Another browser that offers the prompt can use the button too: the prompt is the browser's own.
  assert.equal(installPlatform({ userAgent: ANDROID_SAMSUNG, hasPrompt: true }), 'android-prompt');
});

test('no guide where we cannot give steps that are right', () => {
  assert.equal(installPlatform({ userAgent: IPHONE_CHROME }), 'other');
  assert.equal(installPlatform({ userAgent: IPHONE_FIREFOX }), 'other');
  assert.equal(installPlatform({ userAgent: ANDROID_SAMSUNG }), 'other');
  assert.equal(installPlatform({ userAgent: ANDROID_FIREFOX }), 'other');
  assert.equal(installPlatform({ userAgent: ANDROID_EDGE }), 'other');
  assert.equal(installPlatform({ userAgent: DESKTOP }), 'other');
  // iPad reports itself as a Mac and its Share button is somewhere else.
  assert.equal(installPlatform({ userAgent: IPAD }), 'other');
});

test('in-app browsers (a Facebook link, an Instagram link) cannot add to the home screen', () => {
  assert.equal(installPlatform({ userAgent: IPHONE_FACEBOOK }), 'other');
  assert.equal(installPlatform({ userAgent: IPHONE_INSTAGRAM }), 'other');
  assert.equal(installPlatform({ userAgent: ANDROID_FACEBOOK }), 'other');
  assert.equal(installPlatform({ userAgent: ANDROID_FACEBOOK, hasPrompt: true }), 'other');
});

test('already installed beats everything', () => {
  assert.equal(installPlatform({ userAgent: IPHONE, standalone: true }), 'installed');
  assert.equal(installPlatform({ userAgent: ANDROID, standalone: true, hasPrompt: true }), 'installed');
});

test('the steps say where to tap on the phones they are for', () => {
  // In the order they come up on iOS 27.
  const order = [/menu button/, /"Share"/, /"View More"/, /"Add to Home Screen"/, /"Open as Web App"/, /Pool Mate icon/];
  assert.equal(IOS_STEPS.length, order.length);
  order.forEach((words, i) => assert.match(IOS_STEPS[i], words));
  assert.match(IOS_STEPS[0], /three dots/); // iOS 26
  assert.match(IOS_STEPS[0], /already see the Share button/); // older iPhones
  assert.doesNotMatch(IOS_STEPS[0], /bottom of the screen/);
  assert.equal(ANDROID_STEPS.length, 3);
  assert.match(ANDROID_STEPS[1], /Add to home screen/);
  assert.match(ANDROID_STEPS[1], /Install/);
  assert.doesNotMatch(ANDROID_STEPS[0], /top right/);
});

test('the app and the home screen email name the same iPhone buttons, in the same order', () => {
  const email = renderTemplate('L13', { firstName: 'Sam' }).text;
  const buttons = ['menu button', 'Tap Share', 'View More', 'tap Add to Home Screen', 'Open as Web App', 'blue Pool Mate icon'];
  const app = IOS_STEPS.join(' ').replace(/"/g, '');
  for (const text of [email, app]) {
    const at = buttons.map((b) => text.indexOf(b));
    assert.ok(at.every((n) => n >= 0), `missing: ${buttons.filter((_, i) => at[i] < 0)}`);
    assert.deepEqual(at, [...at].sort((x, y) => x - y));
  }
});

test('Help links to the website guide, which names the same buttons in the same order', () => {
  const at = new URL(HOME_SCREEN_GUIDE_URL);
  assert.equal(at.origin, 'https://yourpoolmate.com.au');
  const html = readFileSync(new URL(`../../marketing${at.pathname}index.html`, import.meta.url), 'utf8');
  const inOrder = (text, buttons) => {
    const found = buttons.map((b) => text.indexOf(b));
    assert.ok(found.every((n) => n >= 0), `missing: ${buttons.filter((_, i) => found[i] < 0)}`);
    assert.deepEqual(found, [...found].sort((x, y) => x - y));
  };
  const headings = [...html.matchAll(/<h3>([^<]*)<\/h3>/g)].map((m) => m[1]).join(' ');
  inOrder(headings, ['Safari', 'menu button', 'Tap Share', 'View More', 'Add to Home Screen', 'Open as Web App', 'Pool Mate icon']);
  inOrder(html.slice(html.indexOf('id="android"')), ['three dots', 'Add to home screen', 'Install']);

  const help = readFileSync(new URL('../app/overlays/HelpSheet.jsx', import.meta.url), 'utf8');
  assert.match(help, /!openedFromIcon\(\) && \(\s*<a [^>]*href=\{HOME_SCREEN_GUIDE_URL\}/);
});

test('knows when it was opened from the home screen icon', () => {
  const win = (matches, standalone) => ({ matchMedia: () => ({ matches }), navigator: { standalone } });
  assert.equal(openedFromIcon(win(false, false)), false);
  assert.equal(openedFromIcon(win(true, undefined)), true);
  assert.equal(openedFromIcon(win(false, true)), true);
  assert.equal(openedFromIcon(undefined), false);
});

const NOW = new Date('2026-10-10T02:00:00Z');

test('shows from the second visit on a phone', () => {
  assert.equal(shouldShowInstallGuide({ platform: 'ios', visits: 1, now: NOW }), false);
  assert.equal(shouldShowInstallGuide({ platform: 'ios', visits: 2, now: NOW }), true);
  assert.equal(shouldShowInstallGuide({ platform: 'android', visits: 3, now: NOW }), true);
});

test('never shows when installed or where there is no reliable guide', () => {
  assert.equal(shouldShowInstallGuide({ platform: 'installed', visits: 9, now: NOW }), false);
  assert.equal(shouldShowInstallGuide({ platform: 'other', visits: 9, now: NOW }), false);
});

test('dismissing hides it for 30 days, then it can return', () => {
  assert.equal(shouldShowInstallGuide({ platform: 'ios', visits: 5, dismissedAt: '2026-10-01T00:00:00Z', now: NOW }), false);
  assert.equal(shouldShowInstallGuide({ platform: 'ios', visits: 5, dismissedAt: '2026-09-01T00:00:00Z', now: NOW }), true);
});

function memory() { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; } }; }

test('a visit is counted once per session', () => {
  const local = memory(); const session = memory();
  assert.equal(countVisit(local, session), 1);
  assert.equal(countVisit(local, session), 1);
  assert.equal(countVisit(local, memory()), 2); // new session
});

test('broken storage counts as zero visits, so nothing shows', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(countVisit(broken, broken), 0);
});
