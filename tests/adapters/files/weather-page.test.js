// D80: the forecast typed as the weather page shows it, row for row.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_ROWS, readPageCell, pageCellText, readPageGrid, pageDayLabel, addDays } from '../../../src/adapters/files/weather-page.js';
import { createHarness, okValue } from '../../support/app-harness.js';

const values = (key, text, options) => { const r = readPageCell(key, text, options); assert.equal(r.ok, true, r.reason); return r.values; };

describe('readPageCell', () => {
  it('has the rows of the page, in the page order', () => {
    assert.deepEqual(PAGE_ROWS.map((r) => r.label), ['Temp Hi | Lo', 'Weather', 'Winds', 'Gusts', 'Precipitation', 'Dew Pt', 'Humidity', 'Visibility', 'Pressure', 'Cloud Ceiling']);
  });
  it('reads each cell as the page writes it', () => {
    assert.deepEqual(values('hilo', '58°F | 44°F'), { temperatureMaxC: 14.44, temperatureMinC: 6.67 });
    assert.deepEqual(values('winds', 'SW 3 kt'), { windDirectionDeg: 225, windSpeedKt: 3 });
    assert.deepEqual(values('gusts', '3 - 17 kt'), { windGustKt: 17 });
    assert.deepEqual(values('precip', '0.00 mm'), { precipitationMm: 0 });
    assert.deepEqual(values('precip', 'Trace'), { precipitationMm: 0 });
    assert.deepEqual(values('dew', '41 F'), { dewPointC: 5 });
    assert.deepEqual(values('humidity', '75%'), { humidityPct: 75 });
    assert.deepEqual(values('visibility', '16407.03 m'), { visibilityKm: 16.407 });
    assert.deepEqual(values('pressure', '27.41 in/Hg'), { pressureInHg: 27.41 });
    assert.deepEqual(values('ceiling', '10484 m'), { ceilingFt: 34396 });
    assert.deepEqual(values('ceiling', '—'), { ceilingFt: 100000 }, 'a dash is no ceiling');
  });
  it('the weather picture: a sky is no precipitation with the word in the notes', () => {
    assert.deepEqual(values('weather', 'partlyCloudy'), { precipitation: 'none', notes: 'Partly cloudy' });
    assert.deepEqual(values('weather', 'cloudy', { notes: 'Front late' }), { precipitation: 'none' }, 'notes someone wrote are left');
    assert.deepEqual(values('weather', 'rain'), { precipitation: 'rain' });
  });
  it('a bare number takes the unit chosen; an empty cell gives nothing; a bad cell says why', () => {
    assert.deepEqual(values('dew', '5', { temperatureUnit: 'C' }), { dewPointC: 5 });
    assert.deepEqual(values('winds', '4'), { windSpeedKt: 4 });
    assert.deepEqual(values('winds', 'Calm'), { windSpeedKt: 0 });
    assert.deepEqual(values('visibility', ''), {});
    assert.match(readPageCell('winds', 'windy').reason, /not a wind/);
    assert.match(readPageCell('hilo', '58').reason, /high and a low/);
  });
});

describe('pageCellText', () => {
  it('writes a kept period back the way the page shows it', () => {
    const p = { temperatureMaxC: 14.44, temperatureMinC: 6.67, windDirectionDeg: 225, windSpeedKt: 3, windGustKt: 17, precipitationMm: 0, dewPointC: 5, humidityPct: 75, visibilityKm: 16.407, pressureInHg: 27.41, ceilingFt: 34396, precipitation: 'none', notes: 'Cloudy' };
    assert.deepEqual(PAGE_ROWS.map((r) => pageCellText(r.key, p)), ['58°F | 44°F', 'cloudy', 'SW 3 kt', '17 kt', '0.00 mm', '41 F', '75%', '16407 m', '27.41 in/Hg', '10484 m']);
    assert.equal(pageCellText('ceiling', { ceilingFt: 100000 }), '—');
    assert.equal(pageCellText('winds', {}), '');
  });
  it('heads a day as the page does', () => {
    assert.equal(pageDayLabel('2026-12-03'), 'THU 03 DECEMBER');
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  });
});

describe('readPageGrid', () => {
  it('gives rows weather.import takes; the high and low go on both periods of the day', async () => {
    const cells = {
      'hilo|2026-12-03': '58°F | 44°F',
      'winds|2026-12-03|0000-1200': 'W 2 kt', 'gusts|2026-12-03|0000-1200': '3 - 4 kt', 'ceiling|2026-12-03|0000-1200': '10484 m',
      'winds|2026-12-03|1200-2400': 'SW 3 kt', 'weather|2026-12-03|1200-2400': 'cloudy',
    };
    const { periods, problems } = readPageGrid({ dates: ['2026-12-03', '2026-12-04'], cells });
    assert.deepEqual(problems, []);
    assert.deepEqual(periods, [
      { temperatureMaxC: 14.44, temperatureMinC: 6.67, windDirectionDeg: 270, windSpeedKt: 2, windGustKt: 4, ceilingFt: 34396, date: '2026-12-03', half: '0000-1200' },
      { temperatureMaxC: 14.44, temperatureMinC: 6.67, precipitation: 'none', notes: 'Cloudy', windDirectionDeg: 225, windSpeedKt: 3, date: '2026-12-03', half: '1200-2400' },
    ]);
    const h = createHarness();
    const f = okValue(await h.dispatch('weather.create', { name: 'Typed' }));
    const done = okValue(await h.dispatch('weather.import', { forecastId: f.id, expectedRevision: f.revision, periods }));
    assert.equal(done.periods.length, 2);
  });
  it('keeps what a period already holds and names the cell that cannot be read', () => {
    const existing = [{ date: '2026-12-03', half: '0000-1200', cloudCoverPct: 40, windSpeedKt: 9 }];
    const { periods, problems } = readPageGrid({ dates: ['2026-12-03'], existing, cells: { 'winds|2026-12-03|0000-1200': 'W 2 kt', 'gusts|2026-12-03|1200-2400': 'strong' } });
    assert.deepEqual(periods, [{ date: '2026-12-03', half: '0000-1200', cloudCoverPct: 40, windSpeedKt: 2, windDirectionDeg: 270 }]);
    assert.deepEqual(problems.map((p) => [p.key, p.date, p.half]), [['gusts', '2026-12-03', '1200-2400']]);
  });
});
