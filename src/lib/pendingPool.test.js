import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PENDING_POOL_KEY, PENDING_POOL_MAX_AGE_MS, cleanPoolAnswers, hasPoolAnswers,
  poolProfileFromAnswers, savePendingPool, loadPendingPool, clearPendingPool,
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
