// File: src/components/PoolFirstSetup.jsx
//
// The pool questions a new owner answers BEFORE making a login: one question
// to a screen, big picture tiles, and a tap moves you on (Dec 2026).
// The same questions run inside the app for anyone signed in with no pool
// (GuestOnboarding.jsx). Equipment is not asked here; Today offers it later.
//
// Before there is an account, answers are kept in localStorage
// (src/lib/pendingPool.js). They survive the Google redirect and the
// confirm-email round trip, and App saves them on first sign-in.

import { useEffect, useRef, useState } from 'react'
import styles from './AuthScreen.module.css'
import VolumeHint from './VolumeHint.jsx'
import { PoolPicture } from './PoolPictures.jsx'
import { Icon } from '../app/icons.jsx'
import { POOL_SHAPES, POOL_SURFACES, POOL_TYPES } from '../app/data/poolOptions.js'
import { poolVolumeLitres } from '../lib/poolVolume.js'
import { volumeIssue } from '../lib/volumeCheck.js'

// The common ways first. Stored values stay the same strings the rest of the
// app (dosing, Health Score) already reads.
const CHLORINE_MAIN = [
  { value: 'Chlorine (granular/liquid)', label: 'I add it myself', hint: 'Liquid, granular or tablets', icon: Icon.droplet },
  { value: 'Saltwater chlorinator', label: 'Saltwater chlorinator', hint: 'A salt cell makes it for you', icon: Icon.crystal },
  { value: 'Mineral / magnesium', label: 'Mineral or magnesium', hint: 'Mineral salts through a chlorinator', icon: Icon.flask },
]
const CHLORINE_MORE = [
  { value: 'Freshwater system', label: 'Freshwater system', hint: 'A low-salt or "freshwater" chlorinator' },
  { value: 'Ozone', label: 'Ozone', hint: 'Usually with a little chlorine' },
  { value: 'UV', label: 'UV', hint: 'Usually with a little chlorine' },
  { value: 'Bromine', label: 'Bromine', hint: 'Tablets or a floater' },
  { value: 'Other', label: "Something else, or I'm not sure", hint: 'You can change it later in Setup' },
]

// Which measurements the "measure the pool" calculator asks for, by the
// shape picked above. The sums live in src/lib/poolVolume.js.
const DEPTHS = [
  { key: 'shallowM', label: 'Shallow end depth' },
  { key: 'deepM', label: 'Deep end depth' },
]
const LENGTH_WIDTH = [
  { key: 'lengthM', label: 'Length' },
  { key: 'widthM', label: 'Width' },
]
export function calcFor(shape) {
  switch (shape) {
    case 'Round':
      return { shape: 'round', label: 'Round', fields: [{ key: 'diameterM', label: 'Across the middle' }, ...DEPTHS] }
    case 'Oval':
      return { shape: 'oval', label: 'Oval', fields: [...LENGTH_WIDTH, ...DEPTHS], note: 'Length and width at the longest and widest points.' }
    case 'Kidney / freeform':
    case 'L-shaped':
      return {
        shape: 'kidney', label: shape, fields: [...LENGTH_WIDTH, ...DEPTHS],
        note: 'Length and width at the longest and widest points. We take a bit off for the curves and corners.',
      }
    case 'Rectangular':
    case 'Square':
      return { shape: 'rectangle', label: shape, fields: [...LENGTH_WIDTH, ...DEPTHS] }
    default:
      return { shape: 'rectangle', label: '', fields: [...LENGTH_WIDTH, ...DEPTHS] }
  }
}

