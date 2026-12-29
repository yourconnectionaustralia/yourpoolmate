import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import {
  isReportTime, isRealMember, nextStep, reportWeek, sendOwnerWeeklyReport, weeklyNumbers, weeklyReportPayload,
} from "./owner-weekly-report.js"

// Monday 28 December 2026, 7:05 am in Melbourne (UTC+11).
const NOW = new Date("2026-12-27T20:05:00Z")
const OWNER = "hello@yourpoolmate.com.au"

const user = (id, created, extra = {}) => ({
  id, email: `${id}@example.com`, created_at: created, email_confirmed_at: created, is_anonymous: false, user_metadata: {}, ...extra,
})
const from = (source, campaign, page) => ({ user_metadata: { signup_source: { source, campaign, page } } })

const USERS = [
  user("a", "2026-12-21T02:00:00Z", from("facebook", "post-7", "/")),
  user("b", "2026-12-22T02:00:00Z", from("facebook", "post-7", "/guides/")),
  user("c", "2026-12-26T02:00:00Z", from("google", "", "/guides/")),
  user("d", "2026-12-15T02:00:00Z"),
  user("old", "2026-10-01T00:00:00Z"),
  user("today", "2026-12-27T19:00:00Z"), // Monday 6 am: next week's report
  user("guest", "2026-12-22T02:00:00Z", { is_anonymous: true, email: "" }),
  user("unconfirmed", "2026-12-22T02:00:00Z", { email_confirmed_at: null }),
  user("mine", "2026-12-22T02:00:00Z", { email: "yourconnectionaustralia+test4@gmail.com" }),
]
const PROFILES = [
  { id: "a", is_premium: false, trial_ends_at: "2027-01-20T02:00:00Z", stripe_customer_id: null },
  { id: "d", is_premium: false, trial_ends_at: "2026-12-30T02:00:00Z", stripe_customer_id: null },
  { id: "old", is_premium: true, trial_ends_at: "2026-12-30T02:00:00Z", premium_since: "2026-11-02T02:00:00.123Z", stripe_customer_id: null },
  { id: "c", is_premium: true, trial_ends_at: null, stripe_customer_id: null }, // given free
  { id: "mine", is_premium: true, trial_ends_at: null, stripe_customer_id: "cus_me" },
]
const TESTS = [
  { user_id: "a", created_at: "2026-12-21T03:00:00Z" },
  { user_id: "a", created_at: "2026-12-24T03:00:00Z" },
  { user_id: "old", created_at: "2026-12-25T03:00:00Z" },
  { user_id: "old", created_at: "2026-11-25T03:00:00Z" },
  { user_id: "mine", created_at: "2026-12-25T03:00:00Z" },
  { user_id: "guest", created_at: "2026-12-25T03:00:00Z" },
]
const numbers = (over = {}) =>
  weeklyNumbers({ users: USERS, profiles: PROFILES, tests: TESTS, ownerEmail: OWNER, now: NOW, ...over })

test("it is due only in the 7 am hour on a Monday, Melbourne time, summer and winter", () => {
  assert.equal(isReportTime(NOW), true)
  assert.equal(isReportTime(new Date("2026-12-27T19:59:00Z")), false)
  assert.equal(isReportTime(new Date("2026-12-27T21:00:00Z")), false)
  assert.equal(isReportTime(new Date("2026-12-28T20:05:00Z")), false)
  assert.equal(isReportTime(new Date("2027-06-06T21:05:00Z")), true)
  assert.equal(isReportTime(new Date("2027-06-06T20:05:00Z")), false)
})

test("the week runs Monday to Sunday in Melbourne, even when the clocks change", () => {
  const iso = (t) => new Date(t).toISOString()
  const w = reportWeek(NOW)
  assert.deepEqual([iso(w.previousStart), iso(w.start), iso(w.end)], ["2026-12-13T13:00:00.000Z", "2026-12-20T13:00:00.000Z", "2026-12-27T13:00:00.000Z"])
  // Clocks went back on Sunday 4 April 2027, so that week is an hour longer.
  const dst = reportWeek(new Date("2027-04-04T21:05:00Z"))
  assert.deepEqual([iso(dst.start), iso(dst.end)], ["2027-03-28T13:00:00.000Z", "2027-04-04T14:00:00.000Z"])
})

test("guests, unconfirmed sign-ups and the owner's own accounts don't count", () => {
  assert.equal(isRealMember(USERS[0], OWNER), true)
  for (const id of ["guest", "unconfirmed", "mine"]) assert.equal(isRealMember(USERS.find((u) => u.id === id), OWNER), false, id)
  assert.equal(isRealMember(user("x", "2026-12-22T02:00:00Z", { email: "sam+pool@owner.example" }), "sam@owner.example"), false)
})

