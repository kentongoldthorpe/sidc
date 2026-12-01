// The event matrix (D69; ATP 2-01.3 6-70): for each named area of interest, the indicators expected
// there, when (from H-hour), and the threat course of action each one points to; the table that goes
// with the event template (the NAIs, decision points and time phase lines drawn in a layer).
//
//   EventMatrix { id: 'event-matrix', revision, rows: EventRow[] }
//   EventRow    { id, nai, indicator, earliest?, latest?, coa?, dp?, notes? }
//
// A row names its NAI and its decision point as they are labelled on the map, and its COAs as they
// are named ("COA 1; COA 2" for more than one): by name, so the matrix is typed in a table. The
// checks say what does not line up; the rows are kept as typed.
import { isObject } from '../shared/values.js';
import { deepFreeze } from '../shared/freeze.js';
import { ok, err } from '../shared/result.js';
import { ErrorCode } from '../shared/errors.js';

export const EVENT_MATRIX_ID = 'event-matrix';
export const EVENT_ROWS_MAX = 500;
export const EVENT_FIELDS = Object.freeze(['nai', 'indicator', 'earliest', 'latest', 'coa', 'dp', 'notes']);
export const EVENT_LIMITS = Object.freeze({ nai: 40, indicator: 300, earliest: 12, latest: 12, coa: 120, dp: 40, notes: 300 });

/** "H+5", "H-24", "H", "h + 1.5" → hours from H-hour; null when it is not a time like that. */
export function hourOf(text) {
  const m = /^H\s*(?:([+-])\s*(\d{1,4}(?:\.\d+)?))?$/i.exec(String(text ?? '').trim());
  if (!m) return null;
  return m[1] ? (m[1] === '-' ? -1 : 1) * Number(m[2]) : 0;
}
/** A time as written: "H+5", "H-24", "H". */
export const hourText = (h) => (h === 0 ? 'H' : `H${h > 0 ? '+' : '-'}${Math.abs(h)}`);

const invalid = (problems) => err(ErrorCode.VALIDATION_FAILED, 'The event matrix is not valid', { problems });

/** @returns {{ problems: object[], value?: object[] }} */
export function parseEventRows(raw, newId = () => null, field = 'rows') {
  if (!Array.isArray(raw) || raw.length > EVENT_ROWS_MAX) return { problems: [{ field, reason: `must be a list of at most ${EVENT_ROWS_MAX} rows` }] };
  const problems = [];
  const ids = new Set();
  const rows = raw.map((r, i) => {
    const at = `${field}[${i}]`;
    if (!isObject(r)) { problems.push({ field: at, reason: 'must be an object' }); return null; }
    const before = problems.length;
    problems.push(...Object.keys(r).filter((k) => k !== 'id' && !EVENT_FIELDS.includes(k)).map((k) => ({ field: `${at}.${k}`, reason: 'unknown field' })));
    const id = r.id ?? newId('ev');
    if (typeof id !== 'string' || id.trim() === '' || id.length > 128) problems.push({ field: `${at}.id`, reason: 'must be a non-blank id' });
    else if (ids.has(id)) problems.push({ field: `${at}.id`, reason: 'is used twice' });
    ids.add(id);
    const row = { id };
    for (const k of EVENT_FIELDS) {
      const v = r[k] ?? '';
      if (typeof v !== 'string') { problems.push({ field: `${at}.${k}`, reason: 'must be text' }); continue; }
      const t = v.trim();
      if (t.length > EVENT_LIMITS[k]) problems.push({ field: `${at}.${k}`, reason: `must be at most ${EVENT_LIMITS[k]} characters` });
      else if ((k === 'earliest' || k === 'latest') && t && hourOf(t) === null) problems.push({ field: `${at}.${k}`, reason: 'must be a time from H-hour, like H+5 or H-24' });
      else if (t) row[k] = k === 'earliest' || k === 'latest' ? hourText(hourOf(t)) : t;
    }
    if (!row.nai) problems.push({ field: `${at}.nai`, reason: 'is required: the named area of interest' });
    if (!row.indicator) problems.push({ field: `${at}.indicator`, reason: 'is required: what would be seen there' });
    return problems.length > before ? null : row;
  });
  return problems.length ? { problems } : { problems: [], value: rows };
}

export const emptyEventMatrix = () => deepFreeze({ id: EVENT_MATRIX_ID, revision: 0, rows: [] });

