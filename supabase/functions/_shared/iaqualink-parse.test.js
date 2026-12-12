import assert from 'node:assert/strict';
import test from 'node:test';
import { fixPh, parseDeviceList, parseExoShadow, parseIaquaHome } from './iaqualink-parse.js';

// Shape taken from a real eXO iQ shadow posted in the Home Assistant iAquaLink thread.
const EXO = {
  state: { reported: { equipment: { swc_0: {
    production: 1, swc: 50, boost: 0, orp_sp: 830, ph_sp: 74, error_code: 0,
    filter_pump: { state: 1, type: 1 },
    sns_1: { sensor_type: 'Ph', state: 1, value: 75 },
    sns_2: { sensor_type: 'Orp', state: 1, value: 780 },
    sns_3: { sensor_type: 'Water temp', state: 1, value: 29 },
  } } } },
};

test('eXO shadow: readings, settings and pH in tenths', () => {
  const r = parseExoShadow(EXO);
  assert.equal(r.ph, 7.5);
  assert.equal(r.orp, 780);
  assert.equal(r.water_temp, 29);
  assert.equal(r.output_percent, 50);
  assert.equal(r.production_on, true);
  assert.equal(r.boost_on, false);
  assert.equal(r.pump_on, true);
  assert.equal(r.ph_setpoint, 7.4);
  assert.equal(r.orp_setpoint, 830);
  assert.equal(r.error_code, null, 'error code 0 means no error');
  assert.equal(r.salt, null, 'eXO does not report salt');
});

test('eXO shadow: a probe that is off gives no reading', () => {
  const off = structuredClone(EXO);
  off.state.reported.equipment.swc_0.sns_1.state = 0;
  assert.equal(parseExoShadow(off).ph, null);
});

test('eXO shadow: junk and missing parts are null, not a crash', () => {
  assert.equal(parseExoShadow(null), null);
  assert.equal(parseExoShadow({ state: { reported: {} } }), null);
  const bad = structuredClone(EXO);
  bad.state.reported.equipment.swc_0.swc = 250;
  bad.state.reported.equipment.swc_0.sns_2.value = 'x';
  const r = parseExoShadow(bad);
  assert.equal(r.output_percent, null);
  assert.equal(r.orp, null);
});

test('fixPh reads tenths and plain values, rejects nonsense', () => {
  assert.equal(fixPh(72), 7.2);
  assert.equal(fixPh(7.6), 7.6);
  assert.equal(fixPh('74'), 7.4);
  assert.equal(fixPh(400), null);
  assert.equal(fixPh(null), null);
});

test('device list keeps only eXO and iAqua systems', () => {
  const list = parseDeviceList([
    { serial_number: 'ABC123', name: 'Back pool', device_type: 'exo' },
    { serial_number: 'XYZ', name: 'Robot', device_type: 'i2d_robot' },
    { serial_number: 'DEF', name: '', device_type: 'iaqua' },
    { name: 'no serial', device_type: 'exo' },
  ]);
  assert.deepEqual(list, [
    { serial: 'ABC123', name: 'Back pool', type: 'exo' },
    { serial: 'DEF', name: 'My pool', type: 'iaqua' },
  ]);
  assert.deepEqual(parseDeviceList({ not: 'a list' }), []);
});

test('iAqua home screen: temperature, salt, ORP, pH, and offline', () => {
  const r = parseIaquaHome({ home_screen: [
    { status: 'Online' }, { response: '' }, { system_type: '0' }, { temp_scale: 'F' },
    { pool_temp: '80' }, { pool_salinity: '4200' }, { orp: '700' }, { ph: '7.4' },
  ] });
  assert.equal(r.water_temp, 27);
  assert.equal(r.salt, 4200);
  assert.equal(r.orp, 700);
  assert.equal(r.ph, 7.4);
  assert.deepEqual(parseIaquaHome({ home_screen: [{ status: 'Offline' }] }), { offline: true });
  assert.equal(parseIaquaHome({}), null);
});
