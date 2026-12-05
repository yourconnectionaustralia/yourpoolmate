// File: src/components/PoolFirstSetup.jsx
//
// Pool-first sign-up (Dec 2026). "Start free trial" now asks about the pool
// BEFORE the owner makes a login: size, type and shape, then how it's
// chlorinated, then surface and cover. Equipment is NOT asked here; that
// comes later inside the app.
//
// Answers are kept in localStorage (src/lib/pendingPool.js) because there
// is no account yet. They survive the Google redirect and the confirm-email
// round trip, and App saves them as the pool profile on first sign-in.

import { useState } from 'react'
import styles from './AuthScreen.module.css'
import { POOL_SHAPES, POOL_SURFACES, POOL_TYPES, SANITISER_TYPES } from '../app/data/poolOptions.js'
import { poolVolumeLitres } from '../lib/poolVolume.js'
import { savePendingPool } from '../lib/pendingPool.js'

// Shorter, plainer labels for the chlorination step. Stored values stay the
// same strings the rest of the app (dosing, Health Score) already reads.
const SANITISER_HINTS = {
  'Chlorine (granular/liquid)': 'You add liquid, granular or tablet chlorine yourself',
  'Saltwater chlorinator': 'A salt cell makes chlorine for you',
  'Mineral / magnesium': 'Mineral salts through a chlorinator',
  'Ozone': 'Ozone unit, usually with a little chlorine',
  'Freshwater system': 'Low-salt or "freshwater" chlorinator',
  'UV': 'UV unit, usually with a little chlorine',
  'Bromine': 'Bromine tablets or floater',
  'Other': "Something else, or I'm not sure",
}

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
      return { shape: 'round', label: 'Round', fields: [{ key: 'diameterM', label: 'Across (diameter)' }, ...DEPTHS] }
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

export const POOL_SETUP_STEPS = 3
// The login is the step after these, so owners see the whole journey.
export const SIGNUP_TOTAL_STEPS = POOL_SETUP_STEPS + 1

export function StepCount({ step, total = SIGNUP_TOTAL_STEPS }) {
  return (
    <div className={styles.stepCount}>
      <span>Step {step} of {total}</span>
      <div className={styles.stepBar} aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`${styles.stepBarSeg} ${i < step ? styles.stepBarSegOn : ''}`} />
        ))}
      </div>
    </div>
  )
}

function Chips({ options, value, onPick, label }) {
  return (
    <div className={styles.chipGrid} role="radiogroup" aria-label={label}>
      {options.map(o => {
        const v = typeof o === 'string' ? o : o.value
        const text = typeof o === 'string' ? o : o.label
        const on = value === v
        return (
          <button
            key={String(v)}
            type="button"
            role="radio"
            aria-checked={on}
            className={`${styles.chip} ${on ? styles.chipOn : ''}`}
            onClick={() => onPick(on ? '' : v)}
          >
            {text}
          </button>
        )
      })}
    </div>
  )
}

