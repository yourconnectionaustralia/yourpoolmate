import assert from "node:assert/strict"
import test from "node:test"
import {
  adNumbers, adRanges, adState, campaignIn, cleanPeriod, gaBatches, gaRows, loadAds, loadSocial, loadWeb, marketingBrief, matchAds, matchVisits,
  parseServiceAccount, POSTS_QUERY,
  periodFor, seenBy, shapeAttention, shapePath, shapePost, shapeSignups, shapeWeb, signedGoogleJwt, sourceName,
} from "./admin-marketing.js"

const NOW = new Date("2026-12-29T04:00:00Z") // 3 pm in Melbourne
const DAY = 24 * 60 * 60 * 1000
const at = (daysAgo) => new Date(NOW.getTime() - daysAgo * DAY).toISOString()

const pair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"],
)
const pkcs8 = Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64").replace(/(.{64})/g, "$1\n")
const ACCOUNT = JSON.stringify({
  type: "service_account", client_email: "ypm-admin@demo.iam.gserviceaccount.com",
  private_key: `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----\n`,
  token_uri: "https://evil.example/token",
})

const reply = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers })
const report = (dims, mets, rows) => ({
  dimensionHeaders: dims.map((name) => ({ name })),
  metricHeaders: mets.map((name) => ({ name })),
  rows: rows.map((r) => ({
    dimensionValues: r.slice(0, dims.length).map((value) => ({ value: String(value) })),
    metricValues: r.slice(dims.length).map((value) => ({ value: String(value) })),
  })),
})
const T = ["activeUsers", "newUsers", "sessions", "screenPageViews", "engagementRate", "averageSessionDuration"]
const BATCH_ONE = { reports: [
  report(["dateRange"], T, [["current", 26, 20, 40, 120, 0.55, 81.6], ["previous", 11, 9, 14, 30, 0.4, 40]]),
  report(["dateRange"], T, [["current", 6, 2, 30, 110, 0.9, 200]]),
  report(["date"], ["activeUsers", "sessions"], [["20261228", 9, 12], ["20261221", 3, 4]]),
  report(["sessionSource", "dateRange"], ["sessions", "engagedSessions"], [
    ["(direct)", "current", 20, 8], ["facebook", "current", 5, 4], ["l.facebook.com", "current", 2, 1], ["m.facebook.com", "previous", 3, 1],
    ["accounts.google.com", "current", 11, 11], ["google", "current", 1, 1], ["preview.yourpoolmate.pages.dev", "current", 4, 4],
  ]),
  report(["pagePath"], ["screenPageViews", "activeUsers"], [["/", 77, 22], ["/guides/", 12, 5]]),
] }
const BATCH_TWO = { reports: [
  report(["eventName", "dateRange"], ["eventCount", "activeUsers"], [["start_free_click", "current", 7, 5], ["page_view", "current", 230, 26]]),
  report(["sessionCampaignName", "sessionSource"], ["sessions", "engagedSessions"], [["post-7", "facebook", 4, 3], ["(direct)", "(direct)", 20, 8]]),
  report(["country", "dateRange"], ["activeUsers"], [["United States", "current", 5], ["Australia", "current", 17], ["Australia", "previous", 2]]),
  report(["deviceCategory"], ["sessions"], [["desktop", 9], ["mobile", 31]]),
  report(["pageTitle"], ["screenPageViews", "activeUsers"], [["Health Score", 64, 5]]),
] }

function google(overrides = {}) {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    if (url.includes("oauth2")) return overrides.token?.() ?? reply({ access_token: "tok" })
    if (url.endsWith("runRealtimeReport")) return overrides.live?.() ?? reply(report([], ["activeUsers"], [[3]]))
    if (overrides.report) return overrides.report()
    const first = JSON.parse(init.body).requests[0]
    return reply(first.dimensions ? BATCH_TWO : BATCH_ONE)
  }
  return { calls, fetchImpl }
}

