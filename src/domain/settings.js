// Briefing settings: the shared export frame, the classification marking shown on every slide, and
// the area of operations (E6-6; optional: absent until set, null clears it).
// Pure functions like the COA aggregate: (settings, input) → Result<{ settings, events }>.
import { parseFrame } from './frame.js';
import { parseAo } from './area-of-operations.js';
import { jsonEqual } from './map-symbol.js';
import { deepFreeze } from '../shared/freeze.js';
import { ok, err } from '../shared/result.js';
import { ErrorCode } from '../shared/errors.js';

export const MARKING_MAX = 80;
/** Unclassified by default, and always explicit (never a blank banner). */
export const DEFAULT_MARKING = Object.freeze({ text: 'UNCLASSIFIED', color: '#007a33' });
export const DEFAULT_SETTINGS = deepFreeze({ revision: 0, frame: null, marking: { ...DEFAULT_MARKING } });

/** @returns {{ value: object } | { problems: {field:string, reason:string}[] }} */
export function parseMarking(raw, field = 'marking') {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { problems: [{ field, reason: 'must be an object { text, color }' }] };
  const problems = [];
  const text = typeof raw.text === 'string' ? raw.text.trim() : null;
  if (text === null || text === '') problems.push({ field: `${field}.text`, reason: 'must not be blank (slides are always marked)' });
  else if (text.length > MARKING_MAX) problems.push({ field: `${field}.text`, reason: `must be at most ${MARKING_MAX} characters` });
  if (typeof raw.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(raw.color)) problems.push({ field: `${field}.color`, reason: 'must be a colour like #007a33' });
  for (const key of Object.keys(raw)) if (key !== 'text' && key !== 'color') problems.push({ field: `${field}.${key}`, reason: 'unknown field' });
  return problems.length ? { problems } : { value: { text, color: raw.color.toLowerCase() } };
}

export const LEGEND_MARKS = Object.freeze(['line', 'dashed', 'area', 'point']);
export const LEGEND_TEXT_MAX = 60;
export const LEGEND_HIDDEN_MAX = 300;
export const LEGEND_ADDED_MAX = 30;

/**
 * The slide legend as customised (D113): { hidden: string[], added: { text, color, mark }[] }.
 * hidden: the text of rows to leave out (a unit's name, a terrain class), whichever COA they are on.
 * added: rows of your own, each a mark (line, dashed line, area or point) in a colour, and its text.
 * @returns {{ value: object | null } | { problems: {field:string, reason:string}[] }}  value null: nothing customised
 */
export function parseLegend(raw, field = 'legend') {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { problems: [{ field, reason: 'must be an object { hidden, added }' }] };
  const problems = [];
  for (const key of Object.keys(raw)) if (key !== 'hidden' && key !== 'added') problems.push({ field: `${field}.${key}`, reason: 'unknown field' });
  const hidden = raw.hidden ?? [];
  const added = raw.added ?? [];
  if (!Array.isArray(hidden) || hidden.length > LEGEND_HIDDEN_MAX || hidden.some((t) => typeof t !== 'string' || !t.trim() || t.length > 200)) problems.push({ field: `${field}.hidden`, reason: `must be a list of at most ${LEGEND_HIDDEN_MAX} row texts` });
  if (!Array.isArray(added) || added.length > LEGEND_ADDED_MAX) problems.push({ field: `${field}.added`, reason: `must be a list of at most ${LEGEND_ADDED_MAX} rows` });
  else added.forEach((row, i) => {
    const at = `${field}.added[${i}]`;
    if (row === null || typeof row !== 'object' || Array.isArray(row)) { problems.push({ field: at, reason: 'must be an object { text, color, mark }' }); return; }
    if (typeof row.text !== 'string' || !row.text.trim() || row.text.trim().length > LEGEND_TEXT_MAX) problems.push({ field: `${at}.text`, reason: `must be 1 to ${LEGEND_TEXT_MAX} characters` });
    if (typeof row.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(row.color)) problems.push({ field: `${at}.color`, reason: 'must be a colour like #007a33' });
    if (!LEGEND_MARKS.includes(row.mark)) problems.push({ field: `${at}.mark`, reason: `must be one of ${LEGEND_MARKS.join(', ')}` });
    for (const key of Object.keys(row)) if (!['text', 'color', 'mark'].includes(key)) problems.push({ field: `${at}.${key}`, reason: 'unknown field' });
  });
  if (problems.length) return { problems };
  const value = { hidden: [...new Set(hidden.map((t) => t.trim()))], added: added.map((r) => ({ text: r.text.trim(), color: r.color.toLowerCase(), mark: r.mark })) };
  return { value: value.hidden.length || value.added.length ? value : null };
}

/** Problems with a settings change { frame?, marking?, ao?, legend? } (frame, ao and legend may be null to clear them). */
export function checkSettingsChange({ frame, marking, ao, legend }) {
  return [
    ...(frame === undefined || frame === null ? [] : parseFrame(frame).problems ?? []),
    ...(marking === undefined ? [] : parseMarking(marking).problems ?? []),
    ...(ao === undefined || ao === null ? [] : parseAo(ao).problems),
    ...(legend === undefined || legend === null ? [] : parseLegend(legend).problems ?? []),
  ];
}

/** Apply a change; unchanged values are ignored and give no events. */
export function updateSettings(settings, { frame, marking, ao, legend }) {
  const problems = checkSettingsChange({ frame, marking, ao, legend });
  if (problems.length) return err(ErrorCode.VALIDATION_FAILED, 'The settings are not valid', { problems });
  const next = {};
  if (frame !== undefined) {
    const value = frame === null ? null : parseFrame(frame).value;
    if (!jsonEqual(value, settings.frame)) next.frame = value;
  }
  if (marking !== undefined) {
    const value = parseMarking(marking).value;
    if (!jsonEqual(value, settings.marking)) next.marking = value;
  }
  if (ao !== undefined) {
    const value = ao === null ? null : parseAo(ao).value;
    if (!jsonEqual(value, settings.ao ?? null)) next.ao = value;
  }
  if (legend !== undefined) {
    const value = legend === null ? null : parseLegend(legend).value;
    if (!jsonEqual(value, settings.legend ?? null)) next.legend = value;
  }
  const changed = Object.keys(next);
  if (changed.length === 0) return ok({ settings, events: [] });
  const merged = { ...settings, ...next, revision: settings.revision + 1 };
  if (merged.ao === null) delete merged.ao; // no area of operations: no field
  if (merged.legend === null) delete merged.legend; // the legend as it comes: no field
  const updated = deepFreeze(merged);
  return ok({ settings: updated, events: [{ type: 'settings.updated', v: 1, payload: { settings: updated, changed } }] });
}
