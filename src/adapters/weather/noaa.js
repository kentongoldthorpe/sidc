// The NOAA / National Weather Service forecast for a point (D134), from api.weather.gov:
//   1. /points/{lat},{lng}  → which forecast office and grid square covers the point, and its time zone
//   2. that square's grid data → hour-by-hour values for about seven days
// read into this app's periods (0000–1200 and 1200–2400 local). The service covers the United States
// and its territories only. Reading is pure (readPoints, readGridData); fetchNoaaForecast does the two
// requests with the fetch it is given.
//
// A period keeps the worst hour of its half day, since that is what limits an operation: highest
// and lowest temperature, strongest wind (and where it blew from) and gust, lowest visibility and
// ceiling, the total precipitation and the most severe kind; cloud, humidity and dew point are means.
import { PRECIPITATION_TYPES } from '../../domain/weather.js';

export const NOAA_HOST = 'https://api.weather.gov';
const HOUR = 3600000;
const round1 = (n) => Math.round(n * 10) / 10 + 0;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const good = (value) => ({ ok: true, value });
const bad = (reason) => ({ ok: false, reason });

/** The first request for a point (the service takes at most four decimals). */
export const pointsUrl = (lat, lng) => `${NOAA_HOST}/points/${round4(lat)},${round4(lng)}`;
const round4 = (n) => String(Math.round(n * 10000) / 10000);

/** What the service says went wrong (it answers problems as { title, detail }). */
const problemText = (json) => (json && typeof json === 'object' && (json.detail || json.title) ? String(json.detail || json.title) : null);

/** The answer to /points → { gridUrl, timeZone, office, place }. */
export function readPoints(json) {
  const p = json?.properties;
  const gridUrl = p?.forecastGridData;
  if (typeof gridUrl !== 'string' || !gridUrl.startsWith(`${NOAA_HOST}/`)) return bad(problemText(json) ?? 'The answer names no forecast grid for this point (NOAA covers the United States and its territories).');
  const near = p.relativeLocation?.properties;
  return good({ gridUrl, timeZone: typeof p.timeZone === 'string' ? p.timeZone : null, office: typeof p.gridId === 'string' ? p.gridId : '', place: near?.city ? `${near.city}${near.state ? `, ${near.state}` : ''}` : '' });
}

/** "PT1H", "P1DT6H", "P7D" → hours. */
function durationHours(text) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(text ?? '');
  return m ? Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0) + Number(m[3] ?? 0) / 60 : 0;
}
// A unit as the service names it ("wmoUnit:km_h-1") → a function to this app's unit; an unknown unit is left out.
const UNITS = {
  temperature: { degC: (v) => v, degF: (v) => ((v - 32) * 5) / 9, K: (v) => v - 273.15 },
  speed: { 'km_h-1': (v) => v / 1.852, 'm_s-1': (v) => v * 1.943844, kt: (v) => v, kn: (v) => v },
  km: { m: (v) => v / 1000, km: (v) => v },
  ft: { m: (v) => v * 3.28084, ft: (v) => v },
  mm: { mm: (v) => v, 'kg_m-2': (v) => v, m: (v) => v * 1000, in: (v) => v * 25.4 },
  percent: { percent: (v) => v },
  degrees: { 'degree_(angle)': (v) => ((v % 360) + 360) % 360 },
  inHg: { Pa: (v) => v / 3386.389, hPa: (v) => v / 33.86389 },
};
const converter = (kind, uom) => UNITS[kind][String(uom ?? '').replace(/^\w+:/, '')] ?? null;

// What is falling, most severe first, and the service's words for each.
const SEVERITY = ['thunderstorm', 'hail', 'freezingRain', 'sleet', 'snow', 'rain', 'drizzle'];
const FALLING = {
  thunderstorms: 'thunderstorm', hail: 'hail', freezing_rain: 'freezingRain', freezing_drizzle: 'freezingRain', sleet: 'sleet', ice_pellets: 'sleet',
  snow: 'snow', snow_showers: 'snow', rain: 'rain', rain_showers: 'rain', drizzle: 'drizzle',
};

