import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import {
  DEFAULT_ALLOWLIST_EMAIL,
  FROM_ADDRESS,
  REPLY_TO,
  TEMPLATE_KEYS,
  idempotencyKey,
  isAllowlisted,
  isStandardTrial,
  mayCallResend,
  nextTemplate,
} from "./lifecycle-rules.js"
import { renderTemplate, resendPayload } from "./lifecycle-templates.js"
import { renderMonthlyReport, renderWeeklyReminder } from "./recurring-templates.js"

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date("2026-09-26T02:00:00.000Z")

function ago(ms) {
  return new Date(NOW.getTime() - ms).toISOString()
}

function standard(ageDays, overrides = {}) {
  const created = new Date(NOW.getTime() - ageDays * DAY)
  return {
    user_id: "11111111-1111-4111-8111-111111111111",
    created_at: created.toISOString(),
    trial_ends_at: new Date(created.getTime() + 30 * DAY).toISOString(),
    is_premium: false,
    founding_member: true,
    plan: null,
    premium_since: null,
    test_count: 0,
    first_test_at: null,
    third_test_at: null,
    ...overrides,
  }
}

test("allowlist defaults to the founder inbox and can take extras", () => {
  assert.equal(isAllowlisted(DEFAULT_ALLOWLIST_EMAIL, ""), true)
  assert.equal(isAllowlisted("YourConnectionAustralia@gmail.com", undefined), true)
  assert.equal(isAllowlisted("someone@example.com", ""), false)
  assert.equal(isAllowlisted("pool@example.com", "pool@example.com"), true)
  assert.equal(isAllowlisted(DEFAULT_ALLOWLIST_EMAIL, "pool@example.com"), true)
  assert.equal(isAllowlisted("other@example.com", "pool@example.com"), false)
})

test("only an exact * or ALL opens live sends", () => {
  assert.equal(isAllowlisted("stranger@example.com", "*"), true)
  assert.equal(isAllowlisted("stranger@example.com", " ALL "), true)
  // A mixed value is a normal list. "*" or "ALL" does not open the gate
  // unless it is the entire secret.
  assert.equal(isAllowlisted("stranger@example.com", "ALL, stranger@example.com"), true)
  assert.equal(isAllowlisted("other@example.com", "ALL, stranger@example.com"), false)
  assert.equal(isAllowlisted("other@example.com", "*, stranger@example.com"), false)
})

test("Resend is not called without a key or an allowlisted address", () => {
  assert.equal(mayCallResend(DEFAULT_ALLOWLIST_EMAIL, "", ""), false)
  assert.equal(mayCallResend(DEFAULT_ALLOWLIST_EMAIL, "", "re_test"), true)
  assert.equal(mayCallResend("stranger@example.com", "", "re_test"), false)
  assert.equal(mayCallResend("stranger@example.com", "*", "re_test"), true)
  assert.equal(mayCallResend("not-an-email", "*", ""), false)
})

test("sender source gates the Resend fetch", () => {
  const src = readFileSync(new URL("./lifecycle-email.ts", import.meta.url), "utf8")
  const gate = src.indexOf("if (!mayCallResend(")
  const fetchCall = src.indexOf('fetch("https://api.resend.com/emails"')
  assert.ok(gate > -1)
  assert.ok(fetchCall > gate)
})

test("from and reply-to are the locked addresses", () => {
  const rendered = renderTemplate("L1", { firstName: "James", foundingMember: true })
  const payload = resendPayload(DEFAULT_ALLOWLIST_EMAIL, rendered)
  assert.equal(payload.from, "Your Pool Mate <hello@mail.yourpoolmate.com.au>")
  assert.equal(payload.reply_to, "hello@yourpoolmate.com.au")
  assert.equal(FROM_ADDRESS, payload.from)
  assert.equal(REPLY_TO, payload.reply_to)
  assert.equal(payload.from.includes("hello@yourpoolmate.com.au"), false)
  assert.equal(idempotencyKey("abc", "L1"), "lifecycle-abc-L1")
})

