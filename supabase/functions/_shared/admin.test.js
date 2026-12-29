import assert from "node:assert/strict"
import test from "node:test"
import {
  joinMembers, memberState, pickAudience, sameHex, sha256Hex, signOptout, stripeMode,
  summariseMembers, summariseStripe, tidyCopy, verifyOptout,
} from "./admin-rules.js"
import { normaliseDraft, renderEdm, edmPayload } from "./admin-email.js"
import { EDM_SYSTEM } from "./admin-context.js"

const NOW = new Date("2026-12-09T00:00:00Z")
const DAY = 24 * 60 * 60 * 1000
const ago = (d) => new Date(NOW.getTime() - d * DAY).toISOString()
const ahead = (d) => new Date(NOW.getTime() + d * DAY).toISOString()

test("sha256Hex and sameHex", async () => {
  const h = await sha256Hex("abc")
  assert.equal(h, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
  assert.ok(sameHex(h, h))
  assert.ok(!sameHex(h, h.replace("b", "c")))
  assert.ok(!sameHex(h, "ab"))
})

test("opt-out token round-trips and can't be moved to another address", async () => {
  const t = await signOptout("s3cret", "Pat@Example.com")
  assert.equal(await verifyOptout("s3cret", t), "pat@example.com")
  assert.equal(await verifyOptout("other", t), null)
  const [, sig] = t.split(".")
  const forged = `${Buffer.from("someone@else.com").toString("base64url")}.${sig}`
  assert.equal(await verifyOptout("s3cret", forged), null)
  assert.equal(await verifyOptout("s3cret", "garbage"), null)
})

test("memberState", () => {
  assert.equal(memberState({ is_premium: true, plan: "founding_lifetime" }, NOW), "lifetime")
  assert.equal(memberState({ is_premium: true, plan: "annual" }, NOW), "paid")
  assert.equal(memberState({ is_premium: false, subscription_status: "canceled" }, NOW), "churned")
  assert.equal(memberState({ is_premium: false, trial_ends_at: ahead(3) }, NOW), "trial")
  assert.equal(memberState({ is_premium: false, trial_ends_at: ago(3) }, NOW), "trial_ended")
})

const users = [
  { id: "a", email: "a@x.com", created_at: ago(2), email_confirmed_at: ago(2), user_metadata: { signup_source: { source: "facebook", campaign: "post-7" } } },
  { id: "b", email: "b@x.com", created_at: ago(20), email_confirmed_at: ago(20) },
  { id: "c", email: "c@x.com", created_at: ago(60), email_confirmed_at: ago(60) },
  { id: "d", email: null, is_anonymous: true, created_at: ago(1) },
  { id: "e", email: "yourconnectionaustralia@gmail.com", created_at: ago(200), email_confirmed_at: ago(200) },
]
const profiles = [
  { id: "a", is_premium: false, trial_ends_at: ahead(28), first_name: "Ann" },
  { id: "b", is_premium: true, plan: "founding_lifetime", stripe_customer_id: "cus_1" },
  { id: "c", is_premium: false, trial_ends_at: ago(30) },
  { id: "e", is_premium: false, trial_ends_at: ago(100) },
]

test("summariseMembers counts real members only", () => {
  const m = joinMembers(users, profiles, NOW)
  const s = summariseMembers(m, NOW)
  assert.equal(s.total, 3)
  assert.equal(s.anonymous, 1)
  assert.equal(s.left_out, 1)
  assert.equal(s.last_7_days, 1)
  assert.equal(s.last_30_days, 2)
  assert.equal(s.active_trials, 1)
  assert.equal(s.paid_lifetime, 1)
  assert.equal(s.trials_ended_unpaid, 1)
  assert.equal(s.conversion_rate, 1 / 2)
  assert.equal(s.signups_by_day.length, 90)
  assert.equal(s.signups_by_day.reduce((n, d) => n + d.count, 0), 3)
})

test("James's own and unconfirmed accounts stay listed but aren't counted", () => {
  const more = [
    ...users,
    { id: "f", email: "owner+test@x.com", created_at: ago(1), email_confirmed_at: ago(1) },
    { id: "g", email: "typo@x.com", created_at: ago(1) },
  ]
  const m = joinMembers(more, profiles, NOW, "owner@x.com")
  assert.equal(m.length, 7)
  assert.deepEqual(m.filter((x) => x.is_real).map((x) => x.id), ["a", "b", "c"])
  assert.equal(m.find((x) => x.id === "a").came_from, "Facebook, campaign post-7")
  assert.equal(summariseMembers(m, NOW).left_out, 3)
})

test("free access isn't counted as a payment", () => {
  const given = profiles.map((p) => (p.id === "b" ? { ...p, stripe_customer_id: null } : p))
  const s = summariseMembers(joinMembers(users, given, NOW), NOW)
  // A one-off payment with no Stripe customer still counts, by its purchase date.
  const oneOff = given.map((p) => (p.id === "b" ? { ...p, premium_since: ago(3) } : p))
  assert.equal(summariseMembers(joinMembers(users, oneOff, NOW), NOW).paid_total, 1)
  assert.equal(s.paid_total, 0)
  assert.equal(s.given_free, 1)
  assert.equal(s.conversion_rate, 0)
})

test("pickAudience honours opt-outs and the allowlist", () => {
  const m = joinMembers(users, profiles, NOW)
  const closed = pickAudience(m, "all_members", [], "")
  assert.deepEqual(closed.recipients.map((r) => r.email), ["yourconnectionaustralia@gmail.com"])
  assert.equal(closed.held_by_allowlist, 3)
  const open = pickAudience(m, "all_members", ["B@x.com"], "*")
  assert.deepEqual(open.recipients.map((r) => r.email).sort(), ["a@x.com", "c@x.com", "yourconnectionaustralia@gmail.com"])
  assert.equal(open.opted_out, 1)
  assert.deepEqual(pickAudience(m, "trial", [], "*").recipients.map((r) => r.email), ["a@x.com"])
  assert.deepEqual(pickAudience(m, "paid", [], "*").recipients.map((r) => r.email), ["b@x.com"])
  assert.equal(pickAudience(m, "me", [], "", "owner@x.com").recipients[0].email, "owner@x.com")
  assert.equal(pickAudience(m, "me", [], "").recipients.length, 0)
  assert.equal(pickAudience(m, "nope", [], "*").recipients.length, 0)
})

test("stripe helpers", () => {
  assert.equal(stripeMode("sk_test_123"), "test")
  assert.equal(stripeMode("rk_live_123"), "live")
  assert.equal(stripeMode(""), "not_configured")
  const t = (d, type, amount, fee) => ({ type, amount, fee, net: amount - fee, currency: "aud", created: Math.floor((NOW.getTime() - d * DAY) / 1000) })
  const s = summariseStripe([t(5, "charge", 7900, 200), t(10, "refund", -7900, 0), t(45, "charge", 4900, 150), t(5, "payout", -5000, 0)], NOW)
  assert.equal(s.gross_30, 7900)
  assert.equal(s.refunds_30, 7900)
  assert.equal(s.charges_30, 1)
  assert.equal(s.net_30, -200)
  assert.equal(s.gross_90, 12800)
})

test("EDM render escapes content, personalises and carries an unsubscribe", () => {
  const draft = normaliseDraft({
    subject: "Summer is here — test weekly",
    preheader: "p",
    eyebrow: "News",
    headline: { before: "Hello ", accent: "summer", after: "" },
    blocks: [
      { type: "paragraph", text: "Hi {first_name},", title: "", label: "", url: "" },
      { type: "paragraph", text: "<script>alert(1)</script>", title: "", label: "", url: "" },
      { type: "button", text: "", title: "", label: "Open the app", url: "https://app.yourpoolmate.com.au" },
      { type: "button", text: "", title: "", label: "Bad", url: "javascript:alert(1)" },
      { type: "bogus", text: "x" },
    ],
    closing: "Cheers",
  })
  assert.equal(draft.subject, "Summer is here - test weekly")
  assert.equal(draft.blocks.length, 4)
  const r = renderEdm(draft, { firstName: "Pat Smith", unsubscribeUrl: "https://x.test/u?unsub=abc" })
  assert.ok(r.html.includes("Hi Pat,"))
  assert.ok(!r.html.includes("<script>"))
  assert.ok(r.html.includes("&lt;script&gt;"))
  assert.ok(!r.html.includes("javascript:"))
  assert.ok(r.html.includes("https://x.test/u?unsub=abc"))
  assert.ok(r.text.includes("Open the app: https://app.yourpoolmate.com.au/"))
  const p = edmPayload("pat@x.com", r, "https://x.test/u?unsub=abc")
  assert.equal(p.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click")
  assert.deepEqual(p.to, ["pat@x.com"])
})

test("news emails wear the same look as the automatic ones", () => {
  const { html } = renderEdm({
    subject: "News", eyebrow: "News", headline: { before: "Hello ", accent: "summer", after: "" },
    blocks: [{ type: "callout", title: "Tip", text: "Test weekly" }],
  })
  assert.match(html, /Inter Tight/)
  assert.doesNotMatch(html, /Albert|gradient|999px/)
})

test("the headline keeps its spaces around the yellow words", () => {
  const h1 = (headline) => renderEdm({ subject: "S", headline, blocks: [] }).html
    .match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]+>/g, "").trim()
  assert.equal(h1({ before: "Hot week ahead. ", accent: "Test first", after: "." }), "Hot week ahead. Test first.")
  assert.equal(h1({ before: "Your", accent: "summer", after: "pool plan" }), "Your summer pool plan")
})

test("the email writer has today's facts", () => {
  assert.match(EDM_SYSTEM, /first 300 to pay, not to sign up/)
  assert.match(EDM_SYSTEM, /taking a photo of a test strip/)
  assert.doesNotMatch(EDM_SYSTEM, /test mode|55 to 70|or "photo"/)
})

test("tidyCopy removes long dashes", () => {
  assert.equal(tidyCopy("a — b – c"), "a - b - c")
})
