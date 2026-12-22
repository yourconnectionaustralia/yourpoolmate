// File: src/components/HomeCards.jsx
//
// Cards for the Health Score home screen: today's next job
// one tap away, the last 30 days, this month's conditions, stock running
// low, and the owner's pinned shortcuts.

import { CollapseButton, useCollapsed } from '../app/collapse.jsx';
import { Icon, NAV_ICONS } from '../app/icons.jsx';
import { BigButton } from '../app/BigButton.jsx';
import { everydayName, isBuyable } from '../lib/plan.js';
import { periodWindow, scoreSummary, spendTotal, spendBuckets, formatAud, productName } from '../lib/shed.js';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// What to do next, as one big button. The jobs are ticked off on the Plan
// screen, where each one sits beside its safety note.
export function NextJob({ plan, next, doneCount, done = {}, skipped = {}, passed = {}, shopCount, onOpenPlan, onOpenShop, onLogTest }) {
  if (plan.rain) {
    return <BigButton icon={Icon.testTube} title="Test the water" note="Your jobs are on hold until you do" onClick={onLogTest} />;
  }
  if (next) {
    const option = next.options[0];
    const left = plan.steps.filter((s) => !done[s.key] && !skipped[s.key] && !passed[s.key]).length;
    const first = option && isBuyable(option) ? `${option.amount} ${everydayName(option.name)}` : next.action.toLowerCase().replace(/\bph\b/, 'pH');
    return <BigButton icon={NAV_ICONS.plan} title="See today's jobs" note={left > 1 ? `${count(left, 'job')}. First up: ${first}` : `Just one: ${first}`} onClick={onOpenPlan} />;
  }
  if (shopCount > 0) {
    return <BigButton icon={NAV_ICONS.shop} title="Open the shopping list" note={`${count(shopCount, 'item')}. The rest waits on a shop run`} onClick={onOpenShop} />;
  }
  if (plan.steps.length > 0) {
    return <BigButton icon={Icon.testTube} title="Log the re-test" note={doneCount > 0 ? 'About 24 hours after the last job' : 'You skipped every job. A new test updates the list'} onClick={onLogTest} />;
  }
  return null;
}

function Change({ delta, goodWhen, label }) {
  if (delta == null) return null;
  if (Math.abs(delta) < 0.5) return <p className="teaser-change">Same as the {label}</p>;
  const up = delta > 0;
  const good = (up ? 'up' : 'down') === goodWhen;
  return (
    <p className={`teaser-change ${good ? 'is-good' : 'is-warn'}`}>
      <span aria-hidden="true">{up ? '▲' : '▼'}</span> {up ? 'Up' : 'Down'} {Math.abs(Math.round(delta))} on the {label}
    </p>
  );
}

export function ThirtyDays({ tests, events, onOpen }) {
  const [collapsed, toggle] = useCollapsed('thirty-days');
  if (!tests.length) return null;
  const now = new Date();
  const { current, previous } = periodWindow('30d', 0, now);
  const score = scoreSummary(tests, current, previous);
  const spend = spendTotal(events, current);
  const before = spendTotal(events, previous);
  const buckets = spendBuckets(events, '30d', current);
  const max = Math.max(1, ...buckets.map((b) => b.doses));
  // One test and no doses repeats the score above: nothing to show yet.
  if (score.tests < 2 && spend.doses === 0) return null;
  const hasDoses = spend.doses > 0;
  return (
    <section className="card-section teaser" aria-labelledby="teaser-title">
      <div className="teaser-head">
        <h2 id="teaser-title" className="plan-h2">Last 30 days</h2>
        {!collapsed && <button className="link-btn" onClick={() => onOpen('history')}>Chemistry log</button>}
        <CollapseButton collapsed={collapsed} onToggle={toggle} name="Last 30 days" controls="teaser-body" />
      </div>
      {!collapsed && (<div id="teaser-body">
      <div className="teaser-grid">
        <div>
          <p className="teaser-label">Average score</p>
          <p className="teaser-number">{score.average ?? 'None'}</p>
          {score.change != null
            ? <Change delta={score.change} goodWhen="up" label="30 days before" />
            : <p className="teaser-change">{score.tests} test{score.tests === 1 ? '' : 's'}</p>}
        </div>
        {hasDoses && (
          <div>
            <p className="teaser-label">Doses added</p>
            <p className="teaser-number">{spend.doses}</p>
            <Change delta={spend.doses - before.doses} goodWhen="down" label="30 days before" />
          </div>
        )}
      </div>
      {spend.aud > 0 && (
        <p className="teaser-spend">
          {formatAud(spend.aud)} spent, from prices you entered.{' '}
          <button className="link-btn" onClick={() => onOpen('costs')}>Costs</button>
        </p>
      )}
      {hasDoses && (
        <>
          <div className="teaser-bars" aria-hidden="true">
            {buckets.map((b, i) => (
              <span key={b.label} className={i === buckets.length - 1 ? 'is-now' : ''} style={{ height: `${b.doses > 0 ? Math.max(10, (b.doses / max) * 100) : 5}%` }} />
            ))}
          </div>
          <p className="plan-small">Doses you marked as added, week by week.</p>
        </>
      )}
      </div>)}
    </section>
  );
}

