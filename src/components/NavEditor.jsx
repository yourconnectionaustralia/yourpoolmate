// Layout, opened from Profile: the three buttons on the phone's bottom bar
// and the shortcuts on Today. Test stays in the middle and More stays on the
// right, so everything else is always reachable.
import { useEffect, useState } from 'react';
import { DEFAULT_NAV, NAV_OPTIONS, navOption, sameNav, setSlot } from '../lib/navSlots.js';
import { barFor } from '../lib/mateRing.js';
import { DEFAULT_PINS, PIN_CAP, SHORTCUTS } from './HomeCards.jsx';

const SLOT_NAMES = ['First button', 'Second button', 'After Test'];

export default function NavEditor({ nav, pins = DEFAULT_PINS, ringSpot = 'off', onSave, onClose }) {
  const usual = barFor(DEFAULT_NAV, ringSpot);
  const choices = NAV_OPTIONS.filter((o) => o.view !== 'chat' || ringSpot === 'off');
  const [draft, setDraft] = useState(nav);
  const [pinDraft, setPinDraft] = useState(pins);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const label = (v) => navOption(v)?.label ?? v;
  const isDefault = sameNav(draft, usual) && sameNav(pinDraft, DEFAULT_PINS);
  const togglePick = (view) => setPinDraft((p) => (p.includes(view) ? p.filter((x) => x !== view) : [...p, view]));

  return (
    <div className="modal-backdrop nav-editor-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="nav-editor" role="dialog" aria-modal="true" aria-labelledby="nav-editor-title">
        <h2 id="nav-editor-title" className="nav-editor-title">Your layout</h2>
        <p className="plan-small">Pick the three screens you use most. Test stays in the middle, and everything else is under More.{ringSpot === 'off' ? '' : ' Ask Mate already has its own ring.'}</p>

        <div className="nav-editor-preview" aria-hidden="true">
          <span>{label(draft[0])}</span>
          <span>{label(draft[1])}</span>
          <span className="is-test">Test</span>
          <span>{label(draft[2])}</span>
          <span>More</span>
        </div>

        {SLOT_NAMES.map((name, i) => (
          <div key={name} className="input-group">
            <label className="input-label" htmlFor={`nav-slot-${i}`}>{name}</label>
            <select
              id={`nav-slot-${i}`}
              className="input"
              value={draft[i]}
              onChange={(e) => setDraft((d) => setSlot(d, i, e.target.value))}
            >
              {choices.map((o) => <option key={o.view} value={o.view}>{o.long}</option>)}
            </select>
          </div>
        ))}

        <fieldset className="input-group" style={{ border: 0, padding: 0, margin: '16px 0 0' }}>
          <legend className="input-label">Shortcuts on Today</legend>
          <p className="plan-small">Up to {PIN_CAP}. They sit under your readings.</p>
          <div className="shortcut-picks">
            {SHORTCUTS.map((s) => {
              const on = pinDraft.includes(s.view);
              const full = !on && pinDraft.length >= PIN_CAP;
              return (
                <label key={s.view} className="shortcut-pick" style={full ? { opacity: 0.55 } : undefined}>
                  <input type="checkbox" checked={on} disabled={full} onChange={() => togglePick(s.view)} />
                  {s.title}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="nav-editor-actions">
          {!isDefault && (
            <button type="button" className="btn btn-ghost" onClick={() => { setDraft(usual); setPinDraft(DEFAULT_PINS); }}>Reset</button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => { onSave(draft, pinDraft); onClose(); }}>Save</button>
        </div>
      </div>
    </div>
  );
}
