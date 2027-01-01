// Cancelled, refunded or disputed means closed: never back onto trial days.
import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { canUseMemberFeatures } from "./paid-features.js"
import { nextTemplate } from "./lifecycle-rules.js"
import {
  closedTrialEnd, invoiceSubscriptionId, onInvoiceFailed, onInvoicePaid,
  onPaymentReversed, onSubscriptionDeleted, onSubscriptionUpdated,
} from "./membership-rules.js"

const NOW = Date.parse("2027-01-20T00:00:00Z")
const iso = (days) => new Date(NOW + days * 86400000).toISOString()
const yearly = (x = {}) => ({
  is_premium: true, plan: "annual", trial_ends_at: iso(20), premium_since: iso(-2),
  stripe_subscription_id: "sub_a", subscription_status: "active", ...x,
})
const founding = (x = {}) => ({
  is_premium: true, plan: "founding_lifetime", trial_ends_at: iso(70), premium_since: iso(-20),
  stripe_subscription_id: null, subscription_status: null, ...x,
})
const trial = (x = {}) => ({
  is_premium: false, plan: null, trial_ends_at: iso(20), premium_since: null,
  stripe_subscription_id: null, subscription_status: null, ...x,
})
const sub = (status, id = "sub_a") => ({ id, status })
const after = (p, update) => ({ ...p, ...update })
const assertClosed = (p) => {
  assert.equal(p.is_premium, false)
  assert.ok(Date.parse(p.trial_ends_at) <= NOW, "trial must be over")
  // Even an account from before members-only features began.
  assert.equal(canUseMemberFeatures({ isPremium: p.is_premium, trialEndsAt: p.trial_ends_at, createdAt: "2026-06-01T00:00:00Z", now: NOW }), false)
}

test("every way a membership ends closes access, with trial days left or not", () => {
  for (const left of [20, -300]) {
    const p = yearly({ trial_ends_at: iso(left) })
    assertClosed(after(p, onSubscriptionDeleted(p, sub("canceled"), NOW)))
    assertClosed(after(p, onSubscriptionUpdated(p, sub("canceled"), NOW)))
    assertClosed(after(p, onSubscriptionUpdated(p, sub("unpaid"), NOW)))
    assertClosed(after(p, onPaymentReversed(p, { now: NOW })))
    assertClosed(after(p, onPaymentReversed(p, { dispute: true, now: NOW })))
  }
  const f = founding()
  const refunded = after(f, onPaymentReversed(f, { now: NOW }))
  assertClosed(refunded)
  assert.equal(refunded.plan, null)
})

test("the trial end only ever moves earlier", () => {
  assert.equal(closedTrialEnd(yearly(), NOW), iso(-2))
  assert.equal(closedTrialEnd(yearly({ trial_ends_at: iso(-300) }), NOW), iso(-300))
  assert.equal(closedTrialEnd({ is_premium: true }, NOW), iso(0))
})

test("cancelling keeps the year already paid for", () => {
  const u = onSubscriptionUpdated(yearly(), { ...sub("active"), cancel_at_period_end: true }, NOW)
  assert.equal(u.is_premium, true)
  assert.equal("trial_ends_at" in u, false)
})

test("a failed renewal keeps access while Stripe retries, then closes", () => {
  const p = after(yearly(), onSubscriptionUpdated(yearly(), sub("past_due"), NOW))
  assert.equal(p.is_premium, true)
  assert.equal(after(p, onInvoiceFailed(p, { subscription: "sub_a" })).is_premium, true)
  assertClosed(after(p, onSubscriptionDeleted(p, sub("canceled"), NOW)))
})

test("past_due never gives access to someone who didn't have it", () => {
  assert.equal(onSubscriptionUpdated(trial(), sub("past_due"), NOW).is_premium, false)
})

test("a card that fails at checkout leaves a first trial alone", () => {
  for (const s of ["incomplete", "incomplete_expired"]) {
    const u = onSubscriptionUpdated(trial(), sub(s), NOW)
    assert.equal(u.is_premium, false)
    assert.equal("trial_ends_at" in u, false)
  }
})

