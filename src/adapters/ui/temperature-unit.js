// The unit temperatures are shown and typed in (D78): °F or °C, remembered per browser. The data is
// kept in °C either way; the weather board, the critical values and the weather slide follow this.
import { TEMPERATURE_UNITS } from '../../domain/weather.js';

/** @param {{ prefs?: object|null, initial?: 'C'|'F' }} options */
export function createTemperatureUnit({ prefs = null, initial = 'F' } = {}) {
  let unit = TEMPERATURE_UNITS.includes(prefs?.get('temperatureUnit', initial)) ? prefs.get('temperatureUnit', initial) : initial;
  const listeners = new Set();
  return {
    get: () => unit,
    set(next) {
      if (!TEMPERATURE_UNITS.includes(next) || next === unit) return;
      unit = next;
      prefs?.set('temperatureUnit', unit);
      listeners.forEach((fn) => fn(unit));
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
