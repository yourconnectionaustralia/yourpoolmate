// Pure modules the marketing calculators import from /tools/lib/.
// build-marketing copies these from src/lib into the static output.
// The Vite marketing dev server serves the same files.

export const TOOL_MODULES = [
  'dosing.js',
  'poolVolume.js',
  'toolAnalytics.js',
  'dosingSafety.js',
  // The homepage dose check runs the app's own plan, so it needs the plan's modules too.
  'doseCheck.js',
  'plan.js',
  'healthScore.js',
  'poolLook.js',
  'poolState.js',
  // Where a visitor came from, read by site-analytics.js on every page.
  'signupSource.js',
];
