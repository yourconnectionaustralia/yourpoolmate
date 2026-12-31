// File: supabase/functions/_shared/admin-marketing.js
// Website and social numbers for the Mac admin app.
//
//   Website  Google Analytics Data API, read with a service account
//            (secret GA4_SERVICE_ACCOUNT: the whole JSON key file).
//   Social   Buffer API, which already sends the Facebook and Instagram posts
//            (secret BUFFER_API_KEY: a personal key). It gives numbers per
//            post, refreshed once a day. It has no follower counts.
//
// Both are read-only. Nothing here changes a post or a setting.
// No Deno APIs: the caller passes in keys and fetch, so node:test can run it.

import { hasPaid, isRealMember, melbourneMidnight, melbourneParts } from "./owner-weekly-report.js"
import { SOURCE_LABELS, cleanSource, sourceFromVisit } from "./signup-source.js"

const DAY = 24 * 60 * 60 * 1000
export const PERIODS = [7, 28, 90]

// Not a secret: the number in the Analytics web address for Your Pool Mate.
export const GA_PROPERTY_ID = "557185391"
export const SITE_HOSTS = ["yourpoolmate.com.au", "www.yourpoolmate.com.au"]
export const APP_HOSTS = ["app.yourpoolmate.com.au"]

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
const GA_API = "https://analyticsdata.googleapis.com/v1beta"
const GA_SCOPE = "https://www.googleapis.com/auth/analytics.readonly"
const BUFFER_API = "https://api.buffer.com"

/** A problem James can fix. `message` is shown in the app as is. */
export class SetupError extends Error {}

export const cleanPeriod = (days) => (PERIODS.includes(Number(days)) ? Number(days) : 28)

/** The last `days` full Melbourne days, and the same stretch before them. */
export function periodFor(days, now) {
  const p = melbourneParts(now)
  return {
    end: melbourneMidnight(p.y, p.m, p.d),
    start: melbourneMidnight(p.y, p.m, p.d - days),
    previousStart: melbourneMidnight(p.y, p.m, p.d - days * 2),
  }
}

// ── Google sign-in for the service account ───────────────────────

const b64url = (bytes) => {
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}
const text64 = (s) => b64url(new TextEncoder().encode(s))

export function parseServiceAccount(raw) {
  let text = String(raw ?? "").trim()
  if (!text.startsWith("{")) {
    try { text = atob(text) } catch { /* handled below */ }
  }
  let key
  try { key = JSON.parse(text) } catch { key = null }
  if (!key?.client_email || !key?.private_key) {
    throw new SetupError("GA4_SERVICE_ACCOUNT doesn't look right. Paste the whole contents of the JSON key file, from the first { to the last }.")
  }
  return { email: String(key.client_email), privateKey: String(key.private_key).replace(/\\n/g, "\n") }
}

export async function signedGoogleJwt(account, now) {
  const iat = Math.floor(now.getTime() / 1000)
  const head = text64(JSON.stringify({ alg: "RS256", typ: "JWT" }))
  const claims = text64(JSON.stringify({ iss: account.email, scope: GA_SCOPE, aud: GOOGLE_TOKEN_URL, iat, exp: iat + 3600 }))
  const der = Uint8Array.from(atob(account.privateKey.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"])
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claims}`))
  return `${head}.${claims}.${b64url(new Uint8Array(sig))}`
}

async function googleToken(account, fetchImpl, now) {
  let assertion
  try {
    assertion = await signedGoogleJwt(account, now)
  } catch {
    throw new SetupError("The private key inside GA4_SERVICE_ACCOUNT is cut short or changed. Paste the whole JSON key file again.")
  }
  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
    signal: AbortSignal.timeout(15_000),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.access_token) {
    throw new SetupError(`Google didn't accept the key (${body.error ?? res.status}). Make a new JSON key for the service account and save it as GA4_SERVICE_ACCOUNT.`)
  }
  return body.access_token
}

// ── Google Analytics reports ─────────────────────────────────────

const hostFilter = (hosts) => ({ filter: { fieldName: "hostName", inListFilter: { values: hosts } } })
const names = (list) => list.map((name) => ({ name }))

