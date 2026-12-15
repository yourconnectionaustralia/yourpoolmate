import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PENDING_POOL_KEY, PENDING_POOL_MAX_AGE_MS, cleanPoolAnswers, hasPoolAnswers,
  poolProfileFromAnswers, savePendingPool, loadPendingPool, clearPendingPool,
  findPendingPool, poolAnswersFromUser,
} from './pendingPool.js'

function memStore() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

const answers = { type: 'In-ground', shape: 'Rectangular', surface: 'Fibreglass', volumeL: '45000', sanitiser: 'Saltwater chlorinator', hasCover: true }

test('unknown values are dropped, known ones kept', () => {
  const c = cleanPoolAnswers({ ...answers, type: 'Moat', volumeL: 'abc', hasCover: 'yes' })
  assert.equal(c.type, '')
  assert.equal(c.volumeL, '')
  assert.equal(c.hasCover, null)
  assert.equal(c.sanitiser, 'Saltwater chlorinator')
})

test('volume must be a believable pool size', () => {
  assert.equal(cleanPoolAnswers({ volumeL: '45000.4' }).volumeL, 45000)
  assert.equal(cleanPoolAnswers({ volumeL: '10' }).volumeL, '')
  assert.equal(cleanPoolAnswers({ volumeL: '99999999' }).volumeL, '')
})

test('an empty form has nothing to save', () => {
  assert.equal(hasPoolAnswers({}), false)
  assert.equal(hasPoolAnswers({ hasCover: false }), true)
})

test('round trip through storage', () => {
  const s = memStore()
  savePendingPool(answers, s, 1000)
  assert.deepEqual(loadPendingPool(s, 2000), cleanPoolAnswers(answers))
  clearPendingPool(s)
  assert.equal(loadPendingPool(s, 2000), null)
})

test('old answers expire and are removed', () => {
  const s = memStore()
  savePendingPool(answers, s, 0)
  assert.equal(loadPendingPool(s, PENDING_POOL_MAX_AGE_MS + 1), null)
  assert.equal(s.getItem(PENDING_POOL_KEY), null)
})

test('corrupt storage reads as nothing', () => {
  const s = memStore()
  s.setItem(PENDING_POOL_KEY, '{not json')
  assert.equal(loadPendingPool(s), null)
})

test('profile shape matches what savePoolProfile reads', () => {
  const p = poolProfileFromAnswers(answers)
  assert.equal(p.volumeL, 45000)
  assert.equal(p.sanitiser, 'Saltwater chlorinator')
  assert.equal(p.hasCover, true)
  assert.equal(poolProfileFromAnswers({}).volumeL, 0)
})

test('the account copy is used when this browser has none', () => {
  const s = memStore()
  const user = { created_at: new Date(1000).toISOString(), user_metadata: { signup_pool: answers } }
  assert.deepEqual(findPendingPool(user, s, 2000), cleanPoolAnswers(answers))
})

test('this browser wins over the account copy', () => {
  const s = memStore()
  savePendingPool({ ...answers, volumeL: 30000 }, s, 1000)
  const user = { created_at: new Date(1000).toISOString(), user_metadata: { signup_pool: answers } }
  assert.equal(findPendingPool(user, s, 2000).volumeL, 30000)
})

test('the account copy is ignored on an old account', () => {
  const user = { created_at: new Date(0).toISOString(), user_metadata: { signup_pool: answers } }
  assert.equal(poolAnswersFromUser(user, PENDING_POOL_MAX_AGE_MS + 1), null)
  assert.equal(poolAnswersFromUser({ created_at: new Date().toISOString(), user_metadata: {} }), null)
})

test('Figure-8 and Other are no longer shape choices', () => {
  assert.equal(cleanPoolAnswers({ shape: 'Figure-8' }).shape, '')
  assert.equal(cleanPoolAnswers({ shape: 'Other' }).shape, '')
  assert.equal(cleanPoolAnswers({ shape: 'L-shaped' }).shape, 'L-shaped')
})

test('a homepage dose check link fills in litres and sanitiser, and nothing odd gets through', async () => {
  const { poolAnswersFromLink } = await import('./pendingPool.js')
  const a = poolAnswersFromLink('?litres=50000&pool=salt')
  assert.deepEqual([a.volumeL, a.sanitiser, a.type], [50000, 'Saltwater chlorinator', ''])
  for (const bad of ['', '?test=1', '?litres=abc', '?litres=-4&pool=<b>', '?litres=99999999']) assert.equal(poolAnswersFromLink(bad), null, bad)
})
