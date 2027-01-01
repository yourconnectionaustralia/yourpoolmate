// File: supabase/functions/admin-console/index.ts
// Deno runtime — NOT Node.js
//
// Back end for the Mac admin app (mac-admin/). One POST endpoint:
//   POST { action, ...params }   header  x-admin-key: <device key>
//
// Who can call it: a Mac paired to an admin (public.admin_devices, key stored
// as a SHA-256 hash; the key itself lives only in that Mac's Keychain).
// Pairing a new Mac: the app sends action "pair_request" with the key's hash;
// this function emails the owner an 8-digit code, and the owner types it into
// that Mac (action "pair_confirm"). One wrong code cancels the request, so it
// can't be guessed. Revoke a Mac: update admin_devices set status = 'revoked'.
//
// No browser should ever call this, so it sends no CORS headers. JWT
// verification is off at the gateway because the device key is the auth
// (and the opt-out link below is opened from an inbox with no JWT).
//
// GET/POST ?unsub=<token>    news email opt-out (one-click POST supported)
//
// Supabase serves edge function HTML as plain text, so the opt-out page is
// plain text and does its work on the first visit.
//
// Secrets used (all already set for other functions): SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY, STRIPE_SECRET_KEY,
// RESEND_API_KEY, EMAIL_ALLOWLIST, LIFECYCLE_CRON_SECRET (or UNSUBSCRIBE_SECRET).
// Optional: ADMIN_MODEL (default claude-opus-5-5).
// Website, social and ad numbers (each part shows set-up steps until its key is
// in): GA4_SERVICE_ACCOUNT (the JSON key file), BUFFER_API_KEY, META_ADS_TOKEN
// (ads_read only), and GA4_PROPERTY_ID only if the Analytics property changes.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2"
import {
  AUDIENCES, FEEDBACK_SOURCES, FEEDBACK_STATUSES, IDEA_STATUSES,
  isKeyHash, isUuid, joinMembers, pickAudience, sameHex, sha256Hex, shortTitle,
  signOptout, stripeMode, summariseMembers, summariseStripe, verifyOptout,
} from "../_shared/admin-rules.js"
import { EDM_SCHEMA, edmPayload, normaliseDraft, renderEdm } from "../_shared/admin-email.js"
import { EDM_SYSTEM, IDEAS_SYSTEM } from "../_shared/admin-context.js"
import { FROM_ADDRESS, REPLY_TO } from "../_shared/lifecycle-rules.js"
import {
  cleanPeriod, loadAds, loadSocial, loadWeb, marketingBrief, matchAds, matchVisits, periodFor, shapeAttention, shapePath, shapeSignups,
} from "../_shared/admin-marketing.js"
import { nextStep, weeklyNumbers } from "../_shared/owner-weekly-report.js"

// deno-lint-ignore no-explicit-any
type Db = any
// deno-lint-ignore no-explicit-any
type Json = any

const SELF = () => `${Deno.env.get("SUPABASE_URL")}/functions/v1/admin-console`
const MODEL = () => (Deno.env.get("ADMIN_MODEL") ?? "").trim() || "claude-opus-5-5"
const DAY = 24 * 60 * 60 * 1000
const CLAUDE_CALLS_PER_DAY = 150

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } })
const fail = (status: number, code: string, error: string) => json({ error, code }, status)

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
  }
}

function page(title: string, body: string, status = 200): Response {
  return new Response(`${title}\n\n${body}\n\nYour Pool Mate\n`, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  })
}

function optoutSecret(): string {
  return Deno.env.get("UNSUBSCRIBE_SECRET") || Deno.env.get("LIFECYCLE_CRON_SECRET") || ""
}

// ─── Device auth ─────────────────────────────────────────────

async function authDevice(db: Db, req: Request) {
  const key = req.headers.get("x-admin-key") ?? ""
  if (key.length < 40 || key.length > 200) throw new HttpError(401, "NO_KEY", "This Mac isn't paired")
  const hash = await sha256Hex(key)
  const { data, error } = await db
    .from("admin_devices")
    .select("id, user_id, name, status")
    .eq("key_hash", hash)
    .maybeSingle()
  if (error) throw new HttpError(500, "DB", error.message)
  if (!data) throw new HttpError(401, "UNKNOWN_DEVICE", "This Mac isn't paired")
  if (data.status === "pending") throw new HttpError(403, "PENDING", "Type the code from the email to approve this Mac")
  if (data.status !== "active") throw new HttpError(403, "REVOKED", "This Mac's access was turned off")
  const { data: admin } = await db.from("admin_users").select("user_id, email").eq("user_id", data.user_id).maybeSingle()
  if (!admin) throw new HttpError(403, "NOT_ADMIN", "Not an admin")
  await db.from("admin_devices").update({ last_used_at: new Date().toISOString() }).eq("id", data.id)
  return { device: data, admin }
}

// The owner is the first admin (migration 032 adds them). Their address is
// read from the database so it never sits in this code.
async function ownerAdmin(db: Db) {
  const { data } = await db.from("admin_users").select("user_id, email").order("created_at").limit(1).maybeSingle()
  return data as { user_id: string; email: string } | null
}

// ─── Pairing ─────────────────────────────────────────────────

