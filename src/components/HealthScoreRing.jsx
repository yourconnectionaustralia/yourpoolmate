// File: src/components/HealthScoreRing.jsx
import styles from './HealthScoreRing.module.css'
import { SCORE_COLOURS, SCORE_TEXT, scoreStatus } from '../lib/scoreStatus.js'

const SIZE = 200
const STROKE = 14
const RADIUS = (SIZE - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const RING_BG = { good: '#E8F6F0', warn: '#FBF2DF', critical: '#FCEFEE', none: '#F4F8FA' }

// Same scale and colours as the home screen ring (src/lib/scoreStatus.js).
function getStatus(score) {
  const { tone, label } = scoreStatus(score)
  return { label, stroke: SCORE_COLOURS[tone], color: SCORE_TEXT[tone], bg: RING_BG[tone] }
}

export default function HealthScoreRing({ score }) {
  const { label, stroke, color, bg } = getStatus(score)
  const pct = score !== null && score !== undefined ? score / 100 : 0
  const dash = pct * CIRCUMFERENCE

  return (
    <div className={styles.wrap}>
      <div className={styles.ring} style={{ '--ring-bg': bg }}>
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          aria-label={`Pool Health Score: ${score ?? 'not yet logged'} out of 100. Status: ${label}`}
          role="img"
        >
          {/* Track */}
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="#DCE9EE"
            strokeWidth={STROKE}
          />
          {/* Progress */}
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke={stroke}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${CIRCUMFERENCE}`}
            transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
            style={{ transition: 'stroke-dasharray 0.8s cubic-bezier(0.34, 1.56, 0.64, 1)' }}
          />
        </svg>

        {/* Score number */}
        <div className={styles.scoreCenter} aria-hidden="true">
          <span className={styles.scoreNumber} style={{ color }}>
            {score !== null && score !== undefined ? score : '?'}
          </span>
          <span className={styles.scoreOf}>/100</span>
          <span className={styles.scoreLabel} style={{ color }}>
            {label}
          </span>
        </div>
      </div>

      <p className={styles.caption}>Pool Health Score</p>
    </div>
  )
}
