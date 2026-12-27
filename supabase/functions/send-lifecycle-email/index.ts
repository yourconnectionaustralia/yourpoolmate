// File: supabase/functions/send-lifecycle-email/index.ts
// Deno runtime — NOT Node.js
//
// Scheduled + manual entry point for L1–L7 and L13 lifecycle mail.
// Deploy WITHOUT JWT verification. Callers authenticate with
// LIFECYCLE_CRON_SECRET (a manual POST), or the database timer's own token
// (migration 036, kept in Vault), which can start the two sweeps and nothing else.
// The Supabase anon key must not be enough to send mail.
//
//   POST { "action": "sweep" }
//   POST { "action": "send", "template": "L1", "user_id": "<uuid>" }
//   POST { "action": "recurring_sweep" }   weekly test reminder + monthly pool report
//                                          + the owner's Monday report, when due
//   POST { "action": "weekly_report" }     owner's report now (manual secret only)
//   POST { "action": "member_sweep" }      signed-in member's JWT, not the secret: their own
//                                          welcome (L1) / first-test (L3) now, not at the next timer
//   GET/POST ?u=<signed token>             one-click unsubscribe, no bearer secret
//                                          (the signed token is the credential)
//
// Allowlist and once-only rules live in _shared/lifecycle-email.ts.
// S1–S3 are not accepted.
//
// member_sweep also emails the owner once per new sign-up
// (_shared/owner-signup-alert.js). The app calls it when a new member opens it
// signed in. The timed sweeps have no part in that alert.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts"
import { withCors } from "../_shared/cors.js"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2"
import { isTemplateKey } from "../_shared/lifecycle-rules.js"
import { deliverLifecycleEmail, sweepLifecycleEmails, sweepMemberEmails } from "../_shared/lifecycle-email.ts"
import { handleUnsubscribe, recurringSweep } from "../_shared/recurring-email.ts"
import { sendOwnerSignupAlert } from "../_shared/owner-signup-alert.js"
import { sendOwnerWeeklyReport } from "../_shared/owner-weekly-report.js"

const JSON_HEADERS = { "Content-Type": "application/json" }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })
}

// Only the member-triggered call comes from a browser. The CORS headers sit on
// that path alone; the cron and unsubscribe paths are unchanged.
const CORS = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
function memberJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...CORS } })
}

function secretsMatch(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given)
  const b = new TextEncoder().encode(expected)
  if (a.length === 0 || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

function authorized(req: Request): boolean {
  const expected = Deno.env.get("LIFECYCLE_CRON_SECRET") ?? ""
  if (!expected) return false
  const header = req.headers.get("authorization") ?? ""
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : ""
  return secretsMatch(token, expected)
}

// The database timer's token. The prefix keeps member JWTs from costing a lookup.
const TIMER_TOKEN = /^ypmsweep_[0-9a-f]{64}$/

async function isDatabaseTimer(token: string): Promise<boolean> {
  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  )
  const { data, error } = await db.rpc("lifecycle_sweep_token_ok", { p_token: token })
  if (error) console.error("sweep token check failed:", error.message)
  return !error && data === true
}

// deno-lint-ignore no-explicit-any
function ownerReport(db: any, force = false): Promise<string> {
  return sendOwnerWeeklyReport({
    db,
    force,
    resendKey: Deno.env.get("RESEND_API_KEY") ?? "",
    ownerEmail: Deno.env.get("OWNER_ALERT_EMAIL") ?? "",
  })
}