async function pairRequest(db: Db, body: Json) {
  const name = String(body.name ?? "Mac").slice(0, 120)
  const keyHash = String(body.key_hash ?? "")
  if (!isKeyHash(keyHash)) throw new HttpError(400, "BAD_KEY", "Bad key")

  const { data: existing } = await db.from("admin_devices").select("status").eq("key_hash", keyHash).maybeSingle()
  if (existing?.status === "active") return { status: "active" }
  if (existing?.status === "revoked") throw new HttpError(403, "REVOKED", "This Mac's access was turned off")

  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { count } = await db.from("admin_devices").select("id", { count: "exact", head: true }).gte("created_at", since)
  if (!existing && (count ?? 0) >= 3) throw new HttpError(429, "RATE", "Too many pairing requests. Try again in an hour.")

  const owner = await ownerAdmin(db)
  if (!owner) throw new HttpError(500, "NO_OWNER", "No admin set up")

  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 100_000_000).padStart(8, "0")
  const row = {
    user_id: owner.user_id,
    name,
    key_hash: keyHash,
    status: "pending",
    confirm_token_hash: await sha256Hex(`${keyHash}:${code}`),
    confirm_expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
  }
  const { error } = existing
    ? await db.from("admin_devices").update(row).eq("key_hash", keyHash)
    : await db.from("admin_devices").insert(row)
  if (error) throw new HttpError(500, "DB", error.message)

  const resendKey = Deno.env.get("RESEND_API_KEY") ?? ""
  if (!resendKey) throw new HttpError(500, "NO_RESEND", "Email isn't configured, so the pairing code can't be sent")
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      reply_to: REPLY_TO,
      to: [owner.email],
      subject: `Your Pool Mate admin code: ${code.slice(0, 4)} ${code.slice(4)}`,
      text: `A Mac called "${name}" asked to open the Your Pool Mate admin app.\n\nIf that was you, type this code into the app (it works for 30 minutes):\n\n${code.slice(0, 4)} ${code.slice(4)}\n\nIf it wasn't you, ignore this email and nothing changes.`,
    }),
  })
  if (!res.ok) throw new HttpError(502, "EMAIL_FAILED", `Couldn't send the pairing email (${res.status})`)
  return { status: "pending" }
}

async function pairConfirm(db: Db, body: Json) {
  const keyHash = String(body.key_hash ?? "")
  const code = String(body.code ?? "").replace(/\D/g, "")
  if (!isKeyHash(keyHash)) throw new HttpError(400, "BAD_KEY", "Bad key")
  if (code.length !== 8) throw new HttpError(400, "BAD_CODE", "The code is 8 digits")
  const { data } = await db
    .from("admin_devices")
    .select("id, status, confirm_token_hash, confirm_expires_at")
    .eq("key_hash", keyHash)
    .maybeSingle()
  if (data?.status === "active") return { status: "active" }
  if (!data || data.status !== "pending" || !data.confirm_token_hash) {
    throw new HttpError(400, "NO_REQUEST", "That code has been used or cancelled. Press Send a new code.")
  }
  if (Date.parse(data.confirm_expires_at) < Date.now()) {
    throw new HttpError(400, "EXPIRED", "That code has expired. Press Send a new code.")
  }
  if (!sameHex(await sha256Hex(`${keyHash}:${code}`), data.confirm_token_hash)) {
    // One try per code, so it can't be guessed.
    await db.from("admin_devices").update({ confirm_token_hash: null, confirm_expires_at: null }).eq("id", data.id)
    throw new HttpError(400, "WRONG_CODE", "That code didn't match, so it's cancelled. Press Send a new code.")
  }
  const { error } = await db
    .from("admin_devices")
    .update({ status: "active", activated_at: new Date().toISOString(), confirm_token_hash: null, confirm_expires_at: null })
    .eq("id", data.id)
  if (error) throw new HttpError(500, "DB", error.message)
  return { status: "active" }
}

async function handleOptout(db: Db, req: Request, token: string): Promise<Response> {
  const email = await verifyOptout(optoutSecret(), token)
  if (!email) return page("That link didn't work", `It may have been cut short. Reply to the email with "unsubscribe" and we'll do it for you.`, 400)
  const { error } = await db.from("email_marketing_optouts").upsert({ email, source: req.method === "POST" ? "one_click" : "link" }, { onConflict: "email" })
  if (error) return page("Something went wrong", "Please try again in a minute, or reply to the email and we'll do it for you.", 500)
  return page("You're unsubscribed", "You won't get news emails from Your Pool Mate any more. Account emails, like receipts, still arrive.")
}

// ─── Claude ──────────────────────────────────────────────────

async function claudeBudget(db: Db) {
  const since = new Date(Date.now() - DAY).toISOString()
  const [{ count: chats }, { count: edms }] = await Promise.all([
    db.from("admin_chat_messages").select("id", { count: "exact", head: true }).eq("role", "assistant").gte("created_at", since),
    db.from("admin_edm_campaigns").select("id", { count: "exact", head: true }).gte("updated_at", since),
  ])
  if ((chats ?? 0) + (edms ?? 0) >= CLAUDE_CALLS_PER_DAY) {
    throw new HttpError(429, "RATE", "Daily Claude limit reached for the admin app. It resets over the next 24 hours.")
  }
}

