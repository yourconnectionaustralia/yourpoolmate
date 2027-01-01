// File: supabase/functions/stripe-checkout/index.ts
// Deno runtime — NOT Node.js
//
// In-app paywall checkout for Your Pool Mate.
//
// Model (Sep 2026): everyone gets a 30-day free trial. When it ends the user
// pays inside the app to keep access.
//   • First 300 PAID members                    → $79 AUD once, lifetime  (Stripe mode: payment)
//   • Everyone after that                        → $49 AUD / year          (Stripe mode: subscription)
//
// Founding places are counted on PAYMENT, not signup order (decided 31 Oct
// 2026): the offer is open while fewer than 300 profiles have
// plan = 'founding_lifetime'. Only the webhook ever sets that plan.
// If checkouts overlap near the cap a few extra founding buyers are possible;
// each buyer is charged exactly the price they were shown.
//
// The caller is ALWAYS an authenticated app user (their trial just expired),
// so this function requires a valid Supabase JWT. Price + plan are decided
// SERVER-SIDE from the paid-founding count — never trusted from the
// client — so nobody can talk themselves into the founding rate.
//
// Actions (POST JSON body):
//   { "action": "get_pricing" }
//     → { plan, price_aud, interval, founding, is_premium, trial_ends_at }
//       Drives the paywall screen copy before the user commits.
//
//   { "action": "manage_subscription", "returnUrl"? }
//     → { url }  — Stripe customer portal for a yearly member, where they can
//                  cancel (access runs to the end of the paid year) or update
//                  their card. Needs the portal set up in the Stripe Dashboard.
//
//   { "action": "create_session", "successUrl"?, "cancelUrl"? }
//     → { url }  — Stripe-hosted Checkout URL. The app redirects the browser
//                  there (window.location = url). On success Stripe returns to
//                  successUrl; the stripe-webhook function grants access.
//
// Required secrets (Supabase dashboard → Edge Functions → Secrets):
//   STRIPE_SECRET_KEY          — sk_test_… while testing, sk_live_… at go-live.
//                                The key selects the Stripe account. This
//                                function does not flip a TEST_MODE flag.
//   SUPABASE_URL               — auto-provided
//   SUPABASE_ANON_KEY          — auto-provided
//   SUPABASE_SERVICE_ROLE_KEY  — auto-provided
// Optional catalog Price IDs (same names in test and live; values differ):
//   STRIPE_PRICE_FOUNDING      — price_… for the $79 AUD lifetime payment
//   STRIPE_PRICE_ANNUAL        — price_… for the $49 AUD / year subscription
//   While STRIPE_SECRET_KEY is sk_test_…, set the test-mode Price IDs.
//   At go-live, replace them with the live-mode Price IDs. Do not hardcode IDs.
//   Unset or blank → inline price_data at the same amounts (deploy still works).
//   Set but not starting with "price_" → JSON error BAD_PRICE_CONFIG.
// Optional:
//   APP_URL                    — default success/cancel return target
//                                (default https://app.yourpoolmate.com.au)

import { serve } from "https://deno.land/std@0.177.0/http/server.ts"
import { withCors } from "../_shared/cors.js"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.106.2"
import { foundingOpen } from "../_shared/founding.js"

const CORS_HEADERS = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const JSON_HEADERS = { ...CORS_HEADERS, "Content-Type": "application/json" }

// ── Pricing (server-authoritative) ───────────────────────────
const FOUNDING = {
  plan: "founding_lifetime",
  price_aud: 79,
  unit_amount: 7900, // cents
  interval: null as string | null,
  mode: "payment" as const,
  product_name: "Your Pool Mate — Founding Member (Lifetime)",
  price_env: "STRIPE_PRICE_FOUNDING",
}
const STANDARD = {
  plan: "annual",
  price_aud: 49,
  unit_amount: 4900, // cents
  interval: "year" as string | null,
  mode: "subscription" as const,
  product_name: "Your Pool Mate — Annual",
  price_env: "STRIPE_PRICE_ANNUAL",
}

const DEFAULT_APP_URL = "https://app.yourpoolmate.com.au"

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })
}

// Stripe wants application/x-www-form-urlencoded with bracketed nested keys.
function form(params: Record<string, string | number | undefined | null>): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) p.append(k, String(v))
  }
  return p.toString()
}

