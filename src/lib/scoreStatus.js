// One status scale for the Health Score, used by every ring in the app
// (home, report) so the colour and the word always agree.
// Green 80+, amber 60–79, red under 60.

export function scoreStatus(score) {
  if (score === null || score === undefined || !Number.isFinite(Number(score))) {
    return { tone: 'none', label: 'No score yet' };
  }
  if (score >= 80) return { tone: 'good', label: 'Great' };
  if (score >= 60) return { tone: 'warn', label: 'Needs attention' };
  return { tone: 'critical', label: 'Act now' };
}

// Stroke colours for the ring. The amber is brighter than the amber text
// colour so it reads as amber on a graphic; it still clears 3:1 on white.
export const SCORE_COLOURS = {
  good: '#0E7D5B',
  warn: '#D08400',
  critical: '#C0392B',
  none: '#9FB2BA',
};

// Text colours (4.5:1 on white) for the number and the word.
export const SCORE_TEXT = {
  good: '#0E7D5B',
  warn: '#915908',
  critical: '#C0392B',
  none: '#4E6671',
};
