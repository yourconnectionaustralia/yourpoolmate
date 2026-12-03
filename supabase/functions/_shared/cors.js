// CORS for the browser-facing edge functions (Dec 2026).
//
// Before this, every function answered "Access-Control-Allow-Origin: *", so
// any website could call them from a visitor's browser. Now only our own
// sites get the header. A browser on any other site can't complete the
// preflight (every app call sends an Authorization header), so the call never
// leaves the browser.
//
// Requests with no Origin header (Stripe, cron jobs, one-click unsubscribe
// from a mail provider) aren't browser cross-site calls, and pass as before.
//
// Extra origins (a Cloudflare preview URL, localhost while developing) go in
// the ALLOWED_ORIGINS edge function secret, comma-separated, exact origins:
//   https://abc123.poolconnection-app.pages.dev,http://localhost:5173

export const DEFAULT_ORIGINS = [
  "https://app.yourpoolmate.com.au",
  "https://yourpoolmate.com.au",
  "https://www.yourpoolmate.com.au",
  "https://poolconnection-app.pages.dev",
  "https://poolconnection.pages.dev",
]

export const CORS_BASE = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
}

export function parseOrigins(raw) {
  if (typeof raw !== "string") return []
  return raw.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter((s) => /^https?:\/\/[^/\s]+$/.test(s))
}

/** The origin to echo back, or null when the caller isn't one of ours. */
export function allowedOrigin(origin, extraRaw = "") {
  if (typeof origin !== "string" || !origin) return null
  const list = [...DEFAULT_ORIGINS, ...parseOrigins(extraRaw)]
  return list.includes(origin) ? origin : null
}

/** CORS headers for this request: base headers, plus Allow-Origin only for our sites. */
export function corsHeadersFor(req, extraRaw = "") {
  const ok = allowedOrigin(req.headers.get("origin"), extraRaw)
  return ok ? { ...CORS_BASE, "Access-Control-Allow-Origin": ok } : { ...CORS_BASE }
}

/**
 * Wrap a serve() handler. Answers preflights itself, and on every response
 * replaces whatever Allow-Origin the handler set with the per-request one.
 * readExtra returns the ALLOWED_ORIGINS secret (Deno.env in functions).
 */
export function withCors(handler, readExtra = () => "") {
  return async (req) => {
    const headers = corsHeadersFor(req, readExtra() ?? "")
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers })
    const res = await handler(req)
    const out = new Headers(res.headers)
    out.delete("Access-Control-Allow-Origin")
    for (const [k, v] of Object.entries(headers)) out.set(k, v)
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out })
  }
}
