import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { pointFor } from '../../supabase/functions/_shared/postcode-points.js';
import { cleanPostcode, codeOf, forecastUrl, parseForecast, parsePast, pastUrl, stateOf, USER_AGENT, zoneOf } from '../../supabase/functions/_shared/weather-parse.js';
import { stateFromPostcode } from './plan.js';
import { dayText, heavyRainSince, localDay, splitDays, weatherLine } from './weather.js';

const today = '2026-12-15';
const day = (n, over = {}) => ({ date: new Date(Date.UTC(2026, 11, 15 + n)).toISOString().slice(0, 10), code: 1, max: 26, min: 15, rain: 0, ...over });
const fortnight = (over = {}) => Array.from({ length: 14 }, (_, i) => day(i - 7, over[i - 7]));

test('every postcode point is a real place in its own state', () => {
  const near = (p, lat, lon) => { const x = pointFor(p); assert.ok(Math.abs(x.lat - lat) < 0.15 && Math.abs(x.lon - lon) < 0.15, `${p} ${JSON.stringify(x)}`); };
  near('3144', -37.86, 145.03); near('2000', -33.87, 151.21); near('4000', -27.47, 153.03); near('5000', -34.93, 138.6);
  near('6000', -31.95, 115.86); near('7000', -42.88, 147.33); near('0800', -12.46, 130.84); near('2600', -35.3, 149.13);
  near('2880', -31.96, 141.46); near('0870', -23.7, 133.88); near('4870', -16.92, 145.76);
  for (const bad of ['0000', '9998', '', null, '3144;']) assert.equal(pointFor(bad), null);
  let n = 0;
  for (let i = 200; i <= 9999; i += 1) { const x = pointFor(String(i).padStart(4, '0')); if (x) { n += 1; assert.ok(x.lat > -44 && x.lat < -9 && x.lon > 112 && x.lon < 160, String(i)); } }
  assert.ok(n > 3000);
});

test('the state rule matches the app for every postcode', () => {
  for (let n = 0; n <= 9999; n += 1) { const p = String(n).padStart(4, '0'); assert.equal(stateOf(p), stateFromPostcode(p), p); }
  for (const bad of ['', '314', '31444', 'abcd', null, '3144; drop']) assert.equal(cleanPostcode(bad), null);
});

// A Locationforecast answer: hourly for 60 hours, then 6-hourly, like the real one.
const T0 = Date.parse('2026-12-14T21:00:00Z'); // 8am on the 15th in Melbourne
const iso = (ms) => new Date(ms).toISOString().replace('.000', '');
function forecast({ from = T0, rainAt = () => 0, temp = () => 20, symbol = () => 'clearsky_day' } = {}) {
  const ts = [];
  let t = from;
  const step = (ms, h) => ({ summary: { symbol_code: symbol(ms) }, details: { precipitation_amount: Array.from({ length: h }, (_, i) => rainAt(ms + i * 3600e3)).reduce((a, b) => a + b, 0), ...(h === 6 ? { air_temperature_max: temp(ms + 3 * 3600e3), air_temperature_min: temp(ms + 3 * 3600e3) } : {}) } });
  for (; t < from + 60 * 3600e3 || new Date(t).getUTCHours() % 6; t += 3600e3) ts.push({ time: iso(t), data: { instant: { details: { air_temperature: temp(t) } }, next_1_hours: step(t, 1), next_6_hours: step(t, 6) } });
  for (; t < from + 220 * 3600e3; t += 6 * 3600e3) ts.push({ time: iso(t), data: { instant: { details: { air_temperature: temp(t) } }, next_6_hours: step(t, 6) } });
  return { properties: { timeseries: ts } };
}
const MEL = 'Australia/Melbourne';

test('the forecast becomes seven local days, and no hour of rain counts twice', () => {
  const days = parseForecast(forecast({ rainAt: () => 1 }), MEL, T0);
  assert.deepEqual(days.map((d) => d.date), Array.from({ length: 7 }, (_, i) => `2026-12-${15 + i}`));
  assert.equal(days[0].rain, 16); // 8am to midnight
  assert.deepEqual(days.slice(1).map((d) => d.rain), [24, 24, 24, 24, 24, 24]);
  for (const z of ['Australia/Perth', 'Australia/Darwin', 'Australia/Brisbane', 'Australia/Adelaide']) assert.equal(parseForecast(forecast({ rainAt: () => 1 }), z, T0)[4].rain, 24, z);
});

test('today keeps its top temperature through the evening, and is blank rather than wrong', () => {
  const heat = (ms) => (iso(ms) === '2026-12-15T04:00:00Z' ? 38 : 20);
  const morning = parseForecast(forecast({ temp: heat }), MEL, T0);
  assert.equal(morning[0].max, 38);
  const night = Date.parse('2026-12-15T09:00:00Z');
  assert.equal(parseForecast(forecast({ from: night, temp: heat }), MEL, night)[0].max, null);
  assert.equal(parseForecast(forecast({ from: night, temp: heat }), MEL, night, morning[0])[0].max, 38);
  assert.equal(parseForecast(forecast({ from: night, temp: heat }), MEL, night, { ...morning[0], date: '2026-12-14' })[0].max, null);
});

test('the sky picture: worst of the day, but wet only when rain is due', () => {
  const storm = (ms) => (iso(ms) === '2026-12-15T05:00:00Z' ? 'heavyrainandthunder' : 'fair_day');
  assert.equal(parseForecast(forecast({ symbol: storm, rainAt: (ms) => (iso(ms) === '2026-12-15T05:00:00Z' ? 9 : 0) }), MEL, T0)[0].code, 95);
  assert.equal(parseForecast(forecast({ symbol: storm }), MEL, T0)[0].code, 1);
  assert.deepEqual(['clearsky_night', 'partlycloudy_day', 'cloudy', 'lightrain', 'rainshowers_day', 'fog', '', 'odd'].map(codeOf), [0, 2, 3, 51, 80, 45, null, null]);
});

