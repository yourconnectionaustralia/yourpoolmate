// File: supabase/functions/_shared/feedback-alert.js
// Emails the owner each in-app feedback round, once, so it gets read and acted on.
//
// The app saves the round straight into public.feedback_rounds (that keeps
// working even if this email cannot be sent), then asks the feedback-alert
// function to send it on. The function reads the row with the service role,
// so the email shows what was saved, never what the request claimed.
//
// Goes to OWNER_ALERT_EMAIL (default hello@yourpoolmate.com.au), the same inbox
// as the sign-up alert. Reply-to is the member's email, so "Reply" answers them.
// "Once" is notified_at on the row; Resend's idempotency key covers a retry.
//
// No Deno APIs here: the caller passes in the database client and settings,
// so node:test can run it.

import { FROM_ADDRESS } from "./lifecycle-rules.js"
import { ownerAddress } from "./owner-signup-alert.js"

// Only a round saved in the last few minutes can be sent on, so an old id
// can't be replayed to re-send or flood the inbox.
export const FEEDBACK_ALERT_MAX_AGE_MS = 15 * 60 * 1000
const CLOCK_SKEW_MS = 2 * 60 * 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isRoundId(id) {
  return typeof id === "string" && UUID.test(id)
}

export function needsFeedbackAlert(round, now = new Date()) {
  if (!round || round.notified_at) return false
  if (!Array.isArray(round.notes) || round.notes.length === 0) return false
  const saved = Date.parse(round.created_at)
  if (!Number.isFinite(saved)) return false
  const age = now.getTime() - saved
  return age > -CLOCK_SKEW_MS && age < FEEDBACK_ALERT_MAX_AGE_MS
}

function when(iso) {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
  }).format(new Date(iso))
}

function clip(text, max) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim()
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

// Plain text, built only from the saved row.
export function feedbackAlertPayload(round, to) {
  const from = round.submitted_by ? String(round.submitted_by).trim().toLowerCase() : null
  const notes = round.notes.slice(0, 50)
  const first = clip(notes[0]?.note, 60)
  const lines = [
    `${notes.length} feedback note${notes.length === 1 ? "" : "s"} from ${from ?? "a guest (no email)"}`,
    `Sent: ${when(round.created_at)} (Melbourne time)`,
    round.round_label ? `Round: ${clip(round.round_label, 80)}` : null,
    "",
    ...notes.flatMap((n, i) => [
      `${i + 1}. [${clip(n.page_label || n.page || "App", 40)}${n.x != null && n.y != null ? ", pinned to a spot" : ""}]`,
      `   ${clip(n.note, 2000)}`,
      "",
    ]),
    from ? "Reply to this email to answer them directly." : "No email on this one, so there's no one to reply to.",
    "",
    "To track it, in the Supabase SQL editor:",
    `  update feedback_rounds set status = 'done', action_note = 'What you did' where id = '${round.id}';`,
    "Open feedback: select * from feedback_inbox where status = 'new';",
    "",
    round.device_info ? `Device: ${clip(round.device_info, 200)}` : null,
  ].filter((l) => l !== null)

  return {
    from: FROM_ADDRESS,
    to: [to],
    ...(from ? { reply_to: from } : {}),
    subject: `Feedback (${notes.length}): ${first || "new note"}`,
    text: lines.join("\n"),
  }
}

// Never throws: the feedback is already saved, an email problem must not show
// the member an error.
export async function sendFeedbackAlert({ db, id, resendKey, ownerEmail, fetchImpl = fetch, now = new Date() }) {
  try {
    if (!isRoundId(id)) return "bad_id"
    const { data: round, error } = await db
      .from("feedback_rounds")
      .select("id, submitted_by, round_label, notes, device_info, created_at, notified_at")
      .eq("id", id)
      .maybeSingle()
    if (error) {
      console.error(`feedback alert round=${id} lookup failed:`, error.message)
      return "failed"
    }
    if (!needsFeedbackAlert(round, now)) return "not_needed"
    if (!resendKey) return "not_configured"

    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `feedback-${round.id}`,
      },
      body: JSON.stringify(feedbackAlertPayload(round, ownerAddress(ownerEmail))),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) {
      console.error(`feedback alert round=${id} status=failed http=${res.status}`)
      return "failed"
    }
    const saved = await db.from("feedback_rounds").update({ notified_at: now.toISOString() }).eq("id", round.id)
    if (saved.error) console.error(`feedback alert round=${id} sent, but not marked:`, saved.error.message)
    console.log(`feedback alert round=${id} status=sent`)
    return "sent"
  } catch (err) {
    console.error(`feedback alert round=${id} error:`, err)
    return "failed"
  }
}
