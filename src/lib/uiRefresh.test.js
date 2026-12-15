// Dec 2026 UI refresh decisions (James, 6 Dec 2026), checked as source shape
// so a later change does not quietly undo them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { appSource } from '../testing/appSource.js';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('Test opens the Test page, with the strip reader as the first choice', () => {
  const app = appSource();
  assert.match(app, /const goLogTest = \(\) => \{\s*setActiveView\('tests'\);\s*window\.scrollTo[^\n]*\s*\};/);
  // On the Test screen the strip reader is the big first button.
  const tests = read('../app/pages/WaterTestsPage.jsx');
  assert.ok(tests.indexOf('Read my test strip') < tests.indexOf('Scan test results'));
  assert.match(tests, /className="log-hero" onClick=\{onScanStrip\}/);
  // A connected chlorinator card never pushes the strip reader off the top.
  assert.ok(tests.indexOf('Read my test strip') < tests.indexOf('<ChlorinatorReadingCard'));
  // Targets go under the label, never as placeholder text in the box.
  assert.doesNotMatch(tests, /placeholder=/);
});

test('the bottom bar Test button is an icon, not a plus sign', () => {
  const nav = read('../app/nav/MobileNav.jsx');
  assert.match(nav, /mobile-nav-cta-icon" aria-hidden="true">\{Icon\.testTube\}/);
  assert.doesNotMatch(nav, />\+<\/span>/);
});

test('loading and thinking use the moving wave logo, not dots', () => {
  for (const f of ['../components/AskMate.jsx', '../components/WaterTestScanner.jsx', '../components/VoiceTestEntry.jsx',
    '../FeedbackOverlay.jsx', '../components/LoadingScreen.jsx', '../app/pages/WaterTestsPage.jsx',
    '../app/iaqualink/IaquaLinkConnect.jsx', '../app/iaqualink/ChlorinatorReadingCard.jsx']) {
    const src = read(f);
    assert.doesNotMatch(src, /dot-loader/, f);
    assert.match(src, /WaveMark|WaveLoader/, f);
  }
  const css = read('../index.css');
  assert.match(css, /\.wave-mark\.is-moving \.wave-mark-water \{ animation: ypmWaveRoll/);
  // Reduced motion still stops every animation, the wave included.
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*?animation-duration: 0\.01ms !important/);
});

test('More is a light sheet with no pin stars; layout lives in Profile', () => {
  const drawer = read('../app/nav/MobileMoreDrawer.jsx');
  assert.doesNotMatch(drawer, /pin-toggle|onTogglePin|★|☆/);
  assert.match(drawer, /label: 'Chemicals'/);
  const css = read('../index.css');
  assert.match(css, /\.mobile-drawer \{[\s\S]*?background: var\(--white\);/);
  const app = appSource();
  assert.match(app, />Change layout<\/button>/);
});

test('mobile top bar drops the Help and Test Water buttons', () => {
  const app = appSource();
  assert.match(app, /className="btn btn-ghost btn-sm topnav-desktop-only"/);
  assert.match(app, /className="btn btn-nav topnav-desktop-only"/);
});

test('warranty copy promises records, never protection', () => {
  for (const f of ['../components/AuthScreen.jsx', '../components/GuestOnboarding.jsx']) {
    assert.doesNotMatch(read(f), /protect(s)? your (pool )?warranty/i, f);
  }
});

test('Home sections can be minimised with a − at the top right; the swim call cannot', () => {
  const home = read('../app/pages/HealthScorePage.jsx');
  const cards = read('../components/HomeCards.jsx');
  for (const id of ['readings', 'need-a-hand']) assert.match(home, new RegExp(`useCollapsed\\('${id}'\\)`));
  for (const id of ['pump-hours', 'thirty-days']) assert.match(cards, new RegExp(`useCollapsed\\('${id}'\\)`));
  const hero = home.slice(home.indexOf('className={`card swim-hero'), home.indexOf('<SwimCall'));
  assert.doesNotMatch(hero, /CollapseButton/);
  const collapse = read('../app/collapse.jsx');
  assert.match(collapse, /aria-expanded=\{!collapsed\}/);
  assert.match(collapse, /collapsed \? '\+' : '−'/);
});

test('app text colours match the emails (ink, mid, depth, ocean)', () => {
  const css = read('../index.css');
  for (const [token, hex] of [['--cc-ink', '#13262E'], ['--cc-mid', '#4E6671'], ['--cc-depth', '#063B4C'], ['--cc-ocean', '#0B7799'], ['--cc-muted', '#4E6671'], ['--black', '#063B4C']]) {
    assert.match(css, new RegExp(`${token}:\\s+${hex}`), token);
  }
  assert.doesNotMatch(css, /#5A6B72|#0B1E26/i);
});

test('iAquaLink sign-in has an eye button to show the password', () => {
  const connect = read('../app/iaqualink/IaquaLinkConnect.jsx');
  assert.match(connect, /<PasswordInput id="iaq-pass"/);
  assert.doesNotMatch(connect, /type="password"/);
  const field = read('../app/PasswordInput.jsx');
  assert.match(field, /type=\{shown \? 'text' : 'password'\}/);
  assert.match(field, /aria-label=\{shown \? 'Hide password' : 'Show password'\}/);
  assert.match(read('../index.css'), /\.password-eye \{[\s\S]*?width: 44px; height: 44px;/);
});

test('"Use in my test" scrolls to the test readings', () => {
  const tests = read('../app/pages/WaterTestsPage.jsx');
  const apply = tests.slice(tests.indexOf('const applyChlorinatorReading'), tests.indexOf('const probeWarning'));
  assert.match(apply, /setShowForm\(true\);\s*setScrollToForm\(\(n\) => n \+ 1\);/);
  assert.match(tests, /formRef\.current\.scrollIntoView\(\{ behavior: calm \? 'auto' : 'smooth', block: 'start' \}\)/);
  assert.match(tests, /className="card-section test-form-card" ref=\{formRef\}/);
});
