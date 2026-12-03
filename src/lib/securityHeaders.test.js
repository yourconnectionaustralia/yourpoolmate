import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')

test('the app CSP is enforced, not report-only', () => {
  assert.match(headers, /^\s*Content-Security-Policy: /m)
  assert.doesNotMatch(headers, /Content-Security-Policy-Report-Only/)
})

test('the CSP allows what the app needs and blocks framing', () => {
  const csp = headers.match(/Content-Security-Policy: (.*)/)[1]
  for (const need of [
    "default-src 'self'", 'https://challenges.cloudflare.com', 'https://www.googletagmanager.com',
    'https://fonts.googleapis.com', 'https://fonts.gstatic.com', "frame-ancestors 'none'", "object-src 'none'",
  ]) assert.ok(csp.includes(need), `CSP is missing ${need}`)
  // The app talks to its own Supabase project only.
  const supa = [...csp.matchAll(/https:\/\/([a-z0-9]+)\.supabase\.co/g)].map((m) => m[1])
  assert.ok(supa.length >= 2)
  assert.equal(new Set(supa).size, 1)
})
