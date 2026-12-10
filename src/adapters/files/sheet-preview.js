// What a row of a sheet will look like (D128), worked out from its cells before it is added: the
// preview pane of the Sheets workspace draws this beside the form. Pure: text in, a description out.
// The same readers the sheets use (symbol words, typed points), so the preview cannot show what the
// sheet would refuse.
//
//   previewOf(sheetName, header, values, sheets) →
//     { kind: 'symbol', sidc, label, modifiers, from?: 'type' }      a unit, a type, an ORBAT unit
//     { kind: 'shape', closed, points: { lat, lng }[], span }        a line, an area (span: metres across)
//     { kind: 'place', point: { lat, lng } }                         a point
//     { kind: 'ring', radius, minRadius, arc, bearing }              a range ring, a sector, a system's reach
//     { kind: 'fields' }                                             anything else: its cells only
//   each with  rows: [column, text][]  (the cells that are filled in)  and  problem?: string
import { TABS, SHEET_TYPES, cellText } from './workbook.js';
import { symbolFromWords, isSymbolWords } from '../../domain/symbol-words.js';
import { readTypedPoints } from '../../domain/typed-points.js';
import { distance } from '../../domain/geodesy.js';

const lower = (s) => String(s ?? '').trim().toLowerCase();
const num = (text) => { const n = Number(String(text ?? '').trim()); return String(text ?? '').trim() !== '' && Number.isFinite(n) ? n : null; };
/** Metres from "4000", "4 km", "400 m" (as the Systems sheet reads a range). */
export const metresOf = (text) => {
  const m = /^\s*([\d.,]+)\s*(km|k|m)?\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(/^k/i.test(m[2] ?? '') ? n * 1000 : n) : null;
};
const sheetKind = (sheetName) => {
  const name = lower(sheetName);
  if (name === lower(TABS.types)) return 'units';
  if (name === lower(TABS.systems)) return 'system';
  if (name.startsWith('orbat_')) return 'units';
  if (name.startsWith('tm_')) return name.endsWith('_units') ? 'units' : null;
  return SHEET_TYPES.find((t) => name.endsWith(`_${t}`)) ?? null;
};
/** A symbol cell as a code: words read, a code kept; null with the reason when the words cannot be read. */
const codeOf = (text) => {
  const t = String(text ?? '').trim();
  if (!t) return { sidc: null };
  if (!isSymbolWords(t)) return { sidc: t };
  const read = symbolFromWords(t);
  return read.ok ? { sidc: read.sidc } : { sidc: null, problem: read.reason };
};

/**
 * @param {string} sheetName
 * @param {any[]} header  the sheet's first row
 * @param {Record<string, string>} values  column → text (a form's boxes, or a row's cells)
 * @param {{ name: string, rows: any[][] }[]} sheets  every sheet as it stands (a type's symbol is looked up in Types)
 */
export function previewOf(sheetName, header, values, sheets = []) {
  const v = Object.fromEntries(Object.entries(values).map(([k, x]) => [lower(k), String(x ?? '').trim()]));
  const rows = header.map((h) => cellText(h)).filter((c) => c && v[lower(c)]).map((c) => [c, v[lower(c)]]);
  if (!rows.length) return { kind: 'empty', rows };
  const kind = sheetKind(sheetName);
  if (kind === 'units') {
    const own = codeOf(v.sidc);
    let sidc = own.sidc;
    let from;
    if (!sidc && !own.problem && v.type) { // the type's symbol, as the sheet would fill it in
      const types = sheets.find((s) => lower(s.name) === lower(TABS.types));
      const head = (types?.rows?.[0] ?? []).map((h) => lower(cellText(h)));
      const row = (types?.rows ?? []).slice(1).find((r) => lower(cellText(r[head.indexOf('name')])) === lower(v.type));
      const typed = row ? codeOf(cellText(row[head.indexOf('sidc')])) : { sidc: null, problem: `"${v.type}" is not in the ${TABS.types} sheet` };
      if (typed.sidc) { sidc = typed.sidc; from = 'type'; } else return { kind: 'fields', rows, problem: typed.problem };
    }
    if (!sidc) return { kind: 'fields', rows, ...(own.problem ? { problem: own.problem } : {}) };
    const modifiers = Object.fromEntries([['higherFormation', v.higherformation], ['additionalInformation', v.additionalinformation], ['staffComments', v.staffcomments || (v.task && v.task.length <= 50 ? v.task : '')], ['quantity', /^\d{1,9}$/.test(v.quantity ?? '') ? v.quantity : '']].filter(([, x]) => x));
    return { kind: 'symbol', sidc, label: v.label ?? '', modifiers, ...(from ? { from } : {}), rows };
  }
  if (kind === 'line' || kind === 'polygon') {
    if (!v.points) return { kind: 'fields', rows };
    const read = readTypedPoints(v.points);
    if (read.problem) return { kind: 'fields', rows, problem: `points: ${read.problem.reason}` };
    const need = kind === 'polygon' ? 3 : 2;
    if (read.points.length < need) return { kind: 'fields', rows, problem: `points: ${kind === 'polygon' ? 'an area' : 'a line'} needs ${need} or more` };
    let span = 0;
    for (const a of read.points) for (const b of read.points) span = Math.max(span, distance(a, b));
    return { kind: 'shape', closed: kind === 'polygon', points: read.points, span: Math.round(span), rows };
  }
  if (kind === 'point') {
    const text = v.mgrs || (v.lat && v.lng ? `${v.lat}, ${v.lng}` : '');
    if (!text) return { kind: 'fields', rows };
    const read = readTypedPoints(text);
    return read.problem || read.points.length !== 1 ? { kind: 'fields', rows, problem: `mgrs: ${read.problem?.reason ?? 'one grid'}` } : { kind: 'place', point: read.points[0], rows };
  }
  if (kind === 'ring' || kind === 'system') {
    const radius = metresOf(kind === 'system' ? v.maxrange : v.radius);
    if (!radius) return { kind: 'fields', rows };
    const minRadius = metresOf(kind === 'system' ? v.minrange : v.minradius) ?? 0;
    const arc = num(v.arc);
    return { kind: 'ring', radius, minRadius: minRadius < radius ? minRadius : 0, arc: arc && arc > 0 && arc < 360 ? arc : 360, bearing: num(v.bearing) ?? 0, rows };
  }
  return { kind: 'fields', rows };
}
