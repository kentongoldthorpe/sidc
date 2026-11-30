// The symbol picker: every field of a 20-digit SIDC (MIL-STD-2525D; 2525E codes too) as lists, from
// the standard's own tables (symbology-2525d.js): version, context, standard identity, symbol set,
// status, headquarters / task force / dummy, echelon or mobility, the entity (searchable), and the
// sector 1 and 2 modifiers by category. It is bound to a SIDC text field: choosing in a list writes
// the code (and fires the field's input and change events, so its preview follows); typing a code
// sets the lists. A code the tables do not have is kept and shown as "other".
//
//   SIDC digits: 1-2 version, 3 context, 4 standard identity, 5-6 symbol set, 7 status,
//   8 HQ/TF/dummy, 9-10 echelon/mobility, 11-16 entity, 17-18 modifier 1, 19-20 modifier 2.
import { el } from './dom.js';
import { SYMBOL_SETS } from '../symbology-2525d.js';

export const VERSIONS = Object.freeze([['10', '2525D / APP-6D'], ['13', '2525E']]);
export const CONTEXTS = Object.freeze([['0', 'Reality'], ['1', 'Exercise'], ['2', 'Simulation']]);
export const IDENTITIES = Object.freeze([['3', 'Friend'], ['6', 'Hostile'], ['4', 'Neutral'], ['1', 'Unknown'], ['2', 'Assumed friend'], ['5', 'Suspect'], ['0', 'Pending']]);
export const STATUSES = Object.freeze([['0', 'Present'], ['1', 'Planned / anticipated'], ['2', 'Present: fully capable'], ['3', 'Present: damaged'], ['4', 'Present: destroyed'], ['5', 'Present: full to capacity']]);
export const HQ_TF_DUMMY = Object.freeze([['0', 'None'], ['2', 'Headquarters'], ['4', 'Task force'], ['6', 'Task force headquarters'], ['1', 'Feint / dummy'], ['3', 'Feint / dummy headquarters'], ['5', 'Feint / dummy task force'], ['7', 'Feint / dummy task force HQ']]);
const ECHELONS = [['00', 'None'], ['11', 'Team / crew'], ['12', 'Squad'], ['13', 'Section'], ['14', 'Platoon / detachment'], ['15', 'Company / battery / troop'], ['16', 'Battalion / squadron'], ['17', 'Regiment / group'], ['18', 'Brigade'], ['21', 'Division'], ['22', 'Corps / MEF'], ['23', 'Army'], ['24', 'Army group / front'], ['25', 'Region / theater'], ['26', 'Command']];
const MOBILITY = [['00', 'None'], ['31', 'Wheeled, limited cross country'], ['32', 'Wheeled, cross country'], ['33', 'Tracked'], ['34', 'Wheeled and tracked'], ['35', 'Towed'], ['36', 'Rail'], ['37', 'Pack animals'], ['41', 'Over snow'], ['42', 'Sled'], ['51', 'Barge'], ['52', 'Amphibious']];
const TOWED_ARRAY = [['00', 'None'], ['61', 'Short towed array'], ['62', 'Long towed array']];
/** The echelon / mobility / towed-array amplifier (digits 9-10) each symbol set takes. */
export const AMPLIFIERS = Object.freeze({ 10: ECHELONS, 11: ECHELONS, 15: MOBILITY, 30: TOWED_ARRAY, 35: TOWED_ARRAY });
const AMPLIFIER_LABEL = Object.freeze({ 10: 'Echelon', 11: 'Echelon', 15: 'Mobility', 30: 'Towed array', 35: 'Towed array' });

export const DEFAULT_SIDC = '10031000001211000000';
const SET_BY_CODE = new Map(SYMBOL_SETS.map((s) => [s.code, s]));