/**
 * A grid square's data → periods to import.
 * @param {object} json the gridpoints answer
 * @param {{ offsetMinutes?: number }} [options] local time = UTC + offsetMinutes (which hours make a half day)
 * @returns {{ ok: true, value: { periods: object[], updated: string|null, hours: number } } | { ok: false, reason: string }}
 */
export function readGridData(json, { offsetMinutes = 0 } = {}) {
  const p = json?.properties;
  if (!p || typeof p !== 'object') return bad(problemText(json) ?? 'The answer holds no forecast data.');
  const halves = new Map(); // "date|half" → { field: [values per hour] }
  let hours = 0;
  const bucket = (ms) => {
    const local = new Date(ms + offsetMinutes * 60000);
    const key = `${local.toISOString().slice(0, 10)}|${local.getUTCHours() < 12 ? '0000-1200' : '1200-2400'}`;
    if (!halves.has(key)) halves.set(key, {});
    return halves.get(key);
  };
  // every hour a value covers gets the value (share: the value is a total, spread over its hours)
  const spread = (name, into, kind, { share = false } = {}) => {
    const series = p[name];
    const to = kind ? converter(kind, series?.uom) : (v) => v;
    if (!Array.isArray(series?.values) || !to) return;
    for (const { validTime, value } of series.values) {
      if (value === null || value === undefined) continue;
      const [startText, lengthText] = String(validTime).split('/');
      const start = Date.parse(startText);
      const n = Math.round(durationHours(lengthText));
      if (!Number.isFinite(start) || n < 1 || n > 24 * 10) continue;
      const v = kind ? to(value) : value;
      for (let i = 0; i < n; i += 1) {
        const at = start + i * HOUR;
        const b = bucket(at);
        (b[into] ??= []).push({ at, v: share ? v / n : v });
        hours += into === 'temperature' ? 1 : 0;
      }
    }
  };
  spread('temperature', 'temperature', 'temperature');
  spread('dewpoint', 'dewPoint', 'temperature');
  spread('relativeHumidity', 'humidity', 'percent');
  spread('windSpeed', 'wind', 'speed');
  spread('windGust', 'gust', 'speed');
  spread('windDirection', 'direction', 'degrees');
  spread('skyCover', 'cloud', 'percent');
  spread('visibility', 'visibility', 'km');
  spread('ceilingHeight', 'ceiling', 'ft');
  spread('quantitativePrecipitation', 'precip', 'mm', { share: true });
  spread('pressure', 'pressure', 'inHg');
  spread('weather', 'weather', null);

  const values = (list) => (list ?? []).map((x) => x.v).filter(Number.isFinite);
  const max = (list) => (values(list).length ? Math.max(...values(list)) : null);
  const min = (list) => (values(list).length ? Math.min(...values(list)) : null);
  const mean = (list) => (values(list).length ? values(list).reduce((a, b) => a + b, 0) / values(list).length : null);
  const sum = (list) => (values(list).length ? values(list).reduce((a, b) => a + b, 0) : null);
  const set = (row, field, v, lo, hi) => { if (v !== null && Number.isFinite(v)) row[field] = round1(clamp(v, lo, hi)); };

  const periods = [...halves.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, b]) => {
    const [date, half] = key.split('|');
    const row = { date, half };
    set(row, 'temperatureMaxC', max(b.temperature), -80, 70);
    set(row, 'temperatureMinC', min(b.temperature), -80, 70);
    set(row, 'dewPointC', mean(b.dewPoint), -80, 70);
    set(row, 'humidityPct', mean(b.humidity), 0, 100);
    set(row, 'windSpeedKt', max(b.wind), 0, 250);
    const gust = max(b.gust);
    if (gust !== null) set(row, 'windGustKt', Math.max(gust, row.windSpeedKt ?? 0), 0, 250); // a gust is never below the wind
    const strongest = (b.wind ?? []).reduce((best, x) => (best === null || x.v > best.v ? x : best), null);
    const from = (b.direction ?? []).find((x) => x.at === strongest?.at) ?? (b.direction ?? [])[0];
    if (from) set(row, 'windDirectionDeg', from.v, 0, 359.9);
    set(row, 'cloudCoverPct', mean(b.cloud), 0, 100);
    set(row, 'visibilityKm', min(b.visibility), 0, 200);
    set(row, 'ceilingFt', min(b.ceiling), 0, 100000);
    set(row, 'precipitationMm', sum(b.precip), 0, 1000);
    set(row, 'pressureInHg', mean(b.pressure), 15, 33);
    if (b.weather) {
      const words = b.weather.flatMap((x) => (Array.isArray(x.v) ? x.v : [])).filter((w) => w && w.weather && w.coverage);
      const kinds = new Set(words.map((w) => FALLING[w.weather]).filter(Boolean));
      const worst = SEVERITY.find((k) => kinds.has(k)) ?? 'none';
      if (PRECIPITATION_TYPES.includes(worst)) row.precipitation = worst;
      const other = [...new Set(words.filter((w) => !FALLING[w.weather]).map((w) => String(w.weather).replace(/_/g, ' ')))];
      if (other.length) row.notes = (other.join(', ').charAt(0).toUpperCase() + other.join(', ').slice(1)).slice(0, 200);
    }
    return row;
  }).filter((row) => Object.keys(row).length > 2);
  if (!periods.length) return bad('The answer holds no forecast values.');
  // a total that started before the first forecast hour leaves a half day with rain and nothing else: not a period
  const whole = periods.some((r) => 'temperatureMaxC' in r) ? periods.filter((r) => 'temperatureMaxC' in r) : periods;
  return good({ periods: whole, updated: typeof p.updateTime === 'string' ? p.updateTime : null, hours });
}

