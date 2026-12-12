// Light data by location (D134): sun and moon worked out for a place and a day, with no network.
// BMNT and EENT are nautical twilight (the sun 12° below the horizon); sunrise and sunset are the
// upper limb on the horizon with standard refraction (−0.833°); moonrise and moonset likewise
// (+0.133° for the moon's parallax). Illumination is the lit part of the moon's disc at 2400 local
// on the day: the night that starts that evening.
//
// The sun's and moon's places come from the low-precision series of the Astronomical Almanac
// (sun to about 0.01°, moon to about 0.3°): times are good to a minute or two for the sun and a
// few minutes for the moon, up to about 65° latitude. Not for navigation or legal times.
//
//   lightForDay({ lat, lng, date, offsetMinutes }) → { bmnt, sunrise, sunset, eent, moonrise, moonset, illuminationPct }
//   times are local "HHMM" (local = UTC + offsetMinutes); null where it does not happen that day
import { isDate } from './weather.js';

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const OBLIQUITY = RAD * 23.4397;
const SUN_KM = 149598000;

/** Days since 2000-01-01 12:00 UTC. */
const daysSince2000 = (ms) => ms / DAY_MS - 10957.5;
const rightAscension = (l, b) => Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));
const declination = (l, b) => Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));

function sunPlace(d) {
  const m = RAD * (357.5291 + 0.98560028 * d);
  const l = m + RAD * (1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 0.0003 * Math.sin(3 * m)) + RAD * 102.9372 + Math.PI;
  return { ra: rightAscension(l, 0), dec: declination(l, 0) };
}
function moonPlace(d) {
  const L = RAD * (218.316 + 13.176396 * d); // mean longitude
  const M = RAD * (134.963 + 13.064993 * d); // moon's mean anomaly
  const F = RAD * (93.272 + 13.22935 * d); // argument of latitude
  const D = RAD * (297.85 + 12.190749 * d); // mean elongation
  const S = RAD * (357.5291 + 0.98560028 * d); // sun's mean anomaly
  const l = L + RAD * (6.289 * Math.sin(M) + 1.274 * Math.sin(2 * D - M) + 0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * M) - 0.186 * Math.sin(S) - 0.114 * Math.sin(2 * F)
    + 0.059 * Math.sin(2 * D - 2 * M) + 0.057 * Math.sin(2 * D - S - M) + 0.053 * Math.sin(2 * D + M) + 0.046 * Math.sin(2 * D - S) + 0.041 * Math.sin(M - S) - 0.035 * Math.sin(D) - 0.031 * Math.sin(M + S));
  const b = RAD * (5.128 * Math.sin(F) + 0.281 * Math.sin(M + F) + 0.278 * Math.sin(M - F) + 0.173 * Math.sin(2 * D - F) + 0.055 * Math.sin(2 * D - M + F) + 0.046 * Math.sin(2 * D - M - F) + 0.033 * Math.sin(2 * D + F));
  return { ra: rightAscension(l, b), dec: declination(l, b), km: 385001 - 20905 * Math.cos(M) };
}
function altitude(place, d, lat, lng) {
  const h = RAD * (280.16 + 360.9856235 * d) + RAD * lng - place.ra; // hour angle
  return Math.asin(Math.sin(RAD * lat) * Math.sin(place.dec) + Math.cos(RAD * lat) * Math.cos(place.dec) * Math.cos(h)) / RAD;
}
/** The sun's height above the horizon in degrees, at a moment (ms since 1970, UTC). */
export const sunAltitude = (ms, lat, lng) => altitude(sunPlace(daysSince2000(ms)), daysSince2000(ms), lat, lng);
/** The moon's height above the horizon in degrees (seen from the Earth's centre). */
export const moonAltitude = (ms, lat, lng) => altitude(moonPlace(daysSince2000(ms)), daysSince2000(ms), lat, lng);

