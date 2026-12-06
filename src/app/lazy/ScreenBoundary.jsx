// File: src/app/lazy/ScreenBoundary.jsx
//
// Wraps a screen that is downloaded on demand (see screens.js). While it is
// on the way, show a placeholder. If it can't be opened (no signal, or a new
// release replaced the file), say so and offer a way on, never a blank app.
//
// Give each pop-up its own boundary, so one that is loading never hides
// another that is already open.
import { Component, Suspense } from 'react'
import { Skeleton, SkeletonText } from '../../components/Skeleton.jsx'
import { WaveMark } from '../visuals.jsx'

function PageLoading() {
  return (
    <div aria-busy="true">
      <p className="visually-hidden" role="status">Loading this screen…</p>
      <div className="card-section screen-wait">
        <Skeleton width={160} height={24} />
        <SkeletonText lines={4} />
      </div>
    </div>
  )
}

function PopupLoading() {
  return <div className="save-problem screen-wait-toast" role="status"><WaveMark size={22} moving /> Opening…</div>
}

export class ScreenBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.error('A screen failed to open:', error)
  }

  render() {
    const { popup = false, onClose, children } = this.props
    if (this.state.failed) {
      return (
        <div className="save-problem" role="alert">
          <span className="save-problem-text">That screen didn't open. Check your signal, then reload the app.</span>
          <div className="save-problem-actions">
            <button className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>
              Reload app
            </button>
            {onClose && <button className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>}
          </div>
        </div>
      )
    }
    return <Suspense fallback={popup ? <PopupLoading /> : <PageLoading />}>{children}</Suspense>
  }
}
