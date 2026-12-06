// File: src/components/LoadingScreen.jsx
//
// The brief splash while the app checks whether someone is signed in. At this
// point we don't yet know if they're a member or a visitor, so there's no
// layout to draw; once we know, a signed-in member gets AppSkeleton instead.
// No spinner: the logo's water rolls, the app's one sign for "working".
import styles from './LoadingScreen.module.css'
import { WaveMark } from '../app/visuals.jsx'

export default function LoadingScreen() {
  return (
    <div className={styles.wrap} aria-busy="true">
      <WaveMark size={64} moving />
      <p className={styles.label}>Your Pool Mate</p>
      <p className="visually-hidden" role="status">Loading…</p>
    </div>
  )
}
