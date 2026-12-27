import { useState, useEffect } from 'react';
import InstallGuide from '../../components/InstallGuide.jsx';
import { emptyTestHeadline } from '../../lib/emptyTestHeadline.js';
import { goodWaterLine, waterLooksGood } from '../../lib/goodWaterLine.js';
import { scoreChange } from '../../lib/scoreChange.js';
import { testPrompt } from '../../lib/testPrompt.js';
import { STATE_TIME_ZONE, rangeFor, turnoverHours } from '../../lib/plan.js';
import { readingGauge } from '../../lib/readingGauge.js';
import { mateHeadline, openingHeadline, testIsDue } from '../../lib/mateHeadline.js';
import { displayNameFromUser, greetingPhrase } from '../../lib/greeting.js';
import { LowStock, NextJob, Shortcuts, ThirtyDays, PumpHours, ToBuy } from '../../components/HomeCards.jsx';
import { fmtReading, formatRelative } from '../helpers.js';
import { Icon } from '../icons.jsx';
import { BigButton } from '../BigButton.jsx';
import { RainCard, YardChecks } from '../../components/YardCards.jsx';
import { WeatherCard } from '../weather/WeatherCard.jsx';
import { heavyRainSince, localDay } from '../../lib/weather.js';
import { HealthScoreRing } from '../visuals.jsx';
import { StartList } from '../StartList.jsx';
import { showsStartList, startSteps } from '../../lib/startList.js';
import { CollapseButton, useCollapsed } from '../collapse.jsx';

// ─────────────────────────────────────────────────────────────────
// HEALTH SCORE PAGE
// ─────────────────────────────────────────────────────────────────
// Melbourne civil time, refreshed each minute so a page left open crosses
// midday and 6pm without a reload. "Tuesday afternoon".
function useDayLabel() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const day = new Intl.DateTimeFormat('en-AU', { weekday: 'long', timeZone: 'Australia/Melbourne' }).format(now);
  return `${day} ${greetingPhrase(now).replace(/^Good /, '')}`;
}

// Green or cloudy water has its own way out, with or without a test.
function FixerRow({ onOpenFixer }) {
  return (
    <button type="button" className="icon-row" onClick={onOpenFixer}>
      <span className="icon-row-icon" aria-hidden="true">{Icon.wrench}</span>
      <span className="icon-row-text">
        <span className="icon-row-title">Water looking off?</span>
        <span className="icon-row-sub">Green, cloudy, stinging eyes, foam or stains</span>
      </span>
      <span className="icon-row-go" aria-hidden="true">{Icon.chevron}</span>
    </button>
  );
}

const PILL_ICON = { good: Icon.ok, wait: Icon.stop };

const STATE_TAG = { low: 'Low', high: 'High', ok: 'Good', none: 'Not tested' };
const STATE_ICON = { low: Icon.down, high: Icon.up, ok: Icon.check };