test("every template stays inside the style rules", () => {
  const keys = ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L13"]
  for (const founding of [true, false]) {
    for (const key of keys) {
      const rendered = renderTemplate(key, {
        firstName: "James",
        foundingMember: founding,
        plan: key === "L6" ? (founding ? "founding_lifetime" : "annual") : null,
        amountCents: founding ? 7900 : 4900,
        currency: "aud",
        receiptUrl: key === "L6" && founding ? "https://pay.stripe.com/receipts/example" : null,
      })
      const blob = `${rendered.subject}\n${rendered.preview}\n${rendered.text}\n${rendered.html}`
      assert.equal(blob.includes("\u2014"), false, key)
      assert.equal(blob.includes("\u2013"), false, key)
      assert.equal(/\blog\b/i.test(blob), false, `${key} log`)
      assert.equal(blob.includes("{{"), false, key)
      assert.match(rendered.html, /lang="en-AU"/)
      assert.match(rendered.text, /Hi James,/)
    }
  }
})

test("founding copy follows the recipient flag", () => {
  const founding = renderTemplate("L5", { firstName: "James", foundingMember: true })
  const yearly = renderTemplate("L5", { firstName: "James", foundingMember: false })
  assert.match(founding.text, /\$79/)
  assert.match(founding.text, /\$49\/year/)
  assert.equal(yearly.text.includes("$79"), false)
  assert.match(yearly.text, /\$49\/year/)

  const welcome = renderTemplate("L1", { firstName: "James", foundingMember: false })
  assert.equal(welcome.text.includes("$79"), false)
  const mid = renderTemplate("L4", { firstName: "James", foundingMember: false })
  assert.equal(mid.text.includes("$79"), false)
  // L7 goes to people who may share it after the 300 founding places are gone,
  // so it makes no price promise to the friend.
  assert.equal(renderTemplate("L7", { firstName: "James", foundingMember: true }).text.includes("$79"), false)
})

