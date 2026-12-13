// The weather as a strip per day (D135): what the Picture quadrant of Sheets and the Weather board
// draw. Pure: a forecast's periods and light data in, a description of each day out.
//
//   weatherDays({ periods, light }, { temperatureUnit }) → [{
//     date, title,                                   "2026-12-12", "SAT 12 DEC"
//     sun: { bmnt, sunrise, sunset, eent },          minutes after 0000 that day (null where not known)
//     halves: [{ half, text }],                      the two periods, in words
//     night: {                                       the night that starts that evening, to the next morning; null without a sunset
//       from, to,                                    sunset; the next day's sunrise + 1440 (null where the next day is not known)
//       eent, bmnt,                                  full dark begins; ends (next day's BMNT + 1440)
//       moon: [[from, to]],                          when the moon is up during the night (minutes after 0000 of this day)
//       illuminationPct, text } }]
//   forecastFromSheets(sheets, name) → { name, periods, light } | null    the Forecast and Light sheets' rows of one forecast
import { compassPoint, shownValue } from '../../domain/weather.js';
import { readColumnCell, readDate, readHalf, FORECAST_CSV_COLUMNS, LIGHT_CSV_COLUMNS } from './weather-csv.js';

const DAY = 1440;
const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const at = (date) => new Date(`${date}T00:00:00Z`);
const dayAfter = (date) => { const d = at(date); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const titleOf = (date) => { const d = at(date); return Number.isNaN(d.getTime()) ? date : `${DAY_NAMES[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]}`; };
/** "0546" → 346 minutes; null for anything else. */
export const minutesOf = (time) => (typeof time === 'string' && /^\d{4}$/.test(time) && Number(time.slice(2)) < 60 && Number(time) <= 2400 ? Number(time.slice(0, 2)) * 60 + Number(time.slice(2)) : null);
/** 346 → "0546" (past midnight wraps: 1500 → "0100"). */
export const timeOf = (minutes) => { const m = ((Math.round(minutes) % DAY) + DAY) % DAY; return `${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}`; };
const num = (n) => String(Math.round(n * 10) / 10);

/** One period in words: "44 to 58 °F · W 10 G 20 kt · vis 16 km · ceiling 1000 ft · rain 2 mm". */
export function periodText(p, temperatureUnit = 'F') {
  const t = (key) => (p[key] === undefined ? null : Math.round(shownValue(key, p[key], temperatureUnit)));
  const [lo, hi] = [t('temperatureMinC'), t('temperatureMaxC')];
  const parts = [];
  if (lo !== null || hi !== null) parts.push(`${lo !== null && hi !== null && lo !== hi ? `${lo} to ${hi}` : hi ?? lo} °${temperatureUnit}`);
  if (p.windSpeedKt !== undefined) parts.push(`${p.windDirectionDeg !== undefined ? `${compassPoint(p.windDirectionDeg)} ` : 'wind '}${num(p.windSpeedKt)}${p.windGustKt !== undefined && p.windGustKt > p.windSpeedKt ? ` G ${num(p.windGustKt)}` : ''} kt`);
  if (p.visibilityKm !== undefined) parts.push(`vis ${num(p.visibilityKm)} km`);
  if (p.ceilingFt !== undefined && p.ceilingFt < 100000) parts.push(`ceiling ${Math.round(p.ceilingFt)} ft`);
  if (p.cloudCoverPct !== undefined) parts.push(`cloud ${Math.round(p.cloudCoverPct)} %`);
  const falling = p.precipitation && p.precipitation !== 'none' ? p.precipitation.replace(/([A-Z])/g, ' $1').toLowerCase() : null;
  if (falling || p.precipitationMm) parts.push(`${falling ?? 'precipitation'}${p.precipitationMm ? ` ${num(p.precipitationMm)} mm` : ''}`);
  if (p.notes) parts.push(p.notes);
  return parts.join(' · ');
}

/** When the moon is up over two days (minutes after 0000 of the first), from each day's rise and set. */
function moonUp(today, tomorrow) {
  const events = [];
  const add = (l, shift) => { for (const [key, up] of [['moonrise', true], ['moonset', false]]) { const m = minutesOf(l?.[key]); if (m !== null) events.push({ at: m + shift, up }); } };
  add(today, 0);
  add(tomorrow, DAY);
  events.sort((a, b) => a.at - b.at);
  if (!events.length) return [];
  const spans = [];
  let since = events[0].up ? null : 0; // setting first: it was up at 0000
  for (const e of events) {
    if (e.up && since === null) since = e.at;
    else if (!e.up && since !== null) { spans.push([since, e.at]); since = null; }
  }
  if (since !== null) spans.push([since, 2 * DAY]);
  return spans;
}

/**
 * @param {{ periods?: object[], light?: object[] }} forecast periods { date, half, ...values }; light { date, bmnt, …, illuminationPct }
 * @param {{ temperatureUnit?: 'F'|'C' }} [options]
 */
export function weatherDays({ periods = [], light = [] } = {}, { temperatureUnit = 'F' } = {}) {
  const lightOf = new Map(light.map((l) => [l.date, l]));
  const dates = [...new Set([...periods.map((p) => p.date), ...light.map((l) => l.date)])].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return dates.map((date) => {
    const l = lightOf.get(date);
    const next = lightOf.get(dayAfter(date));
    const sun = Object.fromEntries(['bmnt', 'sunrise', 'sunset', 'eent'].map((k) => [k, minutesOf(l?.[k])]));
    const plus = (m) => (m === null ? null : m + DAY);
    let night = null;
    if (sun.sunset !== null) {
      const to = plus(minutesOf(next?.sunrise));
      const end = to ?? DAY + 720; // the strip ends at 1200 the next day
      const moon = moonUp(l, next).map(([a, b]) => [Math.max(a, sun.sunset), Math.min(b, end)]).filter(([a, b]) => b > a);
      const pct = typeof l.illuminationPct === 'number' ? l.illuminationPct : null;
      const moonText = moon.length ? `moon up ${moon.map(([a, b]) => `${timeOf(a)} to ${timeOf(b)}`).join(' and ')}` : (minutesOf(l.moonrise) !== null || minutesOf(l.moonset) !== null || minutesOf(next?.moonrise) !== null || minutesOf(next?.moonset) !== null) ? 'no moon during the night' : '';
      night = { from: sun.sunset, to, eent: sun.eent, bmnt: plus(minutesOf(next?.bmnt)), moon, illuminationPct: pct,
        text: [pct !== null ? `Illumination ${num(pct)} %` : '', moonText, to !== null ? `dark ${timeOf(sun.eent ?? sun.sunset)} to ${timeOf(plus(minutesOf(next?.bmnt)) ?? to)}` : ''].filter(Boolean).join(' · ') };
    }
    const halves = periods.filter((p) => p.date === date).sort((a, b) => (a.half < b.half ? -1 : 1)).map((p) => ({ half: p.half, text: periodText(p, temperatureUnit) }));
    return { date, title: titleOf(date), sun, halves, night };
  });
}

const lower = (s) => String(s ?? '').trim().toLowerCase();
const text = (v) => (v === null || v === undefined ? '' : String(v)).trim();
const FIELD_OF = { temp_max_c: 'temperatureMaxC', temp_min_c: 'temperatureMinC', wind_kt: 'windSpeedKt', gust_kt: 'windGustKt', wind_dir: 'windDirectionDeg', vis_km: 'visibilityKm', ceiling_ft: 'ceilingFt', cloud_pct: 'cloudCoverPct', precip_mm: 'precipitationMm', humidity_pct: 'humidityPct', dew_c: 'dewPointC', pressure_inhg: 'pressureInHg' };
const PRECIP = { '': null, none: 'none', drizzle: 'drizzle', rain: 'rain', snow: 'snow', sleet: 'sleet', 'freezing rain': 'freezingRain', freezingrain: 'freezingRain', hail: 'hail', thunderstorm: 'thunderstorm' };

/**
 * One forecast's rows of the Forecast and Light sheets, read cell by cell: what cannot be read is left out
 * (the sheet's own check says why when it is applied).
 * @param {{ name: string, rows: any[][] }[]} sheets
 * @param {string} [name] the forecast; without it, the first one named
 */
export function forecastFromSheets(sheets, name = '') {
  const rowsOf = (sheetName, known) => {
    const sheet = sheets.find((s) => lower(s.name) === sheetName);
    const head = (sheet?.rows?.[0] ?? []).map(lower);
    return (sheet?.rows ?? []).slice(1).map((row) => Object.fromEntries(head.map((h, i) => [h, text(row[i])]).filter(([h]) => h === 'forecast' || known.includes(h))));
  };
  const forecastRows = rowsOf('forecast', FORECAST_CSV_COLUMNS);
  const lightRows = rowsOf('light', LIGHT_CSV_COLUMNS);
  const wanted = lower(name) || lower([...forecastRows, ...lightRows].find((r) => r.forecast)?.forecast);
  if (!wanted) return null;
  const mine = (r) => lower(r.forecast) === wanted;
  const periods = forecastRows.filter(mine).filter((r) => r.date).map((r) => {
    const p = { date: readDate(r.date), half: readHalf(r.period ?? '') };
    for (const [column, field] of Object.entries(FIELD_OF)) { const v = r[column] ? readColumnCell(column, r[column]) : null; if (v !== null) p[field] = v; }
    const falling = PRECIP[lower(r.precip)];
    if (falling) p.precipitation = falling;
    if (r.notes) p.notes = r.notes;
    return p;
  });
  const light = lightRows.filter(mine).filter((r) => r.date).map((r) => {
    const l = { date: readDate(r.date) };
    for (const k of ['bmnt', 'sunrise', 'sunset', 'eent', 'moonrise', 'moonset']) { const t = (r[k] ?? '').replace(':', ''); if (/^\d{1,4}$/.test(t)) l[k] = t.padStart(4, '0'); }
    const pct = r.illum_pct ? Number(r.illum_pct.replace(/\s*%$/, '')) : NaN;
    if (Number.isFinite(pct)) l.illuminationPct = pct;
    return l;
  });
  const shown = [...forecastRows, ...lightRows].find(mine)?.forecast ?? name;
  return { name: shown, periods, light };
}
