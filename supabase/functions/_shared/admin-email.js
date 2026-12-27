// File: supabase/functions/_shared/admin-email.js
// Turns an EDM draft (structured blocks written by Claude, edited by James in
// the Mac app) into the same branded email shell the lifecycle mail uses.
// Claude never writes raw HTML: every block is escaped and laid out here, so
// a draft can't break the layout or carry a script or tracking pixel.

import { FROM_ADDRESS, REPLY_TO } from "./lifecycle-rules.js"
import { button, callout, esc, para, safeHttps, shell, signoff, plainSignoff } from "./lifecycle-templates.js"
import { tidyCopy } from "./admin-rules.js"

export const BLOCK_TYPES = ["paragraph", "button", "callout"]

// JSON schema for Claude's structured output (output_config.format).
export const EDM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["subject", "preheader", "eyebrow", "headline", "blocks", "closing"],
  properties: {
    subject: { type: "string", description: "Email subject line, under 60 characters" },
    preheader: { type: "string", description: "Inbox preview text, under 110 characters" },
    eyebrow: { type: "string", description: "Two to four word label shown in small capitals above the headline" },
    headline: {
      type: "object",
      additionalProperties: false,
      required: ["before", "accent", "after"],
      properties: {
        before: { type: "string" },
        accent: { type: "string", description: "The few words shown in the yellow accent colour" },
        after: { type: "string" },
      },
    },
    blocks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "text", "title", "label", "url"],
        properties: {
          type: { type: "string", enum: BLOCK_TYPES },
          text: { type: "string", description: "Paragraph or callout body. Plain text, no HTML or markdown." },
          title: { type: "string", description: "Callout title; empty for other blocks" },
          label: { type: "string", description: "Button label; empty for other blocks" },
          url: { type: "string", description: "https URL for a button; empty for other blocks" },
        },
      },
    },
    closing: { type: "string", description: "One warm closing line before James signs off" },
  },
}

export function normaliseDraft(raw) {
  const d = raw && typeof raw === "object" ? raw : {}
  const h = d.headline && typeof d.headline === "object" ? d.headline : {}
  const blocks = Array.isArray(d.blocks) ? d.blocks : []
  return {
    subject: tidyCopy(d.subject).slice(0, 150),
    preheader: tidyCopy(d.preheader).slice(0, 200),
    eyebrow: tidyCopy(d.eyebrow).slice(0, 40) || "Your Pool Mate",
    headline: {
      before: tidyCopy(h.before).slice(0, 120),
      accent: tidyCopy(h.accent).slice(0, 80),
      after: tidyCopy(h.after).slice(0, 120),
    },
    blocks: blocks
      .filter((b) => b && BLOCK_TYPES.includes(b.type))
      .slice(0, 30)
      .map((b) => ({
        type: b.type,
        text: tidyCopy(b.text).slice(0, 3000),
        title: tidyCopy(b.title).slice(0, 120),
        label: tidyCopy(b.label).slice(0, 60),
        url: safeHttps(String(b.url ?? "").trim()) ?? "",
      })),
    closing: tidyCopy(d.closing).slice(0, 400),
  }
}

// Paragraph text keeps line breaks; "{first_name}" becomes the greeting name.
function personal(text, firstName) {
  const name = String(firstName ?? "").trim().split(/\s+/)[0] || "there"
  return String(text).replace(/\{first_name\}/g, name)
}

// The three headline parts are saved trimmed, so put the spaces between them back.
// Punctuation after the yellow words stays tight ("summer.").
function headlineParts(d) {
  const before = d.headline.before || d.subject
  const { accent, after } = d.headline
  return [
    before && accent ? `${before} ` : before,
    accent,
    /^[\p{L}\p{N}($"']/u.test(after) ? ` ${after}` : after,
  ]
}

function htmlText(text, firstName) {
  return esc(personal(text, firstName)).replace(/\n/g, "<br />")
}

/**
 * @param draft normalised draft
 * @param opts { firstName, unsubscribeUrl }
 * @returns { subject, html, text }
 */
export function renderEdm(draft, { firstName = null, unsubscribeUrl = null } = {}) {
  const d = normaliseDraft(draft)
  const rows = []
  const plain = []
  for (const b of d.blocks) {
    if (b.type === "paragraph" && b.text) {
      rows.push(para(htmlText(b.text, firstName)))
      plain.push(personal(b.text, firstName))
    } else if (b.type === "button" && b.url && b.label) {
      rows.push(button(b.url, b.label))
      plain.push(`${b.label}: ${b.url}`)
    } else if (b.type === "callout" && (b.title || b.text)) {
      rows.push(callout(b.title, htmlText(b.text, firstName)))
      plain.push(`${b.title}\n${personal(b.text, firstName)}`.trim())
    }
  }
  const closing = d.closing || "Thanks for being part of Your Pool Mate."
  rows.push(signoff(esc(closing)))

  const unsubHtml = unsubscribeUrl
    ? `You're receiving this because you have a Your Pool Mate account. <a href="${esc(unsubscribeUrl)}" style="text-decoration:underline;color:inherit;">Unsubscribe from news emails</a> or reply with "unsubscribe".`
    : `You're receiving this because you have a Your Pool Mate account. Reply with "unsubscribe" and we'll stop these.`
  const html = shell(d.subject || "Your Pool Mate", d.preheader, rows.join("\n"), unsubHtml, {
    hero: { eyebrow: d.eyebrow, h1: headlineParts(d) },
  })
  const unsubText = unsubscribeUrl
    ? `Unsubscribe from news emails: ${unsubscribeUrl}`
    : `Reply with "unsubscribe" and we'll stop these.`
  const text = `${plain.join("\n\n")}\n\n${plainSignoff(closing)}\n\n--\nYour Pool Mate · Australian owned\n${unsubText}`
  return { subject: d.subject, html, text }
}

export function edmPayload(to, rendered, unsubscribeUrl) {
  const headers = { "List-Unsubscribe": `<mailto:${REPLY_TO}?subject=Unsubscribe>` }
  if (unsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${unsubscribeUrl}>, <mailto:${REPLY_TO}?subject=Unsubscribe>`
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
  }
  return {
    from: FROM_ADDRESS,
    reply_to: REPLY_TO,
    to: [to],
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    headers,
  }
}