/** Minutes ahead of UTC in a named time zone ("America/Denver") on a date; null where the zone is not known. */
export function zoneOffsetMinutes(timeZone, date) {
  try {
    const at = new Date(`${date}T12:00:00Z`);
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, Number(x.value)]));
    return Math.round((Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - at.getTime()) / 60000);
  } catch { return null; }
}

/**
 * Ask the service for a point's forecast.
 * @param {{ fetch: Function, lat: number, lng: number, offsetMinutes?: number|null, today?: string }} options
 *   offsetMinutes null: use the point's own time zone as the service names it
 * @returns {Promise<{ ok: true, value: { periods, updated, office, place, timeZone, offsetMinutes } } | { ok: false, reason: string }>}
 */
export async function fetchNoaaForecast({ fetch, lat, lng, offsetMinutes = null, today = new Date().toISOString().slice(0, 10) }) {
  const get = async (url) => {
    let response;
    try { response = await fetch(url, { headers: { Accept: 'application/geo+json' } }); } catch { return bad('Could not reach api.weather.gov: this computer is offline, or its network does not allow that site.'); }
    let json = null;
    try { json = await response.json(); } catch { /* not JSON: the status says what it was */ }
    if (!response.ok) return bad(response.status === 404 ? `NOAA has no forecast for this point (it covers the United States and its territories).${problemText(json) ? ` It says: ${problemText(json)}` : ''}` : `api.weather.gov answered ${response.status}${problemText(json) ? `: ${problemText(json)}` : ''}. Try again in a minute.`);
    return good(json);
  };
  const first = await get(pointsUrl(lat, lng));
  if (!first.ok) return first;
  const point = readPoints(first.value);
  if (!point.ok) return point;
  const second = await get(point.value.gridUrl);
  if (!second.ok) return second;
  const offset = offsetMinutes ?? (point.value.timeZone ? zoneOffsetMinutes(point.value.timeZone, today) : null) ?? 0;
  const read = readGridData(second.value, { offsetMinutes: offset });
  if (!read.ok) return read;
  return good({ ...read.value, office: point.value.office, place: point.value.place, timeZone: point.value.timeZone, offsetMinutes: offset });
}
