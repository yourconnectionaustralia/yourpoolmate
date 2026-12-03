// File: src/lib/lazyScreen.js
//
// A screen that is downloaded separately from the first load of the app.
// Like React.lazy, with one difference: once the file has arrived, the screen
// opens straight away, with no loading flash.
//
// Show it inside ScreenBoundary (src/app/lazy/ScreenBoundary.jsx), which
// covers the wait and a download that fails.
import { createElement, lazy, useState } from 'react'

export function lazyScreen(load, name = 'default') {
  let Loaded = null
  let pending = null
  let Waiting = null

  // Safe to call any number of times. A failed download is forgotten, so a
  // background fetch that failed does not stop a later try.
  const preload = () => {
    if (!pending) {
      pending = load().then(
        (mod) => { Loaded = mod[name]; return { default: Loaded } },
        (error) => { pending = null; throw error },
      )
    }
    return pending
  }

  function Screen(props) {
    // Chosen once each time the screen opens. Changing the component type
    // while it is open would restart it and wipe anything half-typed.
    //
    // Waiting is never replaced after a failure: a fresh one on every retry
    // would loop for as long as the phone had no signal, and the error
    // message would never appear.
    const [Component] = useState(() => Loaded || (Waiting ||= lazy(preload)))
    return createElement(Component, props)
  }
  Screen.preload = preload
  return Screen
}

// Run a task once the browser has a quiet moment. Returns a cancel function.
// Older iPhones have no requestIdleCallback, so they use a short timer.
export function whenIdle(task, win = window) {
  if (typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(task, { timeout: 4000 })
    return () => win.cancelIdleCallback(id)
  }
  const timer = win.setTimeout(task, 1200)
  return () => win.clearTimeout(timer)
}