async function callClaude(opts: {
  system: string
  live?: string
  messages: { role: "user" | "assistant"; content: string }[]
  effort?: "low" | "medium" | "high"
  schema?: unknown
  maxTokens?: number
}): Promise<string> {
  const key = Deno.env.get("ANTHROPIC_API_KEY") ?? ""
  if (!key) throw new HttpError(500, "NO_ANTHROPIC", "ANTHROPIC_API_KEY isn't set in Supabase")
  const system: Json[] = [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }]
  if (opts.live) system.push({ type: "text", text: opts.live })
  const output_config: Json = { effort: opts.effort ?? "medium" }
  if (opts.schema) output_config.format = { type: "json_schema", schema: opts.schema }
  const base: Json = { model: MODEL(), max_tokens: opts.maxTokens ?? 16000, system, messages: opts.messages, output_config }

  const send = (withFallbacks: boolean) =>
    fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: AbortSignal.timeout(140_000),
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
        ...(withFallbacks ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {}),
      },
      body: JSON.stringify(withFallbacks ? { ...base, fallbacks: "default" } : base),
    })

  let res = await send(true)
  if (res.status === 400) {
    const text = await res.text()
    if (/fallback|beta/i.test(text)) res = await send(false)
    else throw new HttpError(502, "CLAUDE_400", `Claude rejected the request: ${text.slice(0, 300)}`)
  }
  if (!res.ok) {
    const text = await res.text()
    throw new HttpError(502, `CLAUDE_${res.status}`, `Claude error ${res.status}: ${text.slice(0, 300)}`)
  }
  const msg = await res.json()
  if (msg.stop_reason === "refusal") throw new HttpError(422, "REFUSAL", "Claude declined that request. Try rewording it.")
  const out = (msg.content ?? []).filter((b: Json) => b.type === "text").map((b: Json) => b.text).join("")
  if (!out) throw new HttpError(502, "CLAUDE_EMPTY", `Claude returned no text (stop: ${msg.stop_reason})`)
  return out
}

// ─── Data loading ────────────────────────────────────────────

async function loadUsers(db: Db): Promise<Json[]> {
  const users: Json[] = []
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw new HttpError(500, "AUTH", error.message)
    users.push(...(data?.users ?? []))
    if ((data?.users ?? []).length < 1000) break
  }
  return users
}

async function loadMembers(db: Db) {
  const [users, owner] = await Promise.all([loadUsers(db), ownerAdmin(db)])
  const { data: profiles, error } = await db
    .from("user_profiles")
    .select("id, is_premium, trial_ends_at, plan, subscription_status, premium_since, founding_member, signup_rank, first_name, postcode, stripe_customer_id")
  if (error) throw new HttpError(500, "DB", error.message)
  return joinMembers(users, profiles ?? [], new Date(), owner?.email ?? null)
}