/** Two batches of five, which is Google's limit per batch. Full days only. */
export function gaBatches(days) {
  const current = { name: "current", startDate: `${days}daysAgo`, endDate: "yesterday" }
  const previous = { name: "previous", startDate: `${days * 2}daysAgo`, endDate: `${days + 1}daysAgo` }
  const both = [current, previous]
  // Day by day needs one stretch, not two: asked for both, Google can send every
  // date twice, once with zeros for the period it isn't in.
  const whole = { name: "whole", startDate: `${days * 2}daysAgo`, endDate: "yesterday" }
  const site = hostFilter(SITE_HOSTS)
  const app = hostFilter(APP_HOSTS)
  // Test copies on a computer or a preview address send events too.
  const live = hostFilter([...SITE_HOSTS, ...APP_HOSTS])
  const top = (metricName) => [{ metric: { metricName }, desc: true }]
  const totals = names(["activeUsers", "newUsers", "sessions", "screenPageViews", "engagementRate", "averageSessionDuration"])
  return [
    [
      { dateRanges: both, metrics: totals, dimensionFilter: site },
      { dateRanges: both, metrics: totals, dimensionFilter: app },
      { dateRanges: [whole], dimensions: names(["date"]), metrics: names(["activeUsers", "sessions"]), dimensionFilter: site, limit: "400" },
      { dateRanges: both, dimensions: names(["sessionSource"]), metrics: names(["sessions", "engagedSessions"]), dimensionFilter: site, limit: "250" },
      { dateRanges: [current], dimensions: names(["pagePath"]), metrics: names(["screenPageViews", "activeUsers"]), dimensionFilter: site, orderBys: top("screenPageViews"), limit: "20" },
    ],
    [
      { dateRanges: both, dimensions: names(["eventName"]), metrics: names(["eventCount", "activeUsers"]), dimensionFilter: live, limit: "100" },
      { dateRanges: [current], dimensions: names(["sessionCampaignName", "sessionSource"]), metrics: names(["sessions", "engagedSessions"]), dimensionFilter: site, orderBys: top("sessions"), limit: "100" },
      { dateRanges: both, dimensions: names(["country"]), metrics: names(["activeUsers"]), dimensionFilter: site, limit: "250" },
      { dateRanges: [current], dimensions: names(["deviceCategory"]), metrics: names(["sessions"]), dimensionFilter: site, limit: "10" },
      { dateRanges: [current], dimensions: names(["pageTitle"]), metrics: names(["screenPageViews", "activeUsers"]), dimensionFilter: app, orderBys: top("screenPageViews"), limit: "20" },
    ],
  ]
}

/** One GA report as plain objects: { date, dateRange, sessions: 3, ... } */
export function gaRows(report) {
  const dims = (report?.dimensionHeaders ?? []).map((h) => h.name)
  const mets = (report?.metricHeaders ?? []).map((h) => h.name)
  return (report?.rows ?? []).map((r) => {
    const out = {}
    dims.forEach((d, i) => { out[d] = r.dimensionValues?.[i]?.value ?? "" })
    mets.forEach((m, i) => { out[m] = Number(r.metricValues?.[i]?.value ?? 0) || 0 })
    return out
  })
}

function gaProblem(status, body, account) {
  const message = String(body?.error?.message ?? "")
  const reasons = (body?.error?.details ?? []).map((d) => d.reason)
  if (reasons.includes("SERVICE_DISABLED") || /has not been used|is disabled/i.test(message)) {
    return new SetupError("The Google Analytics Data API isn't turned on for the service account's Google Cloud project. Turn it on, wait a couple of minutes, then refresh.")
  }
  if (status === 403) {
    return new SetupError(`The key works, but it can't see your Analytics yet. In Analytics, open Admin, then Property access management, and add ${account.email} as a Viewer.`)
  }
  if (status === 429) return new Error("Google Analytics is asking us to slow down. Try again in an hour.")
  return new Error(`Google Analytics error ${status}: ${message.slice(0, 200)}`)
}

