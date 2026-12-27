// File: src/app/opening.js
// One "opening" is one visit to the app. Today greets each one with the next
// line in turn (src/lib/mateHeadline.js). A phone keeps the app alive in the
// background, so coming back after half an hour counts as opening it again.
import { useCallback, useEffect, useState } from 'react';

const KEY = 'ypm_opening_turn';
const AWAY_MS = 30 * 60 * 1000;

function nextTurn() {
  try {
    const turn = (Number(localStorage.getItem(KEY)) || 0) + 1;
    localStorage.setItem(KEY, String(turn));
    return turn;
  } catch {
    return Math.floor(Math.random() * 12); // private window: any line will do
  }
}

const open = () => ({ turn: nextTurn(), since: Date.now(), testedAt: null });
let first = null; // kept, so drawing the app twice never skips a line

// { turn, since, testedAt }: which line, when this visit began, and the date on
// the test saved during it (null until there is one).
export function useOpening() {
  const [opening, setOpening] = useState(() => (first ??= open()));

  useEffect(() => {
    let left = null;
    const onChange = () => {
      if (document.visibilityState === 'hidden') { left = Date.now(); return; }
      if (left && Date.now() - left > AWAY_MS) setOpening(open());
      left = null;
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  const noteTest = useCallback((testedAt) => setOpening((o) => ({ ...o, testedAt })), []);
  return [opening, noteTest];
}
