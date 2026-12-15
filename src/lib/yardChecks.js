// File: src/lib/yardChecks.js
//
// Around the pool: four quick checks every pool needs, whatever gear it has.
// Two keep the water moving, two keep children out when nobody is watching.
//
// They work like the equipment care jobs (lib/equipmentCare.js): "Done" saves
// a pool event, so a gate check is dated and sits in the pool's record. These
// are reminders to look, not a compliance inspection, and the app never says
// a barrier complies. Which standard applies depends on the state and when the
// pool was built.

import { careStatus, CARE_PREFIX } from './equipmentCare.js';

export const YARD_CHECKS = [
  {
    key: 'gate', safety: true, label: 'Pool gate', doneTitle: 'Checked the pool gate', everyDays: 30,
    tip: 'Let go of it wide open, then resting on the latch. It should swing shut and latch by itself both times.',
  },
  {
    key: 'fence_line', safety: true, label: 'Fence line', doneTitle: 'Checked the fence line', everyDays: 30,
    tip: 'Keep 900 mm clear around the outside. Move pots, chairs, toys and branches a child could climb.',
  },
  {
    key: 'skimmer_basket', label: 'Skimmer basket', doneTitle: 'Emptied the skimmer basket', everyDays: 7,
    tip: 'A full basket starves the pump.',
  },
  {
    key: 'water_level', label: 'Water level', doneTitle: 'Checked the water level', everyDays: 7,
    tip: 'About halfway up the skimmer opening.',
  },
];

const SAFETY_TYPES = new Set(YARD_CHECKS.filter((c) => c.safety).map((c) => CARE_PREFIX + c.key));
const YARD_TYPES = new Set(YARD_CHECKS.map((c) => CARE_PREFIX + c.key));
export const isSafetyCheck = (type) => SAFETY_TYPES.has(type);
export const isYardCheck = (type) => YARD_TYPES.has(type);

// todo: never done, or due again. done: still inside its interval.
export function yardList(events, now = new Date()) {
  const rows = YARD_CHECKS.map((c) => careStatus(c, events, now));
  const todo = rows.filter((r) => r.state === 'never' || r.state === 'due');
  return { todo, done: rows.filter((r) => !todo.includes(r)) };
}

const DAY = 864e5;
const CERT_YEARS_VIC = 4;
const SOON_DAYS = 90;

const dateLabel = (d) => new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(d);

// What to say about the fence certificate. Victoria's four-year cycle is the
// only rule stated (Building Regulations 2018, checked Dec 2026); everywhere
// else the owner is sent to their council.
//   tone: quiet | soon | overdue
export function barrierNote(state, certDate, now = new Date()) {
  if (state !== 'VIC') {
    return { tone: 'quiet', text: 'Fence, inspection and registration rules differ by state. Your council can tell you which apply to your pool.', askDate: false };
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(certDate || ''));
  if (!m) {
    return { tone: 'quiet', text: 'In Victoria the barrier needs a new compliance certificate every 4 years. Add the date of yours and we will remind you here.', askDate: true };
  }
  const due = new Date(Date.UTC(Number(m[1]) + CERT_YEARS_VIC, Number(m[2]) - 1, Number(m[3])));
  const days = Math.ceil((due.getTime() - now.getTime()) / DAY);
  if (days < 0) return { tone: 'overdue', text: `Your fence certificate is more than 4 years old. Check the due date with your council.`, askDate: false };
  if (days <= SOON_DAYS) return { tone: 'soon', text: `Your next fence certificate is due around ${dateLabel(due)}. Book the inspection now, so there is time for any repairs. Your council's letter has the exact date.`, askDate: false };
  return { tone: 'quiet', text: `Next fence certificate due around ${dateLabel(due)}. Your council's letter has the exact date.`, askDate: false };
}
