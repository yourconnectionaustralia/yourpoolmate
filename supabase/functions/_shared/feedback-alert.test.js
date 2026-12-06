import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { FEEDBACK_ALERT_MAX_AGE_MS, feedbackAlertPayload, isRoundId, needsFeedbackAlert, sendFeedbackAlert } from "./feedback-alert.js"

const NOW = new Date("2026-12-06T02:00:00Z")
const ID = "7d5c2f0e-1b2a-4c3d-9e8f-0a1b2c3d4e5f"
const round = (over = {}) => ({
  id: ID,
  submitted_by: "Owner@Example.com",
  round_label: "Round – 06/12/2026",
  notes: [{ page: "health", page_label: "Today", note: "The weather card is too long", x: null, y: null }],
  device_info: "Mozilla/5.0 (iPhone)",
  created_at: new Date(NOW.getTime() - 30_000).toISOString(),
  notified_at: null,
  ...over,
})

test("only a fresh, unsent round with notes is emailed", () => {
  assert.equal(needsFeedbackAlert(round(), NOW), true)
  assert.equal(needsFeedbackAlert(round({ notified_at: NOW.toISOString() }), NOW), false)
  assert.equal(needsFeedbackAlert(round({ notes: [] }), NOW), false)
  assert.equal(needsFeedbackAlert(round({ created_at: new Date(NOW.getTime() - FEEDBACK_ALERT_MAX_AGE_MS - 1000).toISOString() }), NOW), false)
  assert.equal(needsFeedbackAlert(null, NOW), false)
  assert.equal(isRoundId(ID), true)
  assert.equal(isRoundId("1; drop table"), false)
})

test("the email lists each note, replies to the member, and says how to close it", () => {
  const p = feedbackAlertPayload(round(), "owner@yourpoolmate.com.au")
  assert.deepEqual(p.to, ["owner@yourpoolmate.com.au"])
  assert.equal(p.reply_to, "owner@example.com")
  assert.match(p.subject, /^Feedback \(1\): The weather card is too long/)
  assert.match(p.text, /1\. \[Today\]\n   The weather card is too long/)
  assert.match(p.text, new RegExp(`status = 'done'.*id = '${ID}'`))
  const guest = feedbackAlertPayload(round({ submitted_by: null }), "o@x.com")
  assert.equal("reply_to" in guest, false)
  assert.match(guest.text, /a guest/)
})

function fakeDb(row) {
  const updates = []
  return {
    updates,
    from() {
      return {
        select() { return this },
        eq() { return this },
        maybeSingle: async () => ({ data: row, error: null }),
        update(v) { updates.push(v); return { eq: async () => ({ error: null }) } },
      }
    },
  }
}

test("sends once with an idempotency key and marks the round", async () => {
  const db = fakeDb(round())
  const calls = []
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return { ok: true } }
  assert.equal(await sendFeedbackAlert({ db, id: ID, resendKey: "k", ownerEmail: "", fetchImpl, now: NOW }), "sent")
  assert.equal(calls[0].init.headers["Idempotency-Key"], `feedback-${ID}`)
  assert.equal(JSON.parse(calls[0].init.body).to[0], "hello@yourpoolmate.com.au")
  assert.deepEqual(db.updates, [{ notified_at: NOW.toISOString() }])
  assert.equal(await sendFeedbackAlert({ db: fakeDb(round({ notified_at: "x" })), id: ID, resendKey: "k", fetchImpl, now: NOW }), "not_needed")
  assert.equal(await sendFeedbackAlert({ db, id: "nope", resendKey: "k", fetchImpl, now: NOW }), "bad_id")
  assert.equal(await sendFeedbackAlert({ db: fakeDb(round()), id: ID, resendKey: "", fetchImpl, now: NOW }), "not_configured")
})

test("the app sends the alert after saving, and the database stamps sender and status", () => {
  const overlay = readFileSync(new URL("../../../src/FeedbackOverlay.jsx", import.meta.url), "utf8")
  assert.match(overlay, /insert\(\{\s*id,[\s\S]*?functions\.invoke\('feedback-alert', \{ body: \{ id \} \}\)/)
  const sql = readFileSync(new URL("../../migrations/031_feedback_triage.sql", import.meta.url), "utf8")
  assert.match(sql, /new\.user_id\s+:= auth\.uid\(\)/)
  assert.match(sql, /new\.status\s+:= 'new'/)
  assert.match(sql, /revoke all on public\.feedback_inbox from public, anon, authenticated/)
  const deploy = readFileSync(new URL("../../../.github/workflows/supabase-deploy.yml", import.meta.url), "utf8")
  assert.match(deploy, /functions deploy feedback-alert/)
})
