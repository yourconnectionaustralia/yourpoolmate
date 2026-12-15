import assert from "node:assert/strict"
import test from "node:test"
import { createHmac } from "node:crypto"
import {
  MAX_ACKS_PER_SENDER_PER_DAY, ackDecision, ackText, clipBody, firstName, looksUrgent, parseAddress, verifyWebhook,
} from "./support-inbound.js"

const SECRET_BYTES = Buffer.from("a-test-secret-that-is-long-enough")
const SECRET = `whsec_${SECRET_BYTES.toString("base64")}`
const NOW = Date.parse("2026-12-15T08:00:00Z")
const TS = String(Math.floor(NOW / 1000))
const sign = (id, ts, body) => `v1,${createHmac("sha256", SECRET_BYTES).update(`${id}.${ts}.${body}`).digest("base64")}`

test("verifyWebhook accepts a fresh, correctly signed body", async () => {
  const body = '{"type":"inbox.email.received"}'
  assert.equal(await verifyWebhook({ secret: SECRET, id: "msg_1", timestamp: TS, signature: sign("msg_1", TS, body), body, now: NOW }), true)
})

test("verifyWebhook accepts when any of several signatures matches", async () => {
  const body = "{}"
  const sig = `v1,bm90LXJpZ2h0 ${sign("msg_1", TS, body)}`
  assert.equal(await verifyWebhook({ secret: SECRET, id: "msg_1", timestamp: TS, signature: sig, body, now: NOW }), true)
})

test("verifyWebhook rejects a changed body, wrong secret, stale time or missing parts", async () => {
  const body = '{"a":1}'
  const sig = sign("msg_1", TS, body)
  assert.equal(await verifyWebhook({ secret: SECRET, id: "msg_1", timestamp: TS, signature: sig, body: '{"a":2}', now: NOW }), false)
  assert.equal(await verifyWebhook({ secret: `whsec_${Buffer.from("other").toString("base64")}`, id: "msg_1", timestamp: TS, signature: sig, body, now: NOW }), false)
  assert.equal(await verifyWebhook({ secret: SECRET, id: "msg_1", timestamp: TS, signature: sig, body, now: NOW + 10 * 60 * 1000 }), false)
  assert.equal(await verifyWebhook({ secret: SECRET, id: "msg_2", timestamp: TS, signature: sig, body, now: NOW }), false)
  assert.equal(await verifyWebhook({ secret: "", id: "msg_1", timestamp: TS, signature: sig, body, now: NOW }), false)
  assert.equal(await verifyWebhook({ secret: SECRET, id: "msg_1", timestamp: TS, signature: null, body, now: NOW }), false)
})

test("parseAddress handles display names and bare addresses", () => {
  assert.deepEqual(parseAddress("Jo Smith <Jo@Example.com>"), { email: "jo@example.com", name: "Jo Smith" })
  assert.deepEqual(parseAddress('"Smith, Jo" <jo@example.com>'), { email: "jo@example.com", name: "Smith, Jo" })
  assert.deepEqual(parseAddress("jo@example.com"), { email: "jo@example.com", name: null })
  assert.equal(parseAddress("not an address"), null)
  assert.equal(parseAddress(null), null)
})

const base = {
  enabled: true, isNewTicket: true, alreadyAcked: false, senderAcksLastDay: 0,
  fromEmail: "jo@example.com", subject: "App won't load my tests", folder: "inbox",
}

test("ackDecision sends on a new ticket from a real person", () => {
  assert.deepEqual(ackDecision(base), { send: true, reason: "ok" })
})

test("ackDecision stays quiet when switched off, on replies and on repeats", () => {
  assert.equal(ackDecision({ ...base, enabled: false }).reason, "auto_ack_off")
  assert.equal(ackDecision({ ...base, isNewTicket: false }).reason, "existing_thread")
  assert.equal(ackDecision({ ...base, alreadyAcked: true }).reason, "already_acked")
  assert.equal(ackDecision({ ...base, senderAcksLastDay: MAX_ACKS_PER_SENDER_PER_DAY }).reason, "sender_cap")
})

test("ackDecision never answers robots, ourselves, spam or auto-replies", () => {
  assert.equal(ackDecision({ ...base, fromEmail: "noreply@shop.example" }).reason, "no_reply_sender")
  assert.equal(ackDecision({ ...base, fromEmail: "mailer-daemon@example.com" }).reason, "no_reply_sender")
  assert.equal(ackDecision({ ...base, fromEmail: "hello@yourpoolmate.com.au" }).reason, "own_domain")
  assert.equal(ackDecision({ ...base, fromEmail: "hello@mail.yourpoolmate.com.au" }).reason, "own_domain")
  assert.equal(ackDecision({ ...base, subject: "Out of Office: back Monday" }).reason, "auto_reply")
  assert.equal(ackDecision({ ...base, subject: "Automatic reply: hello" }).reason, "auto_reply")
  assert.equal(ackDecision({ ...base, folder: "spam" }).reason, "spam")
  assert.equal(ackDecision({ ...base, fromEmail: "" }).reason, "no_sender")
})

test("looksUrgent catches chemical safety words only", () => {
  assert.equal(looksUrgent("Help", "my son swallowed some chlorine"), true)
  assert.equal(looksUrgent("Acid in my eyes?", ""), true)
  assert.equal(looksUrgent("Billing question", "How do I change my card?"), false)
})

test("ackText carries the ref, greets by first name and leads with safety when urgent", () => {
  const plain = ackText({ ref: "YPM-1001", name: "Jo Smith", urgent: false })
  assert.match(plain, /^Hi Jo,/)
  assert.match(plain, /YPM-1001/)
  assert.doesNotMatch(plain, /13 11 26/)
  const urgent = ackText({ ref: "YPM-1002", name: null, urgent: true })
  assert.match(urgent, /^Hi there,/)
  assert.ok(urgent.indexOf("13 11 26") < urgent.indexOf("YPM-1002"))
})

test("firstName ignores junk display names", () => {
  assert.equal(firstName("jo@example.com"), null)
  assert.equal(firstName("Mary-Anne O'Neil"), "Mary-Anne")
  assert.equal(firstName(""), null)
})

test("clipBody caps very long emails", () => {
  assert.equal(clipBody("x".repeat(30000)).length, 20000)
  assert.equal(clipBody(null), "")
})
