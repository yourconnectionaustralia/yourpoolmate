// The moving drawings on the homepage, from the same parts as the social films.
//
//   1. #dip-pool   The swimmers in the dose check. They get in only when the
//                  app's own swim call is good, and get out when it isn't.
//   2. #how-film   Test it, fix it, prove it. Plays once when it is first seen.
//   3. #week-pool  A hot week. The water stays clear while the chlorine drops.
//
// Rules: every amount, score and swim call comes from doseCheck.js. Nothing
// draws while it is off screen or finished. Anything that starts by itself has
// a Pause button. If the phone asks for less motion, nothing starts by itself
// and each choice shows its finished picture.

import { doseCheck } from '/tools/lib/doseCheck.js';

const $ = (id) => document.getElementById(id);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const C = { sun: '#FFD166', ocean: '#0B7799', depth: '#063B4C', pool: '#4DB9CF', light: '#A5E1EB', white: '#fff', mist: '#EAF6FA', deck: '#F5EBD6', sand: '#F5F1EA', mid: '#4E6671', track: '#DCE9EE', leaf: '#2F8F6B', good: '#0E7D5B', goodBg: '#E3F4EC', bad: '#B3261E', badBg: '#FCE9E7' };

/* ---------- Timing and drawing parts ---------- */
const TAU = Math.PI * 2;
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const p = (t, a, b) => cl((t - a) / (b - a));
const mix = (a, b, k) => a + (b - a) * k;
const out = (k) => 1 - (1 - k) ** 3;
const inn = (k) => k ** 3;
const io = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const back = (k, s = 1.7) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2;
const rnd = (s) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

const pen = document.createElement('canvas').getContext('2d');
const wide = (s, size, w = 800) => { pen.font = `${w} ${size}px "Inter Tight", sans-serif`; return pen.measureText(s).width - s.length * size * 0.02; };
const text = (x, y, s, size, col, { w = 800, a = 'start' } = {}) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${w}" letter-spacing="${-size * 0.02}" text-anchor="${a}" fill="${col}">${s}</text>`;
const wave = (x, y, n, w = 26) => { let d = `M${x} ${y}q${w / 2}-${w * 0.42} ${w} 0`; for (let i = 1; i < n; i++) d += `t${w} 0`; return d; };
const waves = (list, t, width) => `<g fill="none" stroke="${C.light}" stroke-width="${width}" stroke-linecap="round">${list.map(([x, y, n], i) => `<path d="${wave(x + 12 * Math.sin(t * 1.1 + i), y + 4 * Math.sin(t * 1.7 + i * 2), n)}"/>`).join('')}</g>`;
const floatRing = (R, spin, a = C.sun, b = C.ocean) => { const m = R * 0.785; const w = R * 0.43; const s = TAU * m / 8; return `<g transform="rotate(${spin})" fill="none" stroke-width="${w}"><circle r="${m}" stroke="${a}"/><circle r="${m}" stroke="${b}" stroke-dasharray="${s} ${s}"/></g>`; };
const umbrella = (x, y, R, rot) => { let s = ''; for (let i = 0; i < 8; i++) { const a = i * TAU / 8; const b = (i + 1) * TAU / 8; s += `<path d="M0 0L${R * Math.cos(a)} ${R * Math.sin(a)}A${R} ${R} 0 0 1 ${R * Math.cos(b)} ${R * Math.sin(b)}Z" fill="${i % 2 ? C.white : C.ocean}"/>`; } return `<g transform="translate(${x} ${y}) rotate(${rot})">${s}<circle r="${R * 0.1}" fill="${C.depth}"/></g>`; };

const SKIN = ['#F2C9A5', '#C98E62', '#8D5A3B', '#E9B58C', '#6B4430'];
const HAIR = ['#3B2A20', '#1E1A1A', '#C98A3A', '#7A4A28', '#D9D3CB'];
const RINGS = [[C.sun, C.ocean], [C.white, C.ocean], [C.white, C.sun], [C.sun, C.leaf], [C.white, C.depth]];
// A swimmer from above: a ring, two arms over it, and the top of a head.
const swimmer = (i, R) => { const s = SKIN[i % 5]; const [a, b] = RINGS[(i * 2) % 5]; return `${floatRing(R, i * 37, a, b)}<path d="M${-R * 0.3} ${R * 0.05}L${-R * 0.92} ${-R * 0.22}M${R * 0.3} ${R * 0.05}L${R * 0.92} ${-R * 0.22}" stroke="${s}" stroke-width="${R * 0.2}" stroke-linecap="round"/><circle cy="${-R * 0.08}" r="${R * 0.38}" fill="${s}"/><circle cy="${R * 0.03}" r="${R * 0.37}" fill="${HAIR[(i * 3 + 1) % 5]}"/>`; };