/** The lit part of the moon's disc at a moment, 0 to 100. */
export function moonIlluminationPct(ms) {
  const d = daysSince2000(ms);
  const s = sunPlace(d);
  const m = moonPlace(d);
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(SUN_KM * Math.sin(phi), m.km - SUN_KM * Math.cos(phi));
  return Math.round(((1 + Math.cos(inc)) / 2) * 1000) / 10;
}

// The calendar without a clock: days since 1970-01-01 for a date, and back (the proleptic Gregorian calendar).
function dayNumber(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
}
function dateOfDay(n) {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  const two = (v) => String(v).padStart(2, '0');
  return `${String(y).padStart(4, '0')}-${two(m)}-${two(doy - Math.floor((153 * mp + 2) / 5) + 1)}`;
}

const STEP_MS = 10 * 60000;
/** The first moment in [from, to) where height(ms) passes the level going up (rising) or down, to the second; null if never. */
function crossing(height, level, from, to, rising) {
  let a = from;
  let ha = height(a) - level;
  for (let b = from + STEP_MS; b <= to; b += STEP_MS) {
    const hb = height(b) - level;
    if (rising ? ha < 0 && hb >= 0 : ha >= 0 && hb < 0) {
      let lo = a;
      let hi = b;
      while (hi - lo > 1000) { const mid = (lo + hi) / 2; if ((height(mid) - level >= 0) === rising) hi = mid; else lo = mid; }
      return hi < to ? hi : null;
    }
    a = b; ha = hb;
  }
  return null;
}
const hhmm = (ms, offsetMinutes, dayStart) => {
  if (ms === null) return null;
  const minutes = Math.min(1439, Math.max(0, Math.round((ms - dayStart) / 60000))); // a time in this day, to the minute
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}${String(minutes % 60).padStart(2, '0')}`;
};

/**
 * One day's light data at a place.
 * @param {{ lat: number, lng: number, date: string, offsetMinutes?: number }} at date "YYYY-MM-DD" (local); local time = UTC + offsetMinutes
 * @returns {{ bmnt, sunrise, sunset, eent, moonrise, moonset, illuminationPct } | null} null when the place or date is not valid
 */
export function lightForDay({ lat, lng, date, offsetMinutes = 0 }) {
  if (!isDate(date) || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || !Number.isFinite(offsetMinutes)) return null;
  const [y, m, d] = date.split('-').map(Number);
  const start = dayNumber(y, m, d) * DAY_MS - offsetMinutes * 60000; // 0000 local
  const end = start + DAY_MS;
  const sun = (ms) => sunAltitude(ms, lat, lng);
  const moon = (ms) => moonAltitude(ms, lat, lng);
  const t = (ms) => hhmm(ms, offsetMinutes, start);
  return {
    bmnt: t(crossing(sun, -12, start, end, true)),
    sunrise: t(crossing(sun, -0.833, start, end, true)),
    sunset: t(crossing(sun, -0.833, start, end, false)),
    eent: t(crossing(sun, -12, start, end, false)),
    moonrise: t(crossing(moon, 0.133, start, end, true)),
    moonset: t(crossing(moon, 0.133, start, end, false)),
    illuminationPct: moonIlluminationPct(end),
  };
}

/** Light data for a run of days: [{ date, ...values }] as weather.import takes it (what does not happen is left out). */
export function lightForDays({ lat, lng, from, days, offsetMinutes = 0 }) {
  if (!isDate(from) || !Number.isInteger(days) || days < 1) return [];
  const [y, m, d] = from.split('-').map(Number);
  const out = [];
  for (let i = 0; i < days; i += 1) {
    const date = dateOfDay(dayNumber(y, m, d) + i);
    const light = lightForDay({ lat, lng, date, offsetMinutes });
    if (!light) return [];
    out.push({ date, ...Object.fromEntries(Object.entries(light).filter(([, v]) => v !== null)) });
  }
  return out;
}
