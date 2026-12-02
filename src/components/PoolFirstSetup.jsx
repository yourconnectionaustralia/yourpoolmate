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
import { rectangularVolumeLitres } from '../lib/poolVolume.js'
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
  const [dims, setDims] = useState({ length: '', width: '', depth: '' })
  const [error, setError] = useState('')

  const set = (key, value) => {
    setError('')
    setAnswers(a => ({ ...a, [key]: value }))
  }

  const estimate = rectangularVolumeLitres(dims.length, dims.width, dims.depth)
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
            <label className={styles.label} htmlFor="pool-volume">
              Pool size (litres) <span className={styles.optional}>(best guess is fine)</span>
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
                : 'A typical Australian backyard pool is 40,000 to 50,000 litres.'}
            </p>

            <details className={styles.calc}>
              <summary className={styles.calcSummary}>Not sure? Work it out from the pool's size</summary>
              <p className={styles.fieldHint}>
                Measure in metres. Average depth = (shallow end + deep end) ÷ 2.
              </p>
              <div className={styles.calcRow}>
                {[
                  { key: 'length', label: 'Length' },
                  { key: 'width', label: 'Width' },
                  { key: 'depth', label: 'Avg depth' },
                ].map(f => (
                  <div key={f.key}>
                    <label className={styles.label} htmlFor={`pool-${f.key}`}>{f.label}</label>
                    <input
                      id={`pool-${f.key}`}
                      className={styles.input}
                      type="number"
                      inputMode="decimal"
                      placeholder="m"
                      value={dims[f.key]}
                      onChange={e => setDims(d => ({ ...d, [f.key]: e.target.value }))}
                    />
                  </div>
                ))}
              </div>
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

          <div className={styles.fieldBlock}>
            <span className={styles.label} id="pool-type-label">Pool type</span>
            <Chips options={POOL_TYPES} value={answers.type} onPick={v => set('type', v)} label="Pool type" />
          </div>

          <div className={styles.fieldBlock}>
            <span className={styles.label}>Shape</span>
            <Chips options={POOL_SHAPES} value={answers.shape} onPick={v => set('shape', v)} label="Pool shape" />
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
