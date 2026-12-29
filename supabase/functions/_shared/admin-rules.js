// File: supabase/functions/_shared/admin-rules.js
// Pure helpers for the admin-console edge function (Mac admin app).
// No network and no database here, so node:test covers them (admin.test.js).

import { parseAllowlist } from "./lifecycle-rules.js"
import { hasPaid, isRealMember } from "./owner-weekly-report.js"
import { cleanSource, describeSource } from "./signup-source.js"

const DAY = 24 * 60 * 60 * 1000

export const FEEDBACK_SOURCES = ["feedback", "feedback_rounds", "suggestions"]
export const FEEDBACK_STATUSES = ["new", "in_progress", "done", "wont_do"]
export const IDEA_STATUSES = ["new", "exploring", "planned", "done", "parked"]
export const AUDIENCES = ["me", "all_members", "trial", "paid", "trial_ended_unpaid"]

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("")

export async function sha256Hex(text) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text))))
}

export function randomHex(bytes = 32) {
  const a = new Uint8Array(bytes)
  crypto.getRandomValues(a)
  return hex(a.buffer)
}

export function isKeyHash(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value)
}

export function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

/** Equal-time compare for two hex strings. */
export function sameHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// ── Marketing opt-out links ──────────────────────────────────
// Token = base64url(email).hmac. HMAC-SHA256 of "edm:<email>" with a server
// secret, so a link only works for the address it was sent to.

function b64url(text) {
  const bytes = new TextEncoder().encode(text)
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function unb64url(text) {
  const pad = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4)
  const bin = atob(pad)
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  )
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))
}

export async function signOptout(secret, email) {
  if (!secret) throw new Error("secret required")
  const e = String(email).trim().toLowerCase()
  return `${b64url(e)}.${await hmacHex(secret, `edm:${e}`)}`
}

export async function verifyOptout(secret, token) {
  if (!secret || typeof token !== "string" || token.length > 600) return null
  const [enc, sig, extra] = token.split(".")
  if (extra !== undefined || !enc || !sig) return null
  let email
  try {
    email = unb64url(enc)
  } catch {
    return null
  }
  if (!email.includes("@")) return null
  return sameHex(await hmacHex(secret, `edm:${email}`), sig) ? email : null
}

// ── Members ──────────────────────────────────────────────────
// users: auth admin list rows; profiles: user_profiles rows keyed by id.

export function memberState(profile, now) {
  if (!profile) return "unknown"
  if (profile.is_premium) return profile.plan === "founding_lifetime" ? "lifetime" : "paid"
  if (["canceled", "unpaid", "incomplete_expired"].includes(profile.subscription_status) || profile.premium_since) {
    return "churned"
  }
  const ends = profile.trial_ends_at ? Date.parse(profile.trial_ends_at) : NaN
  if (Number.isFinite(ends) && ends > now.getTime()) return "trial"
  return "trial_ended"
}

// `is_real` uses the Monday report's rule, so both show the same numbers: a
// confirmed email, and not one of James's own accounts.

export function joinMembers(users, profiles, now, ownerEmail = null) {
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]))
  return (users ?? []).map((u) => {
    const p = byId.get(u.id) ?? null
    const provider = u.app_metadata?.provider ?? (u.is_anonymous ? "anonymous" : "email")
    return {
      id: u.id,
      email: u.email ?? null,
      created_at: u.created_at,
      last_sign_in_at: u.last_sign_in_at ?? null,
      is_anonymous: Boolean(u.is_anonymous) || !u.email,
      provider,
      first_name: p?.first_name ?? null,
      postcode: p?.postcode ?? null,
      plan: p?.plan ?? null,
      signup_rank: p?.signup_rank ?? null,
      founding_member: p?.founding_member ?? false,
      trial_ends_at: p?.trial_ends_at ?? null,
      subscription_status: p?.subscription_status ?? null,
      state: memberState(p, now),
      is_real: isRealMember(u, ownerEmail),
      paid_us: hasPaid(p),
      came_from: cleanSource(u.user_metadata?.signup_source) ? describeSource(u.user_metadata.signup_source) : null,
    }
  }).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
}