/** "(direct)", "facebook" or "l.facebook.com" in plain words, merged. */
export function sourceName(raw) {
  const s = String(raw ?? "").trim().toLowerCase()
  if (!s || s === "(not set)" || s === "(data not available)") return { label: "Not known", kind: "unknown" }
  if (s === "(direct)") return { label: SOURCE_LABELS.direct, kind: "direct" }
  if (/(^|\.)(pages\.dev|github\.com|localhost)$|^localhost/.test(s)) return { label: "Our own testing", kind: "own" }
  const found = s.includes(".")
    ? sourceFromVisit({ referrer: `https://${s}/` })
    : sourceFromVisit({ search: `?utm_source=${encodeURIComponent(s)}` })
  // Google sign-in, Stripe and inbox pages send people back; they didn't find us there.
  if (!found) return { label: "Coming back from sign-in, email or paying", kind: "own" }
  return found.source === "other" ? { label: s, kind: "found" } : { label: SOURCE_LABELS[found.source], kind: "found" }
}

const EVENT_LABELS = [
  ["start_free_click", "Pressed Start free"],
  ["tool_used", "Used a calculator or dose check"],
  ["drawing_used", "Played with a moving drawing"],
  ["sign_up", "Signed up by email"],
  ["test_logged", "Saved a water test"],
  ["ask_mate_question", "Asked Mate a question"],
  ["report_shared", "Shared a report"],
  ["record_exported", "Downloaded their record"],
  ["begin_checkout", "Opened checkout"],
  ["checkout_success", "Paid"],
]

const isoDay = (d) => (/^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : d)
const range = (rows, name) => rows.filter((r) => (r.dateRange ?? "current") === name)

function totalsOf(rows) {
  const pick = (name) => {
    const r = range(rows, name)[0] ?? {}
    return {
      users: r.activeUsers ?? 0,
      new_users: r.newUsers ?? 0,
      sessions: r.sessions ?? 0,
      views: r.screenPageViews ?? 0,
      engagement_rate: r.engagementRate ?? 0,
      avg_seconds: Math.round(r.averageSessionDuration ?? 0),
    }
  }
  return { current: pick("current"), previous: pick("previous") }
}

/** Turns the ten reports into what the app draws. */
export function shapeWeb(batches, days, now) {
  const [siteTotals, appTotals, daily, sources, pages] = (batches[0]?.reports ?? []).map(gaRows)
  const [events, campaigns, countries, devices, screens] = (batches[1]?.reports ?? []).map(gaRows)

  // Every day gets a point, so a quiet day shows as zero and not as a gap.
  const p = melbourneParts(now)
  const dayKey = (back) => new Date(Date.UTC(p.y, p.m - 1, p.d - back)).toISOString().slice(0, 10)
  const byDay = new Map()
  for (const r of daily ?? []) {
    const day = isoDay(r.date)
    if (r.activeUsers >= (byDay.get(day)?.activeUsers ?? 0)) byDay.set(day, r)
  }
  const line = []
  for (let back = days; back >= 1; back--) {
    const r = byDay.get(dayKey(back))
    line.push({
      day: dayKey(back),
      users: r?.activeUsers ?? 0,
      sessions: r?.sessions ?? 0,
      previous_users: byDay.get(dayKey(back + days))?.activeUsers ?? 0,
    })
  }

  const merged = new Map()
  for (const r of sources ?? []) {
    const { label, kind } = sourceName(r.sessionSource)
    const row = merged.get(label) ?? { name: label, kind, sessions: 0, engaged: 0, previous: 0 }
    if ((r.dateRange ?? "current") === "current") {
      row.sessions += r.sessions
      row.engaged += r.engagedSessions
    } else row.previous += r.sessions
    merged.set(label, row)
  }

  const eventCount = (name, when) => range(events ?? [], when).find((r) => r.eventName === name)?.eventCount ?? 0
  const australia = (when) => range(countries ?? [], when).find((r) => r.country === "Australia")?.activeUsers ?? 0

  return {
    site: totalsOf(siteTotals ?? []),
    app: totalsOf(appTotals ?? []),
    australia: { current: australia("current"), previous: australia("previous") },
    daily: line,
    sources: [...merged.values()].filter((r) => r.sessions || r.previous)
      .sort((a, b) => b.sessions - a.sessions || b.previous - a.previous || a.name.localeCompare(b.name)).slice(0, 20),
    pages: (pages ?? []).map((r) => ({ path: r.pagePath, views: r.screenPageViews, users: r.activeUsers })),
    campaigns: (campaigns ?? [])
      .filter((r) => r.sessionCampaignName && !r.sessionCampaignName.startsWith("("))
      .map((r) => ({ campaign: r.sessionCampaignName.toLowerCase(), source: sourceName(r.sessionSource).label, sessions: r.sessions, engaged: r.engagedSessions })),
    events: EVENT_LABELS.map(([name, label]) => ({
      name, label, count: eventCount(name, "current"), previous: eventCount(name, "previous"),
    })),
    countries: range(countries ?? [], "current").filter((r) => r.activeUsers > 0).map((r) => ({ name: r.country, count: r.activeUsers }))
      .sort((a, b) => b.count - a.count).slice(0, 8),
    devices: (devices ?? []).map((r) => ({ name: r.deviceCategory, count: r.sessions })).sort((a, b) => b.count - a.count),
    screens: (screens ?? []).map((r) => ({ name: r.pageTitle || "(no title)", count: r.screenPageViews })),
  }
}

