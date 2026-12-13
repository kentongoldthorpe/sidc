// The weather as a strip per day (D135): the day's light, the night that follows it, the periods in words.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { weatherDays, forecastFromSheets, periodText, minutesOf, timeOf } from '../../../src/adapters/files/weather-picture.js';

const light = [
  { date: '2026-12-12', bmnt: '0546', sunrise: '0646', sunset: '1635', eent: '1735', moonrise: '0943', moonset: '1954', illuminationPct: 15.9 },
  { date: '2026-12-13', bmnt: '0547', sunrise: '0647', sunset: '1635', eent: '1735', moonrise: '1014', moonset: '2053', illuminationPct: 23.4 },
];
const periods = [
  { date: '2026-12-12', half: '1200-2400', temperatureMaxC: 15, temperatureMinC: 5, windSpeedKt: 10, windGustKt: 20, windDirectionDeg: 270, visibilityKm: 16, precipitation: 'rain', precipitationMm: 2 },
  { date: '2026-12-12', half: '0000-1200', temperatureMaxC: 10, temperatureMinC: 10 },
];

describe('the weather as a strip per day', () => {
  it('reads times as minutes and back', () => {
    assert.deepEqual([minutesOf('0546'), minutesOf('2400'), minutesOf('0661'), minutesOf(546), timeOf(346), timeOf(1500)], [346, 1440, null, null, '0546', '0100']);
  });
  it('gives each day its light, and the night from its sunset to the next sunrise with the moon and illumination', () => {
    const [d12, d13] = weatherDays({ periods, light });
    assert.deepEqual([d12.date, d12.title], ['2026-12-12', 'SAT 12 DEC']);
    assert.deepEqual(d12.sun, { bmnt: 346, sunrise: 406, sunset: 995, eent: 1055 });
    assert.deepEqual([d12.night.from, d12.night.to, d12.night.eent, d12.night.bmnt], [995, 1440 + 407, 1055, 1440 + 347]);
    assert.deepEqual(d12.night.moon, [[995, 1194]], 'up from 0943: during the night from sunset to moonset at 1954');
    assert.equal(d12.night.text, 'Illumination 15.9 % · moon up 1635 to 1954 · dark 1735 to 0547');
    assert.deepEqual([d13.night.to, d13.night.bmnt], [null, null], 'the last day: the next morning is not known');
    assert.deepEqual(d13.night.moon, [[995, 1253]]);
  });
  it('follows a moon that is up across midnight, and says when there is none', () => {
    const across = weatherDays({ light: [
      { date: '2025-01-13', sunrise: '0726', sunset: '1708', eent: '1811', moonrise: '1650', moonset: '0736', illuminationPct: 99.7 },
      { date: '2025-01-14', bmnt: '0624', sunrise: '0726', sunset: '1709', moonrise: '1757', moonset: '0822' },
    ] })[0];
    assert.deepEqual(across.night.moon, [[1028, 1440 + 446]], 'risen before sunset, still up at the next sunrise: the whole night');
    const none = weatherDays({ light: [{ date: '2025-01-28', sunset: '1725', moonrise: '0700', moonset: '1630' }, { date: '2025-01-29', sunrise: '0715', moonrise: '0730', moonset: '1740' }] })[0];
    assert.deepEqual(none.night.moon, []);
    assert.match(none.night.text, /no moon during the night/);
    assert.equal(weatherDays({ light: [{ date: '2025-06-21', illuminationPct: 50 }] })[0].night, null, 'no sunset: no night to draw');
  });
  it('puts the periods in words, in the temperature unit shown', () => {
    const [d] = weatherDays({ periods, light }, { temperatureUnit: 'F' });
    assert.deepEqual(d.halves, [{ half: '0000-1200', text: '50 °F' }, { half: '1200-2400', text: '41 to 59 °F · W 10 G 20 kt · vis 16 km · rain 2 mm' }]);
    assert.equal(periodText({ temperatureMaxC: 15, temperatureMinC: 5, precipitation: 'freezingRain', ceilingFt: 1000, notes: 'Fog' }, 'C'), '5 to 15 °C · ceiling 1000 ft · freezing rain · Fog');
    assert.deepEqual(weatherDays({}), []);
  });
  it('reads one forecast out of the Forecast and Light sheets, leaving out what cannot be read', () => {
    const sheets = [
      { name: 'Forecast', rows: [['forecast', 'date', 'period', 'temp_max_c', 'temp_min_c', 'wind_kt', 'wind_dir', 'precip', 'notes'],
        ['NTC', '2026-12-12', '0000-1200', '10', 'cold', '10', 'W', 'freezing rain', 'Fog'], ['Other', '2026-12-12', '0000-1200', '30', '', '', '', '', ''], ['ntc', '12DEC26', 'PM', 15, '', '', '', '', '']] },
      { name: 'Light', rows: [['forecast', 'date', 'bmnt', 'sunrise', 'sunset', 'eent', 'moonrise', 'moonset', 'illum_pct'], ['NTC', '2026-12-12', 546, '06:46', '1635', '', 'x', '', '15.9']] },
    ];
    const f = forecastFromSheets(sheets, 'NTC');
    assert.deepEqual(f.periods, [
      { date: '2026-12-12', half: '0000-1200', temperatureMaxC: 10, windSpeedKt: 10, windDirectionDeg: 270, precipitation: 'freezingRain', notes: 'Fog' },
      { date: '2026-12-12', half: '1200-2400', temperatureMaxC: 15 }]);
    assert.deepEqual(f.light, [{ date: '2026-12-12', bmnt: '0546', sunrise: '0646', sunset: '1635', illuminationPct: 15.9 }]);
    assert.equal(forecastFromSheets(sheets).name, 'NTC', 'without a name: the first forecast');
    assert.equal(forecastFromSheets([{ name: 'Systems', rows: [['name']] }]), null);
    assert.equal(weatherDays(f).length, 1);
  });
});
