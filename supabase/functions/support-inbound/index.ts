// File: supabase/functions/support-inbound/index.ts
// Deno runtime — NOT Node.js
//
// Resend calls this for every email in the support inbox (webhook events
// inbox.email.received, inbox.email.sent). It:
//   1. checks the Resend signature (no Supabase JWT: deploy with --no-verify-jwt),
//   2. logs the thread as a ticket (YPM-1001…) and the email against it,
//   3. on a new request, asks Claude to sort it and draft a reply,
//   4. sends ONE automatic email on a new ticket:
//      - a confident, checked how-to answer when app_config.support_auto_answer
//        and support_auto_ack are both 'on' (_shared/support-answer.js), else
//      - the "got it" acknowledgement when support_auto_ack = 'on'.
//      Both are off by default. Anything not answered is left as a draft on
//      the thread for James (docs/SUPPORT_AUTOMATION.md).
//
// Secrets: RESEND_API_KEY, RESEND_SUPPORT_WEBHOOK_SECRET (whsec_…),
// ANTHROPIC_API_KEY (already set for OCR; without it nothing is drafted),
// SUPPORT_MODEL (optional, default claude-haiku-5-5),
// SUPPORT_INBOX (optional: inbox id or address; other inboxes are ignored),
// plus the auto-provided SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2"
import {
  ackDecision, ackText, clipBody, looksUrgent, parseAddress, verifyWebhook,
} from "../_shared/support-inbound.js"
import {
  ANSWER_SYSTEM_PROMPT, answerUserMessage, autoAnswerDecision, autoAnswerText, parseModelAnswer,
} from "../_shared/support-answer.js"

const MAX_BODY_BYTES = 256 * 1024
const RESEND = "https://api.resend.com"

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })

// deno-lint-ignore no-explicit-any
type Db = any

function stripHtml(html: string) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

