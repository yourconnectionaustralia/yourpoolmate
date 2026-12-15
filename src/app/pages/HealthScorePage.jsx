import { useState, useEffect } from 'react';
import InstallGuide from '../../components/InstallGuide.jsx';
import { emptyTestHeadline } from '../../lib/emptyTestHeadline.js';
import { goodWaterLine, waterLooksGood } from '../../lib/goodWaterLine.js';
import { scoreChange } from '../../lib/scoreChange.js';
import { testPrompt } from '../../lib/testPrompt.js';
import { STATE_TIME_ZONE, turnoverHours } from '../../lib/plan.js';
import { LowStock, SWIM_PILL, Shortcuts, SwimCall, ThirtyDays, ThisMonth, ToBuy } from '../../components/HomeCards.jsx';
import { fmtReading, formatRelative, melbourneGreeting } from '../helpers.js';
import { Icon } from '../icons.jsx';
import { RainCard, YardChecks } from '../../components/YardCards.jsx';
import { WeatherCard } from '../weather/WeatherCard.jsx';
import { heavyRainSince, localDay } from '../../lib/weather.js';
import { HealthScoreRing } from '../visuals.jsx';
import { CollapseButton, useCollapsed } from '../collapse.jsx';

// ─────────────────────────────────────────────────────────────────
// HEALTH SCORE PAGE
// ─────────────────────────────────────────────────────────────────
// Melbourne civil time, refreshed each minute so a page left open crosses
// midday and 6pm without a reload.
function useHomeGreeting(user) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return melbourneGreeting(user, now);
}

// One card for the two "I'm stuck" ways out, instead of two separate links.
function NeedAHand({ onOpenFixer, onOpen }) {
  const [collapsed, toggle] = useCollapsed('need-a-hand');
  return (
    <section className="card hand-card" aria-labelledby="hand-title">
      <div className="section-head">
        <h2 id="hand-title">Need a hand?</h2>
        <CollapseButton collapsed={collapsed} onToggle={toggle} name="Need a hand" controls="hand-body" />
      </div>
      {!collapsed && (<div id="hand-body">
      <button className="hand-row" onClick={onOpenFixer}>
        <span className="hand-row-title">Water looking off?</span>
        <span className="hand-row-sub">Green, cloudy, stinging eyes, foam or stains: open the problem fixer.</span>
      </button>
      <button className="hand-row" onClick={() => onOpen('chat')}>
        <span className="hand-row-title">Ask Mate</span>
        <span className="hand-row-sub">Plain-English answers that know your pool's litres and readings.</span>
      </button>
      </div>)}
    </section>
  );
}

const STATE_TAG = { low: 'Low', high: 'High' };

// Readings as compact rows. Anything off target is always in view; the
// readings in range fold into one line the owner can open.
function Readings({ rows, combined, when }) {
  const [collapsed, toggle] = useCollapsed('readings');
  const off = rows.filter((r) => r.state === 'low' || r.state === 'high');
  const rest = rows.filter((r) => r.state !== 'low' && r.state !== 'high');
  const okNames = rest.filter((r) => r.state === 'ok').map((r) => r.short || r.name);
  const row = (r) => (
    <div key={r.key} className="reading-row">
      <div>
        <span className="reading-name">{r.name} {fmtReading(r.value, r.unit)}</span>
        <span className="reading-target">Target {r.target}</span>
      </div>
      <span className={`tag ${r.state === 'ok' ? 'tag-good' : r.state === 'none' ? 'tag-neutral' : 'tag-warn'}`}>
        {r.state === 'ok' ? '✓ Good' : r.state === 'none' ? 'Not tested' : STATE_TAG[r.state]}
      </span>
    </div>
  );
  return (
    <section className="card readings-card" aria-labelledby="readings-title">
      <div className="readings-head">
        <h2 id="readings-title">{off.length ? `${off.length} reading${off.length === 1 ? '' : 's'} off target` : 'All readings in range'}</h2>
        <p>{when}</p>
        <CollapseButton collapsed={collapsed} onToggle={toggle} name="readings" controls="readings-body" />
      </div>
      {!collapsed && (<div id="readings-body">
      {off.map(row)}
      {rest.length > 0 && (off.length > 0 ? (
        <details className="readings-more">
          <summary>{okNames.length ? `✓ ${okNames.join(', ')} in range` : `${rest.length} more`}</summary>
          {rest.map(row)}
        </details>
      ) : rest.map(row))}
      {combined != null && (
        <p className="plan-small" style={{ marginTop: 8 }}>Combined chlorine (total minus free): {combined} ppm.</p>
      )}
      </div>)}
    </section>
  );
}

