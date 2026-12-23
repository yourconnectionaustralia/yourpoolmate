import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  SOURCE_KEY, SOURCE_MAX_AGE_MS, addSourceToLink, captureAppSource, cleanSource, describeSource,
  loadSource, needsSourceStamp, rememberSource, sourceFromLink, sourceFromVisit,
} from './signupSource.js';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-23T00:00:00Z');

function fakeStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), map };
}

test('the website and the emails run the same copy as the app', () => {
  const src = read('./signupSource.js');
  assert.equal(read('../../marketing/tools/lib/signupSource.js'), src);
  assert.equal(read('../../supabase/functions/_shared/signup-source.js'), src);
});

test('referrers become plain source names', () => {
  const from = (referrer) => sourceFromVisit({ referrer })?.source ?? null;
  assert.equal(from('https://www.google.com.au/'), 'google');
  assert.equal(from('https://www.google.com/'), 'google');
  assert.equal(from('android-app://com.google.android.googlequicksearchbox/'), 'google');
  assert.equal(from('https://gemini.google.com/app'), 'gemini');
  assert.equal(from('https://l.facebook.com/l.php?u=x'), 'facebook');
  assert.equal(from('https://m.facebook.com/'), 'facebook');
  assert.equal(from('https://chatgpt.com/'), 'chatgpt');
  assert.equal(from('https://au.pinterest.com/pin/1'), 'pinterest');
  assert.equal(from('https://forums.whirlpool.net.au/thread/1'), 'whirlpool');
  assert.equal(from('https://some-blog.example/post'), 'other');
  assert.equal(from('https://notfacebook.com/'), 'other');
  assert.equal(from(''), 'direct');
});

test('signing in, checking email and paying are never a source', () => {
  for (const r of ['https://accounts.google.com/', 'https://chmjvbuesynicrmtkrqp.supabase.co/auth', 'https://checkout.stripe.com/c', 'https://mail.google.com/', 'android-app://com.google.android.gm/', 'https://yourpoolmate.com.au/guides/']) {
    assert.equal(sourceFromVisit({ referrer: r }), null, r);
  }
});

test('a tagged link beats the referrer, and keeps its campaign', () => {
  assert.deepEqual(
    sourceFromVisit({ search: '?utm_source=facebook&utm_medium=group&utm_campaign=fb_group', referrer: 'https://www.google.com/', page: '/guides/green-pool-how-to-fix/' }),
    { source: 'facebook', campaign: 'fb_group', page: '/guides/green-pool-how-to-fix/' },
  );
  assert.equal(sourceFromVisit({ search: '?utm_source=ig' }).source, 'instagram');
  assert.deepEqual(sourceFromVisit({ search: '?utm_source=Pool%20Expo' }), { source: 'other', campaign: 'pool-expo' });
});

test('nothing but known names, a short code and one of our paths is kept', () => {
  assert.equal(cleanSource({ source: 'hasOwnProperty' }), null);
  assert.equal(cleanSource('google'), null);
  assert.deepEqual(cleanSource({ source: 'email', campaign: 'sam@example.com <b>', page: '//evil.example/x', extra: 1 }), { source: 'email', campaign: 'sam-example-com-b' });
  assert.deepEqual(cleanSource({ source: 'google', page: '/?q=secret' }), { source: 'google' });
  assert.ok(cleanSource({ source: 'google', campaign: 'x'.repeat(200) }).campaign.length <= 40);
});

test('the source survives the trip from the website link to the app', () => {
  const source = { source: 'facebook', campaign: 'post-7', page: '/' };
  const link = addSourceToLink('https://app.yourpoolmate.com.au/?litres=50000&pool=salt', source);
  const search = new URL(link).search;
  assert.deepEqual(sourceFromLink(search), source);
  assert.equal(new URLSearchParams(search).get('litres'), '50000');
  assert.equal(addSourceToLink(link, source), link);
  assert.equal(sourceFromLink('?session_id=abc'), null);
});

test('the first real source wins, and only a vague one is replaced', () => {
  const s = fakeStorage();
  rememberSource({ source: 'direct' }, s, NOW);
  rememberSource({ source: 'google' }, s, NOW);
  rememberSource({ source: 'facebook' }, s, NOW);
  rememberSource({ source: 'direct' }, s, NOW);
  assert.equal(loadSource(s, NOW).source, 'google');
  assert.equal(loadSource(s, NOW + SOURCE_MAX_AGE_MS + 1), null);
  s.map.set(SOURCE_KEY, '{broken');
  assert.equal(loadSource(s, NOW), null);
  assert.equal(rememberSource({ source: 'google' }, null, NOW).source, 'google');
});

test('the app reads the link first, and a Google sign-in return changes nothing', () => {
  const s = fakeStorage();
  captureAppSource({ search: '?from=reddit&campaign=pools', referrer: 'https://yourpoolmate.com.au/', storage: s, now: NOW });
  captureAppSource({ referrer: 'https://accounts.google.com/', storage: s, now: NOW });
  assert.deepEqual(loadSource(s, NOW), { source: 'reddit', campaign: 'pools' });
  const t = fakeStorage();
  assert.equal(captureAppSource({ referrer: 'https://yourpoolmate.com.au/', storage: t, now: NOW }).source, 'website');
});

test('only a brand-new account with no source is stamped', () => {
  const fresh = { created_at: '2026-12-22T23:55:00Z', user_metadata: {} };
  assert.equal(needsSourceStamp(fresh, NOW), true);
  assert.equal(needsSourceStamp({ ...fresh, created_at: '2026-10-01T00:00:00Z' }, NOW), false);
  assert.equal(needsSourceStamp({ ...fresh, is_anonymous: true }, NOW), false);
  assert.equal(needsSourceStamp({ ...fresh, user_metadata: { signup_source: { source: 'google' } } }, NOW), false);
  assert.equal(needsSourceStamp(null, NOW), false);
});

test('the source reads as plain words', () => {
  assert.equal(describeSource({ source: 'facebook', campaign: 'post-7', page: '/guides/' }), 'Facebook, campaign post-7, first page /guides/');
  assert.equal(describeSource(undefined), 'Not known');
});

test('both ways of signing up save the source, and the privacy policy says so', () => {
  const auth = read('../context/AuthContext.jsx');
  assert.match(auth, /source \? \{ signup_source: source \} : \{\}/);
  assert.match(auth, /updateUser\(\{ data: \{ signup_source: source \} \}\)/);
  assert.match(read('../main.jsx'), /captureAppSource\(/);
  assert.match(read('../../marketing/privacy.html'), /How you found us:/);
});