/** Replace the rows. → { matrix, events: [event-matrix.updated] } (no event when nothing changed) */
export function setEventRows(matrix, rows, { newId }) {
  const parsed = parseEventRows(rows, newId);
  if (parsed.problems.length) return invalid(parsed.problems);
  if (JSON.stringify(parsed.value) === JSON.stringify(matrix.rows)) return ok({ matrix, events: [] });
  const updated = deepFreeze({ id: EVENT_MATRIX_ID, revision: matrix.revision + 1, rows: parsed.value });
  return ok({ matrix: updated, events: [{ type: 'event-matrix.updated', v: 1, payload: { matrix: updated } }] });
}

/** A stored document as the matrix, or null when it is not valid. */
export function readEventMatrix(doc) {
  if (!isObject(doc) || !Number.isInteger(doc.revision) || doc.revision < 0) return null;
  const parsed = parseEventRows(doc.rows ?? []);
  return parsed.problems.length ? null : deepFreeze({ id: EVENT_MATRIX_ID, revision: doc.revision, rows: parsed.value });
}

// ---- reading it ----

/** A name as compared: without its code ("NAI 3" and "3" are the same NAI), case and spacing. */
export const eventKey = (text, code) => String(text ?? '').trim().toLowerCase().replace(new RegExp(`^${code}\\s*`, 'i'), '').replace(/\s+/g, ' ');
/** The courses of action a row points to: "COA 1; COA 2" → ["COA 1", "COA 2"]. */
export const rowCoas = (row) => String(row.coa ?? '').split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
/** The rows in time order (earliest, then latest; untimed last), keeping the typed order within a time. */
export function byTime(rows) {
  const t = (r) => hourOf(r.earliest) ?? hourOf(r.latest) ?? Infinity;
  return rows.map((r, i) => ({ r, i })).sort((a, b) => t(a.r) - t(b.r) || a.i - b.i).map((x) => x.r);
}

/**
 * What does not line up between the matrix and the rest of the project.
 * @param {object[]} rows
 * @param {{ nais: string[], dps: string[], coas: string[] }} project labels of the NAIs (and TAIs) and decision points drawn, names of the threat COAs
 * @returns {{ unknownNais: string[], emptyNais: string[], unknownDps: string[], unknownCoas: string[], backwards: object[], sameForAll: string[], silentCoas: string[] }}
 *   unknownNais: named in a row, not drawn; emptyNais: drawn, with no indicator; backwards: rows whose
 *   latest is before their earliest; sameForAll: NAIs whose indicators point to every COA alike (they
 *   do not tell them apart); silentCoas: COAs no indicator points to.
 */
export function eventChecks(rows, { nais = [], dps = [], coas = [] } = {}) {
  const uniq = (list) => [...new Map(list.map((x) => [x.toLowerCase(), x])).values()];
  const drawnNais = new Set(nais.map((n) => eventKey(n, '(nai|tai)')));
  const drawnDps = new Set(dps.map((n) => eventKey(n, 'dp')));
  const knownCoas = new Set(coas.map((c) => c.trim().toLowerCase()));
  const used = new Set(rows.map((r) => eventKey(r.nai, '(nai|tai)')));
  const named = uniq(rows.flatMap(rowCoas));
  const byNai = new Map();
  for (const r of rows) { const k = eventKey(r.nai, '(nai|tai)'); byNai.set(k, { name: r.nai, coas: new Set([...(byNai.get(k)?.coas ?? []), ...rowCoas(r).map((c) => c.toLowerCase())]) }); }
  return {
    unknownNais: uniq(rows.filter((r) => !drawnNais.has(eventKey(r.nai, '(nai|tai)'))).map((r) => r.nai)),
    emptyNais: uniq(nais.filter((n) => !used.has(eventKey(n, '(nai|tai)')))),
    unknownDps: uniq(rows.filter((r) => r.dp && !drawnDps.has(eventKey(r.dp, 'dp'))).map((r) => r.dp)),
    unknownCoas: knownCoas.size ? named.filter((c) => !knownCoas.has(c.toLowerCase())) : [],
    backwards: rows.filter((r) => hourOf(r.earliest) !== null && hourOf(r.latest) !== null && hourOf(r.latest) < hourOf(r.earliest)),
    sameForAll: named.length > 1 ? [...byNai.values()].filter((n) => n.coas.size === named.length).map((n) => n.name) : [],
    silentCoas: coas.filter((c) => !named.some((n) => n.toLowerCase() === c.trim().toLowerCase())),
  };
}
