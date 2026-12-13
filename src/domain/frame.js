// Export frame value object: what a slide shows. Resolution-independent:
//   { aspect: '16:9' | '4:3' | '5:4', center: { lat, lng }, width, rotation? }
// rotation (D110): the true bearing at the top of the slide, degrees, more than 0 and less than 360;
// absent means north is up. The frame turns about its centre; width is then along the slide's width.
// width is the frame's width in degrees of longitude (Web Mercator x is linear in longitude), so the
// same frame gives the same picture on any screen and at any slide resolution.
import { parseLatLng } from './lat-lng.js';

export const ASPECTS = Object.freeze({ '16:9': 16 / 9, '2:1': 2, '4:3': 4 / 3, '5:4': 5 / 4 }); // 2:1 (16:8): a 16:9 slide less a template's header and footer (D142)
export const MAX_WIDTH = 360;

/** @returns {{ value: object } | { problems: {field:string, reason:string}[] }} */
export function parseFrame(raw, field = 'frame') {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { problems: [{ field, reason: 'must be an object { aspect, center, width }' }] };
  const problems = [];
  if (!(raw.aspect in ASPECTS)) problems.push({ field: `${field}.aspect`, reason: `must be one of ${Object.keys(ASPECTS).join(', ')}` });
  const center = parseLatLng(raw.center, `${field}.center`);
  if (center.problems) problems.push(...center.problems);
  if (typeof raw.width !== 'number' || !Number.isFinite(raw.width) || raw.width <= 0 || raw.width > MAX_WIDTH) {
    problems.push({ field: `${field}.width`, reason: `must be a number of degrees of longitude, more than 0 and at most ${MAX_WIDTH}` });
  }
  const rotation = raw.rotation ?? 0;
  if (typeof rotation !== 'number' || !Number.isFinite(rotation) || rotation < 0 || rotation >= 360) problems.push({ field: `${field}.rotation`, reason: 'must be degrees from true north, 0 to less than 360' });
  for (const key of Object.keys(raw)) if (!['aspect', 'center', 'width', 'rotation'].includes(key)) problems.push({ field: `${field}.${key}`, reason: 'unknown field' });
  return problems.length ? { problems } : { value: { aspect: raw.aspect, center: center.value, width: raw.width, ...(rotation ? { rotation } : {}) } };
}