export async function loadWeb({ serviceAccount, propertyId = GA_PROPERTY_ID, days, fetchImpl = fetch, now = new Date() }) {
  if (!String(serviceAccount ?? "").trim()) return { configured: false, error: null }
  try {
    const id = /^\d+$/.test(propertyId) ? propertyId : GA_PROPERTY_ID
    const account = parseServiceAccount(serviceAccount)
    const token = await googleToken(account, fetchImpl, now)
    const post = async (method, body) => {
      const res = await fetchImpl(`${GA_API}/properties/${id}:${method}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(25_000),
      })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) throw gaProblem(res.status, out, account)
      return out
    }
    const [one, two, live] = await Promise.all([
      ...gaBatches(days).map((requests) => post("batchRunReports", { requests })),
      // Nice to have: the rest still shows if this one fails.
      post("runRealtimeReport", { metrics: names(["activeUsers"]) }).catch(() => null),
    ])
    return {
      configured: true,
      error: null,
      active_now: live ? gaRows(live)[0]?.activeUsers ?? 0 : null,
      ...shapeWeb([one, two], days, now),
    }
  } catch (err) {
    return { configured: true, error: err?.message ?? "Google Analytics couldn't be read" }
  }
}

// ── Buffer ───────────────────────────────────────────────────────

const ORGS_QUERY = `query { account { organizations { id name } } }`
const CHANNEL_FIELDS = `id name displayName service externalLink isDisconnected isQueuePaused`

// Aliases o0, o1... so one request covers every organisation on the account.
const channelsQuery = (n) => {
  const list = Array.from({ length: n }, (_, i) => i)
  return `query(${list.map((i) => `$o${i}: OrganizationId!`).join(", ")}) {
    ${list.map((i) => `o${i}: channels(input: { organizationId: $o${i} }) { ${CHANNEL_FIELDS} }`).join("\n")}
  }`
}

// Two filters that look right make Buffer answer with an empty list and no error
// (checked 31 Dec 2026): `startDate` without an end date, and `needs_approval`
// in a list of statuses. Use `dueAt: { start }` and leave approvals out.
export const POSTS_QUERY = `query($org: OrganizationId!, $channels: [ChannelId!], $since: DateTime!) {
  sent: posts(first: 100, input: { organizationId: $org, sort: [{ field: dueAt, direction: desc }],
    filter: { status: [sent], channelIds: $channels, dueAt: { start: $since } } }) {
    edges { node { ...Basics sentAt externalLink metricsUpdatedAt metrics { type value } } } }
  waiting: posts(first: 50, input: { organizationId: $org, sort: [{ field: dueAt, direction: asc }],
    filter: { status: [scheduled, sending], channelIds: $channels } }) { edges { node { ...Basics } } }
  drafts: posts(first: 50, input: { organizationId: $org, sort: [{ field: dueAt, direction: asc }],
    filter: { status: [draft], channelIds: $channels } }) { edges { node { ...Basics } } }
  failed: posts(first: 20, input: { organizationId: $org, sort: [{ field: dueAt, direction: desc }],
    filter: { status: [error], channelIds: $channels } }) { edges { node { ...Basics error { message } } } }
}
fragment Basics on Post {
  id text dueAt channelId channelService
  assets { thumbnail }
  metadata { ... on FacebookPostMetadata { type } ... on InstagramPostMetadata { type } }
}`

async function buffer(key, query, variables, fetchImpl) {
  const res = await fetchImpl(BUFFER_API, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  })
  if (res.status === 429) {
    const mins = Math.ceil(Number(res.headers.get("Retry-After") ?? 0) / 60)
    throw new Error(`Buffer's request limit is used up for now.${mins > 0 ? ` Try again in about ${mins > 90 ? `${Math.round(mins / 60)} hours` : `${mins} minutes`}.` : ""}`)
  }
  const body = await res.json().catch(() => ({}))
  const first = body.errors?.[0]
  if (res.status === 401 || first?.extensions?.code === "UNAUTHORIZED") {
    throw new SetupError("Buffer didn't accept the key. Make a new one in Buffer under Settings, API, and save it as BUFFER_API_KEY.")
  }
  // Part of an answer is still worth showing, so only a missing answer is an error.
  if (!body.data || Object.values(body.data).every((v) => v == null)) {
    throw new Error(`Buffer error: ${String(first?.message ?? res.status).slice(0, 200)}`)
  }
  return { data: body.data, warning: first ? String(first.message ?? "").slice(0, 200) : null }
}

const nodes = (conn) => (conn?.edges ?? []).map((e) => e.node).filter(Boolean)
const isOurs = (c) => /your\W*pool\W*mate/i.test(`${c.name ?? ""} ${c.displayName ?? ""}`)

/** The tag at the end of a post's link: utm_campaign=post-7. */
export function campaignIn(text) {
  const m = /[?&]utm_campaign=([a-z0-9_-]+)/i.exec(String(text ?? ""))
  return m ? m[1].toLowerCase() : null
}

/**
 * How many people saw it. Networks report different things and Buffer shows an
 * unreported number as 0, so take the first of these that isn't zero.
 */
export function seenBy(m) {
  return m.reach || m.views || m.impressions || 0
}

export function shapePost(node) {
  const m = {}
  for (const x of node.metrics ?? []) m[x.type] = Number(x.value) || 0
  const lines = String(node.text ?? "").trim()
  return {
    id: node.id,
    channel_id: node.channelId,
    service: node.channelService,
    kind: node.metadata?.type ?? "post",
    text: lines.length > 400 ? `${lines.slice(0, 399).trimEnd()}…` : lines,
    at: node.sentAt ?? node.dueAt ?? null,
    link: node.externalLink ?? null,
    thumbnail: node.assets?.[0]?.thumbnail || null,
    campaign: campaignIn(node.text),
    has_numbers: Array.isArray(node.metrics) && node.metrics.length > 0,
    seen: seenBy(m),
    reactions: m.reactions ?? 0,
    comments: m.comments ?? 0,
    shares: (m.shares ?? 0) + (m.reposts ?? 0),
    saves: m.saves ?? 0,
    clicks: m.clicks ?? 0,
    follows: m.follows ?? 0,
    visits: null,
    visits_shared: false,
    error: node.error?.message ?? null,
  }
}

const interactions = (p) => p.reactions + p.comments + p.shares + p.saves

export function sumPosts(posts) {
  const add = (f) => posts.reduce((n, p) => n + f(p), 0)
  return {
    posts: posts.length,
    seen: add((p) => p.seen),
    interactions: add(interactions),
    comments: add((p) => p.comments),
    clicks: add((p) => p.clicks),
    follows: add((p) => p.follows),
  }
}

export function shapeSocial({ channels, data, period }) {
  const sent = nodes(data.sent).map(shapePost)
  const between = (from, to) => sent.filter((p) => Date.parse(p.at) >= from && Date.parse(p.at) < to)
  // A post from this morning belongs in the list and the totals.
  const current = between(period.start, Infinity)
  const previous = between(period.previousStart, period.start)
  const waiting = nodes(data.waiting).map(shapePost)
  const updated = nodes(data.sent).map((n) => n.metricsUpdatedAt).filter(Boolean).sort().at(-1) ?? null
  return {
    updated_at: updated,
    totals: { current: sumPosts(current), previous: sumPosts(previous) },
    channels: channels.map((c) => {
      const mine = (list) => list.filter((p) => p.channel_id === c.id)
      const next = mine(waiting)
      return {
        id: c.id,
        name: c.displayName || c.name,
        service: c.service,
        link: c.externalLink ?? null,
        disconnected: Boolean(c.isDisconnected),
        paused: Boolean(c.isQueuePaused),
        waiting: next.length,
        last_waiting_at: next.at(-1)?.at ?? null,
        current: sumPosts(mine(current)),
        previous: sumPosts(mine(previous)),
      }
    }),
    posts: current.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    waiting,
    drafts: nodes(data.drafts).map(shapePost),
    // Old failures were dealt with long ago.
    failed: nodes(data.failed).map(shapePost).filter((p) => Date.parse(p.at) >= period.start),
  }
}

export async function loadSocial({ key, days, fetchImpl = fetch, now = new Date() }) {
  if (!String(key ?? "").trim()) return { configured: false, error: null }
  const token = String(key).trim()
  try {
    const { data: who } = await buffer(token, ORGS_QUERY, {}, fetchImpl)
    const orgs = (who.account?.organizations ?? []).slice(0, 10)
    if (!orgs.length) throw new SetupError("That Buffer account has nothing connected to it.")
    const { data: found } = await buffer(token, channelsQuery(orgs.length), Object.fromEntries(orgs.map((o, i) => [`o${i}`, o.id])), fetchImpl)
    const all = orgs.map((org, i) => ({ org, channels: found[`o${i}`] ?? [] }))
    // One Buffer login can hold other businesses too: show only this one's channels.
    const pick = all.find((o) => o.channels.some(isOurs))
    if (!pick) throw new SetupError("Buffer answered, but none of its channels is called Your Pool Mate.")
    const channels = pick.channels.filter(isOurs)
    const period = periodFor(days, now)
    const { data, warning } = await buffer(token, POSTS_QUERY, {
      org: pick.org.id,
      channels: channels.map((c) => c.id),
      since: new Date(period.previousStart).toISOString(),
    }, fetchImpl)
    return { configured: true, error: null, warning, ...shapeSocial({ channels, data, period }) }
  } catch (err) {
    return { configured: true, error: err?.message ?? "Buffer couldn't be read" }
  }
}

// ── Putting it together ──────────────────────────────────────────

/** Website visits each post brought in, matched on its link's campaign tag. */
export function matchVisits(social, web) {
  if (!social?.posts || !web?.campaigns) return
  for (const post of social.posts) {
    if (!post.campaign) continue
    const network = SOURCE_LABELS[post.service] ?? post.service
    post.visits = web.campaigns
      .filter((c) => c.campaign === post.campaign && c.source === network)
      .reduce((n, c) => n + c.sessions, 0)
    post.visits_shared = social.posts.some((p) => p !== post && p.campaign === post.campaign && p.service === post.service)
  }
}

function tally(values) {
  const counts = new Map()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** Real sign-ups in the period, from our own database. */
export function shapeSignups({ users, tests, profiles, ownerEmail, period }) {
  const members = users.filter((u) => isRealMember(u, ownerEmail))
  const tested = new Set(tests.map((t) => t.user_id))
  const paid = new Set(profiles.filter(hasPaid).map((p) => p.id))
  const between = (from, to) => members.filter((u) => Date.parse(u.created_at) >= from && Date.parse(u.created_at) < to)
  const count = (list) => ({
    joined: list.length,
    tested: list.filter((u) => tested.has(u.id)).length,
    paid: list.filter((u) => paid.has(u.id)).length,
  })
  const joined = between(period.start, period.end)
  const sources = joined.map((u) => cleanSource(u.user_metadata?.signup_source))
  return {
    current: count(joined),
    previous: count(between(period.previousStart, period.start)),
    sources: tally(sources.map((s) => (s ? SOURCE_LABELS[s.source] : "Not known"))),
    campaigns: tally(sources.filter((s) => s?.campaign).map((s) => s.campaign)),
  }
}

/** Saw a post, visited, pressed Start free, joined, tested, paid. */
export function shapePath({ web, social, signups }) {
  const start = web?.events?.find((e) => e.name === "start_free_click")
  const step = (key, label, now, before) => ({ key, label, value: now ?? null, previous: before ?? null })
  return [
    step("seen", "Saw a post", social?.totals?.current.seen, social?.totals?.previous.seen),
    step("visited", "Visited the website", web?.site?.current.users, web?.site?.previous.users),
    step("start", "Pressed Start free", start?.count, start?.previous),
    step("joined", "Joined", signups.current.joined, signups.previous.joined),
    step("tested", "Saved a water test", signups.current.tested, signups.previous.tested),
    step("paid", "Paid", signups.current.paid, signups.previous.paid),
  ]
}

const LOW_QUEUE_DAYS = 5

/** Things that need James, most urgent first. */
export function shapeAttention({ web, social, now }) {
  const out = []
  const add = (level, title, detail, section) => out.push({ level, title, detail, section })
  if (web?.error) add("error", "Google Analytics isn't answering", web.error, "website")
  if (social?.error) add("error", "Buffer isn't answering", social.error, "social")
  const network = (s) => SOURCE_LABELS[s] ?? s
  for (const p of social?.failed ?? []) add("error", `${/^[aeiou]/i.test(network(p.service)) ? "An" : "A"} ${network(p.service)} post didn't go out`, p.error ?? p.text.slice(0, 120), "social")
  for (const c of social?.channels ?? []) {
    if (c.disconnected) add("error", `${network(c.service)} is disconnected from Buffer`, "Posts won't go out until you reconnect it in Buffer.", "social")
    else if (c.paused) add("warn", `The ${network(c.service)} queue is paused`, "Posts are waiting in Buffer but won't go out.", "social")
    else if (!c.waiting) add("warn", `Nothing is scheduled for ${network(c.service)}`, "The queue in Buffer is empty.", "social")
    else if (c.last_waiting_at && Date.parse(c.last_waiting_at) - now.getTime() < LOW_QUEUE_DAYS * DAY) {
      add("warn", `${network(c.service)} runs out of posts soon`, `${c.waiting} left in the queue.`, "social")
    }
  }
  const drafts = social?.drafts?.length ?? 0
  if (drafts) add("info", `${drafts} ${drafts === 1 ? "draft is" : "drafts are"} waiting in Buffer`, "Drafts don't go out until you schedule them.", "social")
  const comments = social?.totals?.current.comments ?? 0
  if (comments) add("info", `${comments} ${comments === 1 ? "comment" : "comments"} on your posts`, "Worth a check that each one has an answer.", "social")
  const rank = { error: 0, warn: 1, info: 2 }
  return out.sort((a, b) => rank[a.level] - rank[b.level])
}

/** A few lines for the Ideas chat, so Claude can use the same numbers. */
export function marketingBrief(m) {
  const lines = []
  if (m?.web?.site) {
    const top = m.web.sources.filter((s) => s.kind !== "own").slice(0, 5).map((s) => `${s.name} ${s.sessions}`).join(", ")
    lines.push(`Website, last ${m.days} days: ${m.web.site.current.users} visitors (${m.web.site.previous.users} the ${m.days} days before), ${m.web.australia.current} of them in Australia. Visits by source: ${top || "none"}.`)
  }
  if (m?.social?.totals) {
    const t = m.social.totals.current
    const best = [...m.social.posts].sort((a, b) => b.seen - a.seen)[0]
    lines.push(`Facebook and Instagram, last ${m.days} days: ${t.posts} posts, seen ${t.seen} times, ${t.interactions} reactions, comments, shares and saves, ${t.clicks} clicks.${best?.seen ? ` Most seen: "${best.text.slice(0, 100).replace(/\s+/g, " ")}" (${best.service}, ${best.seen}).` : ""}`)
  }
  return lines.join("\n")
}
