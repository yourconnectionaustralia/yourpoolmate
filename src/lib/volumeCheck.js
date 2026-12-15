// File: src/lib/volumeCheck.js
//
// Every dose is multiplied by the pool's litres, so a slipped zero is the most
// expensive typo in the app. This catches the two usual ones: kilolitres typed
// as litres ("50"), and an extra zero ("500000").
//
// block true = cannot be a pool (same 500 to 2,000,000 L limits as the sign-up
// questions). block false = possible, so warn and let the owner decide.

export const VOLUME_MIN = 500;
export const VOLUME_MAX = 2000000;
const ODDLY_SMALL = 5000;
const ODDLY_BIG = 200000;

const L = (n) => `${n.toLocaleString('en-AU')} L`;

export function volumeIssue(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const v = Number(raw);
  if (!Number.isFinite(v) || v < 0) return { block: true, message: 'Enter the volume as a number of litres.', suggest: null };
  if (v === 0) return null; // not set yet
  if (v < VOLUME_MIN) {
    const suggest = v >= 5 ? Math.round(v * 1000) : null;
    return {
      block: true,
      message: suggest ? `${L(v)} is too small for a pool. Did you mean ${L(suggest)}?` : `${L(v)} is too small for a pool. Enter litres, like 50000.`,
      suggest,
    };
  }
  if (v > VOLUME_MAX) return { block: true, message: `${L(v)} is bigger than an Olympic pool. Check for extra zeros.`, suggest: null };
  if (v < ODDLY_SMALL) return { block: false, message: `${L(v)} is spa sized. Most backyard pools hold 20,000 to 80,000 L.`, suggest: null };
  if (v > ODDLY_BIG) {
    const suggest = Math.round(v / 10);
    return { block: false, message: `${L(v)} is very big for a backyard. Did you mean ${L(suggest)}?`, suggest };
  }
  return null;
}