export default function PoolFirstSetup({ answers, setAnswers, onBack, onDone }) {
  const [step, setStep] = useState(1)
  const [dims, setDims] = useState({})
  const [error, setError] = useState('')

  const set = (key, value) => {
    setError('')
    setAnswers(a => ({ ...a, [key]: value }))
  }

  const calc = calcFor(answers.shape)
  const estimate = poolVolumeLitres(calc.shape, {
    lengthM: dims.lengthM, widthM: dims.widthM, diameterM: dims.diameterM,
    shallowM: dims.shallowM, deepM: dims.deepM,
  })
  const vol = parseFloat(answers.volumeL)

  function next() {
    if (step === 1 && answers.volumeL !== '' && !(vol >= 500 && vol <= 2000000)) {
      setError("That volume doesn't look right. Most backyard pools are 20,000 to 80,000 litres.")
      return
    }
    if (step === 2 && !answers.sanitiser) {
      setError("Pick the closest match. If you're not sure, choose Other.")
      return
    }
    savePendingPool(answers)
    if (step < POOL_SETUP_STEPS) {
      setStep(s => s + 1)
      window.scrollTo?.(0, 0)
    } else {
      onDone()
    }
  }

  function back() {
    setError('')
    if (step === 1) onBack()
    else setStep(s => s - 1)
  }

  return (
    <div className={styles.formWrap}>
      <button type="button" className={styles.backBtn} onClick={back} aria-label="Back">
        Back
      </button>
      <StepCount step={step} />

      {step === 1 && (
        <>
          <h2 className={styles.formHeading}>Tell me about your pool</h2>
          <p className={styles.formSubtext}>
            This is what makes the dosing right for your water. It takes about a minute.
          </p>

          <div className={styles.fieldBlock}>
            <span className={styles.label}>Pool type</span>
            <Chips options={POOL_TYPES} value={answers.type} onPick={v => set('type', v)} label="Pool type" />
          </div>

          <div className={styles.fieldBlock}>
            <span className={styles.label}>Shape</span>
            <Chips options={POOL_SHAPES} value={answers.shape} onPick={v => set('shape', v)} label="Pool shape" />
          </div>

          <div className={styles.fieldBlock}>
            <label className={styles.label} htmlFor="pool-volume">
              How many litres does it hold?
            </label>
            <input
              id="pool-volume"
              className={styles.input}
              type="number"
              inputMode="numeric"
              placeholder="e.g. 45000"
              value={answers.volumeL}
              onChange={e => set('volumeL', e.target.value)}
            />
            <p className={styles.fieldHint}>
              {vol > 0
                ? `About ${(vol / 1000).toLocaleString('en-AU', { maximumFractionDigits: 1 })} kL`
                : "It's often on your pool builder's paperwork or a pool shop printout. Most backyard pools hold 40,000 to 50,000 litres."}
            </p>

            <details className={styles.calc}>
              <summary className={styles.calcSummary}>Don't know? Measure the pool instead</summary>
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
                      placeholder="m"
                      value={dims[f.key] || ''}
                      onChange={e => setDims(d => ({ ...d, [f.key]: e.target.value }))}
                    />
                  </div>
                ))}
              </div>
              {calc.note && <p className={styles.fieldHint}>{calc.note}</p>}
              {estimate && (
                <div className={styles.calcResult}>
                  <span>About <strong>{estimate.toLocaleString('en-AU')} L</strong></span>
                  <button type="button" className={styles.btnGhost} onClick={() => set('volumeL', String(estimate))}>
                    Use this
                  </button>
                </div>
              )}
            </details>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <h2 className={styles.formHeading}>How is it chlorinated?</h2>
          <p className={styles.formSubtext}>
            This changes what we tell you to add, and how much.
          </p>
          <div className={styles.rowStack} role="radiogroup" aria-label="Chlorination type">
            {SANITISER_TYPES.map(s => {
              const on = answers.sanitiser === s
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`${styles.choiceRow} ${on ? styles.choiceRowOn : ''}`}
                  onClick={() => set('sanitiser', s)}
                >
                  <span className={styles.choiceTitle}>{s}</span>
                  <span className={styles.choiceHint}>{SANITISER_HINTS[s]}</span>
                </button>
              )
            })}
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <h2 className={styles.formHeading}>Surface and cover</h2>
          <p className={styles.formSubtext}>
            Surface affects your calcium target. A cover changes how fast chlorine burns off.
          </p>

          <div className={styles.fieldBlock}>
            <span className={styles.label}>Pool surface</span>
            <Chips options={POOL_SURFACES} value={answers.surface} onPick={v => set('surface', v)} label="Pool surface" />
          </div>

          <div className={styles.fieldBlock}>
            <span className={styles.label}>Do you use a pool cover?</span>
            <Chips
              options={[{ value: true, label: 'Yes' }, { value: false, label: 'No' }]}
              value={answers.hasCover}
              onPick={v => set('hasCover', v === '' ? null : v)}
              label="Pool cover"
            />
          </div>

          <p className={styles.fieldHint}>
            You'll add your pump, filter and other equipment later, inside the app.
          </p>
        </>
      )}

      {error && <p className={styles.error} role="alert">{error}</p>}

      <button type="button" className={styles.btnPrimary} onClick={next}>
        {step < POOL_SETUP_STEPS ? 'Continue' : 'Next: create your login'}
      </button>
    </div>
  )
}