/** The parts of a 20-digit SIDC, or null. */
export function splitSidc(sidc) {
  const m = /^(\d\d)(\d)(\d)(\d\d)(\d)(\d)(\d\d)(\d{6})(\d\d)(\d\d)$/.exec(String(sidc ?? '').trim());
  if (!m) return null;
  const [, version, context, identity, set, status, hq, amplifier, entity, modifier1, modifier2] = m;
  return { version, context, identity, set, status, hq, amplifier, entity, modifier1, modifier2 };
}
export const joinSidc = (p) => `${p.version}${p.context}${p.identity}${p.set}${p.status}${p.hq}${p.amplifier}${p.entity}${p.modifier1}${p.modifier2}`;

/** The names a SIDC's codes have in the tables (for lists and hints), e.g. { entity: 'Infantry', modifier1: 'Attack' }. */
export function describeSidc(sidc) {
  const p = splitSidc(sidc);
  const set = p && SET_BY_CODE.get(p.set);
  if (!set) return null;
  const name = (list, code) => list.find((x) => x[0] === code)?.[1] ?? null;
  return { set: set.name, entity: name(set.entities, p.entity), modifier1: p.modifier1 === '00' ? null : name(set.modifier1, p.modifier1), modifier2: p.modifier2 === '00' ? null : name(set.modifier2, p.modifier2) };
}

/**
 * Lists for a SIDC field. @param {{ input: HTMLInputElement, name?: string }} options
 * @returns {{ element: HTMLElement, set(sidc: string): void, destroy(): void }}
 */