const ripple = (x, y, r, k, c = C.light) => (k > 0 && k < 1 ? `<circle cx="${x}" cy="${y}" r="${r * mix(0.8, 2, out(k))}" fill="none" stroke="${c}" stroke-width="${r * mix(0.16, 0.03, k)}" opacity="${1 - k}"/>` : '');
// A splash from above: a splat on the water, and drops that fly out and land.
const SPLASH = 1.6;
function splash(a, x, y, r, n = 9, seed = 1, power = 0.7) {
  if (a < 0 || a > SPLASH) return '';
  let o = ripple(x, y, r, p(a, 0, 1.2)) + ripple(x, y, r, p(a, 0.2, SPLASH));
  const k = p(a, 0, 0.55);
  if (k < 1) {
    const R = r * mix(0.6, 1.35, out(k)); let d = '';
    for (let i = 0; i < 24; i++) { const th = i / 24 * TAU; const q = R * (i % 2 ? 0.88 : 1.02 + 0.35 * rnd(seed * 31 + i)); d += `${i ? 'L' : 'M'}${x + q * Math.cos(th)} ${y + q * Math.sin(th)}`; }
    o += `<path d="${d}Z" fill="${C.mist}" stroke="${C.mist}" stroke-width="${r * 0.12}" stroke-linejoin="round" opacity="${1 - inn(k)}"/>`;
  }
  for (let i = 0; i < n; i++) {
    const u = a / (0.5 + 0.4 * rnd(seed * 7 + i)); if (u >= 1) continue;
    const th = (i + rnd(seed * 3 + i) * 0.7) / n * TAU; const d = mix(r * 0.6, r * (1 + power * (0.6 + 0.9 * rnd(seed * 5 + i))), u);
    o += `<circle cx="${x + Math.cos(th) * d}" cy="${y + Math.sin(th) * d * 0.9 - power * r * (1.2 + 1.8 * rnd(seed * 11 + i)) * 4 * u * (1 - u)}" r="${r * (0.08 + 0.1 * rnd(seed * 13 + i)) * (1 - 0.35 * u)}" fill="${i % 3 ? C.white : C.light}"/>`;
  }
  return o;
}
const STRIP = [['#F3D9E4', '#C2578E'], ['#FBE3B8', '#E8833A'], ['#D7E8DA', '#4E9B74'], ['#E4DDF0', '#8A6BB5']];
const strip = (x, y, rot, dip, s) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><rect x="-15" y="-214" width="54" height="460" rx="14" fill="${C.depth}" opacity=".16"/><rect x="-27" y="-230" width="54" height="460" rx="14" fill="#fff"/>${STRIP.map(([a, b], i) => `<rect x="-19" y="${40 + i * 46}" width="38" height="36" rx="7" fill="${a}"/><rect x="-19" y="${40 + i * 46}" width="38" height="36" rx="7" fill="${b}" opacity="${p(dip, i * 0.18, i * 0.18 + 0.4)}"/>`).join('')}</g>`;
const bottle = (x, y, rot, s) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M-95 -70Q-95 -120 -45 -120H45Q95 -120 95 -70V120Q95 150 65 150H-65Q-95 150 -95 120Z" fill="#fff"/><rect x="-36" y="-168" width="72" height="54" rx="12" fill="${C.depth}"/><rect x="-95" y="-20" width="190" height="104" fill="${C.ocean}"/>${text(0, 28, 'Liquid', 40, C.white, { a: 'middle' })}${text(0, 66, 'chlorine', 40, C.white, { a: 'middle' })}</g>`;
const tick = (x, y, r, k) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${C.ocean}" stroke-width="5"/>${k > 0 ? `<g transform="translate(${x} ${y}) scale(${back(k, 2.4)})"><circle r="${r + 2}" fill="${C.ocean}"/><path d="M${-r * 0.45} ${r * 0.02}L${-r * 0.1} ${r * 0.38}L${r * 0.48} ${-r * 0.34}" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></g>` : ''}`;
// A white card that pops in and stays until its step is over.
function card(t, a, b, x, y, w, h, inner, { fill = C.white, r = 36 } = {}) {
  if (t < a || t > b + 0.25) return '';
  const k = back(p(t, a, a + 0.42), 1.4); const e = p(t, b, b + 0.25);
  return `<g transform="translate(${x + w / 2} ${y + h / 2 + (1 - k) * 90 - inn(e) * 40}) scale(${mix(0.85, 1, k)}) translate(${-w / 2} ${-h / 2})" opacity="${Math.min(1, p(t, a, a + 0.15)) * (1 - e)}"><rect x="9" y="12" width="${w}" height="${h}" rx="${r}" fill="${C.depth}" opacity=".18"/><rect width="${w}" height="${h}" rx="${r}" fill="${fill}"/>${inner}</g>`;
}
// The app's swim answer in its own label.
function swimCall(t, a, b, x, y, s, ok, size = 52) {
  return card(t, a, b, x, y, wide(s, size) + 128, 108, `<circle cx="56" cy="54" r="25" fill="${ok ? C.good : C.bad}"/><path d="${ok ? 'M44 55L53 64L69 45' : 'M46 44L66 64M66 44L46 64'}" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>${text(98, 72, s, size, ok ? C.good : C.bad)}`, { fill: ok ? C.goodBg : C.badBg, r: 26 });
}
const gauge = (x, y, size, score) => { const r = size * 35 / 88; const w = size * 8 / 88; const L = TAU * r; const col = score >= 80 ? C.good : '#915908'; return `<g transform="translate(${x} ${y})"><circle r="${size / 2}" fill="#fff"/><circle r="${r}" fill="none" stroke="${C.track}" stroke-width="${w}"/><circle r="${r}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${L * score / 100} ${L}" transform="rotate(-90)"/>${text(0, size * 0.075, Math.round(score), size * 0.34, col, { a: 'middle' })}${text(0, size * 0.235, '/ 100', size * 0.135, C.mid, { a: 'middle', w: 500 })}</g>`; };