test("the period is full Melbourne days, daylight saving included", () => {
  const p = periodFor(7, NOW)
  assert.equal(new Date(p.end).toISOString(), "2026-12-28T13:00:00.000Z")
  assert.equal(new Date(p.start).toISOString(), "2026-12-21T13:00:00.000Z")
  assert.equal(new Date(p.previousStart).toISOString(), "2026-12-14T13:00:00.000Z")
  assert.equal(cleanPeriod("7"), 7)
  assert.equal(cleanPeriod(5000), 28)
})

test("the Google sign-in is signed, read-only, and only ever for Google", async () => {
  const jwt = await signedGoogleJwt(parseServiceAccount(ACCOUNT), NOW)
  const [h, c, s] = jwt.split(".")
  const claims = JSON.parse(Buffer.from(c, "base64url"))
  assert.equal(claims.aud, "https://oauth2.googleapis.com/token")
  assert.equal(claims.scope, "https://www.googleapis.com/auth/analytics.readonly")
  assert.ok(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pair.publicKey, Buffer.from(s, "base64url"), Buffer.from(`${h}.${c}`)))
  assert.equal(parseServiceAccount(Buffer.from(ACCOUNT).toString("base64")).email, "ypm-admin@demo.iam.gserviceaccount.com")
  assert.throws(() => parseServiceAccount("nope"), /whole contents/)
})

test("reports stay inside Google's limits and compare like with like", () => {
  const batches = gaBatches(7)
  for (const b of batches) assert.ok(b.length <= 5)
  assert.deepEqual(batches[0][0].dateRanges, [
    { name: "current", startDate: "7daysAgo", endDate: "yesterday" },
    { name: "previous", startDate: "14daysAgo", endDate: "8daysAgo" },
  ])
  assert.deepEqual(gaRows({}), [])
  // Every report counts the live addresses only, never localhost or previews.
  for (const r of batches.flat()) {
    const hosts = r.dimensionFilter.filter.inListFilter.values
    assert.ok(hosts.length && hosts.every((h) => /(^|\.)yourpoolmate\.com\.au$/.test(h)))
  }
})

