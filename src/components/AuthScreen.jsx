// File: src/components/AuthScreen.jsx
import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import styles from './AuthScreen.module.css'
import { PoolIcon } from './PoolIcon.jsx'
import { Icon } from '../app/icons.jsx'
import { BigButton } from '../app/BigButton.jsx'
import { trackEvent } from '../lib/analytics.js'
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_RULES_ERROR,
  PASSWORD_RULES_HINT,
  isPasswordRuleError,
  passwordProblem,
} from '../lib/passwordRules.js'
import PoolFirstSetup, { POOL_SETUP_STEPS, StepCount, SIGNUP_TOTAL_STEPS } from './PoolFirstSetup.jsx'
import { EMPTY_POOL_ANSWERS, hasPoolAnswers, loadPendingPool, poolAnswersFromLink, savePendingPool } from '../lib/pendingPool.js'

// Seconds Supabase enforces between confirmation-email resends for the
// same address. Calling sooner returns an error, so the button is gated.
const RESEND_COOLDOWN_SECONDS = 60

/**
 * Turns raw Supabase auth errors into something a pool owner can act on.
 * The raw messages ("AuthApiError: For security purposes, you can only
 * request this after 47 seconds") are not usable by our audience.
 * The original is always logged so it stays debuggable.
 */
function friendlyAuthError(error) {
  const raw = error?.message || ''
  console.error('[auth]', error)

  if (error?.code === 'captcha_failed' || /captcha/i.test(raw)) {
    return "We couldn't confirm you're a real person. Refresh the page and try again."
  }
  if (/rate limit|too many|for security purposes|after \d+ seconds/i.test(raw)) {
    return 'Too many attempts just now — wait a minute and try again.'
  }
  if (/error sending|smtp|confirmation email|recovery email/i.test(raw)) {
    return "We couldn't send that email just now. Please try again in a moment."
  }
  if (isPasswordRuleError(error)) {
    return PASSWORD_RULES_ERROR
  }
  if (/invalid.*email|unable to validate email/i.test(raw)) {
    return "That email address doesn't look right — please check it."
  }
  if (/already registered|already exists/i.test(raw)) {
    return 'An account with that email already exists. Try signing in instead.'
  }
  return 'Something went wrong — please try again in a moment.'
}

// The droplet-in-a-circle mark used on every auth screen.
function BrandMark({ size = 56 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="auth-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0B7799" />
          <stop offset="100%" stopColor="#085E78" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="17" fill="none" stroke="url(#auth-grad)" strokeWidth="3.2" />
      <path d="M7.3 27 Q 15.65 23 24 27 T 40.7 27 A 17 17 0 0 1 7.3 27 Z" fill="url(#auth-grad)" />
    </svg>
  )
}

function PoolRing({ className }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <circle cx="50" cy="50" r="35" fill="none" stroke="#fff" strokeWidth="26" />
      <circle cx="50" cy="50" r="35" fill="none" stroke="#FFD166" strokeWidth="26" strokeDasharray="27.49 27.49" />
    </svg>
  )
}

// 50/50 split: the form on the left, a brand panel on the right.
// On phones the brand panel is hidden and the form fills the screen.
function AuthLayout({ children, start = false }) {
  return (
    <div className={styles.split}>
      <main className={styles.formSide}>
        <div className={`${styles.formInner}${start ? ` ${styles.startInner}` : ''}`}>{children}</div>
      </main>
      <aside className={styles.brandSide} aria-label="About Your Pool Mate">
        <PoolRing className={styles.brandRing} />
        <div className={styles.brandInner}>
          {!start && <div className={styles.brandLogo}>
            <svg width="40" height="40" viewBox="0 0 48 48" fill="none" aria-hidden="true">
              <circle cx="24" cy="24" r="17" fill="none" stroke="#fff" strokeWidth="3.2" />
              <path d="M7.3 27 Q 15.65 23 24 27 T 40.7 27 A 17 17 0 0 1 7.3 27 Z" fill="#fff" />
            </svg>
            <span>Your Pool Mate</span>
          </div>}
          {!start && <h2 className={styles.brandHeading}>Your pool. Your mate. Your water, sorted.</h2>}
          <ul className={styles.brandProps}>
            <li>Know your pool's health at a glance</li>
            <li>Exactly what chemicals to add, and how much</li>
            <li>The dated record pool warranties ask for</li>
            <li>Scan your pool shop test and it fills itself in</li>
          </ul>
          {!start && <p className={styles.brandNote}>30 days free. No credit card.</p>}
        </div>
      </aside>
    </div>
  )
}

