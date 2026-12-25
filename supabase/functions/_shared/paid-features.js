// Which features come with membership only, and who can use them. No Deno or
// browser APIs: the edge functions, the app (src/lib/paidFeatures.js) and the
// tests all use this one file.
//
// Everything not listed here is part of the free trial.

export const MEMBER_FEATURES = ["chat", "chlorinator", "costs", "export"]

// Accounts made before this moment were promised every feature for the whole
// trial (Terms, website, sign-up), so they keep it until their trial ends.
// If this ships after the date below, move the date to the release day.
export const MEMBERS_ONLY_FROM = "2027-01-01T00:00:00+11:00"

/** True for an account that signed up under the "every feature" trial. */
export function hasFullTrial(createdAt) {
  const at = Date.parse(createdAt ?? "")
  return Number.isFinite(at) && at < Date.parse(MEMBERS_ONLY_FROM)
}

/** Paying (or given) members always; early accounts while their trial runs. */
export function canUseMemberFeatures({ isPremium = false, trialEndsAt = null, createdAt = null, now = Date.now() } = {}) {
  if (isPremium === true) return true
  const ends = Date.parse(trialEndsAt ?? "")
  return Number.isFinite(ends) && ends > now && hasFullTrial(createdAt)
}