// Readings as compact rows. Anything off target is always in view; the
// readings in range fold into one line the owner can open.
function Readings({ rows, combined, when, ctx, test }) {
  const [collapsed, toggle] = useCollapsed('readings');
  const off = rows.filter((r) => r.state === 'low' || r.state === 'high');
  const rest = rows.filter((r) => r.state !== 'low' && r.state !== 'high');
  const okNames = rest.filter((r) => r.state === 'ok').map((r) => r.short || r.name);
  const row = (r) => {
    const gauge = readingGauge(r.value, rangeFor(r.key, ctx, test));
    return (
      <div key={r.key} className={`reading-row is-${r.state}`}>
        <span className="reading-name">{r.name}</span>
        <span className="reading-value">{fmtReading(r.value, r.unit)}</span>
        {gauge && (
          <span className="reading-gauge" aria-hidden="true">
            <span className="reading-gauge-aim" style={{ left: `${gauge.from}%`, right: `${100 - gauge.to}%` }} />
            <span className="reading-gauge-dot" style={{ left: `${gauge.left}%` }} />
          </span>
        )}
        <span className="reading-target">Aim for {r.target}</span>
        <span className="reading-state"><span aria-hidden="true">{STATE_ICON[r.state]}</span>{STATE_TAG[r.state]}</span>
      </div>
    );
  };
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
  plan, next, doneCount = 0, done = {}, skipped = {}, passed = {}, shopCount = 0, onOpen, ctx, tests = [], low = [], pins = [], badges = {},
  afterTest = null, toBuy = [], retest = null, rain = null, onRain, onClearRain, onYardDone,
  weather = null, postcode = '', equipment = [], startHidden = false, onHideStart, onShowAround, opening = null,
}) {
  const day = useDayLabel();
  const name = displayNameFromUser(user);
  const lastTest = testData?.createdAt;
  const poolLabel = poolProfile
    ? `${poolProfile.name} · ${(poolProfile.volumeL ?? (poolProfile.volumeKl || 0) * 1000).toLocaleString('en-AU')} L`
    : null;
  const pumpCard = ctx && (
    <PumpHours climate={ctx.climate} pumpHours={ctx.pumpHours} volumeL={ctx.volumeL} turnover={turnoverHours(ctx.volumeL)} />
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
  const noTest = !testData || !plan || Boolean(emptyTestHeadline(testData, poolProfile?.sanitiser));
  const steps = startSteps({ pool: poolProfile, hasTest: !noTest, plan, events, equipment });
  const startList = showsStartList({ joined: user?.created_at, hidden: startHidden, steps }) && (
    <StartList steps={steps} onOpen={onOpen} onShowAround={onShowAround} onHide={onHideStart} />
  );

  if (noTest) {
    return (
      <div className="home">
        <header className="home-hero" data-tour="hero">
          <p className="home-day">{day}</p>
          <h1 className="hero-title">{mateHeadline({ name, fresh: Boolean(startList) }).title}</h1>
          <p className="hero-next">Clear water can still be short of chlorine. A two-minute test tells you if it's right to swim, and what to add.</p>
        </header>
        <BigButton icon={Icon.testTube} title="Log your first test" note="By photo, by voice or typed in" onClick={onLogTest || onLogFirst} />
        {startList && <p className="start-tip">No test strips? Take a bottle of pool water to a pool shop, then photograph the printout.</p>}
        {startList}
        <ToBuy items={toBuy} onOpen={onOpen} />
        <Shortcuts pins={pins} onOpen={onOpen} badges={badges} />
        {weatherCard}
        {yard}
        {/* Green or cloudy before the first test? The fixer works without one. */}
        <FixerRow onOpenFixer={onOpenFixer} />
        {pumpCard}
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

  const allIn = !next && doneCount > 0 && Object.keys(skipped).length === 0;
  // On opening, ask after the pool rather than bring up the last test. The result
  // is the headline once there is news: a test saved, or the jobs finished, this visit.
  const justTested = Boolean(opening?.testedAt) && opening.testedAt === lastTest;
  const justFinished = allIn && Object.values(done).some((e) => +new Date(e.date) >= opening?.since);
  const say = justTested || justFinished
    ? mateHeadline({ plan, test: testData, name, allIn })
    : openingHeadline({ plan, name, due: testIsDue({ plan, prompt, retest }), turn: opening?.turn });

  return (
    <div className="home">
      {/* What a mate would say, then the swim call in its own solid label. The
          call is never left to the friendly line: it always shows in full. */}
      <section className={`card swim-hero swim-hero-${tone}`} data-held={rain ? '' : undefined} data-tour="hero" aria-labelledby="swim-title">
        <header className="home-hero">
          <p className="home-day">{day}</p>
          <h1 className="hero-title">{say.title}</h1>
          <p className="hero-next">{say.next}</p>
          <p id="swim-title" className={`swim-pill swim-pill-${tone}`}><span aria-hidden="true">{PILL_ICON[tone] ?? Icon.testTube}</span>{plan.swim.title}</p>
        </header>
        <NextJob
          plan={plan}
          next={next}
          doneCount={doneCount}
          done={done}
          skipped={skipped}
          passed={passed}
          shopCount={shopCount}
          onOpenPlan={() => onOpen('plan')}
          onOpenShop={() => onOpen('shop')}
          onLogTest={onLogTest || onLogFirst}
        />
        <div className="swim-hero-top">
          <HealthScoreRing score={score} size={104} />
          <div className="swim-hero-text">
            <p className="swim-detail">{plan.swim.detail}</p>
            {change && !rain && (
              <p className={`score-change score-change-${change.tone}`}>
                {change.tone !== 'same' && <span aria-hidden="true">{change.tone === 'up' ? Icon.up : Icon.down}</span>}
                {change.text}
              </p>
            )}
          </div>
        </div>
        {poolLabel && (
          <p className="home-pool">
            Tested {formatRelative(lastTest)} · {poolLabel}
            {!showQuietLine && !retest && !rain && prompt?.kind === 'upcoming' ? ` · ${prompt.text}` : ''}
          </p>
        )}
        {showQuietLine && <p className="score-quiet">{goodWaterLine(lastTest)}</p>}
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

      </section>

      {startList}

      <Shortcuts pins={pins} onOpen={onOpen} badges={badges} />

      <Readings ctx={ctx} test={testData} rows={plan.rows} combined={plan.combined} when={formatRelative(lastTest)} />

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

      {yard}

      <ThirtyDays tests={tests} events={events} onOpen={onOpen} />
      {pumpCard}

      <FixerRow onOpenFixer={onOpenFixer} />

      <InstallGuide />
    </div>
  );
}