/* ---------- Running a drawing ---------- */
// Calls draw(clock, seconds since the last frame) while it is on screen and
// draw() says there is more to come. wake() starts it again.
function run(svg, draw, onSeen) {
  let seen = false; let raf = 0; let last = 0; let clock = 0;
  const frame = (now) => {
    raf = 0; const dt = cl((now - last) / 1000, 0, 0.12); last = now; clock += dt;
    if (draw(clock, dt) && seen) raf = requestAnimationFrame(frame);
  };
  const wake = () => { if (seen && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  new IntersectionObserver((entries) => {
    const e = entries[entries.length - 1]; seen = e.isIntersecting;
    if (seen) wake(); else { cancelAnimationFrame(raf); raf = 0; }
    if (e.intersectionRatio >= 0.6) onSeen?.();
  }, { threshold: [0, 0.6] }).observe(svg);
  return wake;
}
// Tap the water and it splashes. Returns a function that draws the splashes.
function splashOnTap(svg, inWater, r, wake) {
  let taps = [];
  svg.addEventListener('click', (e) => {
    if (calm.matches) return;
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    if (!inWater(at.x, at.y)) return;
    taps.push({ x: at.x, y: at.y, a: 0, seed: Math.round(at.x) }); used(svg.id); wake();
  });
  return (dt) => { taps = taps.filter((s) => (s.a += dt) < SPLASH); return taps.map((s) => splash(s.a, s.x, s.y, r, 10, s.seed, 0.9)).join(''); };
}
// One count per drawing per visit, so we can see which ones people play with.
const counted = new Set();
function used(name) {
  if (counted.has(name) || typeof window.gtag !== 'function') return;
  counted.add(name); window.gtag('event', 'drawing_used', { drawing: name });
}

/* ---------- 1. The swimmers in the dose check ---------- */
function dosePool() {
  const svg = $('dip-pool'); const verdict = $('verdict'); const say = $('dip-say');
  if (!svg || !verdict) return;
  const W = 720; const H = 216; const EDGE = 82; const R = 31;
  const crew = [[86, 104, 150], [218, 232, 172], [352, 366, 144], [486, 500, 174], [624, 622, 148]].map(([dx, x, y]) => ({ dx, x, y, k: 0, wait: 0, hit: 9 }));
  const good = () => verdict.dataset.tone === 'good';
  let goal = good() ? 1 : 0; let drift = 0; let busy = 0;
  const draw = (clock, dt) => {
    let moving = false; let deckTop = ''; let low = '';
    crew.forEach((s, i) => {
      if (s.wait > 0) { s.wait -= dt; moving = true; } else if (s.k !== goal) {
        s.k = cl(s.k + (goal ? 1 : -1) * dt / 0.5); moving = true;
        if (s.k === 1) s.hit = 0;
      }
      s.hit += dt; if (s.hit < SPLASH) moving = true;
      const hop = 4 * s.k * (1 - s.k); const inWater = s.k === 1;
      const x = mix(s.dx, s.x, s.k) + (inWater ? 5 * Math.sin(drift * 1.5 + i) : 0); const y = mix(42, s.y, s.k) - hop * 34 + (inWater ? 4 * Math.sin(drift * 1.8 + i * 2) : 0);
      const g = `<g transform="translate(${x} ${y}) rotate(${(goal ? 1 : -1) * hop * 40}) scale(${1 + hop * 0.35})">${inWater ? `<circle r="${R + 4}" fill="none" stroke="${C.light}" stroke-width="4"/>` : ''}${swimmer(i, R)}</g>`;
      if (inWater) low += g; else deckTop += g;
      low += splash(s.hit, s.x, s.y, 27, 8, i + 2, 0.7);
    });
    // The water keeps rocking for a moment after the last one is in, then rests.
    busy = moving ? 1.6 : Math.max(0, busy - dt); drift += dt * cl(busy);
    const tapped = taps(dt); if (tapped) busy = Math.max(busy, 0.2);
    svg.innerHTML = `<rect width="${W}" height="${H}" fill="${C.deck}"/><path d="M-9 ${EDGE}C150 ${EDGE - 10} 270 ${EDGE + 9} 400 ${EDGE}S620 ${EDGE - 9} ${W + 9} ${EDGE + 3}V${H + 9}H-9Z" fill="${C.pool}" stroke="#fff" stroke-width="9"/>${waves([[150, 130, 2], [292, 120, 2], [416, 196, 3], [560, 116, 2], [36, 196, 3], [668, 200, 2]], drift, 5)}${low}${tapped}${deckTop}`;
    return moving || busy > 0;
  };
  const wake = run(svg, draw);
  const taps = splashOnTap(svg, (x, y) => y > EDGE, 24, wake);
  const settle = () => {
    goal = good() ? 1 : 0;
    say.textContent = goal ? 'In they go. Someone still has to watch them.' : 'They jump in when the call is good.';
    crew.forEach((s, i) => { s.wait = i * 0.09; if (calm.matches) { s.k = goal; s.wait = 0; s.hit = 9; } });
    if (calm.matches) draw(0, 0); else wake();
  };
  new MutationObserver(() => { if ((good() ? 1 : 0) !== goal) settle(); }).observe(verdict, { attributes: true, attributeFilter: ['data-tone'] });
  settle(); draw(0, 0);
  $('check').addEventListener('change', () => used(svg.id));
}

/* ---------- 2. Test it, fix it, prove it ---------- */
function howFilm() {
  const box = $('how-film'); if (!box) return;
  const svg = box.querySelector('svg'); const steps = [...box.querySelectorAll('[data-step]')]; const pause = box.querySelector('[data-pause]');
  const before = doseCheck({ volumeL: 50000, pH: 7.4, freeChlor: 0.8, alkalinity: 70 });
  const after = doseCheck({ volumeL: 50000, pH: 7.4, freeChlor: 2, alkalinity: 100 });
  const jobs = [...before.steps.map((s) => `${s.amount} ${s.product}`), 'Test again'];
  const ENDS = [0, 4.9, 10.1, 15.4]; const LAST = ENDS[3];
  const POOL = 'M-40 96C140 50 300 104 480 84C680 60 840 104 1040 76V770C900 806 760 762 560 786C360 810 180 764 -40 792Z';
  const jobsW = Math.max(600, ...jobs.map((s) => wide(s, 46) + 170));
  const rows = (list) => list.map((s, i) => `${i ? `<path d="M40 ${i * 122}H560" stroke="${C.track}" stroke-width="4"/>` : ''}${s}`).join('');
  const tag = (y, s, ok) => `<rect x="424" y="${y + 28}" width="136" height="66" rx="18" fill="${ok ? C.goodBg : C.badBg}"/>${text(492, y + 75, s, 42, ok ? C.good : C.bad, { a: 'middle' })}`;

  let t = LAST; let stop = LAST; let playing = false; let drift = 0;
  const scene = (tapped = '') => {
    const [, one, two] = ENDS;
    let o = `<rect width="1000" height="860" fill="${C.sun}"/><path d="${POOL}" fill="${C.pool}" stroke="#fff" stroke-width="18"/>${waves([[60, 540, 3], [330, 640, 3], [640, 180, 3], [820, 720, 3], [120, 720, 3], [560, 500, 2], [900, 420, 2], [470, 740, 2]], drift, 11)}`;
    // The pool ring drifts through the first two steps, then grows to carry the score.
    const g = io(p(t, two + 0.2, two + 1)); const roll = io(p(t, two + 0.9, two + 2.1)); const hit = two + 2.1;
    const rx = mix(800, 790, g) + 7 * Math.sin(drift * 0.9); const ry = mix(650, 360, g) + 6 * Math.sin(drift * 1.2 + 1); const R = mix(92, 186, back(g, 1.1));
    const kick = t > hit ? Math.exp(-(t - hit) * 4) * Math.sin((t - hit) * 15) * 0.06 : 0;
    o += splash(t - hit, rx, ry, 170, 16, 9, 0.9);
    o += `<g transform="translate(${rx} ${ry}) scale(${1 + kick})"><circle r="${R * 1.05}" fill="none" stroke="${C.light}" stroke-width="9"/>${floatRing(R, drift * 9 + roll * 120)}</g>`;
    if (g > 0.4) o += `<g opacity="${p(g, 0.4, 0.7)}">${gauge(rx, ry, R * 1.17 * (1 + kick), mix(before.score, after.score, roll))}</g>`;
    // Two swimmers get in once the call is good.
    [[215, 530], [440, 556]].forEach(([x, y], i) => {
      const a = two + 3 + i * 0.2; const k = p(t, a, a + 0.4); if (k <= 0) return;
      o += `<g transform="translate(${x + 6 * Math.sin(drift * 1.4 + i)} ${y - (1 - inn(k)) * 260}) scale(${mix(1.5, 1, inn(k))})" opacity="${Math.min(1, k * 3)}">${k >= 1 ? `<circle r="67" fill="none" stroke="${C.light}" stroke-width="7"/>` : ''}${swimmer(i + 1, 60)}</g>${splash(t - a - 0.38, x, y, 56, 9, i + 4, 0.7)}`;
    });
    o += tapped;
    o += `${umbrella(934, 40, 118, 7 * Math.sin(drift * 0.7))}<g fill="${C.leaf}"><circle cx="984" cy="812" r="58"/><circle cx="918" cy="846" r="42"/><circle cx="14" cy="836" r="52"/></g>`;
    // 1. Dip the strip, read the water.
    if (t < one + 0.3) {
      const k = out(p(t, 0.2, 0.8)); const e = inn(p(t, one - 0.35, one + 0.25));
      o += ripple(812, 520, 44, p(t, 0.8, 1.7)) + ripple(812, 520, 44, p(t, 1.05, 2)) + strip(800, 330 - (1 - k) * 640 - e * 640, 8, p(t, 0.95, 1.7), 0.86);
    }
    const seen = (i) => p(t, 1.9 + i * 0.28, 2.2 + i * 0.28);
    o += card(t, 1.6, one, 56, 70, 600, 366, rows([['Chlorine', '0.8', 'Low'], ['Alkalinity', '70', 'Low'], ['pH', '7.4', 'Good']].map(([a, b, c], i) => `<g opacity="${seen(i)}">${text(40, i * 122 + 79, a, 50, C.depth, { w: 600 })}${text(396, i * 122 + 82, b, 60, c === 'Low' ? C.bad : C.good, { a: 'end' })}${tag(i * 122, c, c !== 'Low')}</g>`)));
    o += swimCall(t, 3, one, 56, 476, before.title.replace("'", '’'), false);
    // 2. Add what it says, one thing at a time, and tick it off.
    o += card(t, one + 0.2, two, 56, 70, jobsW, 366, rows(jobs.map((s, i) => tick(76, i * 122 + 61, 32, p(t, one + 1 + i * 1.35, one + 1.3 + i * 1.35)) + text(130, i * 122 + 78, s, 46, C.depth))));
    if (t > one && t < two) {
      const k = back(p(t, one + 1, one + 1.5), 1.2); const e = inn(p(t, one + 3, one + 3.4)); const pour = p(t, one + 1.7, one + 1.85) * (1 - p(t, one + 2.75, one + 2.9)); const tilt = -62 * io(p(t, one + 1.5, one + 1.8)) * (1 - p(t, one + 2.75, one + 3));
      if (pour > 0) o += `<path d="M752 330Q722 340 720 560" stroke="${C.mist}" stroke-width="${24 * pour}" fill="none" stroke-linecap="round"/>${ripple(720, 562, 34, (t * 1.6) % 1, C.white)}${ripple(720, 562, 34, (t * 1.6 + 0.5) % 1, C.white)}`;
      o += bottle(884 + (1 - k) * 360 + e * 360, 330, tilt, 0.74);
    }
    // 3. The next test, saved beside the last one.
    o += card(t, two + 0.5, 99, 56, 70, 520, 366, `${text(40, 76, 'Your water record', 42, C.mid, { w: 600 })}${[['4 Jan', '0.8 ppm', false], ['5 Jan', '2.0 ppm', true]].map(([d, v, ok], i) => `<g opacity="${p(t, two + 0.8 + i * 1.3, two + 1.1 + i * 1.3)}"><path d="M40 ${112 + i * 122}H480" stroke="${C.track}" stroke-width="4"/>${text(40, 190 + i * 122, d, 48, C.depth, { w: 600 })}${text(480, 190 + i * 122, v, 54, ok ? C.good : C.bad, { a: 'end' })}</g>`).join('')}`);
    o += swimCall(t, two + 2.5, 99, 56, 640, after.title, true);
    svg.innerHTML = o;
  };
  const label = () => {
    const now = t >= ENDS[2] ? 2 : t >= ENDS[1] ? 1 : 0;
    steps.forEach((b, i) => b.setAttribute('aria-pressed', String(i === now)));
    pause.textContent = playing ? 'Pause' : t >= LAST ? 'Play it again' : 'Play';
  };
  const draw = (clock, dt) => {
    if (playing) { t = Math.min(stop, t + dt); drift += dt; if (t >= stop) playing = false; }
    const tapped = taps(dt); scene(tapped); label();
    return playing || Boolean(tapped);
  };
  const play = (from, to) => { t = from; stop = to; playing = true; begun = true; wake(); label(); };
  let begun = false;
  const wake = run(svg, draw, () => { if (!begun && !calm.matches) play(0, LAST); });
  const taps = splashOnTap(svg, (x, y) => y > 90 && y < 780, 58, wake);
  steps.forEach((b, i) => b.addEventListener('click', () => {
    used('how-film'); begun = true;
    // A step stops just before its cards leave, so it can be read.
    const end = i === 2 ? LAST : ENDS[i + 1] - 0.4;
    if (calm.matches) { playing = false; t = end; scene(); label(); } else play(ENDS[i], end);
  }));
  pause.addEventListener('click', () => {
    used('how-film'); begun = true;
    if (playing) { playing = false; label(); } else play(t >= LAST ? 0 : t, LAST);
  });
  scene(); label(); box.hidden = false; box.previousElementSibling?.remove();
}

/* ---------- 3. A hot week ---------- */
function hotWeek() {
  const svg = $('week-pool'); const form = $('week'); if (!svg || !form) return;
  const TOP = [36, 38, 39, 41, 38, 34]; const PPM = [3, 2.4, 1.8, 1.2, 0.8, 2.4];
  const checks = PPM.map((freeChlor) => doseCheck({ volumeL: 50000, pH: 7.4, freeChlor, alkalinity: 100 }));
  const dose = checks[4].steps[0]; const days = [...form.querySelectorAll('[name=day]')]; const pause = $('week-play');
  const H = 430; const SURF = 236; let W = 1200;
  let day = 0; let t = 9; let drift = 0; let from = 0.5; let told = 0; let auto = false; let begun = false;
  // Saturday starts on Friday evening: pour, night, then the morning's test.
  const night = () => (day === 5 ? 1.7 : 0); const length = () => (day === 5 ? 5 : day === 4 ? 2.6 : 2.4); const hold = () => (day === 5 ? 5 : day === 4 ? 3 : 1.25);
  const jumps = () => (checks[day].tone !== 'good' ? [] : (day === 5 ? [[3, 1, -150, 1], [3.3, -1, 130, 2], [3.6, 1, 0, 4]] : [[0.75, day % 2 ? -1 : 1, day % 2 ? 130 : -140, day]]));

  const tell = () => {
    if (told === day) return; told = day; const r = checks[day]; const ok = r.tone === 'good';
    $('week-ppm').textContent = PPM[day].toFixed(1); $('week').dataset.tone = r.tone; $('week-call').textContent = r.title;
    $('week-say').textContent = day === 5 ? `${dose.amount} of ${dose.product} went in last night. This morning's test is back in range.` : ok ? `${TOP[day]}° and crystal clear.` : `${TOP[day]}° and still crystal clear. But under 1 ppm there isn't enough chlorine to sanitise the water.`;
  };
  const kid = ([a, dir, x, i], cx) => {
    const k = p(t, a, a + 0.6); if (k <= 0 || k >= 1) return ''; const s = 0.62;
    return `<g transform="translate(${mix(cx + x - dir * 330, cx + x, k)} ${SURF - 20 - 170 * 4 * k * (1 - k) * 0.8 + k * 40 + (1 - k) * 60}) rotate(${dir * k * 200}) scale(${s})"><circle r="52" fill="${[C.ocean, C.leaf, C.depth][i % 3]}"/><path d="M-34 -6Q0 34 34 -6" stroke="${SKIN[i % 5]}" stroke-width="22" fill="none" stroke-linecap="round"/><circle cy="-50" r="34" fill="${SKIN[i % 5]}"/><path d="M-34 -52A34 34 0 0 1 34 -52Z" fill="${HAIR[(i * 3 + 1) % 5]}"/></g>`;
  };
  const spray = (a, x) => { if (a < 0 || a > 1) return ''; let o = ''; for (let i = 0; i < 12; i++) { const q = (i / 11 - 0.5) * 2; const u = a / (0.5 + 0.35 * rnd(i + x)); if (u < 1) o += `<circle cx="${x + q * 95 * u}" cy="${SURF - (95 + 80 * rnd(i * 3 + x)) * 4 * u * (1 - u) * (1 - 0.45 * Math.abs(q))}" r="${(5 + 7 * rnd(i * 7 + x)) * (1 - 0.3 * u)}" fill="${i % 3 ? C.white : C.light}"/>`; } return o; };

  const scene = (tapped = []) => {
    const cx = W / 2; const n = night(); const set = p(t, n, n + 0.35); const rise = p(t, n + 0.4, n + 0.95);
    const u = set < 1 ? mix(from, 1.05, inn(set)) : mix(-0.05, 0.5, out(rise)); const th = Math.PI * (1 - u); const A = Math.min(W * 0.6, 620);
    let o = `<rect width="${W}" height="${H}" fill="${C.sun}"/><g transform="translate(${cx + A * Math.cos(th)} ${SURF + 80 - 206 * Math.sin(th)}) rotate(${drift * 14})"><circle r="58" fill="#fff"/>${[...Array(12)].map((_, i) => `<path d="M0 -76V-98" transform="rotate(${i * 30})" stroke="#fff" stroke-width="10" stroke-linecap="round"/>`).join('')}</g>`;
    const leaps = jumps(); leaps.forEach((j) => { o += kid(j, cx); });
    const knocks = [...leaps.map(([a, , x]) => [t - a - 0.6, cx + x]), ...tapped.map((s) => [s.a, s.x])];
    let d = `M-10 ${SURF}`;
    for (let x = 0; x <= W + 20; x += 20) { let y = SURF + 5 * Math.sin(x / 60 + drift * 2.2) + 3 * Math.sin(x / 26 - drift * 3); knocks.forEach(([k, at]) => { if (k > 0 && k < 1.4) y += Math.exp(-k * 3) * 26 * Math.cos(k * 13) * Math.exp(-(((x - at) / 90) ** 2)); }); d += `L${x} ${y.toFixed(1)}`; }
    o += `<path d="${d}V${H}H-10Z" fill="${C.pool}"/><path d="${d}" fill="none" stroke="${C.mist}" stroke-width="8"/><path d="M0 ${H - 62}C${W * 0.22} ${H - 62} ${W * 0.38} ${H - 60} ${W * 0.52} ${H - 34}S${W * 0.8} ${H - 6} ${W} ${H - 6}V${H}H0Z" fill="${C.sand}"/>`;
    const spots = []; for (let x = 40, i = 0; x < W - 60; x += 190, i++) spots.push([x + (i % 2) * 50, SURF + 50 + (i * 37) % 72, 2 + (i % 2)]);
    o += waves(spots, drift, 7);
    o += `<g transform="translate(${cx + Math.min(330, W * 0.33) + 7 * Math.sin(drift)} ${SURF + 3 * Math.sin(drift * 2)}) rotate(${4 * Math.sin(drift * 1.7)}) scale(.56)"><rect x="-115" y="-38" width="230" height="66" rx="33" fill="#fff"/>${[-78, 0, 78].map((x) => `<rect x="${x - 20}" y="-38" width="40" height="66" fill="${C.ocean}"/>`).join('')}</g>`;
    knocks.forEach(([k, x]) => { o += spray(k, x); });
    if (day === 5 && t < 2) {
      const k = back(p(t, 0, 0.4), 1.2); const e = inn(p(t, 1.55, 1.9)); const pour = p(t, 0.65, 0.8) * (1 - p(t, 1.4, 1.5)); const tilt = -62 * io(p(t, 0.45, 0.75)) * (1 - p(t, 1.4, 1.6));
      if (pour > 0) o += `<path d="M${cx - 84} 124Q${cx - 104} 130 ${cx - 106} ${SURF + 4}" stroke="${C.mist}" stroke-width="${14 * pour}" fill="none" stroke-linecap="round"/>${ripple(cx - 106, SURF + 4, 16, (t * 1.8) % 1, C.white)}`;
      o += bottle(cx + 6 + (1 - k) * (W / 2 + 90) + e * (W / 2 + 90), 122, tilt, 0.5);
    }
    svg.innerHTML = o;
  };
  // Screen readers hear a day when it is picked, not while the week plays itself.
  const now = form.querySelector('.week-now');
  const label = () => { pause.textContent = auto ? 'Pause' : 'Play the week'; now.setAttribute('aria-live', auto ? 'off' : 'polite'); };
  const show = (n) => { from = day === n && t < 1 ? from : 0.5; day = n; t = 0; days[n].checked = true; if (calm.matches) { t = 9; tell(); scene(); } else wake(); };
  const draw = (clock, dt) => {
    t += dt; if (t >= night() + 0.36) tell();
    if (auto && t >= hold()) { if (day < 5) show(day + 1); else { auto = false; label(); } }
    const moving = t < length() || auto; const live = splashes(dt); drift += dt * (moving ? cl(auto ? 1 : length() - t + 0.2) : live.length ? 0.6 : 0);
    scene(live); return moving || live.length > 0;
  };
  const wake = run(svg, draw, () => { if (!begun && !calm.matches) { begun = true; auto = true; show(0); label(); } });
  let marks = [];
  const splashes = (dt) => { marks = marks.filter((s) => (s.a += dt) < 1.4); return marks; };
  svg.addEventListener('click', (e) => { if (calm.matches) return; const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); if (at.y > SURF - 30) { marks.push({ x: at.x, a: 0 }); used(svg.id); wake(); } });
  form.addEventListener('change', (e) => { begun = true; auto = false; label(); used(svg.id); show(days.indexOf(e.target)); });
  form.addEventListener('submit', (e) => e.preventDefault());
  pause.addEventListener('click', () => { begun = true; used(svg.id); if (auto) auto = false; else { auto = true; show(day === 5 ? 0 : day); } label(); });
  const fit = () => { const b = svg.getBoundingClientRect(); if (!b.height) return; W = Math.round(b.width * H / b.height); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); scene(marks); };
  new ResizeObserver(fit).observe(svg);
  pause.hidden = calm.matches; label(); fit();
}

// The card widths are measured in Inter Tight, so wait for it (or its fallback).
const ready = document.fonts?.load ? Promise.race([document.fonts.load('800 40px "Inter Tight"'), new Promise((r) => { setTimeout(r, 1500); })]) : Promise.resolve();
ready.catch(() => {}).then(() => { for (const start of [dosePool, howFilm, hotWeek]) { try { start(); } catch (e) { console.error(e); } } });
