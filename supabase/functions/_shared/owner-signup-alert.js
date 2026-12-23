// File: supabase/functions/_shared/owner-signup-alert.js
// Emails the owner once when a new member signs up.
//
// This mail only ever goes to the owner's inbox, never to the member, so it
// does not use the member allowlist. It goes to hello@yourpoolmate.com.au. To
// change that, set the OWNER_ALERT_EMAIL secret in Supabase.
//
// "Once" is a flag on the account's app_metadata, which a member cannot edit,
// so no database migration is needed. If saving the flag fails, Resend's
// idempotency key stops a repeat for 24 hours.
//
// No Deno APIs here: the caller passes in the database client and settings,
// so node:test can run it.

import { FROM_ADDRESS } from "./lifecycle-rules.js"
import { describeSource } from "./signup-source.js"

export const OWNER_ALERT_DEFAULT_EMAIL = "hello@yourpoolmate.com.au"
export const OWNER_ALERT_FLAG = "owner_alerted_at"
// Wide enough to cover a slow email confirmation or a send that has to be tried
// again, and narrow enough that switching this on does not report older members.
export const OWNER_ALERT_MAX_AGE_DAYS = 7

const DAY_MS = 24 * 60 * 60 * 1000
const CLOCK_SKEW_MS = 5 * 60 * 1000

export function ownerAddress(raw) {
  const text = String(raw ?? "").trim()
  return text.includes("@") ? text : OWNER_ALERT_DEFAULT_EMAIL
}

// A real member: has a confirmed email, is not a guest scan session, joined
// recently and has not been reported yet.
export function needsOwnerAlert(user, now = new Date()) {
  if (!user || user.is_anonymous === true) return false
  if (!String(user.email ?? "").includes("@")) return false
  if (!(user.email_confirmed_at ?? user.confirmed_at)) return false
  if (user.app_metadata?.[OWNER_ALERT_FLAG]) return false
  const joined = Date.parse(user.created_at)
  if (!Number.isFinite(joined)) return false
  const age = now.getTime() - joined
  return age > -CLOCK_SKEW_MS && age < OWNER_ALERT_MAX_AGE_DAYS * DAY_MS
}

export function formatJoined(iso) {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Melbourne",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso))
}

function signUpMethod(user) {
  const provider = String(user.app_metadata?.provider ?? "email")
  if (provider === "email") return "Email"
  return provider.charAt(0).toUpperCase() + provider.slice(1)
}

// Plain text only, and the same every time for one account, because Resend
// rejects a reused idempotency key when the message has changed.
export function ownerAlertPayload(user, to) {
  const email = String(user.email).trim().toLowerCase()
  return {
    from: FROM_ADDRESS,
    to: [to],
    subject: `New sign-up: ${email}`,
    text: [
      "Someone new has joined Your Pool Mate.",
      "",
      `Email: ${email}`,
      `Joined: ${formatJoined(user.created_at)} (Melbourne time)`,
      `Signed up with: ${signUpMethod(user)}`,
      `Came from: ${describeSource(user.user_metadata?.signup_source)}`,
    ].join("\n"),
  }
}

// Called each time a new member opens the app signed in, so a send that fails
// is tried again the next time. Never throws: a problem here must not affect the
// member or their own mail.
export async function sendOwnerSignupAlert({
  db,
  userId,
  resendKey,
  ownerEmail,
  fetchImpl = fetch,
  now = new Date(),
}) {
  try {
    const found = await db.auth.admin.getUserById(userId)
    if (found.error) {
      console.error(`owner alert user=${userId} lookup failed:`, found.error.message)
      return "failed"
    }
    const user = found.data?.user
    if (!needsOwnerAlert(user, now)) return "not_needed"
    if (!resendKey) return "not_configured"

    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `owner-signup-${user.id}`,
      },
      body: JSON.stringify(ownerAlertPayload(user, ownerAddress(ownerEmail))),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) {
      console.error(`owner alert user=${userId} status=failed http=${res.status}`)
      return "failed"
    }

    const saved = await db.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, [OWNER_ALERT_FLAG]: now.toISOString() },
    })
    if (saved.error) {
      console.error(`owner alert user=${userId} sent, but not marked:`, saved.error.message)
    }
    console.log(`owner alert user=${userId} status=sent`)
    return "sent"
  } catch (err) {
    console.error(`owner alert user=${userId} error:`, err)
    return "failed"
  }
}
