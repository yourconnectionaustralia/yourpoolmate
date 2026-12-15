// The weather around the pool: last 7 days, today and the next 6, drawn as
// columns with one shared rain scale, and one line saying what it means.
// Tap a day for the detail. Words and limits live in src/lib/weather.js.
import { useState } from 'react';
import { CollapseButton, useCollapsed } from '../collapse.jsx';
import { dayText, localDay, longDate, shortDay, sky, splitDays, weatherLine } from '../../lib/weather.js';

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' };
const CLOUD = 'M7 17.5a3.6 3.6 0 0 1-.3-7.2 5.2 5.2 0 0 1 10.1 1.1 3.1 3.1 0 0 1 .2 6.1z';
const CLOUD_UP = 'M7 14.5a3.6 3.6 0 0 1-.3-7.2 5.2 5.2 0 0 1 10.1 1.1 3.1 3.1 0 0 1 .2 6.1z';
const ART = {
  sun: <><circle cx="12" cy="12" r="3.8" /><path d="M12 4v1.8M12 18.2V20M4 12h1.8M18.2 12H20M6.3 6.3l1.3 1.3M16.4 16.4l1.3 1.3M6.3 17.7l1.3-1.3M16.4 7.6l1.3-1.3" /></>,
  partly: <><path d="M14.5 5.2A3.4 3.4 0 0 1 19 9.6M16.5 2.8v1M20.8 7.2h-1M19.6 4.1l-.8.8" /><path d={CLOUD} /></>,
  cloud: <path d={CLOUD} />,
  rain: <><path d={CLOUD_UP} /><path d="M8.5 17.5l-1 2.5M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5" /></>,
  storm: <><path d={CLOUD_UP} /><path d="M12.8 12.5l-2.3 3.6h3l-2.2 3.9" /></>,
};

function Week({ title, days, scale, today, tested, picked, onPick }) {
  if (!days.length) return null;
  return (
    <div className="wx-week">
      <h3>{title}</h3>
      <div className="wx-days">
        {days.map((d) => (
          <button
            key={d.date}
            type="button"
            className={`wx-day${d.date === today ? ' is-today' : ''}${d.date < today ? ' is-past' : ''}`}
            aria-pressed={picked === d.date}
            aria-label={`${longDate(d.date)}: ${dayText(d, today)}${tested.has(d.date) ? '. You tested this day' : ''}`}
            onClick={() => onPick(d.date)}
          >
            <span className="wx-name">{d.date === today ? 'Today' : shortDay(d.date)}</span>
            <svg className="wx-sky" viewBox="0 0 24 24" aria-hidden="true" {...P}>{d.code !== null ? ART[sky(d.code).icon] : d.rain >= 1 ? ART.rain : null}</svg>
            <span className="wx-max">{d.max === null ? '' : `${d.max}°`}</span>
            <span className="wx-plot" aria-hidden="true">
              <span className="wx-mm">{d.rain >= 1 ? Math.round(d.rain) : ''}</span>
              <span className="wx-bar" style={{ height: d.rain >= 0.5 ? `${Math.max(3, (d.rain / scale) * 44)}px` : 0 }} />
            </span>
            <span className="wx-test" aria-hidden="true">{tested.has(d.date) ? 'Test' : ''}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function WeatherCard({ days, postcode, timeZone, tests = [], onOpenProfile }) {
  const [collapsed, toggle] = useCollapsed('weather');
  const [pick, setPick] = useState(null);
  if (days === 'needs-postcode') {
    return (
      <section className="rain-ask" aria-label="Local weather">
        <p><strong>See the weather for your pool.</strong> Add your postcode for the last week and the week ahead.</p>
        <button className="btn btn-ghost" onClick={onOpenProfile}>Add postcode</button>
      </section>
    );
  }
  if (!Array.isArray(days) || !postcode) return null;
  const today = localDay(Date.now(), timeZone);
  const { past, next } = splitDays(days, today);
  if (!next.length) return null;
  const tested = new Set(tests.map((t) => localDay(t.createdAt, timeZone)));
  const last = tests.length ? localDay(tests[tests.length - 1].createdAt, timeZone) : null;
  const line = weatherLine({ days, today, testedDay: last });
  // At least 20 mm to the top, so a light shower never looks like a storm.
  const scale = Math.max(20, ...days.map((d) => d.rain ?? 0));
  const all = [...past, ...next];
  const shown = all.find((d) => d.date === pick) ?? next[0];
  const week = { scale, today, tested, picked: shown.date, onPick: setPick };
  return (
    <section className="card wx-card" aria-labelledby="wx-title">
      <div className="section-head">
        <h2 id="wx-title">{line.title}</h2>
        <CollapseButton collapsed={collapsed} onToggle={toggle} name="weather" controls="wx-body" />
      </div>
      <p className="wx-line">{line.body}</p>
      {!collapsed && (
        <div id="wx-body">
          <Week title="Last 7 days" days={past} {...week} />
          <Week title="This week" days={next} {...week} />
          <p className="wx-detail" aria-live="polite"><strong>{shown.date === today ? 'Today' : longDate(shown.date)}.</strong> {dayText(shown, today)}.</p>
          <p className="wx-note">
            Bars show rain in mm for {postcode}. Your backyard may differ.
            {past.length > 0 && <> Past rain is the 24 hours to 9am. Past days: <a href="https://www.longpaddock.qld.gov.au/silo/" target="_blank" rel="noopener noreferrer">SILO, Queensland Government</a>, from Bureau of Meteorology stations.</>}
            {' '}Forecast: <a href="https://api.met.no/" target="_blank" rel="noopener noreferrer">data from MET Norway</a>.
            {' '}{past.length > 0 ? 'Both' : 'Licence'} <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>, summarised by us.
          </p>
        </div>
      )}
    </section>
  );
}
