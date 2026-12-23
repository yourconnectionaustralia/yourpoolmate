// File: src/lib/signupSource.js
//
// Where a new member came from: the first site, campaign and page that led
// them here. The website works it out, passes it to the app on "Start free"
// links, and the app saves it on the account at sign-up
// (user_metadata.signup_source). The owner's emails read it back.
//
// Only fixed source names, a short campaign code and a page path on our own
// site are ever kept. No web address of another site, no search words, no ids.
//
// ONE FILE, THREE COPIES. After changing it, copy it to
//   marketing/tools/lib/signupSource.js          (the website)
//   supabase/functions/_shared/signup-source.js  (the owner's emails)
// A test fails if they differ. No imports and no browser globals at the top
// level, so all three can run it.

export const SOURCE_KEY = 'ypm.source'
export const SOURCE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

export const SOURCE_LABELS = {
  google: 'Google',
  bing: 'Bing',
  duckduckgo: 'DuckDuckGo',
  yahoo: 'Yahoo',
  facebook: 'Facebook',
  instagram: 'Instagram',
  threads: 'Threads',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  pinterest: 'Pinterest',
  linkedin: 'LinkedIn',
  reddit: 'Reddit',
  whirlpool: 'Whirlpool',
  productreview: 'ProductReview',
  producthunt: 'Product Hunt',
  chatgpt: 'ChatGPT',
  perplexity: 'Perplexity',
  copilot: 'Copilot',
  claude: 'Claude',
  gemini: 'Gemini',
  email: 'Email',
  sms: 'Text message',
  website: 'Our website',
  direct: 'Direct (typed in, or a link with no trace)',
  other: 'Another website',
}

// Matched against the end of the referring host, most specific first.
const HOSTS = [
  ['gemini.google.com', 'gemini'],
  ['copilot.microsoft.com', 'copilot'],
  ['chatgpt.com', 'chatgpt'],
  ['chat.openai.com', 'chatgpt'],
  ['perplexity.ai', 'perplexity'],
  ['claude.ai', 'claude'],
  ['bing.com', 'bing'],
  ['duckduckgo.com', 'duckduckgo'],
  ['search.yahoo.com', 'yahoo'],
  ['facebook.com', 'facebook'],
  ['fb.com', 'facebook'],
  ['fb.me', 'facebook'],
  ['instagram.com', 'instagram'],
  ['threads.net', 'threads'],
  ['threads.com', 'threads'],
  ['youtube.com', 'youtube'],
  ['youtu.be', 'youtube'],
  ['tiktok.com', 'tiktok'],
  ['linkedin.com', 'linkedin'],
  ['lnkd.in', 'linkedin'],
  ['reddit.com', 'reddit'],
  ['whirlpool.net.au', 'whirlpool'],
  ['productreview.com.au', 'productreview'],
  ['producthunt.com', 'producthunt'],
  // Android apps give their package name instead of a web host.
  ['com.google.android.googlequicksearchbox', 'google'],
  ['com.facebook.katana', 'facebook'],
  ['com.instagram.android', 'instagram'],
  ['com.reddit.frontpage', 'reddit'],
]

// Stops on the way through signing in, confirming an email or paying. They say
// nothing about how someone found us, so they never count as a source.
const PASS_THROUGH = [
  'accounts.google.com', 'supabase.co', 'stripe.com',
  'mail.google.com', 'com.google.android.gm', 'outlook.live.com', 'outlook.office.com',
  'mail.yahoo.com', 'yourpoolmate.com.au',
]

const UTM_NAMES = {
  fb: 'facebook', ig: 'instagram', yt: 'youtube', 'chatgpt.com': 'chatgpt', openai: 'chatgpt',
  'perplexity.ai': 'perplexity', newsletter: 'email', resend: 'email', text: 'sms',
}

const known = (name) => Object.hasOwn(SOURCE_LABELS, name)
const endsWithHost = (host, end) => host === end || host.endsWith(`.${end}`)

function hostOf(referrer) {
  const m = /^(?:https?|android-app):\/\/([^/?#:]+)/i.exec(String(referrer || ''))
  return m ? m[1].toLowerCase() : ''
}

const cleanCampaign = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)

function cleanPage(v) {
  const page = String(v ?? '').toLowerCase().replace(/index\.html$/, '')
  return /^\/[a-z0-9/_.-]{0,80}$/.test(page) && !page.startsWith('//') ? page : ''
}

/** Keeps only known names, so nothing odd from a link or an account gets through. */
export function cleanSource(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.source !== 'string' || !known(raw.source)) return null
  const out = { source: raw.source }
  const campaign = cleanCampaign(raw.campaign)
  const page = cleanPage(raw.page)
  if (campaign) out.campaign = campaign
  if (page) out.page = page
  return out
}

