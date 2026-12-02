// An order of battle (Epic 8, D52): a named list of units with no position (a force, friendly or
// threat), built once and placed on COAs. Its units have the fields a unit has on the map, minus the
// position: symbol code, name, the text modifiers, HVT, weapons and details, and optionally the
// unit template it came from. Placing one copies it into a COA (matched again by name: a COA unit
// called like an ORBAT unit is that unit); the ORBAT does not move.
//
//   Orbat     { id, revision, name, createdAt, updatedAt, strength?, units: OrbatUnit[] }
//   strength: the force's strength in percent (1–99, D81); none is full strength. The units keep their
//   full-strength equipment; the reduced counts are worked out where they are shown (equipment.js).
//   OrbatUnit { id, sidc, label, modifiers, hvt?, weapons?, details?, template? }
import { parseSymbolFields } from './map-symbol.js';
import { isObject } from '../shared/values.js';
import { deepFreeze } from '../shared/freeze.js';
import { ok, err } from '../shared/result.js';
import { ErrorCode } from '../shared/errors.js';

export const ORBAT_NAME_MAX = 60;
export const ORBAT_UNITS_MAX = 500;
export const ORBAT_UNIT_KEYS = Object.freeze(['id', 'sidc', 'label', 'modifiers', 'hvt', 'weapons', 'details', 'template']);
const TEMPLATE_NAME_MAX = 60;

const invalid = (problems) => err(ErrorCode.VALIDATION_FAILED, 'The order of battle is not valid', { problems });

/** A strength in percent: a whole number 1–100, or null / nothing for full strength. */
export function checkOrbatStrength(strength, field = 'strength') {
  if (strength === undefined || strength === null) return [];
  return Number.isInteger(strength) && strength >= 1 && strength <= 100 ? [] : [{ field, reason: 'must be a whole number from 1 to 100 (percent)' }];
}
const strengthField = (strength) => (Number.isInteger(strength) && strength < 100 ? { strength } : {});

export function checkOrbatName(name, field = 'name') {
  if (typeof name !== 'string' || name.trim() === '') return [{ field, reason: 'must not be blank' }];
  if (name.trim().length > ORBAT_NAME_MAX) return [{ field, reason: `must be at most ${ORBAT_NAME_MAX} characters` }];
  return [];
}

/**
 * Check an ORBAT's units. A unit without an id gets one from `newId`.
 * @param {(prefix: string) => string} newId
 * @returns {{ problems: object[], value?: object[] }}
 */
export function parseOrbatUnits(raw, newId, field = 'units', isKnownSidc = () => true) {
  if (!Array.isArray(raw) || raw.length > ORBAT_UNITS_MAX) return { problems: [{ field, reason: `must be a list of at most ${ORBAT_UNITS_MAX} units` }] };
  const problems = [];
  const ids = new Set();
  const units = raw.map((u, i) => {
    const at = `${field}[${i}]`;
    if (!isObject(u)) { problems.push({ field: at, reason: 'must be an object' }); return null; }
    const before = problems.length;
    problems.push(...Object.keys(u).filter((k) => !ORBAT_UNIT_KEYS.includes(k)).map((k) => ({ field: `${at}.${k}`, reason: 'unknown field' })));
    const id = u.id ?? newId('ob');
    if (typeof id !== 'string' || id.trim() === '' || id.length > 128) problems.push({ field: `${at}.id`, reason: 'must be a non-blank id' });
    else if (ids.has(id)) problems.push({ field: `${at}.id`, reason: 'is used twice' });
    ids.add(id);
    if (!('sidc' in u)) problems.push({ field: `${at}.sidc`, reason: 'is required' });
    const { id: _id, template, ...fields } = u;
    const parsed = parseSymbolFields({ label: '', modifiers: {}, ...fields });
    problems.push(...parsed.problems.map((p) => ({ ...p, field: `${at}.${p.field}` })));
    if (!parsed.problems.length && 'sidc' in u && !isKnownSidc(parsed.value.sidc)) problems.push({ field: `${at}.sidc`, reason: 'is not a symbol the app can draw' });
    if (template !== undefined && (typeof template !== 'string' || template.trim().length > TEMPLATE_NAME_MAX)) problems.push({ field: `${at}.template`, reason: `must be a unit template's name (at most ${TEMPLATE_NAME_MAX} characters)` });
    if (problems.length > before) return null;
    const { sidc, label, modifiers, hvt, weapons, details } = parsed.value;
    return {
      id, sidc, label, modifiers,
      ...(hvt ? { hvt } : {}), ...(weapons?.length ? { weapons } : {}), ...(details && Object.keys(details).length ? { details } : {}),
      ...(template?.trim() ? { template: template.trim() } : {}),
    };
  });
  const names = new Map();
  units.forEach((u, i) => {
    if (!u?.label) return;
    const key = u.label.toLowerCase();
    if (names.has(key)) problems.push({ field: `${field}[${i}].label`, reason: `is the name of another unit in this order of battle (row ${names.get(key) + 1}): names must differ, so placed units can be matched to it` });
    else names.set(key, i);
  });
  return problems.length ? { problems } : { problems: [], value: units };
}