const QUESTIONS = [
  { key: 'type', title: 'What sort of pool is it?', why: 'About a minute, one tap at a time.', options: POOL_TYPES },
  { key: 'shape', title: 'What shape is it?', why: 'The closest one is fine.', options: POOL_SHAPES },
  { key: 'volumeL', title: 'How many litres does it hold?', why: 'All your amounts come from this.' },
  { key: 'sanitiser', title: 'How does it get its chlorine?', why: 'This changes what to add, and how much.', required: true },
  { key: 'surface', title: "What's the inside made of?", why: 'This sets the calcium level to aim for.', options: POOL_SURFACES },
  {
    key: 'hasCover', title: 'Do you use a pool cover?', why: 'A cover slows down how fast chlorine burns off.',
    options: [{ value: true, label: 'Yes', picture: 'yes' }, { value: false, label: 'No', picture: 'no' }],
  },
]
export const POOL_SETUP_STEPS = QUESTIONS.length
// The login is the step after these, so owners see the whole journey.
export const SIGNUP_TOTAL_STEPS = POOL_SETUP_STEPS + 1

export function StepCount({ step, total = SIGNUP_TOTAL_STEPS }) {
  return (
    <div className={styles.stepCount}>
      <span className={styles.stepText}>{step} of {total}</span>
      <div className={styles.stepBar} aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`${styles.stepBarSeg} ${i < step ? styles.stepBarSegOn : ''}`} />
        ))}
      </div>
    </div>
  )
}

function Tile({ on, picture, label, onClick }) {
  return (
    <button type="button" aria-pressed={on} className={`${styles.tile} ${on ? styles.tileOn : ''}`} onClick={onClick}>
      <PoolPicture name={picture} />
      <span>{label}</span>
      {on && <span className={styles.tileTick} aria-hidden="true">{Icon.check}</span>}
    </button>
  )
}

function Row({ on, icon, label, hint, onClick }) {
  return (
    <button type="button" aria-pressed={on} className={`${styles.choiceRow} ${on ? styles.tileOn : ''}`} onClick={onClick}>
      {icon && <span className={styles.choiceIcon} aria-hidden="true">{icon}</span>}
      <span className={styles.choiceText}>
        <span className={styles.choiceTitle}>{label}</span>
        <span className={styles.choiceHint}>{hint}</span>
      </span>
      {on && <span className={styles.tileTick} aria-hidden="true">{Icon.check}</span>}
    </button>
  )
}