test("a finished plan cannot switch itself back on", () => {
  for (const status of ["refunded", "disputed", "canceled"]) {
    const p = yearly({ is_premium: false, plan: null, subscription_status: status })
    assert.equal(onSubscriptionUpdated(p, sub("active"), NOW), null)
    assert.equal(onInvoicePaid(p, { subscription: "sub_a" }), null)
    assert.equal(onInvoicePaid(p, { parent: { subscription_details: { subscription: "sub_a" } } }), null)
    assert.equal(onInvoiceFailed(p, { subscription: "sub_a" }), null)
    assert.equal(onSubscriptionDeleted(p, sub("canceled"), NOW).subscription_status, status)
  }
})

test("joining again works, and the old plan can't close the new one", () => {
  const lapsed = yearly({ is_premium: false, subscription_status: "canceled" })
  assert.equal(onSubscriptionUpdated(lapsed, sub("active", "sub_b"), NOW).is_premium, true)
  assert.equal(onInvoicePaid(lapsed, { subscription: "sub_b" }).is_premium, true)
  const back = yearly({ stripe_subscription_id: "sub_b" })
  assert.equal(onSubscriptionDeleted(back, sub("canceled", "sub_a"), NOW), null)
  assert.equal(onSubscriptionUpdated(back, sub("unpaid", "sub_a"), NOW), null)
})

test("a founding member keeps access whatever an old yearly plan does", () => {
  const f = founding({ stripe_subscription_id: "sub_a" })
  assert.equal(onSubscriptionUpdated(f, sub("canceled"), NOW).is_premium, true)
  assert.equal(onSubscriptionDeleted(f, sub("canceled"), NOW).is_premium, true)
})

test("invoice plan id is read from old and new Stripe shapes", () => {
  assert.equal(invoiceSubscriptionId({ subscription: { id: "sub_a" } }), "sub_a")
  assert.equal(invoiceSubscriptionId({ parent: { subscription_details: { subscription: "sub_a" } } }), "sub_a")
  assert.equal(invoiceSubscriptionId({}), null)
})

test("closing a membership never makes a trial email due", () => {
  // Every day of a 30-day trial, with every other email already settled.
  const sends = ["L1", "L2", "L3", "L6", "L7", "L13"].map((template_key) => ({ template_key, status: "sent", created_at: iso(-3) }))
  for (let day = 1; day <= 30; day++) {
    const p = yearly({ trial_ends_at: iso(30 - day) })
    const closed = after(p, onPaymentReversed(p, { now: NOW }))
    const candidate = { ...closed, created_at: iso(-day), test_count: 0 }
    assert.equal(nextTemplate(candidate, sends, new Date(NOW)), null, `day ${day}`)
  }
})

test("the webhook uses these rules, and founding refunds can be traced", () => {
  const hook = readFileSync(new URL("../stripe-webhook/index.ts", import.meta.url), "utf8")
  for (const r of ["onSubscriptionUpdated(p, sub)", "onSubscriptionDeleted(p, sub)", "onInvoicePaid(p, inv)", "onInvoiceFailed(p, inv)", "onPaymentReversed(p, "]) {
    assert.ok(hook.includes(r), r)
  }
  assert.match(hook, /checkout\/sessions\?limit=1&payment_intent=/)
  assert.match(hook, /await cancelSubscription\(before\.stripe_subscription_id/)
  const checkout = readFileSync(new URL("../stripe-checkout/index.ts", import.meta.url), "utf8")
  assert.match(checkout, /if \(!profile\.stripe_customer_id\) params\["customer_creation"\] = "always"/)
  assert.match(checkout, /payment_intent_data\[metadata\]\[user_id\]/)
})

test("the join screen tells a past member their membership ended", () => {
  const screen = readFileSync(new URL("../../../src/app/screens/TrialExpiredScreen.jsx", import.meta.url), "utf8")
  assert.match(screen, /pastMember \? 'Your membership has ended\.' : 'Your 30 free days are up\.'/)
})