export function createOrbat({ id, name, units = [], strength }, { now, newId, isKnownSidc }) {
  const problems = [...checkOrbatName(name), ...checkOrbatStrength(strength)];
  const parsed = parseOrbatUnits(units, newId, 'units', isKnownSidc);
  problems.push(...parsed.problems);
  if (problems.length) return invalid(problems);
  const orbat = deepFreeze({ id, revision: 1, name: name.trim(), createdAt: now, updatedAt: now, ...strengthField(strength), units: parsed.value });
  return ok({ orbat, events: [{ type: 'orbat.created', v: 1, payload: { orbat } }] });
}

/** Change the name, the strength (null or 100: full) and/or replace the units (the whole list: the editor sends it). */
export function updateOrbat(orbat, changes, { now, newId, isKnownSidc }) {
  const problems = 'name' in changes ? checkOrbatName(changes.name) : [];
  const parsed = 'units' in changes ? parseOrbatUnits(changes.units, newId, 'units', isKnownSidc) : null;
  if (parsed) problems.push(...parsed.problems);
  if ('strength' in changes) problems.push(...checkOrbatStrength(changes.strength));
  if (problems.length) return invalid(problems);
  const { strength: had, units: hadUnits, ...rest } = orbat;
  const next = { ...rest, ...('name' in changes ? { name: changes.name.trim() } : {}), ...strengthField('strength' in changes ? changes.strength : had), units: parsed ? parsed.value : hadUnits };
  if (JSON.stringify(next) === JSON.stringify(orbat)) return ok({ orbat, events: [] });
  const updated = deepFreeze({ ...next, revision: orbat.revision + 1, updatedAt: now });
  return ok({ orbat: updated, events: [{ type: 'orbat.updated', v: 1, payload: { orbat: updated } }] });
}

/** A stored document as an ORBAT, or null when it is not a valid one. */
export function readOrbat(doc) {
  if (!isObject(doc) || typeof doc.id !== 'string' || !Number.isInteger(doc.revision) || doc.revision < 1 || checkOrbatName(doc.name).length) return null;
  const parsed = parseOrbatUnits(doc.units ?? [], () => null);
  if (parsed.problems.length) return null;
  return deepFreeze({ id: doc.id, revision: doc.revision, name: doc.name.trim(), createdAt: doc.createdAt ?? null, updatedAt: doc.updatedAt ?? null, ...(checkOrbatStrength(doc.strength).length ? {} : strengthField(doc.strength)), units: parsed.value });
}

/** A COA unit's fields from an ORBAT unit (placing copies; the template name stays with the ORBAT). */
/** A COA unit from an order-of-battle unit: a copy, remembering which unit it is (orbatRef, D62). */
export const unitFromOrbat = ({ id, template, ...u }) => ({ ...u, ...(id ? { orbatRef: id } : {}) });
