// File: src/components/YardCards.jsx
//
// Two Home cards about the pool itself, not the water in it:
//   RainCard   "Had heavy rain?" puts the last test on hold (src/lib/rain.js)
//   YardChecks gate, fence line, skimmer basket, water level (src/lib/yardChecks.js)
// Both save ordinary pool events, so they show in the Chemistry log and the record.

import { useState } from 'react';
import { CollapseButton, useCollapsed } from '../app/collapse.jsx';
import { Icon, YARD_ICONS } from '../app/icons.jsx';
import { WaveMark } from '../app/visuals.jsx';
import { FLOOD_LINE, RAIN_STEPS } from '../lib/rain.js';
import { weekday } from '../lib/weather.js';
import { barrierNote, yardList } from '../lib/yardChecks.js';

const FAILED = "That didn't save. Check your connection and try again.";

function useSave() {
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const run = async (key, fn) => {
    setBusy(key);
    setProblem('');
    try { await fn(); } catch (err) { console.error('Save failed:', err); setProblem(FAILED); } finally { setBusy(''); }
  };
  return { busy, problem, run };
}

export function RainCard({ rain, onRain, onClear, fell = null }) {
  const { busy, problem, run } = useSave();
  if (!rain) {
    return (
      <section className="rain-ask" aria-label="Heavy rain">
        <span className="rain-ask-icon" aria-hidden="true">{Icon.rain}</span>
        {fell
          ? <p><strong>Did your pool get {weekday(fell.date)}'s rain?</strong> If so, your last test may be out of date.</p>
          : <p><strong>Had heavy rain?</strong> Your last test may be out of date.</p>}
        <button className="btn btn-ghost" disabled={busy !== ''} onClick={() => run('rain', onRain)}>
          {busy ? 'Saving…' : fell ? 'Yes, it did' : 'Yes, it poured'}
        </button>
        {problem && <p role="alert" className="test-editor-problem">{problem}</p>}
      </section>
    );
  }
  return (
    <section className="card rain-card" aria-labelledby="rain-title">
      <h2 id="rain-title">After the rain</h2>
      <ol className="rain-steps">
        {RAIN_STEPS.map((s) => <li key={s.key}><strong>{s.title}.</strong> {s.body}</li>)}
      </ol>
      <p className="plan-small">{FLOOD_LINE}</p>
      {problem && <p role="alert" className="test-editor-problem">{problem}</p>}
      <button className="link-btn rain-undo" disabled={busy !== ''} onClick={() => run('clear', () => onClear(rain))}>
        {busy ? 'Saving…' : "It didn't rain here, undo"}
      </button>
    </section>
  );
}

export function YardChecks({ events, state, certDate, onDone, onOpenSetup }) {
  const [collapsed, toggle] = useCollapsed('yard');
  const { busy, problem, run } = useSave();
  const { todo, done } = yardList(events);
  const barrier = barrierNote(state, certDate);
  return (
    <section className="card yard-card" aria-labelledby="yard-title">
      <div className="section-head">
        <h2 id="yard-title">{todo.length ? 'Around the pool' : 'Around the pool, all checked'}</h2>
        <CollapseButton collapsed={collapsed} onToggle={toggle} name="Around the pool" controls="yard-body" />
      </div>
      {!collapsed && (
        <div id="yard-body">
          <ul className="yard-list">
            {todo.map(({ task, state: s, text }) => (
              <li key={task.key}>
                <span className="yard-icon" aria-hidden="true">{YARD_ICONS[task.key]}</span>
                <div>
                  <p className="yard-label">{task.label}{s === 'due' && <span className="yard-due">{text}</span>}</p>
                  <p className="yard-tip">{task.tip}</p>
                </div>
                <button className="yard-tick" disabled={busy !== ''} onClick={() => run(task.key, () => onDone(task))} aria-label={`${task.label}: checked today`} title="Tick when checked">
                  <span aria-hidden="true">{busy === task.key ? <WaveMark size={22} moving /> : Icon.check}</span>
                </button>
              </li>
            ))}
          </ul>
          {done.length > 0 && (
            <p className="yard-done">
              {done.map((r) => `${r.task.label}: ${r.text.replace(/^Next in about/, 'again in').replace(/^Due in/, 'again in')}`).join('. ')}.
            </p>
          )}
          {problem && <p role="alert" className="test-editor-problem">{problem}</p>}
          <p className={`yard-barrier is-${barrier.tone}`}>
            {barrier.text}
            {barrier.askDate && <button className="link-btn" onClick={onOpenSetup}>Add the date</button>}
          </p>
        </div>
      )}
    </section>
  );
}
