// Members-only features (James, 25 Dec 2026): a free trial sees them, a member uses them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MEMBERS_ONLY_FROM, MEMBER_FEATURES, canUseMemberFeatures, hasFullTrial } from './paidFeatures.js';
import { renderTemplate } from '../../supabase/functions/_shared/lifecycle-templates.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const now = Date.parse('2027-02-01T00:00:00Z');
const open = '2027-02-20T00:00:00Z';
const early = '2026-12-31T12:59:59Z'; // 11:59:59 pm on 31 December in Melbourne
const late = '2026-12-31T13:00:00Z';  // midnight

test('a member can always use them, whatever else the account says', () => {
  assert.equal(canUseMemberFeatures({ isPremium: true, now }), true);
  // Given access by hand: no plan, no Stripe record, trial long over.
  assert.equal(canUseMemberFeatures({ isPremium: true, trialEndsAt: '2026-10-01T00:00:00Z', createdAt: late, now }), true);
});

test('a new free trial cannot', () => {
  assert.equal(canUseMemberFeatures({ trialEndsAt: open, createdAt: late, now }), false);
});

test('accounts made under the old promise keep every feature until their trial ends', () => {
  assert.equal(canUseMemberFeatures({ trialEndsAt: open, createdAt: early, now }), true);
  assert.equal(canUseMemberFeatures({ trialEndsAt: '2027-01-31T00:00:00Z', createdAt: early, now }), false);
});

test('the cut-off is midnight in Melbourne, and missing details never unlock', () => {
  assert.equal(hasFullTrial(early), true);
  assert.equal(hasFullTrial(late), false);
  assert.equal(new Date(MEMBERS_ONLY_FROM).toISOString(), '2026-12-31T13:00:00.000Z');
  for (const bad of [{}, { trialEndsAt: open }, { trialEndsAt: open, createdAt: 'nope' }, { createdAt: early }, { isPremium: 'true' }]) {
    assert.equal(canUseMemberFeatures({ ...bad, now }), false);
  }
});

test('the server refuses them too, after sign-in and before any paid call', () => {
  const chat = read('../../supabase/functions/pool-chat/index.ts');
  const iaq = read('../../supabase/functions/iaqualink/index.ts');
  for (const src of [chat, iaq]) {
    assert.match(src, /!canUseMemberFeatures\(\{ isPremium: prof\.data\?\.is_premium, trialEndsAt: prof\.data\?\.trial_ends_at, createdAt: user\.created_at \}\)/);
  }
  assert.ok(chat.indexOf('!canUseMemberFeatures(') < chat.indexOf('await callClaude('));
  // Anyone can always remove a saved Zodiac login.
  assert.ok(iaq.indexOf('action === "disconnect"') < iaq.indexOf('!canUseMemberFeatures('));
  assert.ok(iaq.indexOf('!canUseMemberFeatures(') < iaq.indexOf('action === "connect"'));
});

test('every members-only feature has a lock screen, and safety features have none', () => {
  const lock = read('../app/MemberLock.jsx');
  for (const f of MEMBER_FEATURES) assert.match(lock, new RegExp(`^  ${f}: \\{`, 'm'));
  const app = read('../App.jsx');
  for (const f of ['chat', 'costs', 'export']) assert.match(app, new RegExp(`feature="${f}"`));
  for (const view of ['health', 'tests', 'plan', 'fixer', 'shed', 'shop']) {
    assert.doesNotMatch(app, new RegExp(`activeView === '${view}' && locked`));
  }
});

test('trial emails do not send a new trial to a locked screen', () => {
  const l3 = renderTemplate('L3', { firstName: 'Sam', membersOnly: true });
  assert.match(l3.text, /comes with membership/);
  assert.doesNotMatch(l3.text + l3.html, /Try Ask Mate/);
  assert.match(renderTemplate('L4', { firstName: 'Sam', testCount: 3, membersOnly: true }).text, /members can download/);
  assert.match(renderTemplate('L3', { firstName: 'Sam' }).text, /Try Ask Mate/);
});

test('the website and Terms no longer promise every feature in the trial', () => {
  for (const f of ['../../marketing/index.html', '../../marketing/terms.html']) {
    assert.doesNotMatch(read(f), /with every feature|free with everything|trial with full access|every feature from the first day/i, f);
  }
  assert.match(read('../../marketing/terms.html'), /Accounts created before 1 January 2027 keep every feature/);
});