export function mountSymbolPicker({ input, name = 'symbol' }) {
  const select = (key, label) => {
    const control = el('select', { attrs: { name: `${name}-${key}`, 'aria-label': label } });
    return { control, row: el('label', { class: 'field' }, el('span', { text: label }), control) };
  };
  const fill = (control, options, value) => {
    control.replaceChildren(...options.map(([v, text]) => el('option', { attrs: { value: v }, text })));
    if (value !== undefined && !options.some(([v]) => v === value)) control.append(el('option', { attrs: { value }, text: `Other code ${value} (not in the 2525D tables)` }));
    if (value !== undefined) control.value = value;
  };
  const grouped = (control, items, none, value, groupOf, textOf) => {
    const groups = new Map();
    for (const it of items) { const g = groupOf(it) || 'Other'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(it); }
    control.replaceChildren(el('option', { attrs: { value: none[0] }, text: none[1] }),
      ...[...groups].map(([g, list]) => el('optgroup', { attrs: { label: g } }, ...list.map((it) => el('option', { attrs: { value: it[0] }, text: textOf(it) })))));
    if (value !== undefined && value !== none[0] && !items.some((it) => it[0] === value)) control.append(el('option', { attrs: { value }, text: `Other code ${value} (not in the 2525D tables)` }));
    if (value !== undefined) control.value = value;
  };

  const version = select('version', 'Standard');
  const context = select('context', 'Context');
  const identity = select('identity', 'Standard identity');
  const set = select('set', 'Symbol set');
  const status = select('status', 'Status');
  const hq = select('hq', 'HQ / task force / dummy');
  const amplifier = select('amplifier', 'Echelon');
  const search = el('input', { attrs: { name: `${name}-search`, type: 'search', autocomplete: 'off', placeholder: 'Find, e.g. armor or mortar', 'aria-label': 'Find an entity' } });
  const entity = select('entity', 'Entity');
  const modifier1 = select('modifier1', 'Modifier 1');
  const modifier2 = select('modifier2', 'Modifier 2');
  const note = el('p', { class: 'hint', dataset: { pickerNote: '' } });
  fill(version.control, VERSIONS); fill(context.control, CONTEXTS); fill(identity.control, IDENTITIES);
  fill(set.control, SYMBOL_SETS.map((s) => [s.code, s.name])); fill(status.control, STATUSES); fill(hq.control, HQ_TF_DUMMY);

  const element = el('div', { class: 'symbol-picker', dataset: { symbolPicker: '' } },
    el('div', { class: 'position' }, identity.row, set.row),
    el('div', { class: 'position' }, amplifier.row, hq.row),
    el('label', { class: 'field' }, el('span', { text: 'Find an entity' }), search),
    entity.row, modifier1.row, modifier2.row,
    el('details', { class: 'more' }, el('summary', { text: 'Standard, context, status' }),
      el('div', { class: 'position' }, version.row, context.row), status.row),
    note);

  let parts = splitSidc(input.value) ?? splitSidc(DEFAULT_SIDC);
  function lists() {
    const s = SET_BY_CODE.get(parts.set);
    const amps = AMPLIFIERS[parts.set];
    amplifier.row.hidden = !amps;
    amplifier.row.firstChild.textContent = AMPLIFIER_LABEL[parts.set] ?? 'Echelon';
    if (amps) fill(amplifier.control, amps, parts.amplifier);
    const q = search.value.trim().toLowerCase();
    // A search filters the list, but keeps the chosen entity (by its own name) so the code is not lost.
    const entities = (s?.entities ?? []).filter((e) => e[0] !== '000000' && (!q || e[0] === parts.entity || e[1].toLowerCase().includes(q) || e[3].toLowerCase().includes(q)));
    grouped(entity.control, entities, ['000000', q ? `${entities.length} found (or unspecified)` : 'Unspecified'], parts.entity, (e) => e[3], (e) => `${'· '.repeat(e[2])}${e[1]}`);
    grouped(modifier1.control, s?.modifier1 ?? [], ['00', 'None'], parts.modifier1, (m) => m[2], (m) => m[1]);
    grouped(modifier2.control, s?.modifier2 ?? [], ['00', 'None'], parts.modifier2, (m) => m[2], (m) => m[1]);
    modifier1.row.hidden = !(s?.modifier1.length) && parts.modifier1 === '00';
    modifier2.row.hidden = !(s?.modifier2.length) && parts.modifier2 === '00';
    for (const [c, v] of [[version, parts.version], [context, parts.context], [identity, parts.identity], [set, parts.set], [status, parts.status], [hq, parts.hq]]) {
      if (![...c.control.options].some((o) => o.value === v)) c.control.append(el('option', { attrs: { value: v }, text: `Other code ${v}` }));
      c.control.value = v;
    }
  }
  function write() {
    input.value = joinSidc(parts);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const on = (c, key, after = () => {}) => c.control.addEventListener('change', () => { parts = { ...parts, [key]: c.control.value }; after(); lists(); write(); });
  on(version, 'version'); on(context, 'context'); on(identity, 'identity'); on(status, 'status'); on(hq, 'hq'); on(amplifier, 'amplifier');
  on(entity, 'entity'); on(modifier1, 'modifier1'); on(modifier2, 'modifier2');
  on(set, 'set', () => { // another set: its own entities, modifiers and amplifier
    const s = SET_BY_CODE.get(parts.set);
    if (!s?.entities.some((e) => e[0] === parts.entity)) parts.entity = '000000';
    if (!s?.modifier1.some((m) => m[0] === parts.modifier1)) parts.modifier1 = '00';
    if (!s?.modifier2.some((m) => m[0] === parts.modifier2)) parts.modifier2 = '00';
    if (!AMPLIFIERS[parts.set]?.some(([c]) => c === parts.amplifier)) parts.amplifier = '00';
    search.value = '';
  });
  search.addEventListener('input', lists);
  const fromInput = () => {
    const p = splitSidc(input.value);
    note.textContent = p || !input.value.trim() ? '' : 'Not a 20-digit SIDC: the lists show the last one that was.';
    if (!p) return;
    parts = p;
    lists();
  };
  input.addEventListener('input', fromInput);
  input.addEventListener('change', fromInput);
  lists();
  return {
    element,
    set(sidc) { input.value = sidc; fromInput(); },
    destroy() { input.removeEventListener('input', fromInput); input.removeEventListener('change', fromInput); },
  };
}