// How long to run the pump. The month's average temperature and UV used to sit
// here too; real weather has its own card now (James, 15 Dec 2026). Those
// averages still set the chlorine aim in lib/plan.js, they just aren't shown.
export function PumpHours({ climate, pumpHours, volumeL, turnover }) {
  const [collapsed, toggle] = useCollapsed('pump-hours');
  return (
    <section className="card-section pump-hours" aria-label="Pump hours">
      <div className="section-head">
        <h2 className="plan-h2">{pumpHours ? `Pump: ${pumpHours} hours a day` : `Pump: ${climate.pumpHours} a day in ${climate.season.toLowerCase()}`}</h2>
        <CollapseButton collapsed={collapsed} onToggle={toggle} name="Pump hours" controls="pump-hours-body" />
      </div>
      {!collapsed && (
        <div id="pump-hours-body">
          {volumeL > 0 && turnover > 0 && <p>One turnover of your pool takes about {turnover} hours at a typical 200 L a minute.</p>}
          <p>Got rooftop solar? Run the pump through the middle of the day, when your panels are making the most.</p>
        </div>
      )}
    </section>
  );
}

export function LowStock({ items, onOpen }) {
  if (!items.length) return null;
  return (
    <div className="callout callout-action" role="status">
      <div className="callout-body">
        <strong>Running low:</strong>{' '}
        {items.map((i) => `${i.name} (${i.label}, about ${i.weeksLeft < 1 ? 'under a week' : `${i.weeksLeft} weeks`} left)`).join('; ')}.
        <div style={{ marginTop: 10 }}>
          <button className="btn btn-primary btn-sm" onClick={() => onOpen('shop')}>Add to the shopping list</button>
        </div>
      </div>
    </div>
  );
}

// What is still to be bought, on the home screen so it is not forgotten.
export function ToBuy({ items = [], onOpen }) {
  const needed = items.filter((i) => i.status !== 'bought');
  if (!needed.length) return null;
  return (
    <div className="callout callout-action to-buy">
      <div className="callout-body">
        <strong>Reminder to buy</strong>
        <ul className="to-buy-list">
          {needed.slice(0, 3).map((i) => (
            <li key={i.id}>
              {i.quantityLabel ? `${i.quantityLabel} ` : ''}{productName(i.productKey, i.product)}
              {i.stepTitle && <span className="to-buy-why">{i.stepTitle}</span>}
            </li>
          ))}
        </ul>
        {needed.length > 3 && <p className="to-buy-why">and {needed.length - 3} more</p>}
        <button className="btn btn-primary btn-sm" onClick={() => onOpen('shop')}>Open the shopping list</button>
      </div>
    </div>
  );
}

// ── Pinned shortcuts ─────────────────────────────────────────

export const SHORTCUTS = [
  { view: 'plan', title: 'Plan', hint: "What to add, in order" },
  { view: 'shed', title: 'My Shed', hint: 'What you have on hand' },
  { view: 'shop', title: 'Shopping list', hint: 'What to pick up' },
  { view: 'costs', title: 'Costs', hint: 'What you paid' },
  { view: 'history', title: 'Chemistry log', hint: 'Tests, doses, the record' },
  { view: 'setup', title: 'Pool setup', hint: 'Litres, surface, pump hours' },
  { view: 'equipment', title: 'Equipment', hint: 'Pump, filter, chlorinator' },
  { view: 'schedule', title: 'Seasonal tips', hint: 'What changes this season' },
  { view: 'fixer', title: 'Problem fixer', hint: 'Green, cloudy, eyes, foam' },
  { view: 'chat', title: 'Ask Mate', hint: 'Ask a pool question' },
  { view: 'profile', title: 'Profile', hint: 'Membership, reminders, data' },
];

// Not Plan: Today's big button and the bottom bar both open it (Dec 2026).
export const DEFAULT_PINS = ['shed', 'shop', 'costs'];
export const PIN_CAP = 6;

export function cleanPins(pins) {
  const known = new Set(SHORTCUTS.map((s) => s.view));
  const out = [];
  for (const p of Array.isArray(pins) ? pins : DEFAULT_PINS) {
    if (known.has(p) && !out.includes(p)) out.push(p);
    if (out.length >= PIN_CAP) break;
  }
  return out;
}

export function togglePin(pins, view) {
  if (pins.includes(view)) return { pins: pins.filter((p) => p !== view), notice: null };
  if (pins.length >= PIN_CAP) return { pins, notice: `You have ${PIN_CAP} shortcuts pinned. Unpin one to add another.` };
  return { pins: [...pins, view], notice: null };
}

export function Shortcuts({ pins, onOpen, badges = {} }) {
  const list = pins.map((p) => SHORTCUTS.find((s) => s.view === p)).filter(Boolean);
  if (!list.length) return null;
  return (
    <nav className="shortcuts" aria-label="Your shortcuts">
      {list.map((s) => (
        <button key={s.view} className="shortcut" onClick={() => onOpen(s.view)} title={s.hint}>
          <span className="shortcut-icon" aria-hidden="true">{NAV_ICONS[s.view]}</span>
          <span className="shortcut-title">{s.title}</span>
          {badges[s.view] ? <span className="shortcut-badge" aria-label={`${badges[s.view]} waiting`}>{badges[s.view]}</span> : null}
        </button>
      ))}
    </nav>
  );
}
