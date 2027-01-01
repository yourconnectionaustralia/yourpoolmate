// What a Stripe event does to a member's access. No Deno or network APIs: the
// stripe-webhook function saves what these return, and the tests run them as is.
//
// Each rule takes the saved user_profiles row and returns the columns to
// change, or null when the event must change nothing.
//
// The trial ends for good when someone joins. Whatever way a membership stops
// (cancelled, refunded, disputed), they get the join screen, never leftover
// trial days.

// Stripe is still retrying the card while a plan is past_due, so the member
// keeps access until Stripe gives up and cancels the plan.
const PAID_UP = ["active", "trialing"]

// A plan in one of these states is finished. Nothing that arrives late for the
// same plan may switch access back on; joining again makes a new plan.
const FINISHED = ["canceled", "refunded", "disputed"]

const isLifetime = (profile) => profile?.plan === "founding_lifetime"
const isFinished = (profile) => FINISHED.includes(profile?.subscription_status)

/** Is this event about a plan other than the one the member has now? */
const isOtherPlan = (profile, subscriptionId) =>
  Boolean(profile?.stripe_subscription_id) && profile.stripe_subscription_id !== subscriptionId

/** Has this account ever been a member, paying or given? */
export function everMember(profile) {
  return profile?.is_premium === true || Boolean(profile?.premium_since)
}

/** The trial finished when they joined. Never later than the date already saved. */
export function closedTrialEnd(profile, now = Date.now()) {
  const times = [profile?.trial_ends_at, profile?.premium_since]
    .map((v) => Date.parse(v ?? ""))
    .filter(Number.isFinite)
  return new Date(Math.min(now, ...times)).toISOString()
}

// Someone still on a first trial whose card fails at checkout keeps the trial.
const closeAccess = (profile, now) => ({
  is_premium: false,
  ...(everMember(profile) ? { trial_ends_at: closedTrialEnd(profile, now) } : {}),
})

/** customer.subscription.updated */
export function onSubscriptionUpdated(profile, sub, now = Date.now()) {
  const paidUp = PAID_UP.includes(sub.status)
  const retrying = sub.status === "past_due"
  const details = {
    subscription_status: sub.status,
    stripe_subscription_id: sub.id,
    current_period_end: sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null,
  }
  if (isLifetime(profile)) return { is_premium: true, ...details }
  if (isOtherPlan(profile, sub.id)) {
    // An old plan winding up must not touch the one they pay for now.
    if (!paidUp && profile.is_premium) return null
  } else if (isFinished(profile)) {
    return null
  }
  if (paidUp) return { is_premium: true, ...details }
  if (retrying && profile.is_premium) return details
  return { ...closeAccess(profile, now), ...details }
}

/** customer.subscription.deleted */
export function onSubscriptionDeleted(profile, sub, now = Date.now()) {
  if (isLifetime(profile)) return { is_premium: true, subscription_status: "canceled" }
  if (isOtherPlan(profile, sub.id) && profile.is_premium) return null
  return {
    ...closeAccess(profile, now),
    // Keep "refunded" or "disputed": it says why the plan ended.
    subscription_status: isFinished(profile) ? profile.subscription_status : "canceled",
  }
}

/** The plan an invoice belongs to. Newer Stripe API versions moved it under `parent`. */
export function invoiceSubscriptionId(inv) {
  const sub = inv?.subscription ?? inv?.parent?.subscription_details?.subscription ?? null
  return typeof sub === "string" ? sub : sub?.id ?? null
}

/** invoice.paid */
export function onInvoicePaid(profile, inv) {
  const id = invoiceSubscriptionId(inv)
  // A refunded or cancelled plan stays finished. A new plan has its own id, and
  // the checkout event grants it in any case.
  if (isFinished(profile) && (!id || !isOtherPlan(profile, id))) return null
  const periodEnd = inv.lines?.data?.[0]?.period?.end
  return {
    is_premium: true,
    subscription_status: "active",
    ...(periodEnd ? { current_period_end: new Date(periodEnd * 1000).toISOString() } : {}),
  }
}

/** invoice.payment_failed: a note for us; access does not change here. */
export function onInvoiceFailed(profile, inv) {
  const id = invoiceSubscriptionId(inv)
  if (isFinished(profile) || (id && isOtherPlan(profile, id))) return null
  return { subscription_status: "past_due" }
}

/** A full refund or a chargeback. Clearing `plan` also frees a founding place. */
export function onPaymentReversed(profile, { dispute = false, now = Date.now() } = {}) {
  return {
    ...closeAccess(profile, now),
    plan: null,
    subscription_status: dispute ? "disputed" : "refunded",
  }
}