// Supabase hands back 1,000 rows at a time at most, so read page by page.
async function allRows(db: Db, table: string, columns: string, since: string | null = null): Promise<Json[]> {
  const rows: Json[] = []
  for (let page = 0; page < 50; page++) {
    let q = db.from(table).select(columns).order("id").range(page * 1000, page * 1000 + 999)
    if (since) q = q.gte("created_at", since)
    const { data, error } = await q
    if (error) throw new HttpError(500, "DB", error.message)
    rows.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  return rows
}

// ─── Website, social and ads ─────────────────────────────────

// Buffer allows about 2,000 requests a month and its numbers change once a
// day; Analytics is a few hours behind. So keep an answer for a while.
const MARKETING_KEEP_MS = 15 * 60 * 1000
const marketingKept = new Map<number, { at: number; web: Json; social: Json; ads: Json }>()

async function marketingSources(days: number, fresh = false) {
  const kept = marketingKept.get(days)
  if (!fresh && kept && Date.now() - kept.at < MARKETING_KEEP_MS) return kept
  const [web, social, ads]: Json[] = await Promise.all([
    loadWeb({ serviceAccount: Deno.env.get("GA4_SERVICE_ACCOUNT"), propertyId: (Deno.env.get("GA4_PROPERTY_ID") ?? "").trim() || undefined, days }),
    loadSocial({ key: Deno.env.get("BUFFER_API_KEY"), days }),
    loadAds({ token: Deno.env.get("META_ADS_TOKEN"), days }),
  ])
  matchVisits(social, web)
  const out = { at: Date.now(), web, social, ads }
  // A problem James is about to fix shouldn't stick around. Ads don't count
  // here: without their key, every look would use up Buffer's requests.
  if (web.configured && social.configured && !web.error && !social.error) marketingKept.set(days, out)
  return out
}

async function marketing(db: Db, b: Json) {
  const days = cleanPeriod(b.days)
  const now = new Date()
  const period = periodFor(days, now)
  const [{ web, social, ads: loadedAds }, users, tests, profiles, owner] = await Promise.all([
    marketingSources(days, b.fresh === true),
    loadUsers(db),
    allRows(db, "water_tests", "id, user_id, created_at"),
    allRows(db, "user_profiles", "id, is_premium, premium_since, stripe_customer_id, trial_ends_at"),
    ownerAdmin(db),
  ])
  const ownerEmail = owner?.email ?? null
  const signups = shapeSignups({ users, tests, profiles, ownerEmail, period })
  const ads = matchAds(loadedAds, web, signups)
  return {
    generated_at: now.toISOString(),
    days,
    next_step: nextStep(weeklyNumbers({ users, profiles, tests, ownerEmail, now })),
    web,
    social,
    ads,
    signups,
    path: shapePath({ web, social, ads, signups }),
    attention: shapeAttention({ web, social, ads, now }),
  }
}

async function stripeOverview() {
  const key = Deno.env.get("STRIPE_SECRET_KEY") ?? ""
  const mode = stripeMode(key)
  if (!key) return { mode, error: "STRIPE_SECRET_KEY isn't set in Supabase" }
  const auth = { Authorization: `Bearer ${key}` }
  try {
    const since = Math.floor((Date.now() - 365 * DAY) / 1000)
    const txns: Json[] = []
    let after = ""
    for (let i = 0; i < 5; i++) {
      const url = `https://api.stripe.com/v1/balance_transactions?limit=100&created[gte]=${since}${after ? `&starting_after=${after}` : ""}`
      const r = await fetch(url, { headers: auth })
      if (!r.ok) return { mode, error: `Stripe ${r.status}: ${(await r.text()).slice(0, 200)}` }
      const page = await r.json()
      txns.push(...(page.data ?? []))
      if (!page.has_more || !page.data?.length) break
      after = page.data[page.data.length - 1].id
    }
    const cr = await fetch("https://api.stripe.com/v1/charges?limit=15", { headers: auth })
    const charges = cr.ok ? (await cr.json()).data ?? [] : []
    return {
      mode,
      ...summariseStripe(txns, new Date()),
      recent_charges: charges.map((c: Json) => ({
        id: c.id,
        amount: c.amount,
        currency: c.currency,
        created: new Date(c.created * 1000).toISOString(),
        email: c.billing_details?.email ?? c.receipt_email ?? null,
        description: c.description ?? null,
        status: c.status,
        refunded: c.refunded,
      })),
    }
  } catch (err) {
    return { mode, error: `Stripe unreachable: ${(err as Error).message}` }
  }
}

async function resendOverview() {
  const key = Deno.env.get("RESEND_API_KEY") ?? ""
  if (!key) return { error: "RESEND_API_KEY isn't set in Supabase", emails: [] }
  try {
    const r = await fetch("https://api.resend.com/emails?limit=100", { headers: { Authorization: `Bearer ${key}` } })
    if (r.status === 401 || r.status === 403) {
      return { error: "The Resend key can only send, so this list comes from the app's own send records.", emails: [] }
    }
    if (!r.ok) return { error: `Resend ${r.status}`, emails: [] }
    const body = await r.json()
    return {
      error: null,
      emails: (body.data ?? []).map((e: Json) => ({
        id: e.id,
        to: Array.isArray(e.to) ? e.to.join(", ") : e.to,
        subject: e.subject,
        created_at: e.created_at,
        last_event: e.last_event ?? null,
      })),
    }
  } catch (err) {
    return { error: `Resend unreachable: ${(err as Error).message}`, emails: [] }
  }
}

async function emailStats(db: Db) {
  const since = new Date(Date.now() - 90 * DAY).toISOString()
  const [life, rec, edm] = await Promise.all([
    db.from("email_sends").select("template_key, status, to_email, error, created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(500),
    db.from("recurring_email_sends").select("kind, status, to_email, error, created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(500),
    db.from("admin_edm_sends").select("status, to_email, error, created_at, campaign_id").gte("created_at", since).order("created_at", { ascending: false }).limit(500),
  ])
  const rows = [
    ...(life.data ?? []).map((r: Json) => ({ kind: `Lifecycle ${r.template_key}`, ...r })),
    ...(rec.data ?? []).map((r: Json) => ({ kind: r.kind === "weekly_reminder" ? "Weekly reminder" : "Monthly report", ...r })),
    ...(edm.data ?? []).map((r: Json) => ({ kind: "News (EDM)", ...r })),
  ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  const now = Date.now()
  const sent = (days: number) => rows.filter((r) => r.status === "sent" && now - Date.parse(r.created_at) <= days * DAY).length
  const byKind: Record<string, { sent: number; failed: number; skipped: number }> = {}
  for (const r of rows) {
    const k = (byKind[r.kind] ??= { sent: 0, failed: 0, skipped: 0 })
    if (r.status === "sent") k.sent++
    else if (r.status === "failed") k.failed++
    else k.skipped++
  }
  return {
    sent_7_days: sent(7),
    sent_30_days: sent(30),
    sent_90_days: sent(90),
    failed_30_days: rows.filter((r) => r.status === "failed" && now - Date.parse(r.created_at) <= 30 * DAY).length,
    by_kind: Object.entries(byKind).map(([kind, v]) => ({ kind, ...v })).sort((a, b) => a.kind.localeCompare(b.kind)),
    recent: rows.slice(0, 60).map((r) => ({ kind: r.kind, status: r.status, to_email: r.to_email, error: r.error ?? null, created_at: r.created_at })),
  }
}

// Real members only: James's own testing would drown out everyone else.
async function usageStats(db: Db, members: Json[]) {
  const real = new Set(members.filter((m) => m.is_real).map((m) => m.id))
  const since30 = new Date(Date.now() - 30 * DAY).toISOString()
  const since7 = Date.now() - 7 * DAY
  const theirs = (rows: Json[]) => rows.filter((r) => real.has(r.user_id))
  const [tests, chats, reads, pools] = (await Promise.all([
    allRows(db, "water_tests", "id, user_id, created_at", since30),
    allRows(db, "chat_messages", "id, user_id, role", since30),
    allRows(db, "ocr_calls", "id, user_id, status", since30),
    allRows(db, "pool_profiles", "id, user_id"),
  ])).map(theirs)
  const ocrByStatus: Record<string, number> = {}
  for (const r of reads) ocrByStatus[r.status ?? "unknown"] = (ocrByStatus[r.status ?? "unknown"] ?? 0) + 1
  return {
    tests_7_days: tests.filter((t) => Date.parse(t.created_at) >= since7).length,
    tests_30_days: tests.length,
    active_testers_30_days: new Set(tests.map((r) => r.user_id)).size,
    ask_mate_questions_30_days: chats.filter((c) => c.role === "user").length,
    strip_reads_30_days: reads.length,
    strip_reads_by_status: ocrByStatus,
    pools: pools.length,
  }
}

async function securityOverview(db: Db) {
  const [{ data: runs }, { data: live, error }] = await Promise.all([
    db.from("admin_security_runs").select("*").order("run_at", { ascending: false }).limit(12),
    db.rpc("admin_security_checks"),
  ])
  return { runs: runs ?? [], live: error ? [{ level: "ERROR", check: "live_check_failed", detail: error.message }] : live ?? [] }
}

async function feedbackItems(db: Db) {
  const [fb, rounds, sugg, triage] = await Promise.all([
    db.from("feedback").select("*").order("created_at", { ascending: false }).limit(300),
    db.from("feedback_rounds").select("*").order("created_at", { ascending: false }).limit(300),
    db.from("suggestions").select("*").order("created_at", { ascending: false }).limit(300),
    db.from("admin_feedback_triage").select("*"),
  ])
  const tri = new Map((triage.data ?? []).map((t: Json) => [`${t.source}:${t.item_id}`, t]))
  const items: Json[] = []
  for (const f of fb.data ?? []) {
    const parts = [f.comment, (f.feature_requests ?? []).length ? `Wants: ${(f.feature_requests ?? []).join(", ")}` : ""].filter(Boolean)
    items.push({ source: "feedback", id: f.id, created_at: f.created_at, from: f.user_id ?? null, where: f.page ?? null, kind: f.type ?? null, rating: f.rating ?? null, text: parts.join("\n") || "(no comment)", device: f.user_agent ?? null })
  }
  for (const r of rounds.data ?? []) {
    const notes = Array.isArray(r.notes) ? r.notes : []
    const text = notes.map((n: Json, i: number) => `${i + 1}. ${n?.page_label ? `[${n.page_label}] ` : ""}${n?.note ?? ""}`).join("\n")
    items.push({ source: "feedback_rounds", id: r.id, created_at: r.created_at, from: r.submitted_by ?? null, where: r.round_label ?? null, kind: `${notes.length} note${notes.length === 1 ? "" : "s"}`, rating: null, text: text || "(empty round)", device: r.device_info ?? null })
  }
  for (const s of sugg.data ?? []) {
    items.push({ source: "suggestions", id: s.id, created_at: s.created_at, from: s.user_email ?? null, where: s.view_name ?? s.path ?? null, kind: "pinned note", rating: null, text: s.comment ?? "", device: s.user_agent ?? null })
  }
  // Resolve member ids to emails for the "from" column.
  const ids = [...new Set(items.map((i) => i.from).filter((v) => isUuid(v)))]
  if (ids.length) {
    for (const id of ids) {
      const { data } = await db.auth.admin.getUserById(id)
      const email = data?.user?.email
      if (email) for (const i of items) if (i.from === id) i.from = email
    }
  }
  return items
    .map((i) => {
      const t = tri.get(`${i.source}:${i.id}`) as Json
      return { ...i, status: t?.status ?? "new", note: t?.note ?? null, triaged_at: t?.updated_at ?? null }
    })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
}

function liveNumbers(members: Json[], usage: Json) {
  const s = summariseMembers(members, new Date())
  return `Live numbers (${new Date().toISOString().slice(0, 10)}): ${s.total} members (${s.last_30_days} joined in the last 30 days), ${s.active_trials} in trial, ${s.paid_total} paid (${s.paid_lifetime} founding lifetime, ${s.paid_annual} annual), ${s.given_free} given free access, ${s.trials_ended_unpaid} trials ended without paying, ${s.churned} churned. Last 30 days: ${usage.tests_30_days} water tests from ${usage.active_testers_30_days} members, ${usage.ask_mate_questions_30_days} Ask Mate questions, ${usage.strip_reads_30_days} strip reads. James's own test accounts are left out.`
}

// ─── Actions ─────────────────────────────────────────────────

async function overview(db: Db) {
  const members = await loadMembers(db)
  const [stripe, resend, email, usage, security, feedback] = await Promise.all([
    stripeOverview(), resendOverview(), emailStats(db), usageStats(db, members), securityOverview(db), feedbackItems(db),
  ])
  return {
    generated_at: new Date().toISOString(),
    members: summariseMembers(members, new Date()),
    member_list: members,
    stripe,
    resend,
    email,
    usage,
    security,
    feedback_open: feedback.filter((f) => f.status === "new" || f.status === "in_progress").length,
    problems: [
      ...email.recent.filter((r: Json) => r.status === "failed").slice(0, 20).map((r: Json) => ({ when: r.created_at, what: `${r.kind} to ${r.to_email} failed`, detail: r.error })),
      ...(stripe.error ? [{ when: new Date().toISOString(), what: "Stripe", detail: stripe.error }] : []),
      ...security.live.filter((f: Json) => f.level === "ERROR").map((f: Json) => ({ when: new Date().toISOString(), what: "Security check", detail: f.detail })),
    ],
  }
}

async function feedbackUpdate(db: Db, b: Json) {
  if (!FEEDBACK_SOURCES.includes(b.source) || !isUuid(b.item_id) || !FEEDBACK_STATUSES.includes(b.status)) {
    throw new HttpError(400, "BAD_INPUT", "Bad feedback update")
  }
  const note = b.note == null ? null : String(b.note).slice(0, 2000)
  const { error } = await db.from("admin_feedback_triage").upsert(
    { source: b.source, item_id: b.item_id, status: b.status, note, updated_at: new Date().toISOString() },
    { onConflict: "source,item_id" },
  )
  if (error) throw new HttpError(500, "DB", error.message)
  return { ok: true }
}

async function edmGenerate(db: Db, b: Json) {
  const prompt = String(b.prompt ?? "").trim()
  if (!prompt || prompt.length > 8000) throw new HttpError(400, "BAD_INPUT", "Write a prompt first (under 8,000 characters)")
  await claudeBudget(db)
  const current = b.current ? `\n\nThe current draft, to revise rather than start over:\n${JSON.stringify(normaliseDraft(b.current))}` : ""
  const raw = await callClaude({
    system: EDM_SYSTEM,
    messages: [{ role: "user", content: `Write this email.\n\n${prompt}${current}` }],
    effort: "medium",
    schema: EDM_SCHEMA,
  })
  let parsed: Json
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new HttpError(502, "CLAUDE_JSON", "Claude's draft didn't come back in the expected shape. Try again.")
  }
  const draft = normaliseDraft(parsed)
  const row = {
    prompt,
    subject: draft.subject,
    preheader: draft.preheader,
    html: JSON.stringify(draft), // the structured draft; rendered on send
    text_body: "",
    updated_at: new Date().toISOString(),
  }
  const id = isUuid(b.id) ? b.id : null
  const q = id
    ? db.from("admin_edm_campaigns").update(row).eq("id", id).in("status", ["draft", "test_sent"]).select("id").single()
    : db.from("admin_edm_campaigns").insert(row).select("id").single()
  const { data, error } = await q
  if (error) throw new HttpError(500, "DB", error.message)
  return { id: data.id, draft, preview: renderEdm(draft, { firstName: "James", unsubscribeUrl: "https://example.invalid/unsubscribe" }) }
}

async function edmSave(db: Db, b: Json) {
  if (!isUuid(b.id)) throw new HttpError(400, "BAD_INPUT", "Missing draft id")
  const draft = normaliseDraft(b.draft)
  const { error } = await db
    .from("admin_edm_campaigns")
    .update({ subject: draft.subject, preheader: draft.preheader, html: JSON.stringify(draft), updated_at: new Date().toISOString() })
    .eq("id", b.id)
    .in("status", ["draft", "test_sent"])
  if (error) throw new HttpError(500, "DB", error.message)
  return { id: b.id, draft, preview: renderEdm(draft, { firstName: "James", unsubscribeUrl: "https://example.invalid/unsubscribe" }) }
}

async function edmList(db: Db) {
  const { data, error } = await db
    .from("admin_edm_campaigns")
    .select("id, prompt, subject, preheader, html, audience, status, recipients, sent_count, failed_count, error, created_at, updated_at, sent_at")
    .order("updated_at", { ascending: false })
    .limit(100)
  if (error) throw new HttpError(500, "DB", error.message)
  return {
    campaigns: (data ?? []).map((c: Json) => {
      let draft = null
      try {
        draft = normaliseDraft(JSON.parse(c.html || "{}"))
      } catch { /* old row */ }
      return { ...c, html: undefined, draft }
    }),
  }
}

async function audienceFor(db: Db, audience: string) {
  if (!AUDIENCES.includes(audience)) throw new HttpError(400, "BAD_INPUT", "Unknown audience")
  const members = audience === "me" ? [] : await loadMembers(db)
  const [{ data: opt }, owner] = await Promise.all([db.from("email_marketing_optouts").select("email"), ownerAdmin(db)])
  return pickAudience(members, audience, (opt ?? []).map((o: Json) => o.email), Deno.env.get("EMAIL_ALLOWLIST") ?? "", owner?.email ?? null)
}

async function edmAudience(db: Db, b: Json) {
  const a = await audienceFor(db, String(b.audience ?? ""))
  return {
    count: a.recipients.length,
    opted_out: a.opted_out,
    held_by_allowlist: a.held_by_allowlist,
    sample: a.recipients.slice(0, 8).map((r) => r.email),
    allowlist_open: (Deno.env.get("EMAIL_ALLOWLIST") ?? "").trim() === "*",
  }
}

async function edmSend(db: Db, b: Json) {
  if (!isUuid(b.id)) throw new HttpError(400, "BAD_INPUT", "Missing draft id")
  const audience = String(b.audience ?? "")
  const resendKey = Deno.env.get("RESEND_API_KEY") ?? ""
  if (!resendKey) throw new HttpError(500, "NO_RESEND", "RESEND_API_KEY isn't set in Supabase")

  const { data: camp, error } = await db.from("admin_edm_campaigns").select("*").eq("id", b.id).single()
  if (error || !camp) throw new HttpError(404, "NOT_FOUND", "Draft not found")
  if (camp.status === "sent" || camp.status === "sending") throw new HttpError(409, "ALREADY_SENT", "This email was already sent. Duplicate it to send again.")
  const draft = normaliseDraft(JSON.parse(camp.html || "{}"))
  if (!draft.subject || !draft.blocks.length) throw new HttpError(400, "EMPTY", "The draft needs a subject and some content")

  const a = await audienceFor(db, audience)
  // The app shows the count and James confirms it; refuse if it changed since.
  if (Number(b.confirm_count) !== a.recipients.length) {
    throw new HttpError(409, "COUNT_CHANGED", `The audience is now ${a.recipients.length} people. Check it and confirm again.`)
  }
  if (!a.recipients.length) throw new HttpError(400, "NO_RECIPIENTS", "Nobody to send to")

  const isTest = audience === "me"
  if (!isTest) {
    const { error: lockErr, data: locked } = await db
      .from("admin_edm_campaigns")
      .update({ status: "sending", audience, recipients: a.recipients.length, updated_at: new Date().toISOString() })
      .eq("id", camp.id)
      .in("status", ["draft", "test_sent"])
      .select("id")
    if (lockErr || !locked?.length) throw new HttpError(409, "BUSY", "This email is already being sent")
  }

  const secret = optoutSecret()
  let sent = 0
  let failed = 0
  let lastError: string | null = null
  for (const r of a.recipients) {
    const unsub = secret ? `${SELF()}?unsub=${encodeURIComponent(await signOptout(secret, r.email))}` : null
    const rendered = renderEdm(draft, { firstName: r.first_name, unsubscribeUrl: unsub })
    if (isTest) rendered.subject = `[Test] ${rendered.subject}`
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `edm/${camp.id}/${isTest ? `test-${Date.now()}` : r.email.toLowerCase()}`.slice(0, 256),
      },
      body: JSON.stringify(edmPayload(r.email, rendered, unsub)),
    })
    const body = await res.json().catch(() => ({}))
    if (res.ok) sent++
    else {
      failed++
      lastError = `${res.status}: ${body?.message ?? "send failed"}`
    }
    if (!isTest) {
      await db.from("admin_edm_sends").upsert({
        campaign_id: camp.id,
        user_id: r.user_id,
        to_email: r.email.toLowerCase(),
        provider_id: body?.id ?? null,
        status: res.ok ? "sent" : "failed",
        error: res.ok ? null : lastError,
      }, { onConflict: "campaign_id,to_email" })
    }
    // Resend's default limit is a few requests a second.
    await new Promise((ok) => setTimeout(ok, 300))
  }

  const now = new Date().toISOString()
  await db.from("admin_edm_campaigns").update(
    isTest
      ? { status: camp.status === "draft" ? "test_sent" : camp.status, error: lastError, updated_at: now }
      : { status: sent ? "sent" : "failed", sent_count: sent, failed_count: failed, error: lastError, sent_at: now, updated_at: now },
  ).eq("id", camp.id)
  return { sent, failed, error: lastError, test: isTest }
}

