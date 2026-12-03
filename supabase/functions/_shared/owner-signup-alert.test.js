import assert from "node:assert/strict"
import test from "node:test"
import {
  OWNER_ALERT_DEFAULT_EMAIL,
  OWNER_ALERT_FLAG,
  needsOwnerAlert,
  ownerAddress,
  ownerAlertPayload,
  sendOwnerSignupAlert,
} from "./owner-signup-alert.js"

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date("2026-11-29T01:30:00.000Z")

function member(overrides = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "New.Member@example.com",
    created_at: "2026-11-29T01:24:00.000Z",
    email_confirmed_at: "2026-11-29T01:25:00.000Z",
    is_anonymous: false,
    app_metadata: { provider: "email", providers: ["email"] },
    ...overrides,
  }
}

function fakeDb(users, { saveError = null } = {}) {
  const byId = new Map(users.map((u) => [u.id, structuredClone(u)]))
  return {
    byId,
    auth: {
      admin: {
        async getUserById(id) {
          const user = byId.get(id)
          return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: "not found" } }
        },
        async updateUserById(id, fields) {
          if (saveError) return { error: saveError }
          // Replaces the whole object, the strictest way the real one could behave.
          byId.get(id).app_metadata = fields.app_metadata
          return { error: null }
        },
      },
    },
  }
}

function fakeResend(status = 200) {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) })
    return { ok: status < 300, status }
  }
  return { calls, fetchImpl }
}

function send(db, resend, overrides = {}) {
  return sendOwnerSignupAlert({
    db,
    userId: member().id,
    resendKey: "test-key",
    ownerEmail: "",
    fetchImpl: resend.fetchImpl,
    now: NOW,
    ...overrides,
  })
}

test("a new member is reported to the owner once, and only to the owner", async () => {
  const db = fakeDb([member()])
  const resend = fakeResend()
  assert.equal(await send(db, resend), "sent")
  assert.equal(await send(db, resend), "not_needed")
  assert.equal(resend.calls.length, 1)
  const [call] = resend.calls
  assert.equal(call.url, "https://api.resend.com/emails")
  assert.deepEqual(call.body.to, ["hello@yourpoolmate.com.au"])
  assert.equal(call.body.cc, undefined)
  assert.equal(call.body.bcc, undefined)
  assert.equal(call.headers["Idempotency-Key"], `owner-signup-${member().id}`)
})

test("marking the account keeps the sign-in details already on it", async () => {
  const db = fakeDb([member({ app_metadata: { provider: "google", providers: ["google"] } })])
  await send(db, fakeResend())
  assert.deepEqual(db.byId.get(member().id).app_metadata, {
    provider: "google",
    providers: ["google"],
    [OWNER_ALERT_FLAG]: NOW.toISOString(),
  })
})

test("the email says who joined, when in Melbourne, and how", () => {
  const body = ownerAlertPayload(member({ app_metadata: { provider: "google" } }), "owner@example.com")
  assert.equal(body.subject, "New sign-up: new.member@example.com")
  assert.match(body.text, /Email: new\.member@example\.com/)
  assert.match(body.text, /Joined: 29\/11\/2026, 12:24\spm \(Melbourne time\)/)
  assert.match(body.text, /Signed up with: Google/)
  assert.equal(body.html, undefined)
})

test("guests, unconfirmed, older and already reported accounts are left out", () => {
  assert.equal(needsOwnerAlert(member(), NOW), true)
  assert.equal(needsOwnerAlert(member({ is_anonymous: true }), NOW), false)
  assert.equal(needsOwnerAlert(member({ email: "" }), NOW), false)
  assert.equal(needsOwnerAlert(member({ email_confirmed_at: null }), NOW), false)
  assert.equal(needsOwnerAlert(member({ created_at: new Date(NOW - 8 * DAY).toISOString() }), NOW), false)
  assert.equal(needsOwnerAlert(member({ app_metadata: { [OWNER_ALERT_FLAG]: NOW.toISOString() } }), NOW), false)
  assert.equal(needsOwnerAlert(null, NOW), false)
})

test("the owner inbox can be changed, and a blank setting uses the default", () => {
  assert.equal(ownerAddress("james@example.com"), "james@example.com")
  assert.equal(ownerAddress("  "), OWNER_ALERT_DEFAULT_EMAIL)
  assert.equal(ownerAddress(undefined), OWNER_ALERT_DEFAULT_EMAIL)
})

test("a failed send is not marked, so it is tried again", async () => {
  const db = fakeDb([member()])
  assert.equal(await send(db, fakeResend(500)), "failed")
  assert.equal(db.byId.get(member().id).app_metadata[OWNER_ALERT_FLAG], undefined)
  assert.equal(await send(db, fakeResend()), "sent")
})

test("without an email key nothing is called or marked", async () => {
  const db = fakeDb([member()])
  const resend = fakeResend()
  assert.equal(await send(db, resend, { resendKey: "" }), "not_configured")
  assert.equal(resend.calls.length, 0)
  assert.equal(db.byId.get(member().id).app_metadata[OWNER_ALERT_FLAG], undefined)
})

test("it never throws, even when the network or the database does", async () => {
  const db = fakeDb([member()])
  assert.equal(await send(db, { fetchImpl: async () => { throw new Error("offline") } }), "failed")
  const broken = { auth: { admin: { getUserById: async () => { throw new Error("down") } } } }
  assert.equal(await send(broken, fakeResend()), "failed")
})

test("a mark that cannot be saved still counts as sent", async () => {
  const db = fakeDb([member()], { saveError: { message: "nope" } })
  assert.equal(await send(db, fakeResend()), "sent")
})
