import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { cleanPostcode, forecastUrl, parseDaily, pickPlace, placeUrl, stateOf } from '../../supabase/functions/_shared/weather-parse.js';
import { stateFromPostcode } from './plan.js';
import { dayText, heavyRainSince, localDay, splitDays, weatherLine } from './weather.js';

const today = '2026-12-15';
const day = (n, over = {}) => ({ date: new Date(Date.UTC(2026, 11, 15 + n)).toISOString().slice(0, 10), code: 1, max: 26, min: 15, rain: 0, chance: 5, uv: 9, gust: 30, ...over });
const fortnight = (over = {}) => Array.from({ length: 14 }, (_, i) => day(i - 7, over[i - 7]));

test('only an Australian match is used, and never one from another state', () => {
  const r = (o) => ({ latitude: -37.8574, longitude: 145.0341, country_code: 'AU', admin1: 'Victoria', postcodes: ['3144'], ...o });
  assert.deepEqual(pickPlace({ results: [r({ latitude: 47.4, longitude: 8.5, country_code: 'CH' }), r()] }, '3144'), { lat: -37.86, lon: 145.03 });
  assert.equal(pickPlace({ results: [r({ admin1: 'Queensland', postcodes: [] })] }, '3144'), null);
  assert.deepEqual(pickPlace({ results: [r({ postcodes: [] })] }, '3144'), { lat: -37.86, lon: 145.03 });
  for (const bad of [null, {}, { results: 'x' }, { results: [r({ latitude: 'x' })] }]) assert.equal(pickPlace(bad, '3144'), null);
});

test('the state rule matches the app for every postcode', () => {
  for (let n = 0; n <= 9999; n += 1) { const p = String(n).padStart(4, '0'); assert.equal(stateOf(p), stateFromPostcode(p), p); }
  for (const bad of ['', '314', '31444', 'abcd', null, '3144; drop']) assert.equal(cleanPostcode(bad), null);
});

test('the answer is checked and trimmed, and only paid servers are called', () => {
  const days = parseDaily({ daily: { time: ['2026-12-14', '2026-12-15', 'bad'], weather_code: [61, 999, 1], temperature_2m_max: [24.4, 'x', 1], precipitation_sum: [12.34, null, 1], uv_index_max: [8.6, 9, 1] } });
  assert.equal(days.length, 2);
  assert.deepEqual([days[0].rain, days[0].max, days[0].uv, days[1].code, days[1].max, days[1].rain], [12.3, 24, 9, null, null, null]);
  for (const bad of [null, {}, { daily: { time: [] } }, { daily: { time: ['2026-12-14', '2026-12-15'] } }]) assert.equal(parseDaily(bad), null);
  for (const u of [forecastUrl({ lat: -37.86, lon: 145.03 }, 'k&y'), placeUrl('3144', 'k&y')]) {
    assert.match(new URL(u).hostname, /^customer-/);
    assert.equal(new URL(u).searchParams.get('apikey'), 'k&y');
  }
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
  assert.match(at({ 2: { rain: 30 } }).title, /forecast on Thursday/);
  assert.match(at({ 0: { max: 37 } }).title, /37° forecast today/);
  assert.equal(at({}).kind, 'settled');
});

test('fourteen days split around today in the pool\'s own time zone', () => {
  const { past, next } = splitDays(fortnight(), today);
  assert.deepEqual([past.length, next.length, next[0].date], [7, 7, today]);
  assert.equal(localDay('2026-12-14T14:30:00Z', 'Australia/Melbourne'), '2026-12-15');
  assert.equal(localDay('2026-12-14T14:30:00Z', 'Australia/Perth'), '2026-12-14');
  assert.equal(dayText(day(-1, { rain: 34, code: 95 }), today), 'Thunderstorm, 26°, about 34 mm of rain, UV 9');
});

test('the card keeps the credit the licence asks for, and weather never edits the plan', () => {
  const card = readFileSync(new URL('../app/weather/WeatherCard.jsx', import.meta.url), 'utf8');
  assert.match(card, /href="https:\/\/open-meteo\.com\/"[^>]*>Weather data by Open-Meteo\.com</);
  for (const f of ['./plan.js', './dosing.js']) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /from '\.\/weather\.js'/);
  const sql = readFileSync(new URL('../../supabase/migrations/034_weather_cache.sql', import.meta.url), 'utf8');
  assert.equal((sql.match(/ENABLE ROW LEVEL SECURITY/g) || []).length, 2);
  assert.equal((sql.match(/REVOKE ALL/g) || []).length, 2);
});
