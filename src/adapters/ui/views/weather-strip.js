// A day of weather drawn as a strip (D135), after the light-data graphic of ATP 2-01.3: a track for
// the day (0000 to 2400: night, twilight, daylight) and a bar for the night that follows (1200 to
// 1200 the next day: dark from EENT to BMNT, the moon where it is up, brighter the fuller it is).
// What to draw comes from files/weather-picture.js (pure); this only draws it.
import { el } from './dom.js';
import { timeOf } from '../../files/weather-picture.js';

const W = 520;
const X0 = 46;
const X1 = 512;
const n = (v) => Number(v.toFixed(1));
const rect = (cls, a, b, y, h, x, more = '') => (b > a ? `<rect class="${cls}" x="${n(x(a))}" y="${y}" width="${n(x(b) - x(a))}" height="${h}"${more}/>` : '');
const tick = (m, y, h, x) => `<line class="wx-tick" x1="${n(x(m))}" y1="${y - 2}" x2="${n(x(m))}" y2="${y + h + 2}"/>`;
const label = (text, m, y, x, anchor) => `<text class="wx-label" x="${n(x(m) + (anchor === 'end' ? -2 : anchor === 'start' ? 2 : 0))}" y="${y}" text-anchor="${anchor}">${text}</text>`;
const hours = (from, y, x) => [0, 6, 12, 18, 24].map((h) => `<text class="wx-hour" x="${n(x(from + h * 60))}" y="${y}" text-anchor="middle">${String(((from / 60) + h) % 24).padStart(2, '0')}</text>`).join('');

function stripSvg(day) {
  const { bmnt, sunrise, sunset, eent } = day.sun;
  const xDay = (m) => X0 + ((X1 - X0) * Math.min(1440, Math.max(0, m))) / 1440;
  const xNight = (m) => X0 + ((X1 - X0) * (Math.min(2160, Math.max(720, m)) - 720)) / 1440;
  const known = sunrise !== null && sunset !== null;
  const dayRow = [
    `<text class="wx-row" x="0" y="24">DAY</text>`, hours(0, 9, xDay),
    rect(known ? 'wx-night' : 'wx-unknown', 0, 1440, 12, 16, xDay),
    known ? rect('wx-twilight', bmnt ?? sunrise, sunrise, 12, 16, xDay) + rect('wx-twilight', sunset, eent ?? sunset, 12, 16, xDay) + rect('wx-daylight', sunrise, sunset, 12, 16, xDay) : '',
    ...[[bmnt, 'end'], [sunrise, 'start'], [sunset, 'end'], [eent, 'start']].filter(([m]) => m !== null).map(([m, a]) => tick(m, 12, 16, xDay) + label(timeOf(m), m, 38, xDay, a)),
  ];
  const night = day.night;
  const nightRow = night ? [
    `<text class="wx-row" x="0" y="70">NIGHT</text>`, hours(720, 55, xNight),
    rect('wx-daylight', 720, 2160, 58, 16, xNight),
    rect('wx-twilight', night.from, night.eent ?? night.from, 58, 16, xNight),
    rect('wx-night', night.eent ?? night.from, night.bmnt ?? night.to ?? 2160, 58, 16, xNight),
    night.bmnt !== null && night.to !== null ? rect('wx-twilight', night.bmnt, night.to, 58, 16, xNight) : '',
    ...night.moon.map(([a, b]) => rect('wx-moon', a, b, 62, 8, xNight, ` rx="4" opacity="${n(0.2 + 0.8 * ((night.illuminationPct ?? 50) / 100))}"`)),
    ...[[night.from, 'end'], [night.eent, 'start'], [night.bmnt, 'end'], [night.to, 'start']].filter(([m]) => m !== null).map(([m, a]) => tick(m, 58, 16, xNight) + label(timeOf(m), m, 84, xNight, a)),
  ] : [];
  const says = `${day.title}. ${['bmnt', 'sunrise', 'sunset', 'eent'].filter((k) => day.sun[k] !== null).map((k) => `${k === 'bmnt' ? 'BMNT' : k === 'eent' ? 'EENT' : k} ${timeOf(day.sun[k])}`).join(', ')}${night?.text ? `. Night: ${night.text}` : ''}`;
  const h = night ? 88 : 42;
  return `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${says.replace(/"/g, '&quot;')}" preserveAspectRatio="xMidYMid meet">${dayRow.join('')}${nightRow.join('')}</svg>`;
}

const HALF_TEXT = { '0000-1200': '0000–1200', '1200-2400': '1200–2400' };

/**
 * The days as strips, one under the other.
 * @param {object[]} days from weatherDays
 * @param {{ current?: string|null }} [options] the day to mark (the row being edited)
 * @returns {HTMLElement}
 */
export function weatherStrips(days, { current = null } = {}) {
  return el('div', { class: 'wx-strips', dataset: { weatherStrips: '' } }, ...days.map((day) => {
    const picture = el('div', { class: 'wx-picture' });
    picture.innerHTML = stripSvg(day); // drawn here from numbers and fixed words only
    return el('section', { class: `wx-strip${day.date === current ? ' is-current' : ''}`, dataset: { weatherDay: day.date }, attrs: day.date === current ? { 'aria-current': 'true' } : {} },
      el('h4', { class: 'wx-title', text: day.title }),
      picture,
      day.night?.text ? el('p', { class: 'wx-night-text', dataset: { weatherNight: '' }, text: day.night.text }) : null,
      ...day.halves.filter((x) => x.text).map((x) => el('p', { class: 'wx-half', dataset: { weatherHalf: x.half } }, el('span', { class: 'wx-half-name', text: HALF_TEXT[x.half] ?? x.half }), ` ${x.text}`)));
  }));
}
export const WEATHER_STRIP_LEGEND = 'Day: 0000 to 2400, dark, twilight (BMNT to sunrise, sunset to EENT) and daylight. Night: 1200 to 1200 the next day; the pale bar is the moon while it is up, brighter the fuller it is.';