// Text only on purpose: Google's own "G" button artwork has to come from
// Google's branding guidelines, so it is not drawn here.
function GoogleButton({ onClick, disabled }) {
  return (
    <button type="button" className={styles.btnGoogle} onClick={onClick} disabled={disabled}>
      Continue with Google
    </button>
  )
}

function LegalLine() {
  return (
    <p className={styles.legal}>
      By continuing you agree to our{' '}
      <a href="https://yourpoolmate.com.au/terms" target="_blank" rel="noopener noreferrer">Terms</a>
      {' '}and{' '}
      <a href="https://yourpoolmate.com.au/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
    </p>
  )
}

function OrDivider({ children = 'or' }) {
  return <div className={styles.divider}><span>{children}</span></div>
}

// What the owner told us on the pool steps, with a way back to change it.
function PoolSummary({ answers, onEdit }) {
  if (!hasPoolAnswers(answers)) return null
  const vol = parseFloat(answers.volumeL)
  const bits = [
    vol > 0 ? `${Math.round(vol).toLocaleString('en-AU')} L` : null,
    answers.type || null,
    answers.sanitiser || null,
    answers.surface || null,
    answers.hasCover === true ? 'Has a cover' : answers.hasCover === false ? 'No cover' : null,
  ].filter(Boolean)
  return (
    <div className={styles.poolSummary}>
      <div>
        <div className={styles.poolSummaryTitle}>Your pool</div>
        <div className={styles.poolSummaryText}>{bits.join(' · ')}</div>
      </div>
      <button type="button" className={styles.linkBtn} style={{ minHeight: 44 }} onClick={onEdit}>
        Edit
      </button>
    </div>
  )
}