async function edmDelete(db: Db, b: Json) {
  if (!isUuid(b.id)) throw new HttpError(400, "BAD_INPUT", "Missing id")
  const { error } = await db.from("admin_edm_campaigns").delete().eq("id", b.id).in("status", ["draft", "test_sent", "failed"])
  if (error) throw new HttpError(500, "DB", error.message)
  return { ok: true }
}

async function ideasList(db: Db) {
  const { data, error } = await db.from("admin_ideas").select("*").order("updated_at", { ascending: false }).limit(500)
  if (error) throw new HttpError(500, "DB", error.message)
  return { ideas: data ?? [] }
}

async function ideaSave(db: Db, b: Json) {
  const title = String(b.title ?? "").trim().slice(0, 200)
  if (!title) throw new HttpError(400, "BAD_INPUT", "An idea needs a title")
  const status = IDEA_STATUSES.includes(b.status) ? b.status : "new"
  const row: Json = {
    title,
    body: String(b.body ?? "").slice(0, 20000),
    status,
    updated_at: new Date().toISOString(),
  }
  if (isUuid(b.conversation_id)) {
    row.conversation_id = b.conversation_id
    row.source = "chat"
  }
  const { data, error } = isUuid(b.id)
    ? await db.from("admin_ideas").update(row).eq("id", b.id).select("*").single()
    : await db.from("admin_ideas").insert(row).select("*").single()
  if (error) throw new HttpError(500, "DB", error.message)
  return { idea: data }
}

