// File: src/components/VolumeHint.jsx
//
// The message under a litres box when the number looks like a typo, with the
// likely fix one tap away. Rules live in src/lib/volumeCheck.js.

import { volumeIssue } from '../lib/volumeCheck.js';

export default function VolumeHint({ value, onFix, id }) {
  const issue = volumeIssue(value);
  return (
    <div id={id} aria-live="polite">
      {issue && (
        <div className={`volume-hint${issue.block ? ' is-block' : ''}`}>
          <p>{issue.message}</p>
          {issue.suggest && (
            <button type="button" className="btn btn-ghost" onClick={() => onFix(String(issue.suggest))}>
              Use {issue.suggest.toLocaleString('en-AU')} L
            </button>
          )}
        </div>
      )}
    </div>
  );
}
