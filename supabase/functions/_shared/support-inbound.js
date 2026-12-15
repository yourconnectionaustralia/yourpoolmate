// File: supabase/functions/_shared/support-inbound.js
// Rules for the support inbox (Dec 2026): check the Resend webhook signature,
// decide whether an email gets the automatic acknowledgement, and write it.
//
// Only the acknowledgement is ever sent automatically. Real answers are
// drafted in the Resend inbox and go out only once James has approved them
// (see docs/SUPPORT_AUTOMATION.md).
//
// No Deno APIs here, so node:test can run it. WebCrypto (globalThis.crypto)
// is in both Deno and Node 20+.

export const SIGNATURE_TOLERANCE_S = 5 * 60
export const MAX_ACKS_PER_SENDER_PER_DAY = 3
export const MAX_BODY_CHARS = 20000

const enc = new TextEncoder()

function b64ToBytes(b64) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToB64(bytes) {
  let bin = ""
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b)
  return btoa(bin)
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/**
 * Resend signs webhooks with the Standard Webhooks scheme (as Svix does):
 * base64 HMAC-SHA256 of `${id}.${timestamp}.${body}` with the whsec_ secret.
 * Returns true only for a fresh, correctly signed request.
 */
export async function verifyWebhook({ secret, id, timestamp, signature, body, now = Date.now() }) {
  if (!secret || !id || !timestamp || !signature || typeof body !== "string") return false
  const ts = Number(timestamp)
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > SIGNATURE_TOLERANCE_S) return false
  let keyBytes
  try {
    keyBytes = b64ToBytes(String(secret).replace(/^whsec_/, ""))
  } catch {
    return false
  }
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`${id}.${timestamp}.${body}`))
  const expected = bytesToB64(mac)
  return String(signature).split(" ").some((part) => {
    const [version, sig] = part.split(",")
    return version === "v1" && typeof sig === "string" && safeEqual(sig, expected)
  })
}

/** "Jo Smith <jo@example.com>" → { email: "jo@example.com", name: "Jo Smith" } */
export function parseAddress(raw) {
  const s = String(raw ?? "").trim()
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
  const email = (m ? m[2] : s).trim().toLowerCase()
  const name = m && m[1].trim() ? m[1].trim().slice(0, 200) : null
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { email, name } : null
}

const NO_REPLY_LOCAL = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounce[s]?|notifications?|alerts?)([+.-].*)?$/i
const AUTO_SUBJECT = /^(auto(matic)?[ -]?reply|out of (the )?office|away from|undeliverable|delivery status|mail delivery|returned mail|read:|accepted:|declined:)/i
const OWN_DOMAIN = /@(mail\.)?yourpoolmate\.com\.au$/i

/**
 * Should this email get the automatic acknowledgement?
 * Returns { send: boolean, reason: string } so the log says why not.
 */
export function ackDecision({ enabled, isNewTicket, alreadyAcked, senderAcksLastDay, fromEmail, subject, folder }) {
  if (!enabled) return { send: false, reason: "auto_ack_off" }
  if (!isNewTicket) return { send: false, reason: "existing_thread" }
  if (alreadyAcked) return { send: false, reason: "already_acked" }
  if (!fromEmail) return { send: false, reason: "no_sender" }
  if (OWN_DOMAIN.test(fromEmail)) return { send: false, reason: "own_domain" }
  if (NO_REPLY_LOCAL.test(fromEmail.split("@")[0])) return { send: false, reason: "no_reply_sender" }
  if (AUTO_SUBJECT.test(String(subject ?? "").trim())) return { send: false, reason: "auto_reply" }
  if (folder === "spam" || folder === "trash") return { send: false, reason: "spam" }
  if (senderAcksLastDay >= MAX_ACKS_PER_SENDER_PER_DAY) return { send: false, reason: "sender_cap" }
  return { send: true, reason: "ok" }
}

// Words that mean someone may be hurt by a chemical. The ack then leads
// with the Poisons line and the ticket is marked urgent.
const SAFETY = /\b(swallow(ed)?|poison(ed|ing)?|burn(ed|t|s)?|in (my|his|her|their) eyes?|can'?t breathe|breathing|rash|fumes|gassed|hospital|ambulance)\b/i

export function looksUrgent(subject, text) {
  return SAFETY.test(`${subject ?? ""}\n${String(text ?? "").slice(0, 4000)}`)
}

export function firstName(name) {
  const first = String(name ?? "").trim().split(/\s+/)[0] ?? ""
  return /^[A-Za-z][A-Za-z'-]{1,30}$/.test(first) ? first : null
}

/** Plain-text acknowledgement. Warm, short, no promises we can't keep. */
export function ackText({ ref, name, urgent }) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : "Hi there,"
  const safety = urgent
    ? [
        "If someone has swallowed a pool chemical, got it in their eyes or is having trouble breathing, please call the Poisons Information Centre on 13 11 26 now, or 000 in an emergency. Don't wait for us.",
        "",
      ]
    : []
  return [
    hi,
    "",
    ...safety,
    `Thanks for getting in touch. Your message has reached us and it's logged as ${ref}.`,
    "",
    "We read every email and you'll usually hear back within one business day (Melbourne time). If you think of anything else, just reply to this email and it'll stay with the same request.",
    "",
    "If it's about something in the app, a screenshot helps a lot.",
    "",
    "Your Pool Mate",
    "https://app.yourpoolmate.com.au",
  ].join("\n")
}

export function clipBody(text) {
  const s = String(text ?? "")
  return s.length > MAX_BODY_CHARS ? `${s.slice(0, MAX_BODY_CHARS - 1)}…` : s
}
