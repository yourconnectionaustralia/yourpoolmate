

// ─────────────────────────────────────────────────────────────────
// DESIGN SYSTEM ICONS — inline SVG only, no library dependency
// ─────────────────────────────────────────────────────────────────
const line = (art) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{art}</svg>
);

export const Icon = {
  waves: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 17c1.5-1.5 3-1.5 4.5 0S10.5 18.5 12 17s3-1.5 4.5 0 3 1.5 4.5 0"/>
      <path d="M3 13c1.5-1.5 3-1.5 4.5 0S10.5 14.5 12 13s3-1.5 4.5 0 3 1.5 4.5 0"/>
      <path d="M3 9c1.5-1.5 3-1.5 4.5 0S10.5 10.5 12 9s3-1.5 4.5 0 3 1.5 4.5 0"/>
    </svg>
  ),
  flask: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 3h6"/><path d="M10 3v6l-4.5 9a2 2 0 0 0 1.8 3h9.4a2 2 0 0 0 1.8-3L14 9V3"/>
      <path d="M7.5 15h9"/>
    </svg>
  ),
  droplet: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3c-3 4-6 7-6 11a6 6 0 0 0 12 0c0-4-3-7-6-11z"/>
    </svg>
  ),
  settings: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7.5C3 5 5 4 8 4h8c3 0 5 1 5 3.5v9c0 2.5-2 3.5-5 3.5H8c-3 0-5-1-5-3.5z"/><path d="M3 12c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0"/>
    </svg>
  ),
  equipment: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.8" y="8.4" width="18.4" height="11.2" rx="2"/>
      <path d="M2.8 12.6h18.4"/>
      <path d="M8.8 8.4V6.6a1.6 1.6 0 0 1 1.6-1.6h3.2a1.6 1.6 0 0 1 1.6 1.6v1.8"/>
      <path d="M10.4 12.6v2.2h3.2v-2.2"/>
    </svg>
  ),
  calendar: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>
    </svg>
  ),
  user: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="9" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>
    </svg>
  ),
  help: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9"/>
      <path d="M9.4 9.2a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.3-2.6 4"/>
      <path d="M12 17.2h.01"/>
    </svg>
  ),
  feedback: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
    </svg>
  ),
  camera: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
      <circle cx="12" cy="13" r="4"/>
    </svg>
  ),
  mic: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
      <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
      <line x1="12" y1="19" x2="12" y2="23"/>
      <line x1="8" y1="23" x2="16" y2="23"/>
    </svg>
  ),
  tip: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18h6"/><path d="M10 21h4"/>
      <path d="M8 14a5 5 0 1 1 8 0c-1 1-1.5 2-1.5 3.5h-5C9.5 16 9 15 8 14z"/>
    </svg>
  ),
  info: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="8" r="0.6" fill="currentColor" stroke="none"/>
    </svg>
  ),
  lock: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>
    </svg>
  ),
  check: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="4 12 10 18 20 6"/>
    </svg>
  ),
  alert: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4 21 20H3z"/><path d="M12 10v5"/><circle cx="12" cy="18" r="0.6" fill="currentColor" stroke="none"/>
    </svg>
  ),
  logoBig: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="8.4" fill="none" stroke="white" strokeWidth="2.1"/>
      <path d="M3.68 13.5 Q 7.8 11.55 12 13.5 T 20.33 13.5 A 8.4 8.4 0 0 1 3.68 13.5 Z" fill="white"/>
    </svg>
  ),
  // Test tube with water in it: the bottom bar's Test button.
  eye: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  ),
  eyeOff: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-2.9 3.8M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/>
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>
      <path d="M3 3l18 18"/>
    </svg>
  ),
  testTube: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 2.5h8"/>
      <path d="M9.5 2.5v14.5a2.5 2.5 0 0 0 5 0V2.5"/>
      <path d="M9.5 11.5c.9-.6 1.6-.6 2.5 0s1.6.6 2.5 0" />
    </svg>
  ),
  // Clipboard with lines: the record of tests and doses.
  record: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="4" width="14" height="17" rx="2"/>
      <path d="M9 4V3h6v1"/>
      <path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>
    </svg>
  ),
  menu: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
    </svg>
  ),
  chat: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/>
    </svg>
  ),
  signOut: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>
    </svg>
  ),
  sliders: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="9" cy="7" r="2.2" fill="white"/><circle cx="15" cy="17" r="2.2" fill="white"/>
    </svg>
  ),
  // ── Icon set (Dec 2026): one picture per thing, so a screen can be
  // read at a glance. No two screens on the bar or in More share a picture.
  plan: line(<><path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6l1.4 1.4L7.4 4.8M3.5 12l1.4 1.4 2.5-2.6M3.5 18l1.4 1.4 2.5-2.6"/></>),
  shed: line(<><path d="M3 10.5 12 4l9 6.5"/><path d="M5 9.2V20h14V9.2"/><path d="M9 20v-6.5h6V20"/></>),
  cart: line(<><path d="M3 4h2.2l2.3 11h10.4l2-7.6H6.1"/><circle cx="9" cy="19" r="1.4"/><circle cx="16.4" cy="19" r="1.4"/></>),
  coins: line(<><circle cx="12" cy="12" r="8.6"/><path d="M14.8 9.2c-.5-1-1.5-1.5-2.8-1.5-1.6 0-2.8.8-2.8 2.1 0 3 5.8 1.4 5.8 4.4 0 1.3-1.3 2.1-3 2.1-1.4 0-2.5-.6-3-1.7M12 6.2v11.6"/></>),
  wrench: line(<path d="M14.6 6.3a4.3 4.3 0 0 0-5.7 5.3L3.6 16.9a1.9 1.9 0 0 0 0 2.7l.8.8a1.9 1.9 0 0 0 2.7 0l5.3-5.3a4.3 4.3 0 0 0 5.3-5.7l-2.7 2.7-2.6-.5-.5-2.6z"/>),
  sun: line(<><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/></>),
  rain: line(<><path d="M7 14.5a3.6 3.6 0 0 1-.3-7.2 5.2 5.2 0 0 1 10.1 1.1 3.1 3.1 0 0 1 .2 6.1z"/><path d="M8.5 17.5l-1 2.5M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5"/></>),
  pump: line(<><circle cx="10" cy="13" r="6"/><circle cx="10" cy="13" r="1.6"/><path d="M10 7V4h6M16 13h5M5 20h10"/></>),
  scale: line(<><path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7 2.5 13a2.7 2.7 0 0 0 5 0zM19 7l-2.5 6a2.7 2.7 0 0 0 5 0z"/></>),
  shield: line(<path d="M12 3l7.5 2.8v5.4c0 4.6-3.1 8-7.5 9.8-4.4-1.8-7.5-5.2-7.5-9.8V5.8z"/>),
  grid: line(<><rect x="4" y="4" width="7" height="7" rx="1.2"/><rect x="13" y="4" width="7" height="7" rx="1.2"/><rect x="4" y="13" width="7" height="7" rx="1.2"/><rect x="13" y="13" width="7" height="7" rx="1.2"/></>),
  crystal: line(<><path d="M12 3l7 5v8l-7 5-7-5V8z"/><path d="M5 8l7 4.5L19 8M12 12.5V21"/></>),
  gate: line(<><path d="M4 21V5M20 21V5M4 8h13.5M4 17h13.5"/><path d="M8.5 8v9M13 8v9M17.5 6v13"/></>),
  fence: line(<><path d="M5 21V7l2-2.5L9 7v14M15 21V7l2-2.5L19 7v14"/><path d="M2 11h20M2 17h20"/></>),
  basket: line(<><path d="M4 9h16l-1.8 10a1.5 1.5 0 0 1-1.5 1.2H7.3A1.5 1.5 0 0 1 5.8 19z"/><path d="M8 9a4 4 0 0 1 8 0M9.5 12.5v4.5M14.5 12.5v4.5"/></>),
  level: line(<><path d="M5 3v18M5 6h3M5 10h3M5 18h3"/><path d="M8 14c1.3-1.2 2.6-1.2 3.9 0s2.6 1.2 3.9 0 2.6-1.2 3.9 0"/></>),
  send: line(<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>),
  chevron: line(<path d="M9 5.5 15.5 12 9 18.5"/>),
  back: line(<path d="M15 5.5 8.5 12l6.5 6.5"/>),
  stop: line(<><circle cx="12" cy="12" r="8.6"/><path d="M6 6l12 12"/></>),
  ok: line(<><circle cx="12" cy="12" r="8.6"/><path d="M8 12.3l2.8 2.8L16.2 9.5"/></>),
  down: line(<path d="M12 5v14M6 13l6 6 6-6"/>),
  up: line(<path d="M12 19V5M6 11l6-6 6 6"/>),
  keyboard: line(<><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.01M10.2 10h.01M13.8 10h.01M17.5 10h.01M8 14.2h8"/></>),
  page: line(<><path d="M6 3h8.5L19 7.5V21H6z"/><path d="M14 3v5h5M9 12.5h7M9 16.5h7"/></>),
};

// The picture for each screen, on the bottom bar, in More and on Today.
export const NAV_ICONS = {
  health: Icon.waves, plan: Icon.plan, history: Icon.record, chat: Icon.chat,
  shed: Icon.shed, shop: Icon.cart, costs: Icon.coins, fixer: Icon.wrench,
  schedule: Icon.sun, setup: Icon.settings, equipment: Icon.pump, profile: Icon.user,
};

// The picture for each water reading.
export const READING_ICONS = {
  freeChlor: Icon.droplet, pH: Icon.scale, alkalinity: Icon.shield, cyanuricAcid: Icon.sun,
  calciumHardness: Icon.grid, salt: Icon.crystal, phosphates: Icon.flask, tds: Icon.flask,
};

// The picture for each check around the pool (src/lib/yardChecks.js).
export const YARD_ICONS = {
  gate: Icon.gate, fence_line: Icon.fence, skimmer_basket: Icon.basket, water_level: Icon.level,
};