test('odd forecast answers are refused', () => {
  for (const bad of [null, {}, { properties: { timeseries: [] } }, { properties: { timeseries: Array(20).fill({ time: 'x' }) } }]) assert.equal(parseForecast(bad, MEL, T0), null);
});

test('past days: readings only, never a long-term average, and only the last week', () => {
  const v = (code, value, source = 25) => ({ variable_code: code, value, source });
  const d = (date, ...variables) => ({ date, variables });
  const past = parsePast({ data: [
    d('2026-12-14', v('daily_rain', 34.2, 0), v('max_temp', 24.4), v('min_temp', 14)),
    d('2026-12-13', v('daily_rain', 2.1, 75), v('max_temp', 24)),
    d('2026-12-12', v('daily_rain', 0), v('max_temp', 25.1, 75)),
    d('2026-12-07', v('daily_rain', 1)), d('2026-12-15', v('daily_rain', 1)), d('bad', v('daily_rain', 1)), d('2026-12-11'),
  ] }, today);
  assert.deepEqual(past.map((x) => [x.date, x.rain, x.max]), [['2026-12-12', 0, null], ['2026-12-14', 34.2, 24]]);
  for (const bad of [null, {}, { data: 'x' }, { data: [null] }]) assert.deepEqual(parsePast(bad, today), []);
});

test('only the two free, licensed sources are called, with a rounded point and nothing about the member', () => {
  const f = new URL(forecastUrl({ lat: -37.85, lon: 145.03 }));
  assert.equal(f.hostname, 'api.met.no');
  assert.deepEqual([...f.searchParams], [['lat', '-37.85'], ['lon', '145.03']]);
  const p = new URL(pastUrl({ lat: -37.86, lon: 145.03 }, today, 'a+b@example.com'));
  assert.equal(p.hostname, 'www.longpaddock.qld.gov.au');
  assert.deepEqual(['lat', 'lon', 'start', 'finish', 'username'].map((k) => p.searchParams.get(k)), ['-37.85', '145.05', '20261208', '20261214', 'a+b@example.com']);
  assert.match(USER_AGENT, /yourpoolmate\.com\.au/);
  assert.deepEqual(['3144', '6000', '4217', '2880'].map(zoneOf), [MEL, 'Australia/Perth', 'Australia/Brisbane', 'Australia/Sydney']);
  const fn = readFileSync(new URL('../../supabase/functions/pool-weather/index.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(fn, /https?:\/\/[^"'\s]*(bom\.gov\.au|open-meteo)/);
});

test('heavy rain counts only after the test day and before today', () => {
  const days = fortnight({ [-3]: { rain: 34 }, 0: { rain: 40 } });
  assert.equal(heavyRainSince(days, day(-5).date, today).rain, 34);
  assert.equal(heavyRainSince(days, day(-3).date, today), null);
  assert.equal(heavyRainSince(days, day(-1).date, today), null);
  assert.equal(heavyRainSince(null, null, today), null);
});

test('one line, most useful first: rain that fell, rain coming, heat, then settled', () => {
  const at = (over, testedDay = day(-5).date) => weatherLine({ days: fortnight(over), today, testedDay });
  assert.equal(at({ [-2]: { rain: 25 }, 2: { rain: 30, max: 38 } }).kind, 'fell');
  assert.equal(at({ [-2]: { rain: 25 } }).title, 'About 25 mm of rain up to Sunday morning');
  assert.match(at({ 2: { rain: 30 } }).title, /forecast on Thursday/);
  assert.match(at({ 0: { max: 37 } }).title, /37° forecast today/);
  assert.equal(at({}).kind, 'settled');
});

test('fourteen days split around today in the pool\'s own time zone', () => {
  const { past, next } = splitDays(fortnight(), today);
  assert.deepEqual([past.length, next.length, next[0].date], [7, 7, today]);
  assert.equal(localDay('2026-12-14T14:30:00Z', 'Australia/Melbourne'), '2026-12-15');
  assert.equal(localDay('2026-12-14T14:30:00Z', 'Australia/Perth'), '2026-12-14');
  assert.equal(dayText(day(-1, { code: null }), today), '26°, no rain in the 24 hours to 9am');
  assert.equal(dayText(day(0, { rain: 4 }), today), 'Sunny, 26°, 4 mm of rain still to come');
  assert.equal(dayText(day(2), today), 'Sunny, 26°, no rain forecast');
  assert.equal(dayText(day(-1, { rain: 34, code: 95 }), today), 'Thunderstorm, 26°, about 34 mm of rain in the 24 hours to 9am');
});

test('the card keeps the credit the licence asks for, and weather never edits the plan', () => {
  const card = readFileSync(new URL('../app/weather/WeatherCard.jsx', import.meta.url), 'utf8');
  for (const credit of [/longpaddock\.qld\.gov\.au\/silo\/"/, /Bureau of Meteorology/, /data from MET Norway/, /creativecommons\.org\/licenses\/by\/4\.0/]) assert.match(card, credit);
  for (const f of ['./plan.js', './dosing.js']) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /from '\.\/weather\.js'/);
  const sql = readFileSync(new URL('../../supabase/migrations/035_weather_cache.sql', import.meta.url), 'utf8');
  assert.equal((sql.match(/ENABLE ROW LEVEL SECURITY/g) || []).length, 2);
  assert.equal((sql.match(/REVOKE ALL/g) || []).length, 2);
});