async function ideaDelete(db: Db, b: Json) {
  if (!isUuid(b.id)) throw new HttpError(400, "BAD_INPUT", "Missing id")
  const { error } = await db.from("admin_ideas").delete().eq("id", b.id)
  if (error) throw new HttpError(500, "DB", error.message)
  return { ok: true }
}

async function chatList(db: Db) {
  const { data, error } = await db.from("admin_chat_conversations").select("*").order("updated_at", { ascending: false }).limit(200)
  if (error) throw new HttpError(500, "DB", error.message)
  return { conversations: data ?? [] }
}

async function chatGet(db: Db, b: Json) {
  if (!isUuid(b.id)) throw new HttpError(400, "BAD_INPUT", "Missing id")
  const { data, error } = await db.from("admin_chat_messages").select("id, role, content, created_at").eq("conversation_id", b.id).order("created_at")
  if (error) throw new HttpError(500, "DB", error.message)
  return { messages: data ?? [] }
}

async function chatSend(db: Db, b: Json) {
  const message = String(b.message ?? "").trim()
  if (!message || message.length > 20000) throw new HttpError(400, "BAD_INPUT", "Type a message first (under 20,000 characters)")
  await claudeBudget(db)

  let convId = isUuid(b.conversation_id) ? b.conversation_id : null
  if (!convId) {
    const { data, error } = await db.from("admin_chat_conversations").insert({ title: shortTitle(message) }).select("id").single()
    if (error) throw new HttpError(500, "DB", error.message)
    convId = data.id
  }
  const { data: history } = await db
    .from("admin_chat_messages")
    .select("role, content")
    .eq("conversation_id", convId)
    .order("created_at")
    .limit(200)
  await db.from("admin_chat_messages").insert({ conversation_id: convId, role: "user", content: message })

  const members = await loadMembers(db)
  const [usage, sources, ideas] = await Promise.all([
    usageStats(db, members),
    marketingSources(28),
    db.from("admin_ideas").select("title, status").order("updated_at", { ascending: false }).limit(40),
  ])
  const ideaLines = (ideas.data ?? []).map((i: Json) => `- ${i.title} (${i.status})`).join("\n")
  const brief = marketingBrief({ days: 28, ...sources })
  const live = `${liveNumbers(members, usage)}${brief ? `\n${brief}` : ""}\n\nIdeas James has already saved:\n${ideaLines || "(none yet)"}`

  const turns = [...(history ?? []), { role: "user", content: message }].map((m: Json) => ({ role: m.role, content: m.content }))
  const reply = await callClaude({ system: IDEAS_SYSTEM, live, messages: turns, effort: "medium" })
  await db.from("admin_chat_messages").insert({ conversation_id: convId, role: "assistant", content: reply })
  await db.from("admin_chat_conversations").update({ updated_at: new Date().toISOString() }).eq("id", convId)
  return { conversation_id: convId, reply }
}

