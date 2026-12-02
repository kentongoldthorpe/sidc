// The forecast as a weather page shows it (D80): the rows of the page, in the page's order, each
// cell typed as it reads there ("W 2 kt", "3 - 17 kt", "16407.03 m", "27.41 in/Hg", "58°F | 44°F").
// A cell is read into the values weather.import takes, and a kept period is written back the same way.
import { readColumnCell } from './weather-csv.js';
import { compassDegrees, compassPoint, shownValue } from '../../domain/weather.js';

/** The page's two columns per day and the period each one is kept as. */
export const PAGE_TIMES = Object.freeze([{ label: '0600', half: '0000-1200' }, { label: '1800', half: '1200-2400' }]);
/** Rows in the page's order. perDay: one cell for the whole day (the high and low). */
export const PAGE_ROWS = Object.freeze([
  { key: 'hilo', label: 'Temp Hi | Lo', example: '58°F | 44°F', perDay: true },
  { key: 'weather', label: 'Weather', choice: true },
  { key: 'winds', label: 'Winds', example: 'W 2 kt' },
  { key: 'gusts', label: 'Gusts', example: '3 - 17 kt' },
  { key: 'precip', label: 'Precipitation', example: '0.00 mm' },
  { key: 'dew', label: 'Dew Pt', example: '41 F' },
  { key: 'humidity', label: 'Humidity', example: '75%' },
  { key: 'visibility', label: 'Visibility', example: '16407.03 m' },
  { key: 'pressure', label: 'Pressure', example: '27.41 in/Hg' },
  { key: 'ceiling', label: 'Cloud Ceiling', example: '10484 m, or — for none' },
]);
/** The weather picture: the sky (no precipitation, the word kept in the notes) or what is falling. */
export const PAGE_SKIES = Object.freeze({ sunny: 'Sunny', partlyCloudy: 'Partly cloudy', cloudy: 'Cloudy' });
export const PAGE_WEATHER = Object.freeze({ ...PAGE_SKIES, drizzle: 'Drizzle', rain: 'Rain', snow: 'Snow', sleet: 'Sleet', freezingRain: 'Freezing rain', hail: 'Hail', thunderstorm: 'Thunderstorm' });

const UNLIMITED = 100000;
const DASH = /^(?:-+|–|—|unl|unlimited|none)$/i;
const good = (values) => ({ ok: true, values });
const bad = (reason) => ({ ok: false, reason });
const one = (column, field, text, what) => { const v = readColumnCell(column, text); return v === null ? bad(`"${text}" is not ${what}`) : good({ [field]: v }); };
const temperatureColumn = (base, text, unit) => `${base}_${/f$/i.test(text) ? 'f' : /c$/i.test(text) ? 'c' : unit === 'F' ? 'f' : 'c'}`;

/**
 * One cell as typed → the values it gives. An empty cell gives nothing (what is kept stays).
 * @param {string} key a PAGE_ROWS key
 * @param {string} text
 * @param {{ temperatureUnit?: 'F'|'C', notes?: string }} [options] the unit for a bare temperature; the period's notes
 * @returns {{ ok: true, values: object } | { ok: false, reason: string }}
 */
export function readPageCell(key, text, { temperatureUnit = 'F', notes } = {}) {
  const t = String(text ?? '').trim();
  if (t === '') return good({});
  switch (key) {
    case 'hilo': {
      const parts = t.split(/\s*[|/]\s*/);
      if (parts.length !== 2) return bad(`"${t}" is not a high and a low, as in 58°F | 44°F`);
      const hi = readColumnCell(temperatureColumn('temp_max', parts[0], temperatureUnit), parts[0]);
      const lo = readColumnCell(temperatureColumn('temp_min', parts[1], temperatureUnit), parts[1]);
      if (hi === null || lo === null) return bad(`"${t}" is not a high and a low, as in 58°F | 44°F`);
      return good({ temperatureMaxC: hi, temperatureMinC: lo });
    }
    case 'weather': {
      if (!(t in PAGE_WEATHER)) return bad(`"${t}" is not one of the weather choices`);
      if (!(t in PAGE_SKIES)) return good({ precipitation: t });
      // The sky word goes in the notes unless something else is written there.
      const free = notes === undefined || notes === '' || Object.values(PAGE_SKIES).includes(notes);
      return good({ precipitation: 'none', ...(free ? { notes: PAGE_SKIES[t] } : {}) });
    }
    case 'winds': {
      if (/^calm$/i.test(t)) return good({ windSpeedKt: 0 });
      const m = /^([A-Za-z]{1,3})\s+(.+)$/.exec(t);
      const speedText = m ? m[2] : t;
      const speed = readColumnCell(/mph$/i.test(speedText) ? 'wind_mph' : /km\/?h$/i.test(speedText) ? 'wind_kmh' : 'wind_kt', speedText);
      if (speed === null) return bad(`"${t}" is not a wind, as in W 2 kt`);
      if (!m || /^vrb$/i.test(m[1])) return good({ windSpeedKt: speed });
      const deg = compassDegrees(m[1]);
      return deg === null ? bad(`"${m[1]}" is not a compass point`) : good({ windDirectionDeg: deg, windSpeedKt: speed });
    }
    case 'gusts': return one(/mph$/i.test(t) ? 'gust_mph' : /km\/?h$/i.test(t) ? 'gust_kmh' : 'gust_kt', 'windGustKt', t, 'a gust, as in 3 - 17 kt');
    case 'precip': return one(/in$/i.test(t) ? 'precip_in' : 'precip_mm', 'precipitationMm', t, 'an amount, as in 0.00 mm');
    case 'dew': return one(temperatureColumn('dew', t, temperatureUnit), 'dewPointC', t, 'a temperature, as in 41 F');
    case 'humidity': return one('humidity_pct', 'humidityPct', t, 'a percentage, as in 75%');
    case 'visibility': return one(/km$/i.test(t) ? 'vis_km' : /sm$/i.test(t) ? 'vis_sm' : 'vis_m', 'visibilityKm', t, 'a distance, as in 16407.03 m');
    case 'pressure': return one(/(?:hpa|mb)$/i.test(t) ? 'pressure_hpa' : 'pressure_inhg', 'pressureInHg', t, 'a pressure, as in 27.41 in/Hg');
    case 'ceiling': return DASH.test(t) ? good({ ceilingFt: UNLIMITED }) : one(/ft$/i.test(t) ? 'ceiling_ft' : 'ceiling_m', 'ceilingFt', t, 'a height, as in 10484 m');
    default: return bad(`unknown row ${key}`);
  }
}

