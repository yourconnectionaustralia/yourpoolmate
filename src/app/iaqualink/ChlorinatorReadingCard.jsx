// File: src/app/iaqualink/ChlorinatorReadingCard.jsx
// On the Water Tests page: when iAquaLink is connected, reads the chlorinator as
// soon as the page opens and offers its readings for the test (beta, Dec 2026).
// Shows nothing for owners who haven't connected.

import { useEffect, useRef, useState } from 'react';
import { readingLines, syncedAgo } from '../../lib/chlorinatorReading.js';
import { WaveMark } from '../visuals.jsx';
import { useIaquaLink } from './useIaquaLink.js';

export function ChlorinatorReadingCard({ onUse, onOpenSetup }) {
  const iaq = useIaquaLink();
  const [reading, setReading] = useState(null);
  const pulled = useRef(false);
  const c = iaq.connection;

  // On a failed read the last good reading stays on screen with its own time,
  // and the hook's error explains what went wrong.
  const pull = async () => {
    const res = await iaq.pull();
    if (res?.reading) setReading(res.reading);
  };

  // One read each time the page opens.
  useEffect(() => {
    if (c?.status === 'connected' && !pulled.current) {
      pulled.current = true;
      pull();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.status]);

  if (!c || c.status === 'unavailable' || c.status === 'none' || c.status === 'choose_device') return null;

  if (c.status === 'needs_login') {
    return (
      <div className="callout callout-action iaq-test-card">
        <div className="callout-body">
          iAquaLink has asked you to sign in again before we can read your chlorinator.{' '}
          <button type="button" className="btn btn-ghost btn-sm iaq-inline" onClick={onOpenSetup}>Sign in on the Setup page</button>
        </div>
      </div>
    );
  }

  const lines = readingLines(reading);

  return (
    <div className="card-section iaq-test-card">
      <div className="iaq-head">
        <div className="eyebrow">From your chlorinator</div>
        <span className="tag tag-info">Beta</span>
      </div>
      {iaq.busy && !reading && (
        <p className="plan-small iaq-loading"><WaveMark size={22} moving /> Reading {c.device_name}…</p>
      )}
      {lines.length > 0 && (
        <dl className="iaq-lines">
          {lines.map((l) => (
            <div key={l.key} className="iaq-line">
              <dt>{l.label}</dt>
              <dd>{l.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {reading && (
        <p className="plan-small">
          {c.device_name} · read {syncedAgo(reading.taken_at)}. Your chlorinator can't measure free chlorine,
          alkalinity or stabiliser, so test those as usual.
        </p>
      )}
      {iaq.error && <p role="alert" className="plan-small iaq-warn">{iaq.error.message}</p>}
      <div className="iaq-actions">
        <button type="button" className="btn btn-ghost btn-sm" disabled={iaq.busy} onClick={pull}>Refresh</button>
        {reading && (reading.ph !== null || reading.salt !== null) && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onUse?.(reading)}>
            Use in my test
          </button>
        )}
      </div>
    </div>
  );
}

export default ChlorinatorReadingCard;
