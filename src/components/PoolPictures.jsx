// Small flat drawings for the set-up questions: one per answer, so a screen
// can be read at a glance. Decorative only; every tile carries its words.
const W = '#0B7799'; // water
const L = '#8CCBDD'; // light water
const D = '#063B4C'; // edges
const G = '#C9D8DE'; // ground, walls

const pic = (art) => <svg viewBox="0 0 64 44" aria-hidden="true" focusable="false">{art}</svg>;
const edge = { fill: W, stroke: D, strokeWidth: 2.5, strokeLinejoin: 'round' };
const ripple = (x, y, w = 14) => <path d={`M${x} ${y}q${w / 4}-3 ${w / 2} 0t${w / 2} 0`} fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />;
const top = <path d="M8 19q6-4 12 0t12 0 12 0 12 0" fill="none" stroke={L} strokeWidth="3" />;

const PICTURES = {
  // Pool type, from the side
  'In-ground': pic(<><path d="M0 16h64v28H0z" fill={G} /><path d="M9 16h46v13l-22 9H9z" {...edge} />{ripple(14, 23)}</>),
  'Above-ground': pic(<><path d="M0 38h64v6H0z" fill={G} /><rect x="8" y="14" width="48" height="24" rx="3" {...edge} /><path d="M20 14v24M32 14v24M44 14v24" stroke={L} strokeWidth="2" /></>),
  'Plunge pool': pic(<><path d="M0 16h64v28H0z" fill={G} /><path d="M20 16h24v22H20z" {...edge} />{ripple(25, 23)}</>),
  'Container pool': pic(<><path d="M0 38h64v6H0z" fill={G} /><rect x="5" y="16" width="54" height="22" {...edge} /><path d="M12 21v12M19 21v12M45 21v12M52 21v12" stroke={L} strokeWidth="2.4" /><rect x="25" y="21" width="14" height="11" rx="1" fill={L} /></>),
  'Lap pool': pic(<><path d="M0 18h64v26H0z" fill={G} /><path d="M3 18h58v12H3z" {...edge} />{ripple(9, 25)}{ripple(38, 25)}</>),
  'Indoor pool': pic(<><path d="M6 20 32 5l26 15" fill="none" stroke={D} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /><path d="M0 26h64v18H0z" fill={G} /><path d="M12 26h40v13H12z" {...edge} />{ripple(18, 33)}</>),
  'Spa / spool': pic(<><path d="M12 20h40l-4 20H16z" {...edge} /><g fill={L}><circle cx="24" cy="30" r="2.6" /><circle cx="33" cy="26" r="2" /><circle cx="39" cy="32" r="2.8" /><circle cx="31" cy="35" r="1.8" /></g><path d="M25 13q-3-3 0-6M33 13q-3-3 0-6M41 13q-3-3 0-6" fill="none" stroke={W} strokeWidth="2.4" strokeLinecap="round" /></>),
  'Swim spa': pic(<><rect x="4" y="14" width="56" height="25" rx="5" {...edge} /><path d="M12 22h12M12 27h17M12 32h10" stroke={L} strokeWidth="2.6" strokeLinecap="round" />{ripple(38, 27)}</>),

  // Shape, from above
  Rectangular: pic(<><rect x="8" y="9" width="48" height="26" rx="2" {...edge} />{ripple(16, 23)}</>),
  Oval: pic(<><ellipse cx="32" cy="22" rx="25" ry="14" {...edge} />{ripple(20, 23)}</>),
  'Kidney / freeform': pic(<><path d="M20 6c9 0 9 6 17 6s13 1 17 8c5 9-1 19-13 18-7 0-8-4-15-3S7 34 7 21C7 12 12 6 20 6z" {...edge} />{ripple(16, 21)}</>),
  Round: pic(<><circle cx="32" cy="22" r="17" {...edge} />{ripple(24, 23)}</>),
  'L-shaped': pic(<><path d="M9 6h20v16h26v16H9z" {...edge} />{ripple(15, 29)}</>),
  Square: pic(<><rect x="16" y="6" width="32" height="32" rx="2" {...edge} />{ripple(24, 23)}</>),

  // What it's made of, as a close-up
  'Pebble / pebblecrete': pic(<><rect x="6" y="5" width="52" height="34" rx="6" fill={L} /><g fill={W}><ellipse cx="16" cy="14" rx="5" ry="3.6" /><ellipse cx="30" cy="12" rx="4" ry="3" /><ellipse cx="46" cy="15" rx="6" ry="4" /><ellipse cx="22" cy="25" rx="5" ry="3.6" /><ellipse cx="37" cy="24" rx="4.6" ry="3.4" /><ellipse cx="14" cy="33" rx="3.4" ry="2.6" /><ellipse cx="31" cy="33" rx="4" ry="2.8" /><ellipse cx="49" cy="31" rx="5" ry="3.6" /></g></>),
  'Concrete / rendered': pic(<><rect x="6" y="5" width="52" height="34" rx="6" fill={G} /><g fill="#4E6671"><circle cx="16" cy="14" r="1.5" /><circle cx="28" cy="21" r="1.5" /><circle cx="42" cy="12" r="1.5" /><circle cx="50" cy="26" r="1.5" /><circle cx="19" cy="31" r="1.5" /><circle cx="37" cy="32" r="1.5" /></g></>),
  Fibreglass: pic(<><rect x="6" y="5" width="52" height="34" rx="6" fill={W} /><path d="M16 31 34 13M27 33 47 13" stroke={L} strokeWidth="4" strokeLinecap="round" /></>),
  'Vinyl liner': pic(<><rect x="6" y="5" width="52" height="34" rx="6" fill={L} /><path d="M6 15h52" stroke={D} strokeWidth="3" /><path d="M10 10h6M22 10h6M34 10h6M46 10h6" stroke={W} strokeWidth="4" /></>),
  'Fully tiled': pic(<><rect x="6" y="5" width="52" height="34" rx="6" fill={W} /><path d="M19 5v34M32 5v34M45 5v34M6 16.3h52M6 27.6h52" stroke="#fff" strokeWidth="2.4" /></>),
  'Painted concrete': pic(<><rect x="6" y="5" width="52" height="34" rx="6" fill={G} /><path d="M6 11a6 6 0 0 1 6-6h40a6 6 0 0 1 6 6v9q-7 7-13 0t-13 3-13-1-13 0z" fill={W} /></>),
  Other: pic(<><rect x="6" y="5" width="52" height="34" rx="6" fill="#EAF6FA" /><g fill={W}><circle cx="21" cy="22" r="3.4" /><circle cx="32" cy="22" r="3.4" /><circle cx="43" cy="22" r="3.4" /></g></>),

  // Cover
  yes: pic(<><path d="M0 18h64v26H0z" fill={G} /><path d="M8 18h48v20H8z" {...edge} /><path d="M6 16h32" stroke="#FFD166" strokeWidth="6" strokeLinecap="round" /><circle cx="42" cy="13" r="7" fill="#FFD166" stroke={D} strokeWidth="2.5" /></>),
  no: pic(<><path d="M0 18h64v26H0z" fill={G} /><path d="M8 18h48v20H8z" {...edge} />{top}</>),
};

export function PoolPicture({ name }) {
  return PICTURES[name] ?? PICTURES.Other;
}

export default PoolPicture;
