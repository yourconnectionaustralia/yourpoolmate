import { useState, useEffect, useRef } from 'react';
import { isSaltPool } from '../../lib/healthScore.js';
import { readingProblem } from '../../lib/plan.js';
import PoolLookQuestion from '../../components/PoolLookQuestion.jsx';
import PoolStateQuestions from '../../components/PoolStateQuestions.jsx';
import { fmtReading, formatDate } from '../helpers.js';
import { Icon } from '../icons.jsx';
import { WaveMark } from '../visuals.jsx';
import { ChlorinatorReadingCard } from '../iaqualink/ChlorinatorReadingCard.jsx';
import { fillTestForm, phMismatch } from '../../lib/chlorinatorReading.js';

// ─────────────────────────────────────────────────────────────────
// WATER TESTS PAGE
// ─────────────────────────────────────────────────────────────────
// Which logged dose belongs to which step of which test, for databases from
// before migration 021 (the dose row there can't carry its test and step).
// Newer doses carry testId + stepKey and don't need this.
const DOSE_IDS_STORE = 'ypm.doseEvents.v1';

export function readDoseIds(testKey) {
  try { return JSON.parse(localStorage.getItem(DOSE_IDS_STORE) || '{}')[testKey] || {}; } catch { return {}; }
}

export function writeDoseIds(testKey, ids) {
  try {
    const all = JSON.parse(localStorage.getItem(DOSE_IDS_STORE) || '{}');
    all[testKey] = ids;
    localStorage.setItem(DOSE_IDS_STORE, JSON.stringify(all));
  } catch { /* non-fatal */ }
}

