import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { MemberTag } from './MemberLock.jsx';
import { RING_SPOTS } from '../lib/mateRing.js';

export const Ring = ({ className = 'mate-ring' }) => (
  <svg className={className} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle cx="50" cy="50" r="24" fill="#fff" />
    <path d="M61.5 50a11 11 0 0 1-16 9.8L38.5 61.5l1.7-6.3A11 11 0 1 1 61.5 50z" fill="none" stroke="#063B4C" strokeWidth="4" strokeLinejoin="round" />
    <circle cx="50" cy="50" r="35" fill="none" stroke="#FFD166" strokeWidth="26" />
    <circle cx="50" cy="50" r="35" fill="none" stroke="#0B7799" strokeWidth="26" strokeDasharray="27.49 27.49" />
  </svg>
);

const COMMON = 'How long after adding chlorine can we swim?';

// Ask Mate as a floating pool ring. Tap it for a question that fits the screen.
// Picking one opens Ask Mate with it typed in: nothing is sent, because each
// chat counts towards the monthly allowance.
export function MateRing({ spot, named, small, question, onSmall, onAsk, onMove, locked = false }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const ring = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    box.current?.querySelector('.mate-ask')?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); ring.current?.focus(); } };
    const onTap = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onTap);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onTap); };
  }, [open]);

  if (spot === 'off') return null;
  const tap = () => { if (small) onSmall(false); else setOpen((v) => !v); };

  return (
    <div className="mate" data-spot={spot} data-small={small || undefined} ref={box}>
      {open && (
        <div className="mate-panel" id="mate-panel" role="dialog" aria-label="Ask Mate">
          <div className="mate-head">
            <Ring />
            <strong>Ask Mate</strong>
            {locked && <MemberTag />}
            <button type="button" className="mate-text" onClick={() => { setOpen(false); ring.current?.focus(); }}>Close</button>
          </div>
          {[question, COMMON].map((q) => (
            <button key={q} type="button" className="mate-ask" onClick={() => onAsk(q)}>
              <span>{q}</span><span aria-hidden="true">{Icon.chevron}</span>
            </button>
          ))}
          <button type="button" className="mate-ask" onClick={() => onAsk('')}>
            <span>Ask something else</span><span aria-hidden="true">{Icon.chevron}</span>
          </button>
          <div className="mate-foot">
            <button type="button" className="mate-text" onClick={() => { setOpen(false); onSmall(true); }}>Tuck it away</button>
            <button type="button" className="mate-text" onClick={() => { setOpen(false); onMove(); }}>Move or hide it</button>
          </div>
        </div>
      )}
      <button
        type="button"
        ref={ring}
        className={`mate-btn${named && !small ? ' is-named' : ''}`}
        aria-label={small ? 'Bring back Ask Mate' : 'Ask Mate'}
        aria-expanded={small ? undefined : open}
        aria-controls={open ? 'mate-panel' : undefined}
        onClick={tap}
      >
        <Ring />
        {named && !small && <span>Ask Mate</span>}
      </button>
    </div>
  );
}

export function MateSettings({ spot, onChange }) {
  return (
    <fieldset className="card-section mate-settings" id="mate-settings" tabIndex={-1}>
      <legend className="eyebrow">Ask Mate ring</legend>
      <p>{spot === 'off' ? 'Hidden. Ask Mate is still under More, and you can add it to your bottom bar.' : 'Choose where the pool ring sits.'}</p>
      <div className="mate-spots">
        {RING_SPOTS.map((s) => (
          <label key={s.spot} className={spot === s.spot ? 'is-on' : undefined}>
            <input type="radio" name="mate-spot" checked={spot === s.spot} onChange={() => onChange(s.spot)} />
            {s.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
