// Temperatures shown and typed in °F, kept in °C (D78).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shownValue, keptValue, shownUnit, shownTemperatures } from '../../src/domain/weather.js';
import { layoutWeatherSlides } from '../../src/adapters/export/weather-slide.js';

describe('temperatures in °F', () => {
  it('a whole °F typed comes back as typed; other factors and °C are left alone', () => {
    for (const f of [-40, 0, 32, 68, 99, 100, 104, 115]) assert.equal(shownValue('temperatureMaxC', keptValue('temperatureMaxC', f, 'F'), 'F'), f);
    assert.deepEqual([keptValue('temperatureMinC', 104, 'F'), shownValue('temperatureMinC', 37.8, 'F'), shownValue('temperatureMaxC', 38, 'C')], [40, 100, 38]);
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