// Catalog Price ID from a Supabase secret.
// Unset or blank (after trim) → inline price_data fallback (priceId null).
// Non-empty and starts with "price_" → use that Price on the line item.
// Non-empty but wrong shape → invalid, so we never send it to Stripe.
function readCatalogPriceId(envName: string): { ok: true; priceId: string | null } | { ok: false } {
  const raw = Deno.env.get(envName)
  if (raw == null) return { ok: true, priceId: null }
  const priceId = raw.trim()
  if (priceId === "") return { ok: true, priceId: null }
  if (!priceId.startsWith("price_")) return { ok: false }
  return { ok: true, priceId }
}

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS })
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed", code: "METHOD_NOT_ALLOWED" }, 405)
  }

  try {
    // ── 1. Auth — the paywall is only ever hit by a signed-in user ──
    const authHeader = req.headers.get("Authorization")
    if (!authHeader) return jsonResponse({ error: "Unauthorised", code: "AUTH_REQUIRED" }, 401)

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    )
    const { data: { user } } = await userClient.auth.getUser()
    if (!user) return jsonResponse({ error: "Unauthorised", code: "INVALID_TOKEN" }, 401)
    // A guest session has no email, so a payment would sit on an account the
    // owner can't sign back into. Membership needs a real account.
    if (user.is_anonymous) {
      return jsonResponse({ error: "Create a free account first.", code: "ACCOUNT_REQUIRED" }, 403)
    }

    // ── 2. Read the user's plan eligibility (service role) ──────────
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    )
    const { data: profile, error: profileErr } = await admin
      .from("user_profiles")
      .select("is_premium, plan, trial_ends_at, stripe_customer_id")
      .eq("id", user.id)
      .single()

    if (profileErr || !profile) {
      console.error("stripe-checkout: profile lookup failed:", profileErr)
      return jsonResponse({ error: "Profile not found", code: "NO_PROFILE" }, 404)
    }

    // Founding places are counted on payment. If we can't count, say so
    // rather than guess a price.
    const { count: foundingPaid, error: countErr } = await admin
      .from("user_profiles")
      .select("id", { count: "exact", head: true })
      .eq("plan", "founding_lifetime")
    if (countErr || foundingPaid === null) {
      console.error("stripe-checkout: founding count failed:", countErr)
      return jsonResponse({ error: "Couldn't check founding places", code: "COUNT_FAILED" }, 503)
    }

    const tier = foundingOpen(foundingPaid) ? FOUNDING : STANDARD

    // ── 3. Parse action ────────────────────────────────────────────
    const body = await req.json().catch(() => ({}))
    const action: string = body?.action ?? ""

    if (action === "get_pricing") {
      return jsonResponse({
        plan: tier.plan,
        price_aud: tier.price_aud,
        interval: tier.interval,           // 'year' for standard, null for lifetime
        founding: tier === FOUNDING,
        is_premium: profile.is_premium,
        trial_ends_at: profile.trial_ends_at,
      })
    }

    if (action === "manage_subscription") {
      if (profile.plan !== "annual" || !profile.stripe_customer_id) {
        return jsonResponse({ error: "No yearly plan to manage", code: "NO_SUBSCRIPTION" }, 409)
      }
      const key = Deno.env.get("STRIPE_SECRET_KEY")
      if (!key) return jsonResponse({ error: "Payments not configured", code: "NOT_CONFIGURED" }, 503)
      const appUrl = Deno.env.get("APP_URL") ?? DEFAULT_APP_URL
      const rawReturn = typeof body?.returnUrl === "string" ? body.returnUrl : ""
      let returnUrl = appUrl
      try { if (new URL(rawReturn).origin === new URL(appUrl).origin) returnUrl = rawReturn } catch { /* keep appUrl */ }
      const r = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: form({ customer: profile.stripe_customer_id, return_url: returnUrl }),
      })
      const portal = await r.json()
      if (!r.ok) {
        console.error("Stripe portal error:", portal?.error?.message ?? portal)
        return jsonResponse({ error: "Could not open billing", code: "STRIPE_ERROR" }, 502)
      }
      return jsonResponse({ url: portal.url })
    }

    if (action !== "create_session") {
      return jsonResponse({ error: "Unknown action", code: "BAD_ACTION" }, 400)
    }

    // Already paid — nothing to sell.
    if (profile.is_premium) {
      return jsonResponse({ error: "Already premium", code: "ALREADY_PREMIUM" }, 409)
    }

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY")
    if (!stripeKey) {
      console.error("STRIPE_SECRET_KEY secret is not set")
      return jsonResponse({ error: "Payments not configured", code: "NOT_CONFIGURED" }, 503)
    }

    const catalog = readCatalogPriceId(tier.price_env)
    if (!catalog.ok) {
      console.error(`stripe-checkout: ${tier.price_env} is set but does not start with price_`)
      return jsonResponse({
        error: "Stripe price configuration is invalid",
        code: "BAD_PRICE_CONFIG",
      }, 500)
    }

    const appUrl = Deno.env.get("APP_URL") ?? DEFAULT_APP_URL
    // Only accept a same-app return URL from the client; otherwise fall back.
    const rawSuccess = typeof body?.successUrl === "string" ? body.successUrl : ""
    const rawCancel = typeof body?.cancelUrl === "string" ? body.cancelUrl : ""
    // Compare real origins. A prefix check lets "https://app.example.com.evil.test" through.
    const sameOrigin = (raw: string, base: string) => {
      try { return new URL(raw).origin === new URL(base).origin } catch { return false }
    }
    const successUrl = sameOrigin(rawSuccess, appUrl) ? rawSuccess : appUrl
    const cancelUrl = sameOrigin(rawCancel, appUrl) ? rawCancel : appUrl

    // ── 4. Build the Checkout Session ──────────────────────────────
    const params: Record<string, string | number | undefined | null> = {
      "mode": tier.mode,
      "success_url": `${successUrl}${successUrl.includes("?") ? "&" : "?"}checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      "cancel_url": `${cancelUrl}${cancelUrl.includes("?") ? "&" : "?"}checkout=cancelled`,
      "client_reference_id": user.id,
      // Checkout Studio settings (hosted page look + fields collected).
      "ui_mode": "hosted_page",
      "billing_address_collection": "auto",
      "phone_number_collection[enabled]": "false",
      "automatic_tax[enabled]": "false",
      // No promotion codes: no free or discounted memberships (decided 3 Dec 2026).
      // The webhook also refuses any $0 checkout.
      "allow_promotion_codes": "false",
      "integration_identifier": "hosted_web_0001",
      "origin_context": "web",
      "branding_settings[background_color]": "#ffffff",
      "branding_settings[button_color]": "#0b7799",
      "branding_settings[font_family]": "default",
      "branding_settings[border_style]": "rounded",
      // Carry the user id on the session so the webhook knows who paid.
      "metadata[user_id]": user.id,
      "metadata[plan]": tier.plan,
      "line_items[0][quantity]": 1,
    }

    if (catalog.priceId) {
      // Catalog Price already carries currency, amount, and (for annual) interval.
      // Do not also send price_data — Stripe rejects a line that has both.
      params["line_items[0][price]"] = catalog.priceId
    } else {
      // No catalog Price configured — inline amounts so a deploy without the
      // new secrets still checks out at $79 once / $49 per year.
      params["line_items[0][price_data][currency]"] = "aud"
      params["line_items[0][price_data][unit_amount]"] = tier.unit_amount
      params["line_items[0][price_data][product_data][name]"] = tier.product_name
      if (tier.mode === "subscription") {
        params["line_items[0][price_data][recurring][interval]"] = tier.interval!
      }
    }

    // Reuse an existing Stripe customer if we have one; else create by email.
    if (profile.stripe_customer_id) {
      params["customer"] = profile.stripe_customer_id
    } else if (user.email) {
      params["customer_email"] = user.email
    }

    if (tier.mode === "payment") {
      params["submit_type"] = "pay" // Stripe only accepts submit_type in payment mode
      // A one-off payment is a "guest" in Stripe unless we ask for a customer.
      // Without these two, a later refund can't be matched to the account.
      if (!profile.stripe_customer_id) params["customer_creation"] = "always"
      params["payment_intent_data[metadata][user_id]"] = user.id
    }

    if (tier.mode === "subscription") {
      params["payment_method_collection"] = "always"
      // The interval is already on the price: the catalog Price carries it, and
      // the inline price_data branch above sets it. Setting price_data here too
      // would send both price and price_data, which Stripe rejects.
      // Copy the user id onto the subscription so lifecycle events
      // (renewals, cancellations) can be mapped back to the account.
      params["subscription_data[metadata][user_id]"] = user.id
    }

    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${stripeKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form(params),
    })
    const session = await stripeRes.json()

    if (!stripeRes.ok) {
      console.error("Stripe session error:", session?.error?.message ?? session)
      return jsonResponse({ error: "Could not start checkout", code: "STRIPE_ERROR" }, 502)
    }

    return jsonResponse({ url: session.url })
  } catch (err) {
    console.error("stripe-checkout unhandled error:", err)
    return jsonResponse({ error: "Internal error", code: "SERVER_ERROR" }, 500)
  }
}, () => Deno.env.get("ALLOWED_ORIGINS") ?? ""))