test("no email says a founding place is held: places go to the first 300 to pay", () => {
  for (const key of ["L1", "L2", "L3", "L4", "L5", "L6", "L7"]) {
    const e = renderTemplate(key, { firstName: "James", foundingMember: true, plan: "founding_lifetime", testCount: 3 })
    assert.doesNotMatch(`${e.preview}\n${e.text}\n${e.html}`, /held for|to sign up|you're one of them|as one of the first/i, key)
  }
  for (const key of ["L4", "L5"]) {
    assert.match(renderTemplate(key, { foundingMember: true }).text, /first 300 members to pay/, key)
  }
})

test("the emails match the app: photo tests, History, leaving with your data", () => {
  assert.match(renderTemplate("L1", {}).text, /photo of your test strip or pool shop printout/)
  assert.match(renderTemplate("L1", {}).text, /No card needed and no commitment.*download your data and delete your account/)
  assert.match(renderTemplate("L2", {}).text, /take a photo and the numbers fill themselves in/)
  for (const key of ["L1", "L2"]) assert.match(renderTemplate(key, {}).text, /You check every reading before it's saved/, key)
  assert.match(renderTemplate("L4", {}).text, /from History in the app/)
  assert.match(renderTemplate("L5", {}).text, /still download your data or delete your account/)
  assert.match(renderTemplate("L5", { membersOnly: true }).text, /Joining also opens Ask Mate/)
  assert.doesNotMatch(renderTemplate("L5", {}).text, /Joining also opens/)
  assert.match(renderTemplate("L7", {}).text, /yourpoolmate\.com\.au\/\?utm_source=email&utm_campaign=referral/)
})

test("the emails wear the current look: Inter Tight, flat colour, no capsule labels", () => {
  for (const key of ["L1", "L2", "L3", "L4", "L5", "L6", "L7"]) {
    const { html } = renderTemplate(key, { foundingMember: true, plan: "annual" })
    assert.match(html, /Inter Tight/, key)
    assert.doesNotMatch(html, /Albert|gradient|999px/, key)
  }
})

test("L6 omits the receipt line when there is no https url", () => {
  const withReceipt = renderTemplate("L6", {
    firstName: "James",
    foundingMember: true,
    plan: "founding_lifetime",
    amountCents: 7900,
    currency: "aud",
    receiptUrl: "https://pay.stripe.com/receipts/example",
  })
  assert.match(withReceipt.text, /Founding lifetime \(\$79\)/)
  assert.match(withReceipt.text, /\$79\.00 AUD/)
  assert.match(withReceipt.text, /Receipt: https:\/\/pay\.stripe\.com\/receipts\/example/)
  assert.match(withReceipt.html, /href="https:\/\/pay\.stripe\.com\/receipts\/example"/)

  const bare = renderTemplate("L6", {
    firstName: "James",
    foundingMember: false,
    plan: "annual",
    amountCents: 4900,
    currency: "aud",
    receiptUrl: "javascript:alert(1)",
  })
  assert.equal(bare.text.includes("Receipt:"), false)
  assert.equal(bare.html.includes("javascript:"), false)
  assert.match(bare.text, /Yearly \(\$49\/year\)/)
  assert.match(bare.text, /\$49\.00 AUD/)
})

test("a hostile first name falls back to there", () => {
  const rendered = renderTemplate("L1", {
    firstName: "<img src=x onerror=alert(1)>",
    foundingMember: true,
  })
  assert.match(rendered.text, /Hi there,/)
  assert.equal(rendered.html.includes("<img"), false)
  const named = renderTemplate("L2", { firstName: "O'Brien", foundingMember: false })
  assert.match(named.text, /Hi O'Brien,/)
})

test("open beta does not get the 30-day trial-ending copy", () => {
  const beta = standard(27, { trial_ends_at: "2027-03-31T12:59:59.000Z" })
  assert.equal(isStandardTrial(beta), false)
  assert.equal(nextTemplate(beta, [], NOW), null)

  const day14 = standard(14, { trial_ends_at: "2027-03-31T12:59:59.000Z" })
  assert.equal(nextTemplate(day14, [], NOW), null)
})

test("sweep picks one template in lifecycle order", () => {
  assert.equal(nextTemplate(standard(0.1), [], NOW), "L1")

  const tested = standard(0.1, { test_count: 1, first_test_at: ago(20 * 60 * 1000) })
  assert.equal(nextTemplate(tested, [], NOW), "L1")
  assert.equal(nextTemplate(tested, [{ template_key: "L1", status: "sent", created_at: ago(1000) }], NOW), "L3")

  assert.equal(nextTemplate(standard(0.1, { first_test_at: ago(5 * 60 * 1000), test_count: 1 }), [
    { template_key: "L1", status: "sent", created_at: ago(1000) },
  ], NOW), null)

  // Welcome still wins during the first week. The nudge waits a day after L1.
  assert.equal(nextTemplate(standard(3), [], NOW), "L1")
  assert.equal(nextTemplate(standard(3), [{ template_key: "L1", status: "sent", created_at: ago(60 * 60 * 1000) }], NOW), null)
  assert.equal(nextTemplate(standard(3), [{ template_key: "L1", status: "sent", created_at: ago(DAY) }], NOW), "L2")
  assert.equal(nextTemplate(standard(8, { test_count: 1, first_test_at: ago(1 * DAY) }), [], NOW), "L3")

  assert.equal(nextTemplate(standard(14), [], NOW), "L4")
  assert.equal(nextTemplate(standard(27), [], NOW), "L5")
  assert.equal(nextTemplate(standard(27, { is_premium: true, plan: "annual", premium_since: ago(3 * DAY) }), [], NOW), "L6")

  const paidToday = standard(10, {
    is_premium: true,
    plan: "founding_lifetime",
    premium_since: ago(5 * 60 * 1000),
  })
  assert.equal(nextTemplate(paidToday, [], NOW), null)

  const third = standard(20, {
    test_count: 3,
    first_test_at: ago(10 * DAY),
    third_test_at: ago(2 * DAY),
  })
  assert.equal(nextTemplate(third, [], NOW), "L7")
  assert.equal(nextTemplate(third, [{ template_key: "L6", status: "sent", created_at: ago(1 * DAY) }], NOW), null)
  assert.equal(nextTemplate(third, [{ template_key: "L6", status: "sent", created_at: ago(3 * DAY) }], NOW), "L7")

  const skipped = standard(0.2)
  assert.equal(nextTemplate(skipped, [{ template_key: "L1", status: "skipped", created_at: ago(1000) }], NOW), null)

  const failed = standard(4)
  assert.equal(nextTemplate(failed, [
    { template_key: "L1", status: "sent", created_at: ago(3 * DAY) },
    { template_key: "L2", status: "failed", created_at: ago(1000) },
  ], NOW), "L2")

  const inflight = standard(0.2)
  assert.equal(nextTemplate(inflight, [{ template_key: "L1", status: "pending", created_at: ago(60 * 1000) }], NOW), null)
  assert.equal(nextTemplate(inflight, [{ template_key: "L1", status: "pending", created_at: ago(20 * 60 * 1000) }], NOW), "L1")
})

test("subjects stay on the locked lines", () => {
  assert.equal(renderTemplate("L1", { foundingMember: true }).subject, "Welcome - your first step takes about 2 minutes")
  assert.equal(renderTemplate("L2", {}).subject, "Got a pool shop printout? That's all you need")
  assert.equal(renderTemplate("L3", {}).subject, "Your first test is in - here's what to do with it")
  assert.equal(renderTemplate("L4", { foundingMember: true }).subject, "Why your pool warranty cares about your water tests")
  assert.equal(renderTemplate("L5", { foundingMember: true }).subject, "Your free trial ends this week")
  assert.equal(renderTemplate("L6", { plan: "annual" }).subject, "Welcome aboard - you're all set")
  assert.equal(renderTemplate("L7", {}).subject, "Know another pool owner?")
  assert.equal(renderTemplate("L13", {}).subject, "Put Your Pool Mate on your home screen")
})

test("L5 names the trial end date in Melbourne time, or falls back", () => {
  const dated = renderTemplate("L5", { firstName: "James", foundingMember: true, trialEndsAt: "2026-11-19T14:00:00.000Z" }) // 1am 20 Nov in Melbourne
  assert.match(dated.text, /ends on Friday 20 November\./)
  const undated = renderTemplate("L5", { firstName: "James", foundingMember: false, trialEndsAt: "not a date" })
  assert.match(undated.text, /ends in a few days\./)
})

test("footer has no ABN, and priced emails say AUD once", () => {
  const l5 = renderTemplate("L5", { firstName: "James", foundingMember: true })
  assert.doesNotMatch(l5.html, /ABN/)
  assert.doesNotMatch(l5.text, /ABN/)
  assert.match(l5.html, /Your Pool Mate &middot; Australian owned/)
  assert.match(l5.text, /All prices are in Australian dollars\./)
  const l2 = renderTemplate("L2", { firstName: "James" })
  assert.equal(l2.text.includes("Australian dollars"), false)
})

test("test buttons open the test form; L4 and L5 show the record so far", () => {
  for (const key of ["L1", "L2", "L4"]) {
    assert.ok(renderTemplate(key, {}).html.includes("https://app.yourpoolmate.com.au/?test=1"), key)
  }
  const l4 = renderTemplate("L4", { foundingMember: false, testCount: 3 })
  assert.ok(l4.text.includes("you've added 3 tests so far"))
  assert.ok(l4.preview.includes("3 tests"))
  const none = renderTemplate("L4", { foundingMember: false, testCount: 0 })
  assert.ok(none.text.includes("You haven't added a test yet"))
  const unknown = renderTemplate("L4", { foundingMember: false })
  assert.ok(unknown.text.includes("If you've been adding tests"))
  assert.ok(renderTemplate("L5", { foundingMember: true, testCount: 1 }).text.includes("your 1 test, each with its date, stays saved"))
  assert.ok(renderTemplate("L5", { foundingMember: true }).text.includes("your test history stays saved"))
})

test("no email names a founder or shows an ABN, and none has a dash that is not a hyphen", () => {
  const all = ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L13"].map((key) =>
    renderTemplate(key, { firstName: "James", foundingMember: true, testCount: 3, plan: "founding_lifetime", amountCents: 7900, currency: "aud", trialEndsAt: "2026-11-19T14:00:00.000Z" }))
  all.push(renderWeeklyReminder({ firstName: "James", reminderDay: 6, daysSinceTest: 9, tests: 3, lastScore: 82, unsubscribeUrl: "https://example.com/u" }))
  all.push(renderMonthlyReport({ firstName: "James", monthName: "October", tests: 4, firstScore: 71, lastScore: 86, bestScore: 88, lowestScore: 71, doses: 5, lastReadings: null, unsubscribeUrl: "https://example.com/u" }))
  for (const mail of all) {
    const blob = `${mail.subject}\n${mail.preview}\n${mail.text}\n${mail.html}`
    assert.doesNotMatch(blob, /founder/i, mail.subject)
    assert.doesNotMatch(blob, /\bABN\b/, mail.subject)
    assert.doesNotMatch(blob, /[\u2013\u2014]|&(mdash|ndash|#8212|#8211|#x2014|#x2013);/i, mail.subject)
  }
})

test("L1 explains home and shop testing, L3 introduces Ask Mate and My Shed, L7 says it is not a big business", () => {
  const l1 = renderTemplate("L1", { firstName: "James" })
  assert.ok(l1.text.includes("test at home as well as at the pool shop"))
  assert.ok(l1.text.includes("if you visit more than one shop, your records are split"))
  assert.ok(l1.text.includes("keeps your pool in your control"))
  const l3 = renderTemplate("L3", { firstName: "James" })
  assert.ok(l3.text.includes("ASK MATE") && l3.text.includes("MY SHED"))
  assert.equal(l3.text.includes("See your Health Score"), false)
  assert.equal(l3.html.includes("See your Health Score"), false)
  const l7 = renderTemplate("L7", { firstName: "James" })
  assert.ok(l7.text.includes("isn't run by any big business"))
  assert.equal(l7.text.includes("one-person"), false)
})

test("L13 goes once, days 4 to 12, and gives way to every other email", () => {
  const sent = (key, days) => ({ template_key: key, status: "sent", created_at: ago(days * DAY) })
  assert.equal(nextTemplate(standard(3.9), [sent("L1", 3.9), sent("L2", 1.9)], NOW), null)
  assert.equal(nextTemplate(standard(4.1), [sent("L1", 4.1), sent("L2", 2.1)], NOW), "L13")
  assert.equal(nextTemplate(standard(11.9), [sent("L1", 11.9)], NOW), "L13")
  assert.equal(nextTemplate(standard(12.1), [sent("L1", 12)], NOW), null)
  assert.equal(nextTemplate(standard(5), [sent("L1", 5), sent("L2", 3), sent("L13", 1)], NOW), null)
  // Not twice, even if the address was held back by the allowlist.
  assert.equal(nextTemplate(standard(5), [sent("L1", 5), sent("L2", 3), { template_key: "L13", status: "skipped", created_at: ago(DAY) }], NOW), null)
  // Their first-test email wins, then L13 waits 36 hours.
  const tested = standard(5, { test_count: 1, first_test_at: ago(DAY) })
  assert.equal(nextTemplate(tested, [sent("L1", 5)], NOW), "L3")
  assert.equal(nextTemplate(tested, [sent("L1", 5), sent("L3", 1)], NOW), null)
  assert.equal(nextTemplate(tested, [sent("L1", 5), sent("L3", 1.6)], NOW), "L13")
  // Never a fourth email inside 7 days.
  assert.equal(nextTemplate(tested, [sent("L1", 5), sent("L2", 3), sent("L3", 1.6)], NOW), null)
  // Only people who can open the app.
  const ended = standard(5, { trial_ends_at: ago(DAY) })
  assert.equal(nextTemplate(ended, [sent("L1", 5), sent("L2", 3)], NOW), null)
})

test("L13 covers iPhone and Android, and the ledger accepts every template key", () => {
  const mail = renderTemplate("L13", { firstName: "James" })
  for (const words of ["Safari", "menu button", "Share", "View More", "Add to Home Screen", "Edit Actions", "Open as Web App", "Chrome", "Install"]) {
    assert.ok(mail.text.includes(words), words)
    assert.ok(mail.html.includes(words), words)
  }
  const sql = readFileSync(new URL("../../migrations/037_home_screen_email.sql", import.meta.url), "utf8")
  for (const key of TEMPLATE_KEYS) assert.ok(sql.includes(`'${key}'`), key)
})
