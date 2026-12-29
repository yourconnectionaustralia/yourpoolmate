// File: supabase/functions/_shared/owner-weekly-report.js
// The Monday report: one plain email to the owner about the week just gone.
// Who joined, where they came from, whether they logged a test, and the one
// thing to do next.
//
// It rides on the recurring-sweep timer (every 15 minutes, migration 036). In
// the 7 am hour on a Monday, Melbourne time, each run tries to send it and
// Resend's idempotency key lets only the first one through. So a failed try
// gets up to three more, daylight saving is handled, and no table is needed.
//
// Counts only: no member's name, email or readings are in it. Guest visits and
// the owner's own accounts are left out.
//
// No Deno APIs here: the caller passes in the database client and settings,
// so node:test can run it.

import { DEFAULT_ALLOWLIST_EMAIL, FROM_ADDRESS } from "./lifecycle-rules.js"
import { ownerAddress } from "./owner-signup-alert.js"
import { SOURCE_LABELS, cleanSource } from "./signup-source.js"

const DAY_MS = 24 * 60 * 60 * 1000
const ZONE = "Australia/Melbourne"
const PAGE = 1000
const MAX_PAGES = 100

// ── Melbourne time ───────────────────────────────────────────────

export function melbourneParts(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-AU", {
      timeZone: ZONE, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(date).map((p) => [p.type, p.value]),
  )
  return {
    weekday: parts.weekday.slice(0, 3),
    y: Number(parts.year), m: Number(parts.month), d: Number(parts.day),
    h: Number(parts.hour), min: Number(parts.minute), s: Number(parts.second),
  }
}

export function isReportTime(now) {
  const p = melbourneParts(now)
  return p.weekday === "Mon" && p.h === 7
}

// The instant a Melbourne calendar day starts. Day may run under 1 or past the
// end of the month. Midnight is never skipped: clocks change at 2 or 3 am.
export function melbourneMidnight(y, m, d) {
  const wanted = Date.UTC(y, m - 1, d)
  let t = wanted - 10 * 60 * 60 * 1000
  for (let i = 0; i < 2; i++) {
    const p = melbourneParts(new Date(t))
    t += wanted - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s)
  }
  return t
}

// Monday to Sunday, the last full week before `now`, and the week before it.
export function reportWeek(now) {
  const p = melbourneParts(now)
  const back = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday)
  const monday = p.d - back
  return {
    end: melbourneMidnight(p.y, p.m, monday),
    start: melbourneMidnight(p.y, p.m, monday - 7),
    previousStart: melbourneMidnight(p.y, p.m, monday - 14),
  }
}

const shortDate = (t) =>
  new Intl.DateTimeFormat("en-AU", { timeZone: ZONE, day: "numeric", month: "long" }).format(new Date(t))

// ── Counting ─────────────────────────────────────────────────────

// james+test@gmail.com counts as james@gmail.com.
const plainEmail = (email) => String(email ?? "").trim().toLowerCase().replace(/\+[^@]*(?=@)/, "")

/**
 * Has this member paid? The Stripe webhook stamps `premium_since` on every
 * payment. A one-off $79 often has no Stripe customer, so that alone would miss
 * people who paid. Access given by hand has neither.
 */
export function hasPaid(profile) {
  return profile?.is_premium === true && Boolean(profile.premium_since || profile.stripe_customer_id)
}

export function isRealMember(user, ownerEmail) {
  if (!user || user.is_anonymous === true) return false
  if (!(user.email_confirmed_at ?? user.confirmed_at)) return false
  const email = plainEmail(user.email)
  if (!email.includes("@") || email.endsWith("@yourpoolmate.com.au")) return false
  return email !== plainEmail(ownerEmail) && email !== plainEmail(DEFAULT_ALLOWLIST_EMAIL)
}