async function resend(path: string, key: string, init: RequestInit = {}) {
  const res = await fetch(`${RESEND}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  })
  if (!res.ok) throw new Error(`Resend ${res.status} on ${path.split("/").slice(0, 3).join("/")}`)
  return res.json()
}

const AUTO_NOTE = "auto-answered (how-to)"

async function configOn(db: Db, key: string) {
  const { data } = await db.from("app_config").select("value").eq("key", key).maybeSingle()
  return data?.value === "on"
}

// Sort the email and draft a reply. null on any failure: the email is then
// only logged and acknowledged, never answered.
async function askClaude(email: { fromName: string | null; subject: string | null; text: string }) {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY") ?? ""
  if (!apiKey) return null
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: (Deno.env.get("SUPPORT_MODEL") ?? "").trim() || "claude-haiku-5-5",
        max_tokens: 2000,
        output_config: { effort: "low" },
        system: [{ type: "text", text: ANSWER_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: answerUserMessage(email) }],
      }),
      signal: AbortSignal.timeout(60_000),
    })
    if (!res.ok) {
      console.error("support-inbound: Claude error", res.status, (await res.text()).slice(0, 300))
      return null
    }
    const data = await res.json()
    if (data?.stop_reason !== "end_turn") return null
    // deno-lint-ignore no-explicit-any
    const out = (data?.content ?? []).filter((b: any) => b?.type === "text").map((b: any) => b.text).join("")
    return parseModelAnswer(out)
  } catch (e) {
    console.error("support-inbound: Claude call failed", String(e))
    return null
  }
}

serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed", code: "METHOD" }, 405)

  const secret = Deno.env.get("RESEND_SUPPORT_WEBHOOK_SECRET") ?? ""
  const key = Deno.env.get("RESEND_API_KEY") ?? ""
  if (!secret || !key) return json({ error: "Not configured", code: "NOT_CONFIGURED" }, 503)

  const body = await req.text()
  if (body.length > MAX_BODY_BYTES) return json({ error: "Body too large", code: "TOO_LARGE" }, 413)

  const ok = await verifyWebhook({
    secret,
    id: req.headers.get("webhook-id") ?? req.headers.get("svix-id"),
    timestamp: req.headers.get("webhook-timestamp") ?? req.headers.get("svix-timestamp"),
    signature: req.headers.get("webhook-signature") ?? req.headers.get("svix-signature"),
    body,
  })
  if (!ok) return json({ error: "Bad signature", code: "BAD_SIGNATURE" }, 401)

  // deno-lint-ignore no-explicit-any
  let event: any
  try {
    event = JSON.parse(body)
  } catch {
    return json({ error: "Bad JSON", code: "BAD_JSON" }, 400)
  }

  const type = event?.type
  const d = event?.data ?? {}
  if (type !== "inbox.email.received" && type !== "inbox.email.sent") return json({ ok: true, skipped: "event_type" })
  if (!d.inbox_id || !d.thread_id || !d.email_id) return json({ ok: true, skipped: "missing_ids" })

  const onlyInbox = (Deno.env.get("SUPPORT_INBOX") ?? "").trim().toLowerCase()
  if (onlyInbox && onlyInbox !== String(d.inbox_id).toLowerCase() && !(d.email?.to ?? []).some((t: string) => String(t).toLowerCase().includes(onlyInbox))) {
    return json({ ok: true, skipped: "other_inbox" })
  }

  const db: Db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
  const inbound = type === "inbox.email.received" && d.email?.direction !== "outbound"

  // Full email (the webhook leaves the body out).
  // deno-lint-ignore no-explicit-any
  let msg: any = d.email ?? {}
  try {
    msg = await resend(`/inboxes/${encodeURIComponent(d.inbox_id)}/threads/${encodeURIComponent(d.thread_id)}/emails/${encodeURIComponent(d.email_id)}`, key)
  } catch (e) {
    console.error("support-inbound: could not fetch email body", String(e))
  }
  const text = clipBody(msg.text ?? (msg.html ? stripHtml(msg.html) : ""))
  const subject = String(msg.subject ?? d.thread?.subject ?? "").slice(0, 500) || null

  // ── Outbound: log it against the ticket and move on ────────
  if (!inbound) {
    const { data: t } = await db.from("support_tickets").select("id").eq("inbox_thread_id", d.thread_id).maybeSingle()
    if (!t) return json({ ok: true, skipped: "no_ticket" })
    await db.from("support_messages").upsert({
      ticket_id: t.id, resend_email_id: d.email_id, direction: "outbound", source: d.source ?? null,
      from_addr: String(msg.from ?? "").slice(0, 320), subject, body_text: text,
      attachment_count: (msg.attachments ?? []).length, received_at: msg.received_at ?? new Date().toISOString(),
    }, { onConflict: "resend_email_id", ignoreDuplicates: true })
    await db.from("support_tickets").update({ last_outbound_at: new Date().toISOString() }).eq("id", t.id)
    return json({ ok: true, logged: "outbound" })
  }

  // ── Inbound: ticket, message, maybe the acknowledgement ────
  const sender = parseAddress(msg.from ?? d.email?.from)
  if (!sender) return json({ ok: true, skipped: "no_sender" })
  const urgent = looksUrgent(subject, text)

  const { data: created } = await db.from("support_tickets").upsert({
    inbox_id: d.inbox_id, inbox_thread_id: d.thread_id, customer_email: sender.email,
    customer_name: sender.name, subject, priority: urgent ? "urgent" : "normal",
  }, { onConflict: "inbox_thread_id", ignoreDuplicates: true }).select("id, ref").maybeSingle()
  const isNewTicket = !!created

  const { data: ticket } = await db.from("support_tickets")
    .select("id, ref, status, priority, acknowledged_at, customer_name").eq("inbox_thread_id", d.thread_id).single()

  const { data: inserted } = await db.from("support_messages").upsert({
    ticket_id: ticket.id, resend_email_id: d.email_id, direction: "inbound", source: d.source ?? null,
    from_addr: sender.email, subject, body_text: text,
    attachment_count: (msg.attachments ?? []).length, received_at: msg.received_at ?? new Date().toISOString(),
  }, { onConflict: "resend_email_id", ignoreDuplicates: true }).select("id").maybeSingle()
  if (!inserted) return json({ ok: true, skipped: "duplicate" }) // a webhook retry

  // A reply from the customer reopens a waiting or closed ticket.
  const reopen = ["waiting_on_customer", "resolved"].includes(ticket.status)
  await db.from("support_tickets").update({
    last_inbound_at: new Date().toISOString(),
    ...(reopen ? { status: "new" } : {}),
    ...(urgent && ticket.priority !== "urgent" ? { priority: "urgent" } : {}),
  }).eq("id", ticket.id)

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const { count } = await db.from("support_tickets").select("id", { count: "exact", head: true })
    .eq("customer_email", sender.email).gte("acknowledged_at", since)

  const ackInput = {
    isNewTicket,
    alreadyAcked: !!ticket.acknowledged_at,
    senderAcksLastDay: count ?? 0,
    fromEmail: sender.email,
    subject,
    folder: d.thread?.folder,
  }
  // Same rules with the switch ignored: is this a real person's new request?
  const ackable = ackDecision({ ...ackInput, enabled: true }).send
  const ackOn = await configOn(db, "support_auto_ack")

  // ── Read it, sort it, draft a reply (new real requests only) ──
  let answer: ReturnType<typeof parseModelAnswer> = null
  if (ackable) {
    answer = await askClaude({ fromName: sender.name, subject, text })
    if (answer) {
      await db.from("support_tickets").update({
        category: answer.category,
        summary: answer.summary || null,
        ...(answer.needsJames ? { status: "needs_james" } : {}),
      }).eq("id", ticket.id)
    }
  }

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { count: autoCount } = await db.from("support_tickets").select("id", { count: "exact", head: true })
    .eq("internal_note", AUTO_NOTE).gte("acknowledged_at", hourAgo)
  const auto = autoAnswerDecision({
    enabled: ackOn && await configOn(db, "support_auto_answer"),
    ackAllowed: ackable,
    urgent,
    answer,
    subject,
    text,
    autoAnswersLastHour: autoCount ?? 0,
  })
  const ack = ackDecision({ ...ackInput, enabled: ackOn })

  // Not sent automatically: leave the model's reply as a draft on the thread for James.
  if (!auto.send && answer?.reply) {
    try {
      await resend(`/inboxes/${encodeURIComponent(d.inbox_id)}/drafts`, key, {
        method: "POST",
        headers: { "Idempotency-Key": `support-draft-${d.email_id}` },
        body: JSON.stringify({ thread_id: d.thread_id, reply_to_email_id: d.email_id, text: answer.reply }),
      })
      if (!answer.needsJames) await db.from("support_tickets").update({ status: "drafted" }).eq("id", ticket.id)
    } catch (e) {
      console.error("support-inbound: draft failed", String(e))
    }
  }

  if (!auto.send && !ack.send) return json({ ok: true, ticket: ticket.ref, ack: ack.reason, answer: auto.reason })

  // Claim the ticket first, so two deliveries can't both send.
  const { data: claimed } = await db.from("support_tickets")
    .update({
      acknowledged_at: new Date().toISOString(),
      status: auto.send ? "waiting_on_customer" : (answer?.needsJames ? "needs_james" : answer?.reply ? "drafted" : "acknowledged"),
      ...(auto.send ? { internal_note: AUTO_NOTE } : {}),
    })
    .eq("id", ticket.id).is("acknowledged_at", null).select("id").maybeSingle()
  if (!claimed) return json({ ok: true, ticket: ticket.ref, ack: "already_acked" })

  const replyText = auto.send
    ? autoAnswerText({ reply: answer!.reply, ref: ticket.ref })
    : ackText({ ref: ticket.ref, name: sender.name, urgent })
  try {
    await resend(
      `/inboxes/${encodeURIComponent(d.inbox_id)}/threads/${encodeURIComponent(d.thread_id)}/emails/${encodeURIComponent(d.email_id)}/reply`,
      key,
      {
        method: "POST",
        headers: { "Idempotency-Key": `support-ack-${ticket.id}` },
        body: JSON.stringify({ text: replyText }),
      },
    )
  } catch (e) {
    console.error("support-inbound: automatic reply failed", String(e))
    await db.from("support_tickets").update({ acknowledged_at: null, status: "new", internal_note: null }).eq("id", ticket.id)
    return json({ ok: true, ticket: ticket.ref, ack: "send_failed" })
  }
  return json({ ok: true, ticket: ticket.ref, sent: auto.send ? "answer" : "ack" })
})