test("the numbers", () => {
  const n = numbers()
  assert.deepEqual(
    [n.members, n.joined, n.joinedBefore, n.joinedAndTested, n.recentJoined, n.recentTested, n.testers, n.tests, n.paying, n.trialsEnding],
    [5, 3, 1, 1, 4, 1, 2, 3, 1, 1],
  )
  assert.deepEqual(n.sources, [["Facebook", 2], ["Google", 1]])
  assert.deepEqual(n.campaigns, [["post-7", 2]])
  assert.deepEqual(n.pages, [["/guides/", 2], ["/", 1]])
})

test("one next step, with the stop rule first", () => {
  const n = numbers()
  assert.match(nextStep({ ...n, recentJoined: 6, recentTested: 2 }), /^Only 2 of the last 6 .* Pause new content/)
  assert.match(nextStep({ ...n, recentJoined: 6, recentTested: 3 }), /^1 free trial ends this week/)
  assert.match(nextStep({ ...n, joined: 0 }), /^Nobody new joined/)
  assert.match(nextStep({ ...n, trialsEnding: 0 }), /^Facebook brought in the most/)
  assert.match(nextStep({ ...n, trialsEnding: 0, sources: [["Not known", 3]] }), /^Tag the links/)
})

test("the email has counts only, never who", () => {
  const { text, subject, to } = weeklyReportPayload(numbers(), OWNER)
  assert.deepEqual(to, [OWNER])
  assert.equal(subject, "Your week: 3 new members, 3 water tests")
  assert.match(text, /21 December to 27 December/)
  assert.doesNotMatch(text, /@/)
  assert.doesNotMatch(text, /[–—]/)
})

// ── Sending ──

function fakeDb({ users = USERS, profiles = PROFILES, tests = TESTS, fail = false } = {}) {
  const tables = { user_profiles: profiles, water_tests: tests }
  return {
    reads: 0,
    auth: { admin: { listUsers: async ({ page, perPage }) => ({ data: { users: users.slice((page - 1) * perPage, page * perPage) }, error: null }) } },
    from(table) {
      const db = this
      return { select: () => ({ order: () => ({ range: async (a, b) => {
        db.reads += 1
        return fail ? { data: null, error: new Error("down") } : { data: tables[table].slice(a, b + 1), error: null }
      } }) }) }
    },
  }
}
function fakeResend(status = 200) {
  const calls = []
  return { calls, fetchImpl: async (url, init) => { calls.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return { ok: status < 300, status } } }
}
const send = (db, resend, over = {}) =>
  sendOwnerWeeklyReport({ db, resendKey: "k", ownerEmail: "", fetchImpl: resend.fetchImpl, now: NOW, ...over })

test("Monday's tries share one key, so only one email goes out", async () => {
  const resend = fakeResend()
  assert.equal(await send(fakeDb(), resend), "sent")
  assert.equal(await send(fakeDb(), resend, { now: new Date(+NOW + 45 * 60 * 1000) }), "sent")
  const keys = resend.calls.map((c) => c.headers["Idempotency-Key"])
  assert.equal(keys[0], keys[1])
  assert.equal(resend.calls[0].body.text, resend.calls[1].body.text)
  assert.equal(await send(fakeDb(), fakeResend(409)), "already_sent")
})

test("outside that hour it reads nothing and sends nothing, unless asked by hand", async () => {
  const db = fakeDb(); const resend = fakeResend(); const now = new Date("2026-12-23T01:00:00Z")
  assert.equal(await send(db, resend, { now }), "not_due")
  assert.equal(db.reads, 0)
  assert.equal(await send(db, resend, { now, force: true }), "sent")
  assert.match(resend.calls[0].headers["Idempotency-Key"], /^owner-weekly-manual-/)
})

test("more than 1,000 tests are all counted", async () => {
  const tests = Array.from({ length: 2500 }, () => ({ user_id: "a", created_at: "2026-12-24T03:00:00Z" }))
  const resend = fakeResend()
  await send(fakeDb({ tests }), resend)
  assert.match(resend.calls[0].body.subject, /2500 water tests/)
})

test("a failure is reported, never thrown", async () => {
  assert.equal(await send(fakeDb({ fail: true }), fakeResend()), "failed")
  assert.equal(await send(fakeDb(), fakeResend(500)), "failed")
  assert.equal(await send(fakeDb(), fakeResend(), { resendKey: "" }), "not_configured")
})

test("the timer can bring on the Monday report but can't force one", () => {
  const fn = readFileSync(new URL("../send-lifecycle-email/index.ts", import.meta.url), "utf8")
  assert.match(fn, /recurringSweep\(db\)[\s\S]{0,250}await ownerReport\(db\)/)
  assert.ok(fn.indexOf('if (fromTimer && body.action !== "sweep"') < fn.indexOf('body.action === "weekly_report"'))
})