function tally(values) {
  const counts = new Map()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

/** Everything the email says, worked out from plain rows. */
export function weeklyNumbers({ users, profiles, tests, ownerEmail, now }) {
  const week = reportWeek(now)
  const members = users.filter((u) => isRealMember(u, ownerEmail))
  const ids = new Set(members.map((u) => u.id))
  const memberTests = tests.filter((t) => ids.has(t.user_id) && Date.parse(t.created_at) < week.end)
  const tested = new Set(memberTests.map((t) => t.user_id))
  const joinedBetween = (from, to) =>
    members.filter((u) => Date.parse(u.created_at) >= from && Date.parse(u.created_at) < to)

  const joined = joinedBetween(week.start, week.end)
  const recent = joinedBetween(week.end - 30 * DAY_MS, week.end)
  const weekTests = memberTests.filter((t) => Date.parse(t.created_at) >= week.start)
  const memberProfiles = profiles.filter((p) => ids.has(p.id))
  const sources = joined.map((u) => cleanSource(u.user_metadata?.signup_source))

  return {
    week,
    members: joinedBetween(0, week.end).length,
    joined: joined.length,
    joinedBefore: joinedBetween(week.previousStart, week.start).length,
    joinedAndTested: joined.filter((u) => tested.has(u.id)).length,
    recentJoined: recent.length,
    recentTested: recent.filter((u) => tested.has(u.id)).length,
    testers: new Set(weekTests.map((t) => t.user_id)).size,
    tests: weekTests.length,
    paying: memberProfiles.filter(hasPaid).length,
    trialsEnding: memberProfiles.filter((p) => {
      const ends = Date.parse(p.trial_ends_at ?? "")
      return p.is_premium !== true && ends >= week.end && ends < week.end + 7 * DAY_MS
    }).length,
    sources: tally(sources.map((s) => (s ? SOURCE_LABELS[s.source] : "Not known"))),
    campaigns: tally(sources.filter((s) => s?.campaign).map((s) => s.campaign)),
    pages: tally(sources.filter((s) => s?.page).map((s) => s.page)),
  }
}

// ── The email ────────────────────────────────────────────────────

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`

// One job, not a list. The first rule that fits wins. The half-way mark is the
// stop rule in the growth plan: fix the first test before making more content.
export function nextStep(n) {
  if (n.recentJoined >= 5 && n.recentTested / n.recentJoined < 0.5) {
    return `Only ${n.recentTested} of the last ${n.recentJoined} people to join have logged a test. Pause new content and fix that first step.`
  }
  if (n.joined === 0) {
    return "Nobody new joined. Spend this week being seen: answer a few questions in the pool groups and keep the posts going."
  }
  if (n.trialsEnding > 0) {
    return `${count(n.trialsEnding, "free trial ends", "free trials end")} this week. A short personal note asking how it's going is worth more than another post.`
  }
  const top = n.sources.find(([name]) => name !== "Not known")
  if (top) return `${top[0]} brought in the most people. Do more of what you did there.`
  return "Tag the links in your posts, so next week's report can say which one brought people in."
}

export function weeklyReportPayload(n, to) {
  const list = (rows) => rows.slice(0, 5).map(([name, c]) => `  ${name}: ${c}`)
  const lines = [
    `Your Pool Mate, ${shortDate(n.week.start)} to ${shortDate(n.week.end - DAY_MS / 2)}`,
    "",
    "DO THIS WEEK",
    nextStep(n),
    "",
    "NEW MEMBERS",
    `Joined: ${n.joined} (week before: ${n.joinedBefore})`,
    `Of those, logged a test: ${n.joinedAndTested}`,
    `Last 30 days: ${n.recentJoined} joined, ${n.recentTested} logged a test`,
  ]
  if (n.sources.length) lines.push("", "WHERE THEY CAME FROM", ...list(n.sources))
  if (n.campaigns.length) lines.push("", "POSTS AND CAMPAIGNS", ...list(n.campaigns))
  if (n.pages.length) lines.push("", "FIRST PAGE THEY OPENED", ...list(n.pages))
  lines.push(
    "",
    "EVERYONE",
    `Members: ${n.members}`,
    `Paying: ${n.paying}`,
    `Tested their water last week: ${count(n.testers, "member", "members")}, ${count(n.tests, "test", "tests")}`,
    `Free trials ending this week: ${n.trialsEnding}`,
    "",
    "Your own accounts and guest visits are left out.",
  )
  return {
    from: FROM_ADDRESS,
    to: [to],
    subject: `Your week: ${count(n.joined, "new member", "new members")}, ${count(n.tests, "water test", "water tests")}`,
    text: lines.join("\n"),
  }
}

// ── Reading and sending ──────────────────────────────────────────

async function allUsers(db) {
  const users = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: PAGE })
    if (error) throw error
    users.push(...data.users)
    if (data.users.length < PAGE) return users
  }
  throw new Error("too many users to count")
}

async function allRows(db, table, columns) {
  const rows = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await db.from(table).select(columns)
      .order("id").range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
  throw new Error(`too many rows in ${table} to count`)
}

// Never throws: a problem here must not affect members' own mail.
// `force` is a manual send: any day, and it doesn't use up Monday's.
export async function sendOwnerWeeklyReport({
  db,
  resendKey,
  ownerEmail,
  force = false,
  fetchImpl = fetch,
  now = new Date(),
}) {
  try {
    if (!force && !isReportTime(now)) return "not_due"
    if (!resendKey) return "not_configured"
    const to = ownerAddress(ownerEmail)
    const [users, profiles, tests] = await Promise.all([
      allUsers(db),
      allRows(db, "user_profiles", "id, is_premium, premium_since, stripe_customer_id, trial_ends_at"),
      allRows(db, "water_tests", "id, user_id, created_at"),
    ])
    const numbers = weeklyNumbers({ users, profiles, tests, ownerEmail: to, now })
    const key = force ? `manual-${now.getTime()}` : new Date(numbers.week.end).toISOString().slice(0, 10)

    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `owner-weekly-${key}`,
      },
      body: JSON.stringify(weeklyReportPayload(numbers, to)),
      signal: AbortSignal.timeout(8000),
    })
    // 409: this week's key is already used, so an earlier try got through (or is
    // on its way) and a count has moved since. Not a second email, not a fault.
    if (res.status === 409) return "already_sent"
    if (!res.ok) {
      console.error(`owner weekly report status=failed http=${res.status}`)
      return "failed"
    }
    console.log("owner weekly report status=sent")
    return "sent"
  } catch (err) {
    console.error("owner weekly report error:", err)
    return "failed"
  }
}
