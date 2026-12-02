// Gaps (D75): what the order or the data does not say. One row per gap: what is missing, why it
// matters, the assumption used meanwhile, and a status as typed. A plan built on an assumption stays
// honest when the assumption is written down next to it; a gap still open is a request for information.
//
//   Gaps   { id: 'gaps', revision, rows: GapRow[] }
//   GapRow { id, gap, why?, assumption?, status? }
import { isObject } from '../shared/values.js';
import { deepFreeze } from '../shared/freeze.js';
import { ok, err } from '../shared/result.js';
import { ErrorCode } from '../shared/errors.js';

export const GAPS_ID = 'gaps';
export const GAP_ROWS_MAX = 300;
export const GAP_FIELDS = Object.freeze(['gap', 'why', 'assumption', 'status']);
export const GAP_LIMITS = Object.freeze({ gap: 400, why: 300, assumption: 500, status: 60 });

/** Still open: every status but one that starts with decided, answered, closed, done or resolved. */
export const gapOpen = (row) => !/^(decided|answered|closed|done|resolved)\b/i.test(String(row.status ?? '').trim());
export const gapCounts = (rows) => ({ total: rows.length, open: rows.filter(gapOpen).length });

/** @returns {{ problems: object[], value?: object[] }} */
export function parseGapRows(raw, newId = () => null, field = 'rows') {
  if (!Array.isArray(raw) || raw.length > GAP_ROWS_MAX) return { problems: [{ field, reason: `must be a list of at most ${GAP_ROWS_MAX} rows` }] };
  const problems = [];
  const ids = new Set();
  const rows = raw.map((r, i) => {
    const at = `${field}[${i}]`;
    if (!isObject(r)) { problems.push({ field: at, reason: 'must be an object' }); return null; }
    const before = problems.length;
    problems.push(...Object.keys(r).filter((k) => k !== 'id' && !GAP_FIELDS.includes(k)).map((k) => ({ field: `${at}.${k}`, reason: 'unknown field' })));
    const id = r.id ?? newId('gap');
    if (typeof id !== 'string' || id.trim() === '' || id.length > 128) problems.push({ field: `${at}.id`, reason: 'must be a non-blank id' });
    else if (ids.has(id)) problems.push({ field: `${at}.id`, reason: 'is used twice' });
    ids.add(id);
    const row = { id };
    for (const k of GAP_FIELDS) {
      const v = r[k] ?? '';
      if (typeof v !== 'string') { problems.push({ field: `${at}.${k}`, reason: 'must be text' }); continue; }
      const t = v.trim();
      if (t.length > GAP_LIMITS[k]) problems.push({ field: `${at}.${k}`, reason: `must be at most ${GAP_LIMITS[k]} characters` });
      else if (t) row[k] = t;
    }
    if (!row.gap) problems.push({ field: `${at}.gap`, reason: 'is required: what is missing' });
    return problems.length > before ? null : row;
  });
  return problems.length ? { problems } : { problems: [], value: rows };
}

export const emptyGaps = () => deepFreeze({ id: GAPS_ID, revision: 0, rows: [] });

/** Replace the rows. → { gaps, events: [gaps.updated] } (no event when nothing changed) */
export function setGapRows(gaps, rows, { newId }) {
  const parsed = parseGapRows(rows, newId);
  if (parsed.problems.length) return err(ErrorCode.VALIDATION_FAILED, 'The gaps are not valid', { problems: parsed.problems });
  if (JSON.stringify(parsed.value) === JSON.stringify(gaps.rows)) return ok({ gaps, events: [] });
  const updated = deepFreeze({ id: GAPS_ID, revision: gaps.revision + 1, rows: parsed.value });
  return ok({ gaps: updated, events: [{ type: 'gaps.updated', v: 1, payload: { gaps: updated } }] });
}

/** A stored document as the gaps, or null when it is not valid. */
export function readGaps(doc) {
  if (!isObject(doc) || !Number.isInteger(doc.revision) || doc.revision < 0) return null;
  const parsed = parseGapRows(doc.rows ?? []);
  return parsed.problems.length ? null : deepFreeze({ id: GAPS_ID, revision: doc.revision, rows: parsed.value });
}