async function handleMemberSweep(req: Request, jwt: string): Promise<Response> {
  const raw = await req.text()
  if (raw.length > 1000) return memberJson({ error: "Body too large" }, 400)
  let body: Record<string, unknown> = {}
  try {
    body = raw.trim() ? JSON.parse(raw) : {}
  } catch {
    return memberJson({ error: "Bad JSON" }, 400)
  }
  if (body.action !== "member_sweep") return memberJson({ error: "Unauthorized" }, 401)

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  )
  const who = await db.auth.getUser(jwt)
  const userId = who.data?.user?.id
  if (who.error || !userId) return memberJson({ error: "Unauthorized" }, 401)
  let result: { status: string } | null = null
  try {
    result = await sweepMemberEmails(db, userId)
  } catch (err) {
    console.error("member_sweep failed:", err)
  }
  // After the member's own mail, and even if that failed. It never throws.
  await sendOwnerSignupAlert({
    db,
    userId,
    resendKey: Deno.env.get("RESEND_API_KEY") ?? "",
    ownerEmail: Deno.env.get("OWNER_ALERT_EMAIL") ?? "",
  })
  if (!result) return memberJson({ error: "Internal error", code: "SERVER_ERROR" }, 500)
  // Deliberately terse: the app does not need to know what was or wasn't sent.
  return memberJson({ ok: result.status !== "failed" })
}

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS })
  // Unsubscribe links come from members' inboxes, so no bearer secret. The
  // HMAC-signed token in ?u= is checked inside handleUnsubscribe.
  if (new URL(req.url).searchParams.has("u") && (req.method === "GET" || req.method === "POST")) {
    if (!(Deno.env.get("LIFECYCLE_CRON_SECRET") ?? "")) return json({ error: "Not configured" }, 503)
    const udb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    )
    try {
      return await handleUnsubscribe(udb, req)
    } catch (err) {
      console.error("unsubscribe failed:", err)
      return json({ error: "Internal error" }, 500)
    }
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405)
  }
  if (!(Deno.env.get("LIFECYCLE_CRON_SECRET") ?? "")) {
    console.error("LIFECYCLE_CRON_SECRET is not set")
    return json({ error: "Lifecycle mail is not configured", code: "NOT_CONFIGURED" }, 503)
  }
  const header = req.headers.get("authorization") ?? ""
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : ""
  const fromTimer = TIMER_TOKEN.test(bearer)
  if (fromTimer) {
    if (!(await isDatabaseTimer(bearer))) return json({ error: "Unauthorized" }, 401)
  } else if (!authorized(req)) {
    // Not the cron secret: the only other caller allowed is a signed-in member
    // asking for their own mail, handled below.
    if (!bearer) return json({ error: "Unauthorized" }, 401)
    return await handleMemberSweep(req, bearer)
  }

  const raw = await req.text()
  if (raw.length > 8000) return json({ error: "Body too large" }, 400)
  let body: Record<string, unknown> = {}
  if (raw.trim()) {
    try {
      body = JSON.parse(raw)
    } catch {
      return json({ error: "Bad JSON" }, 400)
    }
  }

  if (fromTimer && body.action !== "sweep" && body.action !== "recurring_sweep") {
    return json({ error: "Unauthorized" }, 401)
  }

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  )

  try {
    if (body.action === "sweep") {
      const result = await sweepLifecycleEmails(db)
      const status = result.code === "SWEEP_FAILED" ? 500 : 200
      return json(result, status)
    }

    if (body.action === "recurring_sweep") {
      const result = await recurringSweep(db)
      // After members' mail. Only does anything in the 7 am hour on a Monday
      // (Melbourne), and never throws.
      await ownerReport(db)
      const status = result.code === "SWEEP_FAILED" ? 500 : 200
      return json(result, status)
    }

    // The database timer's token can't reach this: see the fromTimer check above.
    if (body.action === "weekly_report") {
      const status = await ownerReport(db, true)
      return json({ status }, status === "failed" ? 500 : 200)
    }

    if (body.action === "send") {
      const template = body.template
      const userId = body.user_id
      if (!isTemplateKey(template)) {
        return json({ error: "Unknown template", code: "BAD_TEMPLATE" }, 400)
      }
      if (typeof userId !== "string" || !UUID.test(userId)) {
        return json({ error: "user_id must be a uuid", code: "BAD_USER" }, 400)
      }
      const result = await deliverLifecycleEmail(db, {
        userId,
        template,
        source: "manual",
        reclaimSkipped: true,
        l6: template === "L6"
          ? {
            plan: typeof body.plan === "string" ? body.plan : undefined,
            amountCents: typeof body.amount_cents === "number" ? body.amount_cents : undefined,
            currency: typeof body.currency === "string" ? body.currency : undefined,
            receiptUrl: typeof body.receipt_url === "string" ? body.receipt_url : undefined,
          }
          : undefined,
      })
      const status = result.code === "USER_NOT_FOUND"
        ? 404
        : result.code === "MIGRATION_PENDING"
        ? 503
        : 200
      return json({
        ok: result.status === "sent" || result.status === "skipped" || result.status === "already",
        ...result,
      }, status)
    }

    return json({ error: "Unknown action", code: "BAD_ACTION" }, 400)
  } catch (err) {
    console.error("send-lifecycle-email failed:", err)
    return json({ error: "Internal error", code: "SERVER_ERROR" }, 500)
  }
}, () => Deno.env.get("ALLOWED_ORIGINS") ?? ""))