function Litres({ value, shape, onChange, dims, setDims, error }) {
  const calc = calcFor(shape)
  const estimate = poolVolumeLitres(calc.shape, dims)
  return (
    <>
      <div className={styles.litres}>
        <input
          id="pool-volume"
          className={styles.litresInput}
          type="number"
          inputMode="numeric"
          placeholder="45000"
          aria-label="Litres"
          aria-describedby="pool-volume-help"
          aria-invalid={error ? true : undefined}
          value={value}
          onChange={e => onChange(e.target.value)}
        />
        <span aria-hidden="true">litres</span>
      </div>
      <VolumeHint value={value} onFix={onChange} />
      <p id="pool-volume-help" className={styles.fieldHint}>
        Look on your builder's paperwork or a pool shop printout. Most backyard pools hold 20,000 to 80,000 litres.
      </p>
      <details className={styles.calc}>
        <summary className={styles.calcSummary}>Don't know? Measure it instead</summary>
        <p className={styles.fieldHint}>
          Grab a tape measure and enter metres. We'll work out the litres
          {calc.label ? ` for your ${calc.label.toLowerCase()} pool` : ''}. Close enough is fine.
        </p>
        <div className={styles.calcRow}>
          {calc.fields.map(f => (
            <div key={f.key}>
              <label className={styles.label} htmlFor={`pool-${f.key}`}>{f.label}</label>
              <input
                id={`pool-${f.key}`}
                className={styles.input}
                type="number"
                inputMode="decimal"
                placeholder="metres"
                value={dims[f.key] || ''}
                onChange={e => setDims(d => ({ ...d, [f.key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        {calc.note && <p className={styles.fieldHint}>{calc.note}</p>}
        {estimate && (
          <div className={styles.calcResult} role="status">
            <span>About <strong>{estimate.toLocaleString('en-AU')} L</strong></span>
            <button type="button" className={styles.btnGhost} onClick={() => onChange(String(estimate))}>Use this</button>
          </div>
        )}
      </details>
    </>
  )
}

export default function PoolFirstSetup({
  answers, setAnswers, onBack, onDone, onSave, startAt = 1, total = SIGNUP_TOTAL_STEPS, action = null, busy = false, problem = '',
}) {
  const [step, setStep] = useState(startAt)
  const [dims, setDims] = useState({})
  const [error, setError] = useState('')
  const heading = useRef(null)
  const moving = useRef(null)
  const first = useRef(true)

  // Each question starts at the top, with its heading read out.
  useEffect(() => {
    if (first.current) { first.current = false; return }
    heading.current?.focus({ preventScroll: true })
    heading.current?.closest('[data-scroll]')?.scrollTo?.(0, 0)
    window.scrollTo?.(0, 0)
  }, [step])
  useEffect(() => () => clearTimeout(moving.current), [])

  const q = QUESTIONS[step - 1]
  const value = answers[q.key]
  const answered = value !== '' && value !== null && value !== undefined

  function advance(next) {
    onSave?.(next)
    if (step < POOL_SETUP_STEPS) setStep(step + 1)
    else onDone(next)
  }

  // The tick shows for a moment, so the tap is seen to land.
  function pick(v) {
    if (moving.current || busy) return
    const next = { ...answers, [q.key]: v }
    setAnswers(next)
    moving.current = setTimeout(() => { moving.current = null; advance(next) }, 220)
  }

  function onward() {
    if (moving.current || busy) return
    const issue = q.key === 'volumeL' ? volumeIssue(value) : null
    if (issue?.block) {
      setError('Fix the litres first, or clear the box to add them later.')
      return
    }
    advance(answers)
  }

  function back() {
    if (moving.current || busy) return
    setError('')
    if (step === 1) onBack?.()
    else setStep(step - 1)
  }

  return (
    <div className={styles.formWrap}>
      <header className={styles.band}>
        <div className={styles.bandTop}>
          {step > 1 || onBack ? (
            <button type="button" className={styles.backBtn} onClick={back}>
              <span aria-hidden="true">{Icon.back}</span>Back
            </button>
          ) : <span />}
          {action}
        </div>
        <StepCount step={step} total={total} />
        <h1 className={styles.formHeading} ref={heading} tabIndex={-1}>{q.title}</h1>
        <p className={styles.bandNote}>{q.why}</p>
      </header>

      {q.options && (
        <div className={styles.tiles}>
          {q.options.map(o => {
            const opt = typeof o === 'string' ? { value: o, label: o, picture: o } : o
            return <Tile key={opt.label} on={value === opt.value} picture={opt.picture} label={opt.label} onClick={() => pick(opt.value)} />
          })}
        </div>
      )}

      {q.key === 'sanitiser' && (
        <>
          <div className={styles.rowStack}>
            {CHLORINE_MAIN.map(s => <Row key={s.value} {...s} on={value === s.value} onClick={() => pick(s.value)} />)}
          </div>
          <details className={styles.calc} open={CHLORINE_MORE.some(s => s.value === value) || undefined}>
            <summary className={styles.calcSummary}>Something else, or not sure</summary>
            <div className={styles.rowStack}>
              {CHLORINE_MORE.map(s => <Row key={s.value} {...s} on={value === s.value} onClick={() => pick(s.value)} />)}
            </div>
          </details>
        </>
      )}

      {q.key === 'volumeL' && (
        <Litres
          value={value}
          shape={answers.shape}
          onChange={v => { setError(''); setAnswers({ ...answers, volumeL: v }) }}
          dims={dims}
          setDims={setDims}
          error={error}
        />
      )}

      {(error || problem) && <p className={styles.error} role="alert">{error || problem}</p>}

      {answered ? (
        <button type="button" className={styles.btnPrimary} onClick={onward} disabled={busy}>{busy ? 'Saving…' : 'Next'}</button>
      ) : !q.required && (
        <button type="button" className={styles.btnSecondary} onClick={onward} disabled={busy}>
          {busy ? 'Saving…' : q.key === 'volumeL' ? "I'll add it later" : 'Not sure, skip this one'}
        </button>
      )}
    </div>
  )
}
