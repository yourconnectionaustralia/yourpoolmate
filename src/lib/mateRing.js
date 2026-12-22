// The Ask Mate pool ring: where it sits, and when it shrinks. James, 22 Dec 2026:
// show the name for the first few visits, then just the ring; let people tuck it
// away, move it to a few spots, or hide it in settings.
export const RING_SPOTS = [
  { spot: 'br', label: 'Bottom right' },
  { spot: 'bl', label: 'Bottom left' },
  { spot: 'tr', label: 'Top right' },
  { spot: 'off', label: 'Hide it' },
];
export const NAMED_VISITS = 3;

export const cleanSpot = (v) => (RING_SPOTS.some((s) => s.spot === v) ? v : 'br');
export const showsName = (visits) => visits <= NAMED_VISITS;

// One visit is one sitting: a reload or the trip back from Google is not another.
export function countVisit(store, sitting) {
  try {
    const before = Number(store.getItem('ypm.mate.visits')) || 0;
    if (before && sitting.getItem('ypm.mate.counted')) return before;
    const n = before + 1;
    store.setItem('ypm.mate.visits', String(n));
    sitting.setItem('ypm.mate.counted', '1');
    return n;
  } catch { return 1; }
}

// Ask Mate is never on screen twice: while the ring shows, its place on the
// bottom bar goes to the first of these not already there.
export function barFor(nav, spot) {
  if (spot === 'off' || !nav.includes('chat')) return nav;
  const spare = ['plan', 'history', 'health', 'shed'].find((v) => !nav.includes(v));
  return nav.map((v) => (v === 'chat' ? spare : v));
}