// Password input with a built-in show/hide toggle.
// Each field manages its own visibility so toggling one doesn't reveal another.
function PasswordField({ id, label, value, onChange, placeholder, autoComplete, minLength, required }) {
  const [show, setShow] = useState(false)
  return (
    <>
      <label className={styles.label} htmlFor={id}>{label}</label>
      <div className={styles.passwordWrap}>
        <input
          id={id}
          className={styles.input}
          style={{ paddingRight: '4rem' }}
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          minLength={minLength}
          required={required}
        />
        <button
          type="button"
          className={styles.passwordToggle}
          onClick={() => setShow(s => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          aria-pressed={show}
          tabIndex={-1}
        >
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
    </>
  )
}

export default function AuthScreen() {
  // Set by Profile just after the account is deleted. Shown once.
  const [accountDeleted] = useState(() => {
    try {
      const flag = sessionStorage.getItem('ypm.accountDeleted') === '1'
      if (flag) sessionStorage.removeItem('ypm.accountDeleted')
      return flag
    } catch { return false }
  })
  const {
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signInWithMagicLink,
    resetPassword,
    updatePassword,
    resendConfirmation,
    isExistingAccount,
    recoveryMode
  } = useAuth()

  // Came from the homepage dose check: their pool is in the link, so go
  // straight to the pool questions with it filled in (lib/pendingPool.js).
  const [linkedPool] = useState(() => poolAnswersFromLink(globalThis.location?.search))
  const [mode, setMode] = useState(linkedPool ? 'pool' : 'start') // 'start' | 'pool' | 'signup' | 'login' | 'magic' | 'reset'
  // Pool-first sign-up: answers from an earlier, unfinished attempt on this
  // device are picked back up so the owner doesn't type them twice.
  const [poolAnswers, setPoolAnswers] = useState(() => linkedPool || loadPendingPool() || EMPTY_POOL_ANSWERS)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [magicSent, setMagicSent] = useState(false)
  const [confirmSent, setConfirmSent] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const [passwordUpdated, setPasswordUpdated] = useState(false)
  const [alreadyExists, setAlreadyExists] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [resendNote, setResendNote] = useState('')

  // Countdown ticker for the resend button.
  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  // Back from the login returns to the last question; Edit starts at the first.
  const [poolStep, setPoolStep] = useState(1)
  function openPool(step = 1) {
    setPoolStep(step)
    setMode('pool')
  }

  // The red password message goes as soon as the new password is good enough.
  function typeNewPassword(value, save) {
    save(value)
    if (!passwordProblem(value)) setError(e => (e === PASSWORD_RULES_ERROR ? '' : e))
  }

  function resetFlowState() {
    setError('')
    setResendNote('')
    setAlreadyExists(false)
    setConfirmSent(false)
    setMagicSent(false)
    setResetSent(false)
  }

  async function handleGoogle() {
    setError('')
    setLoading(true)
    const { error } = await signInWithGoogle()
    if (error) {
      console.error('[auth] google', error)
      setError("Google sign-in isn't working just now. You can use your email instead.")
      setLoading(false)
    }
    // On success the browser is already on its way to Google.
  }

  // Google leaves the page, so the pool answers must already be in storage.
  function handleGoogleSignup() {
    if (hasPoolAnswers(poolAnswers)) savePendingPool(poolAnswers)
    handleGoogle()
  }

  async function handleSignUp(e) {
    e.preventDefault()
    setError('')
    if (hasPoolAnswers(poolAnswers)) savePendingPool(poolAnswers)
    if (!firstName.trim()) {
      setError('Please tell us your first name.')
      return
    }
    const problem = passwordProblem(password)
    if (problem) {
      setError(problem)
      return
    }
    setLoading(true)
    const { data, error } = await signUpWithEmail(email, password, { firstName, lastName }, poolAnswers)

    if (error) {
      setError(friendlyAuthError(error))
    } else if (isExistingAccount(data)) {
      // Supabase sent NOTHING here — the address already has a confirmed
      // account. Telling this user to "check your email" is the bug that
      // makes confirmation emails look like they've gone missing.
      setAlreadyExists(true)
    } else if (data?.user && !data?.session) {
      // Genuine new signup, email confirmation required.
      trackEvent('sign_up', { method: 'email' })
      setConfirmSent(true)
      setCooldown(RESEND_COOLDOWN_SECONDS)
    } else if (data?.session) {
      trackEvent('sign_up', { method: 'email' })
    }
    // If data.session exists, onAuthStateChange fires SIGNED_IN and the app
    // automatically moves past AuthScreen — no action needed here.
    setLoading(false)
  }

  async function handleResendConfirmation() {
    if (cooldown > 0 || loading) return
    setLoading(true)
    setError('')
    setResendNote('')
    const { error } = await resendConfirmation(email)
    if (error) {
      setError(friendlyAuthError(error))
    } else {
      setResendNote('Sent again — it can take a minute or two to arrive.')
      setCooldown(RESEND_COOLDOWN_SECONDS)
    }
    setLoading(false)
  }

  async function handleLogin(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const { error } = await signInWithEmail(email, password)
    if (error) setError('Couldn\'t sign you in — check your email and password.')
    setLoading(false)
  }

  async function handleMagicLink(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const { error } = await signInWithMagicLink(email)

    if (error) {
      // With shouldCreateUser: false, an unknown address errors. Don't leak
      // whether the account exists — show the same neutral screen either way.
      if (/signups not allowed|user not found|otp_disabled/i.test(error.message || '')) {
        console.warn('[auth] magic link requested for unknown address')
        setMagicSent(true)
      } else {
        setError(friendlyAuthError(error))
      }
    } else {
      setMagicSent(true)
    }
    setLoading(false)
  }

  async function handleResetRequest(e) {
    e.preventDefault()
    if (!email.trim()) {
      setError('Enter your email address first.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const { error } = await resetPassword(email.trim())
      if (error) {
        setError(friendlyAuthError(error))
      } else {
        setResetSent(true)
      }
    } catch (err) {
      // A thrown error here (network/CORS/redirect not allow-listed) was
      // leaving the button stuck on "Sending…" — always surface and recover.
      console.error('Password reset threw:', err)
      setError('Couldn\'t reach the server — check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleUpdatePassword(e) {
    e.preventDefault()
    setError('')
    const problem = passwordProblem(newPassword)
    if (problem) {
      setError(problem)
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords don\'t match — please re-enter them.')
      return
    }
    setLoading(true)
    try {
      const { error } = await updatePassword(newPassword)
      if (error) {
        console.error('Password update failed:', error)
        setError('Couldn\'t update your password — the reset link may have expired. Request a new one.')
      } else {
        setPasswordUpdated(true)
      }
    } catch (err) {
      console.error('Password update threw:', err)
      setError('Couldn\'t reach the server — check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  // ── Set a new password (after clicking the reset link) ─────
  if (recoveryMode) {
    if (passwordUpdated) {
      return (
        <AuthLayout>
          <div className={styles.formWrap}>
            <header className={styles.band}>
              <div className={styles.successIcon}><PoolIcon name="checkCircle" size={44} /></div>
              <h2 className={styles.formHeading}>Password updated</h2>
            </header>
            <p className={styles.formSubtext}>
              Your password has been changed. You're all set — loading your pool mate…
            </p>
          </div>
        </AuthLayout>
      )
    }
    return (
      <AuthLayout>
        <div className={styles.formWrap}>
          <header className={styles.band}>
            <h2 className={styles.formHeading}>Set a new password</h2>
          </header>
          <p className={styles.formSubtext}>Choose a new password for your account.</p>

          <form onSubmit={handleUpdatePassword} className={styles.form} noValidate>
            <PasswordField
              id="new-password"
              label="New password"
              autoComplete="new-password"
              value={newPassword}
              onChange={e => typeNewPassword(e.target.value, setNewPassword)}
              placeholder="Choose a new password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
            <p className={styles.formSubtext}>{PASSWORD_RULES_HINT}</p>

            <PasswordField
              id="confirm-password"
              label="Confirm new password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />

            {error && <p className={styles.error} role="alert">{error}</p>}

            <button className={styles.btnPrimary} type="submit" disabled={loading}>
              {loading ? 'Updating…' : 'Update password'}
            </button>
          </form>
        </div>
      </AuthLayout>
    )
  }

  // ── Account already exists (Supabase sent no email) ────────
  if (alreadyExists) {
    return (
      <AuthLayout>
        <div className={styles.formWrap}>
          <header className={styles.band}>
            <div className={styles.successIcon}><PoolIcon name="userCheck" size={44} /></div>
            <h2 className={styles.formHeading}>You've already got an account</h2>
          </header>
          <p className={styles.formSubtext}>
            There's already an account for <strong>{email}</strong>, so we haven't
            sent a new confirmation email. Sign in with your password, or reset it
            if you've forgotten.
          </p>

          <div className={styles.actions}>
            <button
              className={styles.btnPrimary}
              onClick={() => { resetFlowState(); setPassword(''); setMode('login') }}
            >
              Sign in
            </button>
            <button
              className={styles.btnSecondary}
              onClick={() => { resetFlowState(); setMode('reset') }}
            >
              Reset my password
            </button>
          </div>
        </div>
      </AuthLayout>
    )
  }

  // ── Email confirmation required ────────────────────────────
  if (confirmSent) {
    return (
      <AuthLayout>
        <div className={styles.formWrap}>
          <header className={styles.band}>
            <div className={styles.successIcon}><PoolIcon name="mail" size={44} /></div>
            <h2 className={styles.formHeading}>Check your email</h2>
          </header>
          <p className={styles.formSubtext}>
            We've sent a confirmation link to <strong>{email}</strong>.
            Click it to activate your account and start your free trial.
          </p>
          {hasPoolAnswers(poolAnswers) && (
            <p className={styles.formSubtext} style={{ fontSize: '1.0625rem', marginTop: 'var(--space-2)' }}>
              Your pool details are saved with your account, so they'll be waiting when you tap the link.
            </p>
          )}
          <p className={styles.formSubtext} style={{ fontSize: '1.0625rem', marginTop: 'var(--space-2)' }}>
            Can't find it? Check your spam or junk folder — and make sure the
            address above is spelled correctly.
          </p>

          {error && <p className={styles.error} role="alert">{error}</p>}
          {resendNote && (
            <p className={styles.formSubtext} role="status" style={{ fontSize: '1.0625rem' }}>
              {resendNote}
            </p>
          )}

          <div className={styles.actions}>
            <button
              className={styles.btnPrimary}
              onClick={handleResendConfirmation}
              disabled={cooldown > 0 || loading}
              aria-live="polite"
            >
              {loading
                ? 'Sending…'
                : cooldown > 0
                  ? `Resend email (${cooldown}s)`
                  : 'Resend email'}
            </button>
            <button
              className={styles.btnSecondary}
              onClick={() => { resetFlowState(); setMode('signup') }}
            >
              Use a different email
            </button>
          </div>

          <p className={styles.switchMode}>
            <button
              className={styles.linkBtn}
              onClick={() => { resetFlowState(); setMode('start') }}
            >
              Back to start
            </button>
          </p>
        </div>
      </AuthLayout>
    )
  }

  // ── Magic link sent ────────────────────────────────────────
  if (magicSent) {
    return (
      <AuthLayout>
        <div className={styles.formWrap}>
          <header className={styles.band}>
            <div className={styles.successIcon}><PoolIcon name="mail" size={44} /></div>
            <h2 className={styles.formHeading}>Check your email</h2>
          </header>
          <p className={styles.formSubtext}>
            If an account exists for <strong>{email}</strong>, we've sent a
            sign-in link. Tap it to get into your pool mate.
          </p>
          <p className={styles.formSubtext} style={{ fontSize: '1.0625rem', marginTop: 'var(--space-2)' }}>
            Can't find it? Check your spam or junk folder.
          </p>
          <button
            className={styles.btnSecondary}
            onClick={() => { resetFlowState(); setMode('login') }}
          >
            Back to sign in
          </button>
        </div>
      </AuthLayout>
    )
  }

  // ── Reset link sent ────────────────────────────────────────
  if (resetSent) {
    return (
      <AuthLayout>
        <div className={styles.formWrap}>
          <header className={styles.band}>
            <div className={styles.successIcon}><PoolIcon name="mail" size={44} /></div>
            <h2 className={styles.formHeading}>Check your email</h2>
          </header>
          <p className={styles.formSubtext}>
            If an account exists for <strong>{email}</strong>, we've sent a link to
            reset your password. Tap it to choose a new one.
          </p>
          <p className={styles.formSubtext} style={{ fontSize: '1.0625rem', marginTop: 'var(--space-2)' }}>
            Can't find it? Check your spam or junk folder.
          </p>
          <button
            className={styles.btnSecondary}
            onClick={() => { resetFlowState(); setMode('login') }}
          >
            Back to sign in
          </button>
        </div>
      </AuthLayout>
    )
  }

  // ── Trial start screen ─────────────────────────────────────
  if (mode === 'start') {
    return (
      <AuthLayout start>
        <div className={styles.card}>
          <header className={`${styles.band} ${styles.startBand}`}>
            <PoolRing className={styles.startRing} />
            <p className={styles.heroBrand}><BrandMark size={30} />Your Pool Mate</p>
            <h1 className={styles.heroTitle}><span>Your pool. </span><span>Your mate. </span><span>Your water, sorted.</span></h1>
          </header>
          {accountDeleted && (
            <p className={styles.formSubtext} role="status" style={{ textAlign: 'center', marginTop: 12 }}>
              Your account and everything in it has been deleted. Thanks for giving Your Pool Mate a go.
            </p>
          )}

          <ul className={styles.valueProps}>
            <li className={styles.prop}>
              <span className={styles.propIcon}>{Icon.camera}</span>
              <span>Photograph your test and it fills itself in</span>
            </li>
            <li className={styles.prop}>
              <span className={styles.propIcon}>{Icon.plan}</span>
              <span>See what to add, in grams and millilitres</span>
            </li>
            <li className={styles.prop}>
              <span className={styles.propIcon}>{Icon.record}</span>
              <span>Keep the dated record pool warranties ask for</span>
            </li>
          </ul>

          {error && <p className={styles.error} role="alert">{error}</p>}

          <div className={styles.actions}>
            <BigButton icon={Icon.settings} title="Set up my pool" note="30 days free. No credit card." onClick={() => { resetFlowState(); openPool() }} />
            <button
              className={styles.btnSecondary}
              onClick={() => { resetFlowState(); setMode('login') }}
            >
              I already have an account
            </button>
          </div>

          <LegalLine />
        </div>
      </AuthLayout>
    )
  }

  // ── Pool-first sign-up: pool questions before the login ───
  if (mode === 'pool') {
    return (
      <AuthLayout>
        <PoolFirstSetup
          answers={poolAnswers}
          setAnswers={setPoolAnswers}
          onBack={() => { resetFlowState(); setMode('start') }}
          onSave={savePendingPool}
          onDone={() => { resetFlowState(); setMode('signup') }}
          startAt={poolStep}
        />
      </AuthLayout>
    )
  }

  // ── Forgot password form ───────────────────────────────────
  if (mode === 'reset') {
    return (
      <AuthLayout>
        <div className={styles.formWrap}>
          <header className={styles.band}>
            <button className={styles.backBtn} onClick={() => { resetFlowState(); setMode('login') }}>
              <span aria-hidden="true">{Icon.back}</span>Back
            </button>
            <h2 className={styles.formHeading}>Reset your password</h2>
          </header>
          <p className={styles.formSubtext}>
            Enter your email and we'll send you a link to set a new password.
          </p>

          <form onSubmit={handleResetRequest} className={styles.form} noValidate>
            <label className={styles.label} htmlFor="reset-email">Email address</label>
            <input
              id="reset-email"
              className={styles.input}
              type="email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="your@email.com.au"
              required
            />

            {error && <p className={styles.error} role="alert">{error}</p>}

            <button className={styles.btnPrimary} type="submit" disabled={loading}>
              {loading ? 'Sending…' : 'Send reset link'}
            </button>
          </form>

          <p className={styles.switchMode}>
            Remembered it?{' '}
            <button className={styles.linkBtn} onClick={() => { resetFlowState(); setMode('login') }}>Sign in</button>
          </p>
        </div>
      </AuthLayout>
    )
  }

  // ── Magic link request form ────────────────────────────────
  // Previously this mode had no branch at all: setMode('magic') fell through
  // to the password login form, so "Email me a sign-in link instead" appeared
  // to do nothing and handleMagicLink was unreachable.
  if (mode === 'magic') {
    return (
      <AuthLayout>
        <div className={styles.formWrap}>
          <header className={styles.band}>
            <button className={styles.backBtn} onClick={() => { resetFlowState(); setMode('login') }}>
              <span aria-hidden="true">{Icon.back}</span>Back
            </button>
            <h2 className={styles.formHeading}>Email me a sign-in link</h2>
          </header>
          <p className={styles.formSubtext}>
            No password needed. We'll send a link to your email — tap it and
            you're in.
          </p>

          <form onSubmit={handleMagicLink} className={styles.form} noValidate>
            <label className={styles.label} htmlFor="magic-email">Email address</label>
            <input
              id="magic-email"
              className={styles.input}
              type="email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="your@email.com.au"
              required
            />

            {error && <p className={styles.error} role="alert">{error}</p>}

            <button className={styles.btnPrimary} type="submit" disabled={loading}>
              {loading ? 'Sending…' : 'Send me a link'}
            </button>
          </form>

          <p className={styles.switchMode}>
            Prefer a password?{' '}
            <button className={styles.linkBtn} onClick={() => { resetFlowState(); setMode('login') }}>Sign in</button>
          </p>
        </div>
      </AuthLayout>
    )
  }

  // ── Sign up form ───────────────────────────────────────────
  if (mode === 'signup') {
    return (
      <AuthLayout>
        <div className={styles.formWrap}>
          <header className={styles.band}>
            <button className={styles.backBtn} onClick={() => { resetFlowState(); openPool(POOL_SETUP_STEPS) }}>
              <span aria-hidden="true">{Icon.back}</span>Back
            </button>
            <StepCount step={SIGNUP_TOTAL_STEPS} />
            <h2 className={styles.formHeading}>Last bit. Your login.</h2>
          </header>
          <p className={styles.formSubtext}>
            This keeps your pool and every test you log safe in your own account. 30 days free. No credit card.
          </p>

          <PoolSummary answers={poolAnswers} onEdit={() => { resetFlowState(); openPool() }} />

          <GoogleButton onClick={handleGoogleSignup} disabled={loading} />
          <OrDivider>or sign up with email</OrDivider>

          <form onSubmit={handleSignUp} className={styles.form} noValidate>
            <div className={styles.nameRow}>
              <div>
                <label className={styles.label} htmlFor="signup-first-name">First name</label>
                <input
                  id="signup-first-name"
                  className={styles.input}
                  type="text"
                  autoComplete="given-name"
                  value={firstName}
                  onChange={e => setFirstName(e.target.value)}
                  maxLength={80}
                  required
                />
              </div>
              <div>
                <label className={styles.label} htmlFor="signup-last-name">Last name <span className={styles.optional}>(optional)</span></label>
                <input
                  id="signup-last-name"
                  className={styles.input}
                  type="text"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={e => setLastName(e.target.value)}
                  maxLength={80}
                />
              </div>
            </div>

            <label className={styles.label} htmlFor="signup-email">Email address</label>
            <input
              id="signup-email"
              className={styles.input}
              type="email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="your@email.com.au"
              required
            />

            <PasswordField
              id="signup-password"
              label="Password"
              autoComplete="new-password"
              value={password}
              onChange={e => typeNewPassword(e.target.value, setPassword)}
              placeholder="Choose a password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
            <p className={styles.formSubtext}>{PASSWORD_RULES_HINT}</p>

            {error && <p className={styles.error} role="alert">{error}</p>}

            <button
              className={styles.btnPrimary}
              type="submit"
              disabled={loading}
            >
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>

          <LegalLine />

          <p className={styles.switchMode}>
            Already have an account?{' '}
            <button className={styles.linkBtn} onClick={() => { resetFlowState(); setMode('login') }}>Sign in</button>
          </p>
        </div>
      </AuthLayout>
    )
  }

  // ── Login form ─────────────────────────────────────────────
  return (
    <AuthLayout>
      <div className={styles.formWrap}>
        <header className={styles.band}>
          <button className={styles.backBtn} onClick={() => { resetFlowState(); setMode('start') }}>
              <span aria-hidden="true">{Icon.back}</span>Back
          </button>
          <h2 className={styles.formHeading}>Welcome back</h2>
        </header>

        <GoogleButton onClick={handleGoogle} disabled={loading} />
        <OrDivider>or sign in with email</OrDivider>

        <form onSubmit={handleLogin} className={styles.form} noValidate>
          <label className={styles.label} htmlFor="login-email">Email address</label>
          <input
            id="login-email"
            className={styles.input}
            type="email"
            autoComplete="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="your@email.com.au"
            required
          />

          <PasswordField
            id="login-password"
            label="Password"
            autoComplete="current-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Your password"
            required
          />

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'calc(var(--space-2) * -1)' }}>
            <button
              type="button"
              className={styles.linkBtn}
              onClick={() => { resetFlowState(); setMode('reset') }}
            >
              Forgot password?
            </button>
          </div>

          {error && <p className={styles.error} role="alert">{error}</p>}

          <button
            className={styles.btnPrimary}
            type="submit"
            disabled={loading}
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <button
          className={styles.btnGhost}
          onClick={() => { resetFlowState(); setMode('magic') }}
        >
          Email me a sign-in link instead
        </button>

        <p className={styles.switchMode}>
          Don't have an account?{' '}
          <button className={styles.linkBtn} onClick={() => { resetFlowState(); openPool() }}>Start free trial</button>
        </p>
      </div>
    </AuthLayout>
  )
}