async function chatDelete(db: Db, b: Json) {
  if (!isUuid(b.id)) throw new HttpError(400, "BAD_INPUT", "Missing id")
  const { error } = await db.from("admin_chat_conversations").delete().eq("id", b.id)
  if (error) throw new HttpError(500, "DB", error.message)
  return { ok: true }
}

async function securityRunLive(db: Db) {
  const { data, error } = await db.rpc("admin_security_checks")
  if (error) throw new HttpError(500, "DB", error.message)
  const findings = (data ?? []) as Json[]
  const n = (lvl: string) => findings.filter((f) => f.level === lvl).length
  const errors = n("ERROR")
  const warnings = n("WARN")
  const infos = n("INFO")
  const summary = errors || warnings
    ? `Live database check: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}.`
    : "Live database check: no errors or warnings."
  const { data: run, error: e2 } = await db
    .from("admin_security_runs")
    .insert({ source: "live_check", summary, errors, warnings, infos, findings })
    .select("*")
    .single()
  if (e2) throw new HttpError(500, "DB", e2.message)
  return { run }
}

// ─── Router ──────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const url = new URL(req.url)
  try {
    const unsub = url.searchParams.get("unsub")
    if (unsub !== null && (req.method === "GET" || req.method === "POST")) return await handleOptout(db, req, unsub)

    if (req.method !== "POST") return fail(405, "METHOD", "Method not allowed")
    const raw = await req.text()
    if (raw.length > 200_000) return fail(413, "TOO_LARGE", "Request too large")
    let body: Json
    try {
      body = JSON.parse(raw || "{}")
    } catch {
      return fail(400, "BAD_JSON", "Bad JSON")
    }
    const action = String(body.action ?? "")

    if (action === "pair_request") return json(await pairRequest(db, body))
    if (action === "pair_confirm") return json(await pairConfirm(db, body))

    const { admin, device } = await authDevice(db, req)
    switch (action) {
      case "whoami": return json({ email: admin.email, device: device.name })
      case "overview": return json(await overview(db))
      case "marketing": return json(await marketing(db, body))
      case "feedback_list": return json({ items: await feedbackItems(db) })
      case "feedback_update": return json(await feedbackUpdate(db, body))
      case "edm_generate": return json(await edmGenerate(db, body))
      case "edm_save": return json(await edmSave(db, body))
      case "edm_list": return json(await edmList(db))
      case "edm_audience": return json(await edmAudience(db, body))
      case "edm_send": return json(await edmSend(db, body))
      case "edm_delete": return json(await edmDelete(db, body))
      case "ideas_list": return json(await ideasList(db))
      case "idea_save": return json(await ideaSave(db, body))
      case "idea_delete": return json(await ideaDelete(db, body))
      case "chat_list": return json(await chatList(db))
      case "chat_get": return json(await chatGet(db, body))
      case "chat_send": return json(await chatSend(db, body))
      case "chat_delete": return json(await chatDelete(db, body))
      case "security_run": return json(await securityRunLive(db))
      default: return fail(400, "UNKNOWN_ACTION", `Unknown action "${action}"`)
    }
  } catch (err) {
    if (err instanceof HttpError) return fail(err.status, err.code, err.message)
    console.error("admin-console error:", err)
    return fail(500, "INTERNAL", (err as Error)?.message ?? "Something went wrong")
  }
})