export function HealthScorePage({
  testData, poolProfile, events = [], onLogFirst, onLogTest, user, reminderOffer = null, careDue = [], onOpenCare, onOpenFixer,
  plan, next, doneCount = 0, done = {}, skipped = {}, passed = {}, shopCount = 0, onAdded, onOpen, ctx, tests = [], low = [], pins = [], badges = {},
  afterTest = null, toBuy = [], retest = null, rain = null, onRain, onClearRain, onYardDone,
  weather = null, postcode = '',
}) {
  const greeting = useHomeGreeting(user);
  const lastTest = testData?.createdAt;
  const poolLabel = poolProfile
    ? `${poolProfile.name} · ${(poolProfile.volumeL ?? (poolProfile.volumeKl || 0) * 1000).toLocaleString('en-AU')} L`
    : null;
  const thisMonth = ctx && (
    <ThisMonth climate={ctx.climate} pumpHours={ctx.pumpHours} volumeL={ctx.volumeL} turnover={turnoverHours(ctx.volumeL)} />
  );

  const timeZone = STATE_TIME_ZONE[ctx?.climate.state] ?? 'Australia/Melbourne';
  const weatherCard = (
    <WeatherCard days={weather} postcode={postcode} timeZone={timeZone} tests={tests} onOpenProfile={() => onOpen('profile')} />
  );

  const yard = (
    <YardChecks events={events} state={ctx?.climate.stateKnown ? ctx.climate.state : null} certDate={poolProfile?.fenceCertDate} onDone={onYardDone} onOpenSetup={() => onOpen('setup')} />
  );

  // No test at all, or a saved test with no readings in it (a stored 0 that is
  // not bad water). Either way there is nothing to score, so no warning:
  // just offer the test.
  if (!testData || !plan || emptyTestHeadline(testData, poolProfile?.sanitiser)) {
    return (
      <div>
        <div className="home-head">
          <p className="home-greeting">{greeting}</p>
          <h1 className="page-title">Let's check the water</h1>
        </div>
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon">{Icon.flask}</div>
            <div className="empty-state-title">No test logged yet</div>
            <div className="empty-state-body">
              Clear water can still be short of chlorine. A two-minute test gives you the score, the swim call and a plan in grams and millilitres for your pool.
            </div>
            <button className="btn btn-primary" onClick={onLogTest || onLogFirst}>Log your first test</button>
          </div>
        </div>
        <ToBuy items={toBuy} onOpen={onOpen} />
        <Shortcuts pins={pins} onOpen={onOpen} badges={badges} />
        {weatherCard}
        {yard}
        {/* Green or cloudy before the first test? The fixer works without one. */}
        <NeedAHand onOpenFixer={onOpenFixer} onOpen={onOpen} />
        {thisMonth}
      </div>
    );
  }

  const score = plan.score;
  const tone = plan.swim.tone;
  // Green ring is 80+. The quiet line only shows when that score has nothing to add.
  const showQuietLine = waterLooksGood(score, plan.steps.length > 0) && plan.swim.tone === 'good';
  // Overdue: a banner with a button. Otherwise a quiet "next test due" line,
  // unless the good-water line under the score already says it.
  const prompt = testPrompt(lastTest);
  // A dose or shock with no test since is a more useful thing to say than "last tested".
  // Rain outranks it (src/lib/rain.js), and then the swim card asks for the test itself.
  // Did the last round of dosing pay off? Compared with the test before.
  const change = scoreChange(tests);

  return (
    <div>
      {/* Small greeting, then straight to the answer: can we swim? */}
      <div className="home-head">
        <p className="home-greeting">{greeting}</p>
        <h1 className="visually-hidden">Today: swim call and Health Score</h1>
        {poolLabel && <p className="home-pool">Tested {formatRelative(lastTest)} · {poolLabel}</p>}
      </div>

      {retest && !rain && (
        <div className="callout callout-info test-prompt" role="status">
          <span className="callout-icon" style={{ color: 'var(--blue)', display: 'inline-flex' }}>{Icon.info}</span>
          <div className="callout-body">
            <strong>{retest.title}.</strong> {retest.body}
            <div style={{ marginTop: 10 }}>
              <button className="btn btn-primary btn-sm" onClick={onLogTest || onLogFirst}>Test water</button>
            </div>
          </div>
        </div>
      )}

      {!retest && !rain && prompt?.kind === 'stale' && (
        <div className="callout callout-info test-prompt" role="status">
          <span className="callout-icon" style={{ color: 'var(--blue)', display: 'inline-flex' }}>{Icon.info}</span>
          <div className="callout-body">
            <strong>{prompt.title}.</strong> {prompt.body}
            <div style={{ marginTop: 10 }}>
              <button className="btn btn-primary btn-sm" onClick={onLogTest || onLogFirst}>Test water</button>
            </div>
          </div>
        </div>
      )}

      {/* What the owner said they could see. The readings cannot show green or
          cloudy water, so this sits above the score and does not change it. */}
      {plan.look && (
        <div className={`callout ${plan.look.tone === 'alert' ? 'callout-alert' : 'callout-action'}`} role="status">
          <span className="callout-icon" style={{ color: plan.look.tone === 'alert' ? 'var(--red)' : 'var(--amber)', display: 'inline-flex' }}>{Icon.alert}</span>
          <div className="callout-body">
            <strong>{plan.look.title}.</strong> {plan.look.body}
            <p className="plan-small" style={{ margin: '6px 0 0' }}>{plan.look.scoreNote ? `${plan.look.scoreNote} ` : ''}From your last test, logged {formatRelative(lastTest)}.</p>
            <div style={{ marginTop: 10 }}>
              <button className="btn btn-primary btn-sm" onClick={onOpenFixer}>Open the problem fixer</button>
            </div>
          </div>
        </div>
      )}

      {/* The swim call card. The verdict leads, the score ring sits beside it
          in the same status colour, and the next dose is one tap below, all in
          the first screen on a phone. Real weather has its own card below
          (src/app/weather); "This month" stays a labelled long-term average. */}
      <section className={`card swim-hero swim-hero-${tone}`} data-held={rain ? '' : undefined} data-tour="hero" aria-labelledby="swim-title">
        <div className="swim-hero-top">
          <HealthScoreRing score={score} size={104} />
          <div className="swim-hero-text">
            <span className={`swim-pill swim-pill-${tone}`}>{SWIM_PILL[tone] ?? 'Test first'}</span>
            <h2 id="swim-title" className="swim-title">{plan.swim.title}</h2>
            <p className="swim-detail">{plan.swim.detail}</p>
          </div>
        </div>
        {change && !rain && (
          <p className={`score-change score-change-${change.tone}`}>
            {change.tone !== 'same' && <span aria-hidden="true">{change.tone === 'up' ? '▲' : '▼'} </span>}
            {change.text}
          </p>
        )}
        {showQuietLine && <p className="score-quiet">{goodWaterLine(lastTest)}</p>}
        {!showQuietLine && !retest && !rain && prompt?.kind === 'upcoming' && <p className="score-next-test">{prompt.text}</p>}
        <SwimCall
          plan={plan}
          next={next}
          doneCount={doneCount}
          done={done}
          skipped={skipped}
          passed={passed}
          shopCount={shopCount}
          onAdded={onAdded}
          onOpenPlan={() => onOpen('plan')}
          onOpenShop={() => onOpen('shop')}
          onLogTest={onLogTest || onLogFirst}
          showHeader={false}
        />
      </section>

      <RainCard
        rain={rain}
        onRain={onRain}
        onClear={onClearRain}
        fell={heavyRainSince(weather, localDay(lastTest, timeZone), localDay(Date.now(), timeZone))}
      />

      {weatherCard}

      {/* The swim card already sends them to the list when the plan is only waiting on a shop run. */}
      {(next || shopCount === 0) && <ToBuy items={toBuy} onOpen={onOpen} />}

      {afterTest}

      <LowStock items={low} onOpen={onOpen} />

      {careDue.length > 0 && (
        <div className="callout callout-action care-due-callout">
          <div className="callout-body">
            <strong>{careDue.length === 1 ? 'A job is due' : `${careDue.length} jobs are due`}.</strong>{' '}
            {careDue.map(s => s.task.label).join(', ')}.
            <div style={{ marginTop: 10 }}>
              <button className="btn btn-primary btn-sm" onClick={onOpenCare}>Open equipment care</button>
            </div>
          </div>
        </div>
      )}

      {reminderOffer}

      <Readings rows={plan.rows} combined={plan.combined} when={formatRelative(lastTest)} />

      {yard}

      <Shortcuts pins={pins} onOpen={onOpen} badges={badges} />

      <ThirtyDays tests={tests} events={events} onOpen={onOpen} />
      {thisMonth}

      <NeedAHand onOpenFixer={onOpenFixer} onOpen={onOpen} />

      <InstallGuide />
    </div>
  );
}