function sourceFromReferrer(referrer) {
  if (!referrer) return 'direct'
  const host = hostOf(referrer)
  if (!host || PASS_THROUGH.some((h) => endsWithHost(host, h))) return null
  for (const [end, name] of HOSTS) if (endsWithHost(host, end)) return name
  if (/^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host)) return 'google'
  if (/(^|\.)pinterest\.[a-z.]+$/.test(host)) return 'pinterest'
  return 'other'
}

/** This visit's source, from tagged links (utm_source) first, then the referrer. */
export function sourceFromVisit({ search = '', referrer = '', page = '' } = {}) {
  const q = new URLSearchParams(search)
  const tag = String(q.get('utm_source') || '').trim().toLowerCase()
  const campaign = q.get('utm_campaign')
  if (tag) {
    const name = UTM_NAMES[tag] || tag
    return cleanSource({ source: known(name) ? name : 'other', campaign: campaign || (known(name) ? '' : tag), page })
  }
  const source = sourceFromReferrer(referrer)
  return source ? cleanSource({ source, campaign, page }) : null
}

/** The website adds these to its app links; the app reads them back. */
export function addSourceToLink(href, source) {
  const clean = cleanSource(source)
  if (!clean) return href
  const url = new URL(href)
  url.searchParams.set('from', clean.source)
  if (clean.campaign) url.searchParams.set('campaign', clean.campaign)
  if (clean.page) url.searchParams.set('page', clean.page)
  return url.toString()
}

export function sourceFromLink(search = '') {
  const q = new URLSearchParams(search)
  return cleanSource({ source: q.get('from') || '', campaign: q.get('campaign'), page: q.get('page') })
}

export function loadSource(storage, now = Date.now()) {
  try {
    const saved = JSON.parse(storage?.getItem(SOURCE_KEY) || 'null')
    if (!saved || typeof saved.savedAt !== 'number' || now - saved.savedAt > SOURCE_MAX_AGE_MS) return null
    return cleanSource(saved)
  } catch {
    return null
  }
}

// "direct" and "website" only mean we don't know, so a real answer replaces them.
const vague = (s) => !s || s.source === 'direct' || s.source === 'website'

/** First real source wins: a later visit never takes the credit from it. */
export function rememberSource(source, storage, now = Date.now()) {
  const saved = loadSource(storage, now)
  const fresh = cleanSource(source)
  if (!fresh || (saved && !(vague(saved) && !vague(fresh)))) return saved
  try { storage?.setItem(SOURCE_KEY, JSON.stringify({ ...fresh, savedAt: now })) } catch { /* private mode */ }
  return fresh
}

/** Run once as the app opens. Falls back to "our website" when a link lost its tag. */
export function captureAppSource({ search = '', referrer = '', storage, now = Date.now() } = {}) {
  const host = hostOf(referrer)
  const fromSite = host === 'yourpoolmate.com.au' || host === 'www.yourpoolmate.com.au'
  const source = sourceFromLink(search)
    || (fromSite ? { source: 'website' } : sourceFromVisit({ search, referrer }))
  return rememberSource(source, storage, now)
}

const STAMP_WINDOW_MS = 60 * 60 * 1000

/**
 * Google sign-ups can't carry the source with them, so the app adds it on the
 * first sign-in. Only for an account made in the last hour that has none, so an
 * existing member is never relabelled.
 */
export function needsSourceStamp(user, now = Date.now()) {
  if (!user || user.is_anonymous === true || cleanSource(user.user_metadata?.signup_source)) return false
  const created = Date.parse(user.created_at || '')
  return Number.isFinite(created) && now - created < STAMP_WINDOW_MS
}

/** Plain words for the owner's emails: "Facebook, campaign new-year, first page /guides/". */
export function describeSource(raw) {
  const s = cleanSource(raw)
  if (!s) return 'Not known'
  return [
    SOURCE_LABELS[s.source],
    s.campaign ? `campaign ${s.campaign}` : '',
    s.page ? `first page ${s.page}` : '',
  ].filter(Boolean).join(', ')
}
