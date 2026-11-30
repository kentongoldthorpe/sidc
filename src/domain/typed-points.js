// Points typed or pasted as text, in the forms people copy them from (one reader for the AO, typed
// lines and areas, and the workbook):
//
//   18S UJ 2348 0648                       MGRS (the square's centre, as everywhere in the app)
//   38.8895, -77.0352    38.8895 -77.0352  decimal latitude, longitude (comma, space or tab)
//   38.8895N 77.0352W    N38.8895 W77.0352 with hemisphere letters, either order (77W 38N too)
//   38°53'22"N 77°02'07"W   38 53 22 N 77 2 7 W   degrees, minutes, seconds
//   [[-77.0352, 38.8895], …]               GeoJSON coordinates, or a GeoJSON geometry or feature
//   POLYGON((-77.0352 38.8895, …))         WKT (LINESTRING, POLYGON, MULTIPOINT)
//
// Points are separated by line breaks or semicolons. GeoJSON and WKT are longitude first, as they
// define; a plain pair is latitude first, unless its first number cannot be a latitude (> 90) and its
// second can: then it is read as longitude, latitude, and a note says so. A closing point that repeats
// the first (as GIS writes areas) is dropped, with a note.
//
//   readTypedPoints(text) → { points: { lat, lng }[], notes: string[] } | { problem: { index, text, reason } }
import { parseMgrs } from './mgrs.js';

const NUM = String.raw`[-+]?\d+(?:\.\d+)?`;
const PAIR = new RegExp(`^(${NUM})\\s*[,\\s]\\s*(${NUM})$`);
const inRange = ({ lat, lng }) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** One coordinate: degrees, minutes and seconds as numbers, a hemisphere letter or sign. */
function coordinate(text) {
  const letters = text.toUpperCase().match(/[NSEW]/g) ?? [];
  if (letters.length > 1) return null;
  const numbers = text.replace(/[NSEWnsew]/g, ' ').match(/[-+]?\d+(?:\.\d+)?/g) ?? [];
  if (numbers.length < 1 || numbers.length > 3) return null;
  const [d, m = 0, s = 0] = numbers.map(Number);
  if (m < 0 || m >= 60 || s < 0 || s >= 60 || (numbers.length > 1 && !Number.isInteger(d))) return null;
  const value = Math.abs(d) + m / 60 + s / 3600;
  const negative = d < 0 || /^-/.test(numbers[0]) || letters[0] === 'S' || letters[0] === 'W';
  return { value: negative ? -value : value, axis: letters[0] ? (letters[0] === 'N' || letters[0] === 'S' ? 'lat' : 'lng') : null };
}

/** One point (not MGRS, not a plain pair): with hemisphere letters or degree marks. */
function lettered(text) {
  const t = text.replace(/[°º′″'"’”]/g, ' ').replace(/\s+/g, ' ').trim();
  const at = [...t.matchAll(/[NSEW]/gi)].map((m) => m.index);
  let parts;
  if (at.length === 2) {
    parts = /^[NSEW]/i.test(t) ? [t.slice(0, at[1]), t.slice(at[1])] : [t.slice(0, at[0] + 1), t.slice(at[0] + 1)];
  } else if (at.length === 0) {
    const halves = t.split(',');
    if (halves.length === 2) parts = halves;
    else { const n = t.split(' '); if (n.length % 2) return null; parts = [n.slice(0, n.length / 2).join(' '), n.slice(n.length / 2).join(' ')]; }
  } else return null;
  const [a, b] = parts.map((p) => coordinate(p.replace(/,/g, ' ').trim()));
  if (!a || !b) return null;
  if (a.axis && a.axis === b.axis) return null;
  const lat = a.axis === 'lng' || b.axis === 'lat' ? b.value : a.value;
  const lng = a.axis === 'lng' || b.axis === 'lat' ? a.value : b.value;
  return { lat, lng };
}

/** GeoJSON coordinates (any depth), a geometry or a feature: [lng, lat] pairs in order. */
function fromGeoJson(value) {
  const pairs = [];
  const walk = (v) => {
    if (Array.isArray(v) && v.length >= 2 && v.length <= 3 && v.every((x) => typeof x === 'number')) { pairs.push({ lat: v[1], lng: v[0] }); return; }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (v && typeof v === 'object') walk(v.type === 'FeatureCollection' ? v.features : v.type === 'Feature' ? v.geometry : v.coordinates);
  };
  walk(value);
  return pairs;
}

export function readTypedPoints(text) {
  const notes = [];
  const t = String(text ?? '').trim();
  let points = null;
  if (/^[[{]/.test(t)) {
    try { points = fromGeoJson(JSON.parse(t)); } catch { return { problem: { index: 0, text: t.slice(0, 40), reason: 'starts like GeoJSON but is not valid JSON' } }; }
    if (!points.length) return { problem: { index: 0, text: t.slice(0, 40), reason: 'holds no coordinates' } };
    notes.push('Read as GeoJSON (longitude, latitude).');
  } else if (/^(MULTI)?(POLYGON|LINESTRING|POINT)\s*Z?\s*\(/i.test(t)) {
    points = t.replace(/^[A-Z\s]+/i, '').replace(/[()]/g, ' ').split(',').map((s) => s.trim().split(/\s+/).map(Number)).filter((n) => n.length >= 2).map(([lng, lat]) => ({ lat, lng }));
    notes.push('Read as WKT (longitude, latitude).');
  }
  if (points) {
    const bad = points.findIndex((p) => !inRange(p) || !Number.isFinite(p.lat + p.lng));
    if (bad >= 0) return { problem: { index: bad, text: `${points[bad].lng} ${points[bad].lat}`, reason: 'is not a longitude and latitude' } };
  } else {
    points = [];
    const items = t.split(/\r?\n|;/).map((s) => s.trim()).filter(Boolean);
    let swapped = 0;
    for (const [i, item] of items.entries()) {
      if (/^\d{1,2}\s*[C-HJ-NP-X]\s*[A-HJ-NP-Z]{2}/i.test(item)) {
        const m = parseMgrs(item);
        if (m.problems) return { problem: { index: i, text: item, reason: m.problems[0].reason } };
        points.push({ lat: m.lat, lng: m.lng });
        continue;
      }
      const pair = PAIR.exec(item.replace(/\t/g, ' '));
      let p = pair ? { lat: Number(pair[1]), lng: Number(pair[2]) } : lettered(item);
      if (p && pair && Math.abs(p.lat) > 90 && Math.abs(p.lng) <= 90) { p = { lat: p.lng, lng: p.lat }; swapped += 1; }
      if (!p || !inRange(p)) return { problem: { index: i, text: item, reason: p ? 'is out of range (latitude to ±90, longitude to ±180)' : 'is not a grid (18S UJ 2348 0648) or a latitude and longitude (38.89, -77.04 or 38.89N 77.04W)' } };
      points.push(p);
    }
    if (swapped) notes.push(`${swapped === items.length ? 'All points were' : `${swapped} point${swapped === 1 ? ' was' : 's were'}`} read as longitude, latitude (the first number is over 90).`);
  }
  if (points.length > 2 && points[0].lat === points.at(-1).lat && points[0].lng === points.at(-1).lng) {
    points.pop();
    notes.push('The last point repeated the first (a closed area) and was dropped.');
  }
  return { points, notes };
}