export function WaterTestsPage({ testData, onLogTest, onScanTest, onScanStrip, onSpeakTest, poolProfile, saltRange, autoOpenForm, onAutoOpened, stepsLeft = 0, onOpenPlan, rows = [], onOpenSetup, rain = null, locked = false }) {
  const [showForm, setShowForm] = useState(false);
  const EMPTY_FORM = {
    freeChlor: '', totalChlor: '', pH: '', alkalinity: '', cyanuricAcid: '', calciumHardness: '',
    salt: '', phosphates: '', tds: '',
  };
  const [problem, setProblem] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [look, setLook] = useState('');
  const [waterLevel, setWaterLevel] = useState('');
  const [coverState, setCoverState] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // iAquaLink beta: the chlorinator reading this test was filled from, if any.
  const [deviceReading, setDeviceReading] = useState(null);
  const [filledNote, setFilledNote] = useState('');
  // "Use in my test" scrolls down to the readings so the owner sees what was filled.
  const formRef = useRef(null);
  const [scrollToForm, setScrollToForm] = useState(0);
  useEffect(() => {
    if (!scrollToForm || !formRef.current) return;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    formRef.current.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    // Move focus to the form heading (not a box, so no keyboard pops up).
    formRef.current.querySelector('.test-form-title')?.focus({ preventScroll: true });
  }, [scrollToForm]);

  // Open the entry form when a nav "Log test" action requests it, then clear the trigger.
  useEffect(() => {
    if (autoOpenForm) {
      setShowForm(true);
      onAutoOpened?.();
    }
  }, [autoOpenForm, onAutoOpened]);

  const saltPool = isSaltPool(poolProfile?.sanitiser);

  // "Use in my test" on the chlorinator card: open the form and fill only the
  // empty boxes (pH, plus salt for salt pools). The owner can change them.
  const applyChlorinatorReading = (reading) => {
    const { form: next, filled } = fillTestForm(form, reading, { saltPool });
    setForm(next);
    setDeviceReading(reading);
    setFilledNote(filled.length
      ? `${filled.join(' and ')} filled in from your chlorinator. Check against your test kit if you have one.`
      : 'Your boxes already had values, so nothing was changed.');
    setShowForm(true);
    setScrollToForm((n) => n + 1);
  };
  const probeWarning = deviceReading ? phMismatch(form.pH, deviceReading.ph) : null;

  // Core fields, plus salt for salt/mineral pools, plus optional advanced fields.
  const formFields = [
    { key: 'freeChlor',       label: 'Free chlorine',    unit: 'ppm', aim: '1–3 ppm', group: 'main' },
    { key: 'pH',              label: 'pH',               unit: '',    aim: '7.2–7.6', group: 'main' },
    { key: 'alkalinity',      label: 'Total alkalinity', unit: 'ppm', aim: '80–120 ppm', group: 'main' },
    ...(saltPool ? [{ key: 'salt', label: 'Salt', unit: 'ppm', aim: saltRange ? `${saltRange.lo.toLocaleString('en-AU')}–${saltRange.hi.toLocaleString('en-AU')} ppm` : '3,000–5,000 ppm', group: 'main' }] : []),
    { key: 'cyanuricAcid',    label: 'Cyanuric acid',    unit: 'ppm', aim: '30–50 ppm', group: 'kit' },
    { key: 'calciumHardness', label: 'Calcium hardness', unit: 'ppm', aim: '200–400 ppm', group: 'kit' },
    { key: 'totalChlor', label: 'Total chlorine', unit: 'ppm', aim: 'Optional', group: 'extra' },
    { key: 'phosphates', label: 'Phosphates', unit: 'ppb', aim: 'Optional', group: 'extra' },
    { key: 'tds',        label: 'Total dissolved solids', unit: 'ppm', aim: 'Optional', group: 'extra' },
  ];
  // Three short groups instead of one long grid: the readings every test has,
  // the two most strips and kits add, then the rarely-tested extras folded away.
  const fieldsIn = (group) => formFields.filter((f) => f.group === group);
  const mainFields = fieldsIn('main');
  const mainDone = mainFields.filter((f) => form[f.key] !== '').length;
  // One reading per row: label and target on the left, the box on the right.
  // The target is printed under the label, never as grey text in the box,
  // where it can read as a value already filled in (bright sun, older eyes).
  const fieldGrid = (fields) => (
    <div className="test-form-list">
      {fields.map(f => (
        <div key={f.key} className="test-field">
          <label className="input-label" htmlFor={`test-${f.key}`}>
            {f.label}
            <span className="test-field-aim">{f.aim === 'Optional' ? 'Optional' : `Aim for ${f.aim}`}</span>
          </label>
          <div className="test-field-box">
            <input
              id={`test-${f.key}`}
              className="input"
              type="number"
              inputMode="decimal"
              value={form[f.key]}
              onChange={e => setForm(v => ({ ...v, [f.key]: e.target.value }))}
            />
            {f.unit && <span className="test-field-unit" aria-hidden="true">{f.unit}</span>}
          </div>
        </div>
      ))}
    </div>
  );

  const handleSubmit = async () => {
    // Catch typos (pH 74) before they become a dose for the wrong water.
    const issue = readingProblem(form);
    if (issue) { setProblem(issue.message); return; }
    // The readings cannot show green or cloudy water, so we always ask.
    if (!look) { setProblem('Choose how your pool looks first.'); return; }
    if (!waterLevel || !coverState) { setProblem('Answer the water level and cover questions first.'); return; }
    setProblem('');
    setSubmitting(true);
    // Untested fields stay null — they're skipped by the Health Score
    // (weights renormalise) instead of being scored as a 0 reading.
    const num = (s) => { const n = parseFloat(s); return Number.isFinite(n) ? n : null; };
    const data = {
      freeChlor: num(form.freeChlor),
      pH: num(form.pH),
      alkalinity: num(form.alkalinity),
      cyanuricAcid: num(form.cyanuricAcid),
      calciumHardness: num(form.calciumHardness),
      poolLook: look,
      waterLevel,
      coverState,
      createdAt: new Date().toISOString(),
    };
    if (form.salt !== '')       data.salt = num(form.salt);
    if (form.totalChlor !== '') data.totalChlor = num(form.totalChlor);
    if (form.phosphates !== '') data.phosphates = num(form.phosphates);
    if (form.tds !== '')        data.tds = num(form.tds);
    if (deviceReading?.id)      data.deviceReadingId = deviceReading.id;
    onLogTest(data);
    setSubmitting(false);
    setShowForm(false);
    setForm(EMPTY_FORM);
    setLook('');
    setWaterLevel('');
    setCoverState('');
    setDeviceReading(null);
    setFilledNote('');
  };

  return (
    <div>
      <h1 className="page-title">Water Tests</h1>
      <p className="page-subtitle">Log a test. Every one is saved to your pool's record.</p>

      {rain && (
        <div className="callout callout-info test-prompt" role="status">
          <div className="callout-body">
            <strong>Testing after the rain.</strong> Run the pump for a few hours first so the rainwater mixes in, then take your sample from elbow depth, away from the return jets. Chlorine and pH matter most.
          </div>
        </div>
      )}

      {/* The test strip reader is the first way in (the Test button opens this
          page). A pool shop printout and speaking the readings sit under it,
          then typing them in. */}
      <button className="log-hero" onClick={onScanStrip}>
        <span className="log-hero-icon" aria-hidden="true">{Icon.camera}</span>
        <span>
          <span className="log-hero-title">Read my test strip</span>
          <span className="log-hero-sub">Dip, then photograph it next to the bottle. You check the readings before saving.</span>
        </span>
      </button>
      <div className="log-ways">
        <button className="log-way" onClick={onScanTest}>
          {Icon.page}
          Scan test results
          <span className="test-field-aim">From a pool shop printout</span>
        </button>
        <button className="log-way" onClick={onSpeakTest}>
          {Icon.mic}
          Speak results
          <span className="test-field-aim">Say each reading out loud</span>
        </button>
      </div>
      {!showForm && (
        <button className="log-type" onClick={() => setShowForm(true)}>
          <span aria-hidden="true">{Icon.keyboard}</span>
          Enter Test Results by typing
        </button>
      )}

      {/* iAquaLink beta: shows only when the owner has connected a chlorinator.
          It sits under the ways in, so the strip reader stays the first choice;
          "Use in my test" opens the typed form below with pH (and salt) filled. */}
      {!locked && <ChlorinatorReadingCard onUse={applyChlorinatorReading} onOpenSetup={onOpenSetup} />}

      {/* Log form */}
      {showForm && (
        <div className="card-section test-form-card" ref={formRef} style={{ marginBottom: 16 }}>
          <div className="test-form-head">
            <h2 className="test-form-title" tabIndex={-1}>Your main readings</h2>
            <p className={`test-form-count${mainDone === mainFields.length ? ' is-done' : ''}`} aria-live="polite">
              {mainDone === mainFields.length ? '✓ ' : ''}{mainDone} of {mainFields.length} in
            </p>
          </div>
          <p className="plan-small">These are on every test. They decide the swim call.</p>
          {filledNote && <p className="plan-small" aria-live="polite">{filledNote}</p>}
          {fieldGrid(mainFields)}
          {probeWarning && <p className="plan-small iaq-warn">{probeWarning}</p>}
          <h2 className="test-form-title test-form-title-gap">If your kit has them</h2>
          <p className="plan-small">Most strips and pool shop printouts show these too. Leave blank if not.</p>
          {fieldGrid(fieldsIn('kit'))}
          <details className="test-form-extras">
            <summary className="details-summary">Extra readings (total chlorine, phosphates, TDS)</summary>
            <p className="plan-small">With total chlorine, the plan spots chloramines — the cause of the "chlorine smell" — and adds a shock step.</p>
            {fieldGrid(fieldsIn('extra'))}
          </details>
          <PoolLookQuestion value={look} onChange={setLook} idPrefix="entry" />
          <PoolStateQuestions waterLevel={waterLevel} onWaterLevel={setWaterLevel} coverState={coverState} onCoverState={setCoverState} idPrefix="entry" />
          {problem && <p role="alert" className="test-editor-problem">{problem}</p>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => setShowForm(false)}>Cancel</button>
            <button
              className="btn btn-primary btn-sm"
              onClick={handleSubmit}
              disabled={submitting || !look || !waterLevel || !coverState}
            >
              {submitting ? (
                <WaveMark size={22} tone="white" moving />
              ) : 'Save reading'}
            </button>
          </div>
        </div>
      )}

      {/* Test history */}
      {testData ? (
        <>
          <div className="card-section">
            <div className="eyebrow" style={{ marginBottom: 12 }}>Latest reading</div>
            <table className="data-table readings-table">
              <thead>
                <tr>
                  <th>Parameter</th>
                  <th>Reading</th>
                  <th>Target range</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.key}>
                    <td>{r.name}</td>
                    <td style={{ fontWeight: 500, color: 'var(--black)' }}>{fmtReading(r.value, r.unit)}</td>
                    <td className="col-muted">{r.target}</td>
                    <td>
                      <span className={`tag ${r.state === 'ok' ? 'tag-good' : r.state === 'none' ? 'tag-neutral' : 'tag-warn'}`}>
                        {r.state === 'ok' ? '✓ Good' : r.state === 'low' ? 'Low' : r.state === 'high' ? 'High' : '— No data'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ fontSize: 17, color: 'var(--gray-light)', marginTop: 12 }}>
              Logged {formatDate(testData.createdAt)}
            </div>
          </div>

          {/* The steps live on the Plan page, ticked from the history. */}
          <div className="card-section" style={{ marginTop: 16 }}>
            <div className="eyebrow" style={{ marginBottom: 12 }}>What to do</div>
            {stepsLeft > 0 ? (
              <p style={{ fontSize: 17, marginBottom: 12 }}>
                <strong>{stepsLeft} step{stepsLeft === 1 ? '' : 's'} to do</strong>, in order, with amounts for your pool.
              </p>
            ) : (
              <p style={{ fontSize: 17, marginBottom: 12 }}>Nothing left to add for this test.</p>
            )}
            <button className="btn btn-primary" onClick={onOpenPlan}>Open today's plan</button>
          </div>
        </>
      ) : (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon">{Icon.flask}</div>
            <div className="empty-state-title">No tests logged yet</div>
            <div className="empty-state-body">
              Log your first reading above — your Health Score generates instantly.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