const has = (v) => v !== undefined && v !== null;
const degrees = (period, field, unit) => `${shownValue(field, period[field], unit)}°${unit}`;
/** A kept period → the cell text, written the way the page shows it ('' when there is nothing kept). */
export function pageCellText(key, period, { temperatureUnit = 'F' } = {}) {
  const p = period ?? {};
  switch (key) {
    case 'hilo': return has(p.temperatureMaxC) && has(p.temperatureMinC) ? `${degrees(p, 'temperatureMaxC', temperatureUnit)} | ${degrees(p, 'temperatureMinC', temperatureUnit)}` : '';
    case 'weather': {
      if (p.precipitation && p.precipitation !== 'none') return p.precipitation;
      return Object.keys(PAGE_SKIES).find((k) => PAGE_SKIES[k] === p.notes) ?? '';
    }
    case 'winds': return has(p.windSpeedKt) ? `${has(p.windDirectionDeg) ? `${compassPoint(p.windDirectionDeg)} ` : ''}${p.windSpeedKt} kt` : '';
    case 'gusts': return has(p.windGustKt) ? `${p.windGustKt} kt` : '';
    case 'precip': return has(p.precipitationMm) ? `${p.precipitationMm.toFixed(2)} mm` : '';
    case 'dew': return has(p.dewPointC) ? `${shownValue('dewPointC', p.dewPointC, temperatureUnit)} ${temperatureUnit}` : '';
    case 'humidity': return has(p.humidityPct) ? `${p.humidityPct}%` : '';
    case 'visibility': return has(p.visibilityKm) ? `${Math.round(p.visibilityKm * 1000)} m` : '';
    case 'pressure': return has(p.pressureInHg) ? `${p.pressureInHg} in/Hg` : '';
    case 'ceiling': return has(p.ceilingFt) ? (p.ceilingFt >= UNLIMITED ? '—' : `${Math.round(p.ceilingFt / 3.28084)} m`) : '';
    default: return '';
  }
}

/** "2026-12-03" + 1 → "2026-12-04". */
export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTH_NAMES = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
/** "2026-12-03" → "THU 03 DECEMBER", the page's day heading. */
export function pageDayLabel(date) {
  const d = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? date : `${DAY_NAMES[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, '0')} ${MONTH_NAMES[d.getUTCMonth()]}`;
}

/**
 * The whole grid → rows for weather.import, each laid over the period already kept.
 * @param {{ dates: string[], cells: Record<string, string>, existing?: object[], temperatureUnit?: 'F'|'C' }} grid
 *   cells are keyed "row|date|half" ("hilo|date" for the day's high and low)
 * @returns {{ periods: object[], problems: { key: string, date: string, half?: string, reason: string }[] }}
 */
export function readPageGrid({ dates, cells, existing = [], temperatureUnit = 'F' }) {
  const periods = [];
  const problems = [];
  for (const date of dates) {
    const day = readPageCell('hilo', cells[`hilo|${date}`], { temperatureUnit });
    if (!day.ok) problems.push({ key: 'hilo', date, reason: day.reason });
    for (const { half } of PAGE_TIMES) {
      const kept = existing.find((p) => p.date === date && p.half === half);
      let values = {};
      for (const row of PAGE_ROWS.filter((r) => !r.perDay)) {
        const read = readPageCell(row.key, cells[`${row.key}|${date}|${half}`], { temperatureUnit, notes: kept?.notes ?? '' });
        if (read.ok) values = { ...values, ...read.values };
        else problems.push({ key: row.key, date, half, reason: read.reason });
      }
      // The day's high and low go on a period only when it has something of its own, or is already kept.
      if (Object.keys(values).length || (kept && day.ok && Object.keys(day.values).length)) periods.push({ ...(kept ?? {}), ...(day.ok ? day.values : {}), ...values, date, half });
    }
  }
  return { periods, problems };
}
