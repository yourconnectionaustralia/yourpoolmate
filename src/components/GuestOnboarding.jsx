// File: src/components/GuestOnboarding.jsx
//
// The pool questions for someone who is signed in with no pool saved: the
// confirm email opened on another device, or the first save failed. Same
// questions as sign-up (PoolFirstSetup.jsx), full screen.
//
// Never a trap: "Later" is always there, and a failed save says so and can be
// tried again. App shows it again on the next launch until a pool is saved.

import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { loadPoolProfile, savePoolProfile } from '../lib/db.js'
import { EMPTY_POOL_ANSWERS, poolProfileFromAnswers } from '../lib/pendingPool.js'
import PoolFirstSetup, { POOL_SETUP_STEPS } from './PoolFirstSetup.jsx'
import styles from './AuthScreen.module.css'

export function GuestOnboarding({ onComplete, onDismiss }) {
  const { user, setHasPoolProfile } = useAuth()
  const [answers, setAnswers] = useState(EMPTY_POOL_ANSWERS)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')

  const dismiss = useCallback(() => { if (!saving) onDismiss?.() }, [saving, onDismiss])

  useEffect(() => {
    const onKeyDown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); dismiss() } }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dismiss])

  // Lock the page behind, so iOS doesn't scroll it instead.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  async function save(next) {
    setSaving(true)
    setProblem('')
    try {
      // This screen also shows when looking the pool up failed (AuthContext),
      // so never write over a pool that is already there.
      if (!await loadPoolProfile(user.id)) await savePoolProfile(user.id, poolProfileFromAnswers(next))
      setHasPoolProfile(true)
      onComplete?.()
    } catch (err) {
      console.error('Onboarding save error:', err)
      setProblem("Couldn't save your pool. Check your connection, then try that again.")
      setSaving(false)
    }
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Set up your pool" data-scroll>
      <div className={styles.overlayInner}>
        <PoolFirstSetup
          answers={answers}
          setAnswers={setAnswers}
          onDone={save}
          total={POOL_SETUP_STEPS}
          busy={saving}
          problem={problem}
          action={<button type="button" className={styles.backBtn} onClick={dismiss} disabled={saving}>Later</button>}
        />
      </div>
    </div>
  )
}

export default GuestOnboarding
