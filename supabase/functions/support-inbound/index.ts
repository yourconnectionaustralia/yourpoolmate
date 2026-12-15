// File: supabase/functions/support-inbound/index.ts
// Deno runtime — NOT Node.js
//
// Resend calls this for every email in the support inbox (webhook events
// inbox.email.received, inbox.email.sent). It:
//   1. checks the Resend signature (no Supabase JWT: deploy with --no-verify-jwt),
//   2. logs the thread as a ticket (YPM-1001…) and the email against it,
//   3. sends ONE automatic acknowledgement on a new ticket, only when
//      app_config.support_auto_ack = 'on' (off by default).
// It never answers the question itself. Answers are drafted for James to
// approve (docs/SUPPORT_AUTOMATION.md).
//
// Secrets: RESEND_API_KEY, RESEND_SUPPORT_WEBHOOK_SECRET (whsec_…),
// SUPPORT_INBOX (optional: inbox id or address; other inboxes are ignored),
// plus the auto-provided SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2"
import {
  ackDecision, ackText, clipBody, looksUrgent, parseAddress, verifyWebhook,
} from "../_shared/support-inbound.js"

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

async function autoAckOn(db: Db) {
  const { data } = await db.from("app_config").select("value").eq("key", "support_auto_ack").maybeSingle()
  return data?.value === "on"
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

  const decision = ackDecision({
    enabled: await autoAckOn(db),
    isNewTicket,
    alreadyAcked: !!ticket.acknowledged_at,
    senderAcksLastDay: count ?? 0,
    fromEmail: sender.email,
    subject,
    folder: d.thread?.folder,
  })
  if (!decision.send) return json({ ok: true, ticket: ticket.ref, ack: decision.reason })

  // Claim the acknowledgement first, so two deliveries can't both send it.
  const { data: claimed } = await db.from("support_tickets")
    .update({ acknowledged_at: new Date().toISOString(), status: "acknowledged" })
    .eq("id", ticket.id).is("acknowledged_at", null).select("id").maybeSingle()
  if (!claimed) return json({ ok: true, ticket: ticket.ref, ack: "already_acked" })

  try {
    await resend(
      `/inboxes/${encodeURIComponent(d.inbox_id)}/threads/${encodeURIComponent(d.thread_id)}/emails/${encodeURIComponent(d.email_id)}/reply`,
      key,
      {
        method: "POST",
        headers: { "Idempotency-Key": `support-ack-${ticket.id}` },
        body: JSON.stringify({ text: ackText({ ref: ticket.ref, name: sender.name, urgent }) }),
      },
    )
  } catch (e) {
    console.error("support-inbound: acknowledgement failed", String(e))
    await db.from("support_tickets").update({ acknowledged_at: null, status: "new" }).eq("id", ticket.id)
    return json({ ok: true, ticket: ticket.ref, ack: "send_failed" })
  }
  return json({ ok: true, ticket: ticket.ref, ack: "sent" })
})
