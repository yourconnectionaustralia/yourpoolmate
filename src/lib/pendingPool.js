// File: src/lib/pendingPool.js
//
// Pool-first sign-up (Dec 2026). New owners describe their pool BEFORE they
// make an account. There is no user id yet, so the answers wait in this
// browser's localStorage. Once the account exists and has no pool profile,
// App saves them as the pool profile and clears them, so the old in-app
// setup sheet (GuestOnboarding) is skipped.
//
// Only pool basics live here (size, type, shape, surface, chlorination,
// cover). Equipment is added later inside the app. Nothing personal.

import { POOL_SHAPES, POOL_SURFACES, POOL_TYPES, SANITISER_TYPES } from '../app/data/poolOptions.js'

export const PENDING_POOL_KEY = 'ypm.pendingPool'

// Answers older than this are dropped, so a half-finished sign-up on a
// shared computer doesn't land on someone else's account weeks later.
export const PENDING_POOL_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

export const EMPTY_POOL_ANSWERS = {
  type: '',
  shape: '',
  surface: '',
  volumeL: '',
  sanitiser: '',
  hasCover: null, // null = not answered
}

const pick = (list, v) => (list.includes(v) ? v : '')

/** Keeps only known values, so nothing odd from storage reaches the database. */
export function cleanPoolAnswers(a = {}) {
  const vol = Math.round(parseFloat(a.volumeL))
  return {
    type: pick(POOL_TYPES, a.type),
    shape: pick(POOL_SHAPES, a.shape),
    surface: pick(POOL_SURFACES, a.surface),
    volumeL: Number.isFinite(vol) && vol >= 500 && vol <= 2000000 ? vol : '',
    sanitiser: pick(SANITISER_TYPES, a.sanitiser),
    hasCover: typeof a.hasCover === 'boolean' ? a.hasCover : null,
  }
}

/** True once the owner has told us something worth saving. */
export function hasPoolAnswers(a) {
  if (!a) return false
  const c = cleanPoolAnswers(a)
  return Boolean(c.type || c.shape || c.surface || c.volumeL || c.sanitiser || c.hasCover !== null)
}

/**
 * Shape db.savePoolProfile expects. Unanswered fields stay empty so the
 * database keeps them null and the app falls back to its usual defaults.
 */
export function poolProfileFromAnswers(a) {
  const c = cleanPoolAnswers(a)
  return {
    name: 'My pool',
    type: c.type,
    shape: c.shape,
    surface: c.surface,
    volumeL: c.volumeL || 0,
    sanitiser: c.sanitiser,
    hasCover: c.hasCover === true,
  }
}

/**
 * The homepage dose check links here with the pool the visitor just set up:
 * /?litres=50000&pool=salt. Their litres and sanitiser are already filled in
 * when the sign-up questions open. Null when the link carries neither.
 */
export function poolAnswersFromLink(search = '') {
  const q = new URLSearchParams(search)
  const sanitiser = { salt: 'Saltwater chlorinator', chlorine: 'Chlorine (granular/liquid)' }[q.get('pool')] || ''
  const answers = cleanPoolAnswers({ volumeL: q.get('litres'), sanitiser })
  return answers.volumeL || answers.sanitiser ? answers : null
}

export function savePendingPool(answers, storage = globalThis.localStorage, now = Date.now()) {
  try {
    storage?.setItem(PENDING_POOL_KEY, JSON.stringify({ savedAt: now, answers: cleanPoolAnswers(answers) }))
  } catch { /* private mode: the in-app setup sheet still covers it */ }
}

export function loadPendingPool(storage = globalThis.localStorage, now = Date.now()) {
  try {
    const raw = storage?.getItem(PENDING_POOL_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed.savedAt !== 'number' || now - parsed.savedAt > PENDING_POOL_MAX_AGE_MS) {
      storage.removeItem(PENDING_POOL_KEY)
      return null
    }
    const answers = cleanPoolAnswers(parsed.answers)
    return hasPoolAnswers(answers) ? answers : null
  } catch {
    return null
  }
}

/**
 * Email sign-ups also store the answers on the account itself (Supabase
 * user_metadata.signup_pool, see signUpWithEmail). That copy follows the
 * owner when the confirm-email link opens in a different browser than the
 * one they signed up in: the home-screen app vs Safari, or the Gmail app's
 * own browser. Only read for a new account, so it can't come back later.
 */
export function poolAnswersFromUser(user, now = Date.now()) {
  const raw = user?.user_metadata?.signup_pool
  if (!raw || typeof raw !== 'object') return null
  const created = Date.parse(user.created_at || '')
  if (!Number.isFinite(created) || now - created > PENDING_POOL_MAX_AGE_MS) return null
  const answers = cleanPoolAnswers(raw)
  return hasPoolAnswers(answers) ? answers : null
}

/** This browser's answers first (they may be newer), then the account's copy. */
export function findPendingPool(user, storage = globalThis.localStorage, now = Date.now()) {
  return loadPendingPool(storage, now) || poolAnswersFromUser(user, now)
}

export function clearPendingPool(storage = globalThis.localStorage) {
  try { storage?.removeItem(PENDING_POOL_KEY) } catch { /* ignore */ }
}