test("website numbers", async () => {
  const { fetchImpl, calls } = google()
  const web = await loadWeb({ serviceAccount: ACCOUNT, days: 7, fetchImpl, now: NOW })
  assert.equal(web.error, null)
  assert.equal(web.active_now, 3)
  assert.equal(web.site.current.users, 26)
  assert.equal(web.site.previous.users, 11)
  assert.equal(web.app.previous.users, 0)
  assert.deepEqual(web.australia, { current: 17, previous: 2 })
  assert.equal(web.daily.length, 7)
  assert.deepEqual(web.daily.at(-1), { day: "2026-12-28", users: 9, sessions: 12, previous_users: 3 })
  assert.equal(web.daily[0].users, 0)
  assert.deepEqual(web.sources.find((s) => s.name === "Facebook"), { name: "Facebook", kind: "found", sessions: 7, engaged: 5, previous: 3 })
  assert.equal(web.sources.find((s) => s.name.startsWith("Coming back")).kind, "own")
  assert.equal(web.events[0].count, 7)
  assert.deepEqual(web.campaigns, [{ campaign: "post-7", source: "Facebook", sessions: 4, engaged: 3 }])
  assert.equal(web.countries[0].name, "Australia")
  assert.ok(calls.every((c) => /^https:\/\/(oauth2|analyticsdata)\.googleapis\.com\//.test(c.url)))
})

test("the visitors line survives zero rows and covers both periods", () => {
  assert.deepEqual(gaBatches(7)[0][2].dateRanges, [{ name: "whole", startDate: "14daysAgo", endDate: "yesterday" }])
  const daily = report(["date", "dateRange"], ["activeUsers", "sessions"], [
    ["20261228", "current", 9, 12], ["20261221", "previous", 3, 4], ["20261228", "previous", 0, 0], ["20261221", "current", 0, 0],
  ])
  const web = shapeWeb([{ reports: [{}, {}, daily] }, { reports: [] }], 7, NOW)
  assert.deepEqual(web.daily.at(-1), { day: "2026-12-28", users: 9, sessions: 12, previous_users: 3 })
})

test("one failed extra doesn't lose the rest", async () => {
  const web = await loadWeb({ serviceAccount: ACCOUNT, days: 7, now: NOW, ...google({ live: () => reply({}, 500) }) })
  assert.equal(web.error, null)
  assert.equal(web.active_now, null)
})

test("Analytics set-up problems say what to do", async () => {
  const problem = async (o) => (await loadWeb({ serviceAccount: ACCOUNT, days: 7, now: NOW, ...google(o) })).error
  assert.deepEqual(await loadWeb({ serviceAccount: "", days: 7 }), { configured: false, error: null })
  assert.match(await problem({ report: () => reply({ error: { message: "User does not have sufficient permissions" } }, 403) }), /add ypm-admin@demo\S+ as a Viewer/)
  assert.match(await problem({ report: () => reply({ error: { message: "API has not been used in project 1", details: [{ reason: "SERVICE_DISABLED" }] } }, 403) }), /isn't turned on/)
  assert.match(await problem({ token: () => reply({ error: "invalid_grant" }, 400) }), /invalid_grant/)
})

test("sources in plain words", () => {
  assert.equal(sourceName("l.instagram.com").label, "Instagram")
  assert.equal(sourceName("checkout.stripe.com").kind, "own")
  assert.equal(sourceName("claude-x.yourpoolmate.pages.dev").label, "Our own testing")
  assert.equal(sourceName("poolforum.com.au").label, "poolforum.com.au")
  assert.equal(sourceName("(not set)").kind, "unknown")
})

// ── Buffer ───────────────────────────────────────────────────────

const metrics = (o) => Object.entries(o).map(([type, value]) => ({ type, value }))
const post = (id, channel, service, days, extra = {}) => ({
  id, text: `Post ${id}`, dueAt: at(days), sentAt: at(days), channelId: channel, channelService: service,
  assets: [], metadata: { type: "post" }, metrics: null, metricsUpdatedAt: null, ...extra,
})
const edges = (list) => ({ edges: list.map((node) => ({ node })) })
const FB = { id: "fb", name: "Your Pool Mate", service: "facebook", isDisconnected: false, isQueuePaused: false }
const IG = { id: "ig", name: "yourpoolmate_au", service: "instagram", isDisconnected: false, isQueuePaused: false }
const POSTS = {
  sent: edges([
    post("1", "fb", "facebook", 2, { text: "Hot week https://yourpoolmate.com.au/?utm_source=facebook&utm_campaign=post-7", metricsUpdatedAt: at(0.5), metrics: metrics({ reach: 120, views: 200, reactions: 6, likes: 5, comments: 2, shares: 1, clicks: 9 }) }),
    post("2", "ig", "instagram", 3, { metadata: { type: "reel" }, metrics: metrics({ reach: 0, views: 80, reactions: 4, saves: 2 }) }),
    post("3", "fb", "facebook", 10, { metrics: metrics({ reach: 50, reactions: 1 }) }),
  ]),
  waiting: edges([post("4", "fb", "facebook", -1), post("5", "ig", "instagram", -10)]),
  drafts: edges([post("6", "ig", "instagram", -20)]),
  failed: edges([post("7", "ig", "instagram", 1, { error: { message: "Instagram said no" } }), post("8", "fb", "facebook", 300)]),
}

function bufferApi({ posts = () => reply({ data: POSTS }), channels = { o0: [{ id: "x", name: "Another Business", service: "facebook" }], o1: [FB, IG, { id: "y", name: "Someone Else", service: "tiktok" }] } } = {}) {
  const calls = []
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body)
    calls.push({ url, body })
    if (body.query.includes("organizations")) return reply({ data: { account: { organizations: [{ id: "org-a", name: "A" }, { id: "org-b", name: "B" }] } } })
    if (body.query.includes("sent: posts")) return posts()
    return reply({ data: channels })
  }
  return { calls, fetchImpl }
}

test("social numbers cover only Your Pool Mate's channels", async () => {
  const { fetchImpl, calls } = bufferApi()
  const s = await loadSocial({ key: " k ", days: 7, fetchImpl, now: NOW })
  assert.equal(s.error, null)
  assert.equal(calls.length, 3)
  assert.ok(calls.every((c) => c.url === "https://api.buffer.com" && !/mutation/.test(c.body.query)))
  assert.equal(calls[2].body.variables.org, "org-b")
  assert.deepEqual(calls[2].body.variables.channels, ["fb", "ig"])
  assert.deepEqual(s.totals.current, { posts: 2, seen: 200, interactions: 15, comments: 2, clicks: 9, follows: 0 })
  assert.equal(s.totals.previous.seen, 50)
  assert.equal(s.channels[0].waiting, 1)
  assert.deepEqual(s.failed.map((p) => p.id), ["7"])
})

test("the posts query stays clear of the filters Buffer silently answers with nothing", () => {
  assert.doesNotMatch(POSTS_QUERY, /startDate/)
  assert.doesNotMatch(POSTS_QUERY, /needs_approval/)
  assert.match(POSTS_QUERY, /status: \[sent\], channelIds: \$channels, dueAt: \{ start: \$since \}/)
  assert.match(POSTS_QUERY, /status: \[scheduled, sending\]/)
})

test("part of an answer from Buffer still shows, a refusal explains itself", async () => {
  const half = await loadSocial({ key: "k", days: 7, now: NOW, ...bufferApi({ posts: () => reply({ data: POSTS, errors: [{ message: "metrics need insightsRead" }] }) }) })
  assert.equal(half.warning, "metrics need insightsRead")
  assert.equal(half.posts.length, 2)
  const load = async (o) => (await loadSocial({ key: "k", days: 7, now: NOW, ...bufferApi(o) })).error
  assert.match(await load({ posts: () => reply({}, 429, { "Retry-After": "7200" }) }), /about 2 hours/)
  assert.match(await load({ posts: () => reply({ errors: [{ message: "x", extensions: { code: "UNAUTHORIZED" } }] }) }), /BUFFER_API_KEY/)
  assert.match(await load({ channels: { o0: [], o1: [] } }), /none of its channels/)
  assert.deepEqual(await loadSocial({ key: "" , days: 7 }), { configured: false, error: null })
})

test("post details", () => {
  assert.equal(campaignIn("see https://yourpoolmate.com.au/?utm_source=facebook&utm_campaign=Post-7 now"), "post-7")
  assert.equal(campaignIn("Link in bio"), null)
  assert.equal(seenBy({ reach: 0, views: 0, impressions: 9 }), 9)
  assert.equal(shapePost(post("9", "fb", "facebook", 1)).has_numbers, false)
})

test("the path, the to-do list and the chat brief", async () => {
  const web = await loadWeb({ serviceAccount: ACCOUNT, days: 7, now: NOW, ...google() })
  const social = await loadSocial({ key: "k", days: 7, now: NOW, ...bufferApi() })
  matchVisits(social, web)
  assert.equal(social.posts.find((p) => p.id === "1").visits, 4)
  assert.equal(social.posts.find((p) => p.id === "2").visits, null)

  const user = (id, email, days, source) => ({ id, email, created_at: at(days), email_confirmed_at: at(days), user_metadata: source ? { signup_source: source } : {} })
  const signups = shapeSignups({
    users: [user("a", "a@x.com", 2, { source: "facebook", campaign: "post-7" }), user("b", "b@x.com", 9), user("me", "owner+1@x.com", 1), user("late", "l@x.com", 0.1)],
    tests: [{ user_id: "a" }, { user_id: "me" }],
    profiles: [{ id: "b", is_premium: true, stripe_customer_id: "cus_1" }, { id: "a", is_premium: true }],
    ownerEmail: "owner@x.com",
    period: periodFor(7, NOW),
  })
  assert.deepEqual(signups.current, { joined: 1, tested: 1, paid: 0 })
  assert.deepEqual(signups.previous, { joined: 1, tested: 0, paid: 1 })
  assert.deepEqual(signups.sources, [{ name: "Facebook", count: 1 }])

  assert.deepEqual(shapePath({ web, social, signups }).map((s) => s.value), [200, 26, 7, 1, 1, 0])
  assert.equal(shapePath({ web: { configured: false }, social: { configured: false }, signups })[0].value, null)

  const todo = shapeAttention({ web, social, now: NOW })
  assert.equal(todo[0].title, "An Instagram post didn't go out")
  assert.ok(todo.some((t) => t.title === "Facebook runs out of posts soon"))
  assert.ok(!todo.some((t) => t.title === "Instagram runs out of posts soon"))
  assert.deepEqual(shapeAttention({ web: { configured: false }, social: { configured: false }, now: NOW }), [])
  assert.match(marketingBrief({ days: 7, web, social }), /26 visitors .* 17 of them in Australia/)
  assert.equal(marketingBrief({ days: 7, web: { configured: false }, social: { configured: false } }), "")
})

// ── Meta ads ─────────────────────────────────────────────────────

const AD_NOW = new Date("2027-01-06T01:00:00Z") // noon in Melbourne
const paidAd = (id, name, tag, extra = {}) => ({
  id, name, effective_status: "ACTIVE", preview_shareable_link: `https://fb.me/${id}`,
  campaign: { id: "c1", name: "Paid test", daily_budget: "500", start_time: "2027-01-04T00:00:00+1100", stop_time: "2027-01-18T00:00:00+1100" },
  adset: { id: "s1", name: "Victoria 35+" },
  creative: { id: `cr${id}`, title: "Know what your pool needs", body: "Free for 30 days", thumbnail_url: "https://x/y.jpg", url_tags: `utm_source={{site_source_name}}&utm_medium=paid&utm_campaign=${tag}` },
  ...extra,
})
const AD_ROWS = [{ ad_id: "1", spend: "7.35", impressions: "900", reach: "700", inline_link_clicks: "8", actions: [{ action_type: "link_click", value: "9" }, { action_type: "post_engagement", value: "30" }] }]
const AD_TOTALS = [
  { date_start: "2026-12-30", date_stop: "2027-01-05", spend: "10.00", impressions: "1500", reach: "1100", actions: [{ action_type: "link_click", value: "12" }] },
  { date_start: "2027-01-06", date_stop: "2027-01-06", spend: "1.2", impressions: "80", reach: "75" },
]

function metaApi({ ads = [paidAd("1", "A video", "paid-jan27-sorted"), paidAd("2", "B strip", "paid-jan27-strip")], status = 1, problem } = {}) {
  const calls = []
  const fetchImpl = async (url, init) => {
    const u = new URL(url)
    calls.push({ u, init })
    if (problem) return reply({ error: problem }, 400)
    if (u.pathname.endsWith("/ads")) return reply({ data: ads })
    if (u.pathname.endsWith("/insights")) return reply({ data: u.searchParams.get("level") === "ad" ? AD_ROWS : AD_TOTALS })
    return reply({ name: "Your Pool Mate", currency: "AUD", account_status: status })
  }
  return { calls, fetchImpl }
}

test("ad numbers: money in cents, quiet stretches are zero, the key stays out of addresses", async () => {
  const { fetchImpl, calls } = metaApi()
  const a = await loadAds({ token: " secret ", days: 7, fetchImpl, now: AD_NOW })
  assert.equal(a.error, null)
  assert.deepEqual(a.totals.current, { spend: 1000, shown: 1500, reach: 1100, clicks: 12 })
  assert.deepEqual(a.totals.previous, { spend: 0, shown: 0, reach: 0, clicks: 0 })
  assert.equal(a.totals.today.spend, 120)
  assert.deepEqual(a.ads.map((x) => [x.name, x.state, x.spend, x.clicks, x.tag]), [
    ["A video", "running", 735, 9, "paid-jan27-sorted"], ["B strip", "running", 0, 0, "paid-jan27-strip"],
  ])
  assert.deepEqual(a.campaigns, [{
    id: "c1", name: "Paid test", state: "running", daily_budget: 500, lifetime_budget: null,
    starts: "2027-01-04T00:00:00+11:00", ends: "2027-01-18T00:00:00+11:00",
  }])
  for (const c of calls) {
    assert.match(c.u.href, /^https:\/\/graph\.facebook\.com\/v\d+\.0\/act_1192962536547008(\/|\?)/)
    assert.doesNotMatch(c.u.href, /secret/)
    assert.equal(c.init.headers.Authorization, "Bearer secret")
    assert.equal(c.init.method, undefined) // read only
  }
  assert.equal(adNumbers({ inline_link_clicks: "4" }).clicks, 4)
})

test("ads cover the same Melbourne days as the website numbers", () => {
  assert.deepEqual(adRanges(7, AD_NOW), {
    current: { since: "2026-12-30", until: "2027-01-05" },
    previous: { since: "2026-12-23", until: "2026-12-29" },
    today: { since: "2027-01-06", until: "2027-01-06" },
  })
})

test("switched on is not the same as running", () => {
  const s = (status, now) => adState(status, "2027-01-04T00:00:00+11:00", "2027-01-18T00:00:00+11:00", new Date(now))
  assert.equal(s("ACTIVE", "2027-01-01T00:00:00Z"), "scheduled")
  assert.equal(s("ACTIVE", "2027-01-05T00:00:00Z"), "running")
  assert.equal(s("ACTIVE", "2027-01-18T00:00:00Z"), "finished")
  assert.equal(s("CAMPAIGN_PAUSED", "2027-01-05T00:00:00Z"), "paused")
  assert.equal(s("DISAPPROVED", "2027-01-05T00:00:00Z"), "rejected")
  assert.equal(s("PENDING_REVIEW", "2027-01-05T00:00:00Z"), "review")
})

test("ads are matched to visits and sign-ups by tag, whatever the source", async () => {
  const loaded = await loadAds({ token: "k", days: 7, now: AD_NOW, ...metaApi() })
  const web = { campaigns: [
    { campaign: "paid-jan27-sorted", source: "Facebook", sessions: 5 }, { campaign: "paid-jan27-sorted", source: "Instagram", sessions: 2 },
    { campaign: "post-7", source: "Facebook", sessions: 9 },
  ] }
  const signups = { current: {}, previous: {}, campaigns: [{ name: "paid-jan27-sorted", count: 1 }, { name: "post-7", count: 4 }] }
  const ads = matchAds(loaded, web, signups)
  assert.deepEqual(ads.ads.map((a) => [a.visits, a.joined]), [[7, 1], [0, 0]])
  assert.equal(ads.joined, 1)
  assert.equal(matchAds(loaded, { configured: false }, signups).ads[0].visits, null)
  assert.deepEqual(matchAds({ configured: false, error: null }, web, signups), { configured: false, error: null })

  const social = { totals: { current: { seen: 200 }, previous: { seen: 50 } } }
  const path = shapePath({ web, social, ads, signups })
  assert.deepEqual([path[0].label, path[0].value, path[0].previous], ["Saw a post or ad", 1300, 50])
  assert.match(marketingBrief({ days: 7, ads }), /\$10\.00 AUD spent, shown 1500 times, 12 link clicks/)
})

test("ad problems reach the to-do list and say what to do", async () => {
  const rejected = paidAd("3", "C home", "x", { effective_status: "DISAPPROVED", ad_review_feedback: { global: { "Personal health": "..." } } })
  const ads = await loadAds({ token: "k", days: 7, now: AD_NOW, ...metaApi({ ads: [paidAd("1", "A", "y"), rejected], status: 3 }) })
  assert.equal(ads.ads[0].name, "C home")
  assert.equal(ads.campaigns[0].state, "running")
  const todo = shapeAttention({ ads, now: AD_NOW })
  assert.deepEqual(todo.map((t) => [t.title, t.section]), [["Your Meta ad account needs attention", "ads"], ['Meta rejected the ad "C home"', "ads"]])
  assert.equal(todo[1].detail, "Personal health")

  const load = async (problem) => (await loadAds({ token: "k", days: 7, now: AD_NOW, ...metaApi({ problem }) })).error
  assert.match(await load({ code: 190, message: "expired" }), /META_ADS_TOKEN/)
  assert.match(await load({ code: 200, message: "no" }), /View performance/)
  assert.match(await load({ code: 17, message: "limit" }), /slow down/)
  assert.match(await load({ code: 100, message: "Tried accessing nonexisting field" }), /nonexisting field/)
  assert.deepEqual(await loadAds({ token: "", days: 7 }), { configured: false, error: null })
})
