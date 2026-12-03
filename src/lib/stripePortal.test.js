import assert from 'node:assert/strict'
import test from 'node:test'
import { createPortalSession, isStripePortalUrl } from './stripeCheckout.js'

const PORTAL = 'https://billing.stripe.com/p/session/test_abc'
const client = (reply) => {
  const calls = []
  return { calls, functions: { invoke: async (name, options) => { calls.push({ name, options }); return reply } } }
}

test('isStripePortalUrl accepts only https billing.stripe.com', () => {
  assert.equal(isStripePortalUrl(PORTAL), true)
  assert.equal(isStripePortalUrl('http://billing.stripe.com/p/x'), false)
  assert.equal(isStripePortalUrl('https://billing.stripe.com.evil.test/p/x'), false)
  assert.equal(isStripePortalUrl('https://checkout.stripe.com/c/pay/x'), false)
  assert.equal(isStripePortalUrl(null), false)
})

test('manage_subscription sends only the action and return URL', async () => {
  const c = client({ data: { url: PORTAL }, error: null })
  assert.equal(await createPortalSession(c, { returnUrl: 'https://app.yourpoolmate.com.au' }), PORTAL)
  assert.equal(c.calls[0].name, 'stripe-checkout')
  assert.deepEqual(c.calls[0].options.body, { action: 'manage_subscription', returnUrl: 'https://app.yourpoolmate.com.au' })
})

test('no yearly plan gives a plain message; a strange URL is refused', async () => {
  await assert.rejects(createPortalSession(client({ data: { error: 'x', code: 'NO_SUBSCRIPTION' }, error: null })),
    (e) => e.code === 'NO_SUBSCRIPTION' && /yearly plan/.test(e.message))
  await assert.rejects(createPortalSession(client({ data: { url: 'https://evil.example' }, error: null })),
    (e) => e.code === 'PORTAL_FAILED')
})
