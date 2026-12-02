// Temperatures shown and typed in °F, kept in °C (D78).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shownValue, keptValue, shownUnit, shownTemperatures } from '../../src/domain/weather.js';
import { layoutWeatherSlides } from '../../src/adapters/export/weather-slide.js';

describe('temperatures in °F', () => {
  it('a whole °F typed comes back as typed; other factors and °C are left alone', () => {
    for (let f = -40; f <= 130; f += 1) assert.equal(shownValue('temperatureMaxC', keptValue('temperatureMaxC', f, 'F'), 'F'), f);
    assert.deepEqual([keptValue('temperatureMinC', 104, 'F'), keptValue('temperatureMinC', 58, 'F'), shownValue('temperatureMinC', 37.8, 'F'), shownValue('temperatureMaxC', 38, 'C')], [40, 14.44, 100, 38]);
    assert.deepEqual([shownValue('windSpeedKt', 20, 'F'), keptValue('windSpeedKt', 20, 'F'), shownValue('temperatureMaxC', undefined, 'F'), keptValue('temperatureMaxC', 'abc', 'F')], [20, 20, undefined, 'abc']);
    assert.deepEqual([shownUnit('temperatureMaxC', 'F'), shownUnit('temperatureMaxC', 'C'), shownUnit('windSpeedKt', 'F')], ['°F', '°C', 'kt']);
  });
  it('a reason reads in the unit chosen', () => {
    assert.equal(shownTemperatures('Max temperature 39 °C ≥ 38 °C; Wind 30 kt ≥ 25 kt', 'F'), 'Max temperature 102.2 °F ≥ 100.4 °F; Wind 30 kt ≥ 25 kt');
    assert.equal(shownTemperatures('Min temperature -12 °C ≤ -10 °C', 'F'), 'Min temperature 10.4 °F ≤ 14 °F');
    assert.equal(shownTemperatures('Max temperature 39 °C', 'C'), 'Max temperature 39 °C');
  });
  it('the weather slide follows it', () => {
    const forecast = { name: 'AO', area: 'Desert', timeZone: 'Z', periods: [{ date: '2026-12-03', half: '1200-2400', temperatureMaxC: 40, temperatureMinC: 20 }], light: [] };
    const texts = (unit) => JSON.stringify(layoutWeatherSlides({ forecast, matrix: null, marking: { text: 'UNCLASSIFIED', color: '#007a33' }, dtg: '031200ZDEC26', temperatureUnit: unit }));
    assert.match(texts('F'), /Max temperature \(°F\)/); assert.match(texts('F'), /"104"/);
    assert.match(texts('C'), /Max temperature \(°C\)/); assert.match(texts('C'), /"40"/);
  });
});

describe('a forecast as a weather page shows it (D79)', async () => {
  const { readWeatherCsv } = await import('../../src/adapters/files/weather-csv.js');
  const { compassPoint, compassDegrees } = await import('../../src/domain/weather.js');
  it('reads units after the number, a gust range, Trace, a compass wind, 0600 and 1800, dew point and pressure', () => {
    const csv = 'date,period,temp_max_f,temp_min_f,wind_dir,wind_kt,gust_kt,precip_mm,dew_f,humidity_pct,vis_m,pressure_inhg,ceiling_m\n'
      + '02 DEC 26,0600,58°F,50°F,NW,4 kt,11 - 11 kt,Trace,48 F,93%,17045.08 m,26.99 in/Hg,1736 m\n'
      + '2026-12-02,1800,58,50,SW,4,4 - 15 kt,Trace,46 F,77%,17045.08 m,27.19 in/Hg,934 m\n';
    const r = readWeatherCsv(csv);
    assert.equal(r.ok, true, JSON.stringify(r.error?.details));
    assert.deepEqual(r.value.periods[0], { date: '2026-12-02', half: '0000-1200', temperatureMaxC: 14.44, temperatureMinC: 10, windDirectionDeg: 315, windSpeedKt: 4, windGustKt: 11, precipitationMm: 0, dewPointC: 8.89, humidityPct: 93, visibilityKm: 17.045, pressureInHg: 26.99, ceilingFt: 5696 });
    assert.deepEqual([r.value.periods[1].half, r.value.periods[1].windGustKt, r.value.periods[1].windDirectionDeg, r.value.periods[1].ceilingFt], ['1200-2400', 15, 225, 3064]);
    assert.equal(readWeatherCsv('date,period,wind_kt\n2026-12-02,0600,breezy\n').value.periods[0].windSpeedKt, 'breezy', 'what is not a number is left for the check to name');
  });
  it('names the wind by compass point', () => {
    assert.deepEqual([0, 44, 225, 315, 350].map(compassPoint), ['N', 'NE', 'SW', 'NW', 'N']);
    assert.deepEqual(['nw', 'SSW', 'up'].map(compassDegrees), [315, 202.5, null]);
  });
});