export function summariseMembers(members, now) {
  const real = members.filter((m) => m.is_real)
  const anonymous = members.filter((m) => m.is_anonymous).length
  const since = (days) => real.filter((m) => now.getTime() - Date.parse(m.created_at) <= days * DAY).length
  const count = (state) => real.filter((m) => m.state === state).length
  // Full access with no payment behind it was given, not sold.
  const bought = (state) => real.filter((m) => m.state === state && m.paid_us).length
  const paid = bought("paid") + bought("lifetime")
  const decided = paid + count("trial_ended") + count("churned")

  // Daily sign-ups for the last 90 days, oldest first, in UTC days.
  const days = []
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 89 * DAY
  const buckets = new Array(90).fill(0)
  for (const m of real) {
    const i = Math.floor((Date.parse(m.created_at) - start) / DAY)
    if (i >= 0 && i < 90) buckets[i]++
  }
  for (let i = 0; i < 90; i++) days.push({ day: new Date(start + i * DAY).toISOString().slice(0, 10), count: buckets[i] })

  return {
    total: real.length,
    anonymous,
    // James's own accounts, and people who never confirmed their email.
    left_out: members.length - real.length - anonymous,
    last_7_days: since(7),
    last_30_days: since(30),
    active_trials: count("trial"),
    trials_ended_unpaid: count("trial_ended"),
    paid_lifetime: bought("lifetime"),
    paid_annual: bought("paid"),
    paid_total: paid,
    given_free: count("lifetime") + count("paid") - paid,
    churned: count("churned"),
    // Of members whose trial has run its course, the share who paid.
    conversion_rate: decided ? paid / decided : null,
    signups_by_day: days,
  }
}

/**
 * Recipients for an EDM. "me" is the owner only. Others are real members with
 * an email, minus opt-outs, then cut to the EMAIL_ALLOWLIST (same hard-stop as
 * lifecycle mail: blank = owner only, "*" = everyone).
 */
export function pickAudience(members, audience, optouts, allowlistRaw, ownerEmail = null) {
  if (!AUDIENCES.includes(audience)) return { recipients: [], held_by_allowlist: 0, opted_out: 0 }
  if (audience === "me") {
    const recipients = ownerEmail ? [{ user_id: null, email: ownerEmail, first_name: "James" }] : []
    return { recipients, held_by_allowlist: 0, opted_out: 0 }
  }
  const out = new Set((optouts ?? []).map((e) => String(e).toLowerCase()))
  const want = (m) => {
    if (m.is_anonymous || !m.email) return false
    if (audience === "trial") return m.state === "trial"
    if (audience === "paid") return m.state === "paid" || m.state === "lifetime"
    if (audience === "trial_ended_unpaid") return m.state === "trial_ended" || m.state === "churned"
    return true
  }
  const chosen = members.filter(want)
  const seen = new Set()
  const unique = chosen.filter((m) => {
    const e = m.email.toLowerCase()
    if (seen.has(e)) return false
    seen.add(e)
    return true
  })
  const notOut = unique.filter((m) => !out.has(m.email.toLowerCase()))
  const allow = parseAllowlist(allowlistRaw)
  if (ownerEmail) allow.emails.add(String(ownerEmail).toLowerCase())
  const recipients = notOut
    .filter((m) => allow.allowAll || allow.emails.has(m.email.toLowerCase()))
    .map((m) => ({ user_id: m.id, email: m.email, first_name: m.first_name }))
  return {
    recipients,
    opted_out: unique.length - notOut.length,
    held_by_allowlist: notOut.length - recipients.length,
  }
}

// ── Stripe ───────────────────────────────────────────────────

export function stripeMode(key) {
  const k = String(key ?? "")
  if (!k) return "not_configured"
  if (k.includes("_test_")) return "test"
  if (k.includes("_live_")) return "live"
  return "unknown"
}

/** Totals from Stripe balance transactions (amounts in cents). */
export function summariseStripe(txns, now) {
  const out = { gross_30: 0, net_30: 0, fees_30: 0, refunds_30: 0, gross_90: 0, net_90: 0, charges_30: 0, currency: "aud", by_month: [] }
  const months = new Map()
  for (const t of txns ?? []) {
    const at = (t.created ?? 0) * 1000
    const age = now.getTime() - at
    if (t.currency) out.currency = t.currency
    const isCharge = t.type === "charge" || t.type === "payment"
    const isRefund = t.type === "refund" || t.type === "payment_refund"
    if (!isCharge && !isRefund) continue
    const key = new Date(at).toISOString().slice(0, 7)
    months.set(key, (months.get(key) ?? 0) + (t.net ?? 0))
    if (age <= 90 * DAY) {
      if (isCharge) out.gross_90 += t.amount ?? 0
      out.net_90 += t.net ?? 0
    }
    if (age <= 30 * DAY) {
      if (isCharge) {
        out.gross_30 += t.amount ?? 0
        out.charges_30++
      }
      if (isRefund) out.refunds_30 += -(t.amount ?? 0)
      out.fees_30 += t.fee ?? 0
      out.net_30 += t.net ?? 0
    }
  }
  out.by_month = [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, net]) => ({ month, net }))
  return out
}

// ── Claude output tidy-up ────────────────────────────────────
// House style for outbound mail: no long dashes (see lifecycle-templates).
export function tidyCopy(text) {
  return String(text ?? "")
    .replace(/\s*[—–]\s*/g, " - ")
    .replace(/&(mdash|ndash);/gi, "-")
    .trim()
}

export function shortTitle(text, max = 60) {
  const one = String(text ?? "").replace(/\s+/g, " ").trim()
  return one.length <= max ? one : `${one.slice(0, max - 1).trimEnd()}…`
}
