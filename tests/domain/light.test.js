// Light data by location (D134): sun, moon and illumination worked out, checked against published values.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lightForDay, lightForDays, sunAltitude, moonAltitude, moonIlluminationPct } from '../../src/domain/light.js';

const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(2));
const near = (got, want, within, what) => assert.ok(got !== null && Math.abs(minutes(got) - minutes(want)) <= within, `${what}: ${got}, published ${want}`);
const utc = (date, t, offsetMinutes) => Date.parse(`${date}T${t.slice(0, 2)}:${t.slice(2)}:00Z`) - offsetMinutes * 60000;
const DC = { lat: 38.9072, lng: -77.0369 };

describe('light data by location', () => {
  it('gives sunrise and sunset to the minute or two (Washington DC, 21 June 2024, EDT: 0543 and 2037)', () => {
    const l = lightForDay({ ...DC, date: '2024-06-21', offsetMinutes: -240 });
    near(l.sunrise, '0543', 2, 'sunrise');
    near(l.sunset, '2037', 2, 'sunset');
    near(l.bmnt, '0430', 6, 'BMNT');
    near(l.eent, '2150', 6, 'EENT');
  });
  it('and at the equator on the equinox (20 March 2024, UTC: about 0604 and 1811)', () => {
    const l = lightForDay({ lat: 0, lng: 0, date: '2024-03-20', offsetMinutes: 0 });
    near(l.sunrise, '0604', 3, 'sunrise');
    near(l.sunset, '1811', 3, 'sunset');
  });
  it('BMNT and EENT are the sun 12° down; the moon times are the moon on the horizon', () => {
    const date = '2025-01-10';
    const l = lightForDay({ ...DC, date, offsetMinutes: -300 });
    for (const k of ['bmnt', 'eent']) assert.ok(Math.abs(sunAltitude(utc(date, l[k], -300), DC.lat, DC.lng) + 12) < 0.2, k);
    for (const k of ['moonrise', 'moonset']) assert.ok(Math.abs(moonAltitude(utc(date, l[k], -300), DC.lat, DC.lng) - 0.133) < 0.3, k);
    assert.ok(minutes(l.bmnt) < minutes(l.sunrise) && minutes(l.sunset) < minutes(l.eent));
  });
  it('illumination follows the published phases: full, new and first quarter', () => {
    assert.ok(moonIlluminationPct(Date.parse('2024-06-22T01:08:00Z')) > 99.5, 'full moon 22 June 2024');
    assert.ok(moonIlluminationPct(Date.parse('2025-01-13T22:27:00Z')) > 99.5, 'full moon 13 January 2025');
    assert.ok(moonIlluminationPct(Date.parse('2024-06-06T12:38:00Z')) < 0.5, 'new moon 6 June 2024');
    assert.ok(moonIlluminationPct(Date.parse('2025-01-29T12:36:00Z')) < 0.5, 'new moon 29 January 2025');
    const quarter = moonIlluminationPct(Date.parse('2025-01-06T23:56:00Z'));
    assert.ok(Math.abs(quarter - 50) < 1.5, `first quarter 6 January 2025: ${quarter}`);
  });
  it('a full moon rises about sunset; the day’s illumination is for the night that starts that evening', () => {
    const l = lightForDay({ ...DC, date: '2025-01-13', offsetMinutes: -300 });
    assert.ok(Math.abs(minutes(l.moonrise) - minutes(l.sunset)) < 60, `${l.moonrise} / ${l.sunset}`);
    assert.ok(l.illuminationPct > 99);
  });
  it('leaves out what does not happen: no sunrise in the polar night, no sunset in the midnight sun', () => {
    const summer = lightForDay({ lat: 69.65, lng: 18.96, date: '2024-06-21', offsetMinutes: 120 });
    assert.deepEqual([summer.sunrise, summer.sunset, summer.bmnt, summer.eent], [null, null, null, null]);
    const winter = lightForDay({ lat: 69.65, lng: 18.96, date: '2024-12-21', offsetMinutes: 60 });
    assert.deepEqual([winter.sunrise, winter.sunset], [null, null]);
    assert.ok(winter.bmnt && winter.eent, 'there is still twilight');
  });
  it('gives a run of days as rows to import, and nothing for a bad place or date', () => {
    const rows = lightForDays({ ...DC, from: '2024-12-30', days: 4, offsetMinutes: -300 });
    assert.deepEqual(rows.map((r) => r.date), ['2024-12-30', '2024-12-31', '2025-01-01', '2025-01-02']);
    assert.ok(rows.every((r) => /^\d{4}$/.test(r.sunrise) && r.illuminationPct >= 0 && r.illuminationPct <= 100));
    assert.equal(lightForDay({ lat: 95, lng: 0, date: '2024-01-01' }), null);
    assert.equal(lightForDay({ ...DC, date: '2024-02-30' }), null);
    assert.deepEqual(lightForDays({ ...DC, from: 'x', days: 3 }), []);
  });
});
