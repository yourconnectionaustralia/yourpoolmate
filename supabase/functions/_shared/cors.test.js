import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { allowedOrigin, parseOrigins, withCors } from './cors.js'

const req = (method, origin) =>
  new Request('https://x.supabase.co/functions/v1/f', { method, headers: origin ? { origin } : {} })

test('our sites are allowed, others are not', () => {
  assert.equal(allowedOrigin('https://app.yourpoolmate.com.au'), 'https://app.yourpoolmate.com.au')
  assert.equal(allowedOrigin('https://yourpoolmate.com.au'), 'https://yourpoolmate.com.au')
  assert.equal(allowedOrigin('https://evil.example'), null)
  assert.equal(allowedOrigin('https://app.yourpoolmate.com.au.evil.example'), null)
  assert.equal(allowedOrigin('null'), null)
  assert.equal(allowedOrigin(''), null)
  assert.equal(allowedOrigin(null), null)
})

test('ALLOWED_ORIGINS adds exact origins only', () => {
  assert.deepEqual(parseOrigins(' http://localhost:5173/ , junk, https://a.pages.dev/path ,https://b.pages.dev'),
    ['http://localhost:5173', 'https://b.pages.dev'])
  assert.equal(allowedOrigin('http://localhost:5173', 'http://localhost:5173'), 'http://localhost:5173')
  assert.equal(allowedOrigin('http://localhost:5174', 'http://localhost:5173'), null)
})

test('preflight from our app gets the header, from elsewhere does not', async () => {
  const h = withCors(async () => new Response('should not run'))
  const ok = await h(req('OPTIONS', 'https://app.yourpoolmate.com.au'))
  assert.equal(ok.status, 204)
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://app.yourpoolmate.com.au')
  const bad = await h(req('OPTIONS', 'https://evil.example'))
  assert.equal(bad.headers.get('access-control-allow-origin'), null)
})

test('a handler that still says * is overridden', async () => {
  const h = withCors(async () => new Response('{}', { status: 201, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' } }))
  const evil = await h(req('POST', 'https://evil.example'))
  assert.equal(evil.status, 201)
  assert.equal(evil.headers.get('access-control-allow-origin'), null)
  assert.equal(evil.headers.get('content-type'), 'application/json')
  const app = await h(req('POST', 'https://app.yourpoolmate.com.au'))
  assert.equal(app.headers.get('access-control-allow-origin'), 'https://app.yourpoolmate.com.au')
  const server = await h(req('POST'))
  assert.equal(server.status, 201)
})

test('no edge function sends Access-Control-Allow-Origin: * any more', () => {
  const dir = new URL('../', import.meta.url)
  for (const name of readdirSync(dir)) {
    const f = new URL(`${name}/index.ts`, dir)
    if (!existsSync(f)) continue
    const src = readFileSync(f, 'utf8')
    assert.doesNotMatch(src, /Access-Control-Allow-Origin["']?\s*:\s*["']\*/, `${name} still allows *`)
    if (/CORS_HEADERS|corsHeaders/.test(src)) assert.match(src, /withCors\(/, `${name} must wrap serve() in withCors`)
  }
})
