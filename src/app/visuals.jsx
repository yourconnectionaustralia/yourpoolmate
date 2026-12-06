import { useId } from 'react';
import { SCORE_TEXT, scoreStatus } from '../lib/scoreStatus.js';

// ─────────────────────────────────────────────────────────────────
// HEALTH SCORE RING COMPONENT
// ─────────────────────────────────────────────────────────────────
// Colour, number and word all come from one scale (src/lib/scoreStatus.js),
// the same one the shared report ring uses. The ring starts filling the
// moment it appears: no grey pause before the score shows.
const RING_CLASS = { good: 'score-good', warn: 'score-warn', critical: 'score-critical', none: 'score-none' };

export function HealthScoreRing({ score, size = 88, showLabel = false }) {
  const circumference = 220;
  const dashoffset = circumference - (score / 100) * circumference;
  const status = scoreStatus(score);
  const ringClass = `score-ring-fill ${RING_CLASS[status.tone]}`;

  return (
    <div className="score-ring-container" style={{ width: size, height: size }} role="img" aria-label={`Health Score ${score} out of 100: ${status.label}`}>
      <svg width={size} height={size} viewBox="0 0 88 88" aria-hidden="true">
        <circle className="score-ring-track" cx="44" cy="44" r="35" />
        <circle
          className={ringClass}
          cx="44" cy="44" r="35"
          style={{ strokeDashoffset: dashoffset }}
        />
      </svg>
      <div className="score-ring-label" aria-hidden="true">
        {/* Scale the number by digit count so "100" sits inside the ring
            instead of running into the stroke (inner diameter ≈ 0.7 × size). */}
        <span className="score-number score-number-lg" style={{ fontSize: Math.round(size * (String(score).length >= 3 ? 0.3 : 0.36)), color: SCORE_TEXT[status.tone] }}>{score}</span>
        {showLabel
          ? <span className="score-word" style={{ fontSize: Math.max(12, Math.round(size * 0.12)), color: SCORE_TEXT[status.tone] }}>{status.label}</span>
          : <span className="score-of" style={{ fontSize: Math.max(12, Math.round(size * 0.11)), marginTop: Math.round(size * 0.02) }}>/ 100</span>}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
// WAVE MARK: the logo, with water that moves
// ─────────────────────────────────────────────────────────────────
// The app's mark (a ring with a waterline) drawn as one SVG. With `moving`
// the waterline rolls sideways and bobs, which is the app's one sign for
// "loading", "thinking" and "reading your test". Still, it is the logo.
// Reduced motion: the global rule in index.css stops it, leaving the logo.
//
// tone 'brand' draws it in the water gradient on a light background;
// 'white' draws it white, for the gradient tile in the top bar or on a
// coloured button.
const WAVE_PERIOD = 16.65; // one crest and trough, in the 24-unit viewBox
const WAVE_PATH = `M${(3.68 - WAVE_PERIOD).toFixed(2)} 13.5 q4.1625 -1.95 8.325 0 t8.325 0 t8.325 0 t8.325 0 t8.325 0 t8.325 0 V24 H${(3.68 - WAVE_PERIOD).toFixed(2)} Z`;

export function WaveMark({ size = 24, moving = false, tone = 'brand', className = '' }) {
  const id = useId().replace(/:/g, '');
  const paint = tone === 'white' ? '#FFFFFF' : `url(#wm-grad-${id})`;
  return (
    <svg
      className={`wave-mark${moving ? ' is-moving' : ''}${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {tone !== 'white' && (
          <linearGradient id={`wm-grad-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0B7799" />
            <stop offset="100%" stopColor="#085E78" />
          </linearGradient>
        )}
        <clipPath id={`wm-clip-${id}`}>
          <circle cx="12" cy="12" r="8.4" />
        </clipPath>
      </defs>
      <circle cx="12" cy="12" r="8.4" stroke={paint} strokeWidth="2.1" />
      <g clipPath={`url(#wm-clip-${id})`}>
        <g className="wave-mark-bob">
          <path className="wave-mark-water" d={WAVE_PATH} fill={paint} />
        </g>
      </g>
    </svg>
  );
}

// The moving wave with words beside it: "Thinking it over…", "Reading your strip…".
// Announced politely to screen readers.
export function WaveLoader({ label, size = 28, className = '' }) {
  return (
    <span className={`wave-loader${className ? ` ${className}` : ''}`} role="status">
      <WaveMark size={size} moving />
      {label && <span className="wave-loader-label">{label}</span>}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────
// LOGO MARK
// ─────────────────────────────────────────────────────────────────
export function LogoMark({ moving = false }) {
  return (
    <div className="topnav-logo-mark">
      <WaveMark size={18} tone="white" moving={moving} />
    </div>
  );
}
