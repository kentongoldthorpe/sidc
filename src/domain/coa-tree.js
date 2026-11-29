// A COA as a Merkle tree, and three-way merges between copies (Epic 7 S-1, D49; docs/SYNC.md).
//
//   treeHashes(content)          → { root, meta, units: { id: hash }, lines: { id: hash } }
//   changesSince(base, current)  → the delta: each unit or line added (whole), changed (only the fields
//                                  that changed, before and after, and the hash it had) or removed (the
//                                  hash it had); and the heading (name, description, frame) if it
//                                  changed. base null: everything, as additions (a first exchange).
//   applyDelta(base, delta)      → their content, rebuilt from the base version and the delta.
//   mergeThreeWay(mine, delta, resolutions, { baseOf }) → my content with their changes merged in,
//       field by field: a field only they changed is taken; one only I changed is kept; one we both
//       changed the same way is fine; one we changed differently is a conflict, kept as mine until
//       resolved 'theirs'. An item they removed that I changed (or the reverse) is a conflict too.
//
// Hashes include ids: copies of a COA (shared by a project file) keep their ids, and sync is between
// copies. Numbers are compared at 7 decimals (≈ 1 cm), like the version fingerprint, so a position
// that travelled in the compact encoding is still the same position.
import { canonical, fnv1a64 } from './coa-changes.js';

const hex = (text) => fnv1a64(text).toString(16).padStart(16, '0');
const same = (a, b) => canonical(a) === canonical(b);
const META_FIELDS = Object.freeze(['name', 'description', 'frame']);
const meta = (c) => ({ name: c.name, description: c.description ?? '', ...(c.frame ? { frame: c.frame } : {}) });
const KINDS = Object.freeze({ unit: 'symbols', line: 'graphics' });

/** The hash of one item (unit or line) or heading. */
export const nodeHash = (node) => hex(canonical(node));

/** The tree of hashes of a COA's content: equal roots, equal content. */
export function treeHashes(content) {
  const units = Object.fromEntries(content.symbols.map((u) => [u.id, nodeHash(u)]));
  const lines = Object.fromEntries(content.graphics.map((g) => [g.id, nodeHash(g)]));
  const m = nodeHash(meta(content));
  const list = (o) => Object.keys(o).sort().map((id) => `${id}:${o[id]}`).join(',');
  return { root: hex(`${m}|${list(units)}|${list(lines)}`), meta: m, units, lines };
}

/** The fields that differ between two versions of an item: { field: { base?, theirs? } } (missing: no such field). */
function fieldChanges(b, t) {
  const out = {};
  for (const f of [...new Set([...Object.keys(b), ...Object.keys(t)])]) {
    if (f === 'id' || same(b[f], t[f])) continue;
    out[f] = { ...(b[f] === undefined ? {} : { base: b[f] }), ...(t[f] === undefined ? {} : { theirs: t[f] }) };
  }
  return out;
}

/**
 * What changed from base to current. @param {object|null} base content, or null for everything
 * @returns {{ meta: { base: object|null, theirs: object } | null, changes: object[] }} each change is
 *   { kind, id, theirs } added | { kind, id, was, fields: { field: { base?, theirs? } } } changed |
 *   { kind, id, was } removed; `was` is the item's hash in base.
 */
export function changesSince(base, current) {
  const changes = [];
  for (const [kind, key] of Object.entries(KINDS)) {
    const before = new Map((base?.[key] ?? []).map((x) => [x.id, x]));
    const now = new Map(current[key].map((x) => [x.id, x]));
    for (const [id, item] of now) {
      const b = before.get(id);
      if (!b) changes.push({ kind, id, theirs: item });
      else if (!same(b, item)) changes.push({ kind, id, was: nodeHash(b), fields: fieldChanges(b, item) });
    }
    for (const [id, item] of before) if (!now.has(id)) changes.push({ kind, id, was: nodeHash(item) });
  }
  const m = base && same(meta(base), meta(current)) ? null : { base: base ? meta(base) : null, theirs: meta(current) };
  return { meta: m, changes };
}

/** An item with the changed fields set to theirs. */
export function patchItem(item, fields) {
  const out = { ...item };
  for (const [f, v] of Object.entries(fields)) { if ('theirs' in v) out[f] = v.theirs; else delete out[f]; }
  return out;
}

/** Their content: the base version with the delta applied (base null: a first exchange). */
export function applyDelta(base, delta) {
  const lists = { symbols: [...(base?.symbols ?? [])], graphics: [...(base?.graphics ?? [])] };
  for (const c of delta.changes) {
    const list = lists[KINDS[c.kind]];
    const i = list.findIndex((x) => x.id === c.id);
    if (c.theirs) { if (i >= 0) list[i] = c.theirs; else list.push(c.theirs); }
    else if (c.fields) { if (i >= 0) list[i] = patchItem(list[i], c.fields); }
    else if (i >= 0) list.splice(i, 1);
  }
  const heading = delta.meta?.theirs ?? (base ? meta(base) : { name: 'COA', description: '' });
  return { ...heading, ...lists };
}

const nameOf = (item) => (item?.label ?? item?.name ?? '');
const allKeys = (...xs) => [...new Set(xs.flatMap((x) => Object.keys(x)))].filter((f) => f !== 'id');
const theirsOnly = (t, keys) => Object.fromEntries(keys.map((f) => [f, t[f] === undefined ? {} : { theirs: t[f] }]));

/**
 * Merge their changes into my content.
 * @param {object} mine my content { name, description, frame?, symbols, graphics }
 * @param {{ meta, changes }} delta from changesSince (theirs against our common base)
 * @param {Object<string, 'mine'|'theirs'>} [resolutions] by conflict key
 * @param {{ baseOf?: (kind: string, id: string) => object|null }} [options] the base version's items,
 *   when this copy knows that version: needed to take back an item I removed and they changed
 * @returns {{ content: object, applied: object[], conflicts: object[], unchanged: number }} unchanged: items they
 *   changed that were already as theirs here (not counting those with a conflict)
 *   applied: { kind, id, name, action: 'add'|'change'|'remove', fields? } taken from theirs (and conflicts resolved 'theirs')
 *   conflicts: { key, kind, id, name, field, base, mine, theirs, resolved: 'mine'|'theirs', unavailable? }
 *   (unavailable: their item cannot be rebuilt here, so only mine can be kept)
 */
export function mergeThreeWay(mine, delta, resolutions = {}, { baseOf = () => null } = {}) {
  const applied = [];
  const conflicts = [];
  let unchanged = 0;
  const choose = (c) => {
    const r = resolutions[c.key] === 'theirs' && !c.unavailable ? 'theirs' : 'mine';
    conflicts.push({ ...c, resolved: r });
    return r === 'theirs';
  };

  /**
   * Field-by-field merge of one node. fields: { f: { base?, theirs? } }. known false: there is no
   * common base (a first exchange), so every difference counts as changed on both sides.
   */
  const mergeFields = (kind, id, name, m, fields, known = true) => {
    const out = { ...m };
    const taken = [];
    for (const [f, v] of Object.entries(fields)) {
      const [bv, mv, tv] = [v.base, m[f], v.theirs];
      if ((known && same(tv, bv)) || same(mv, tv)) continue; // they did not change it, or we agree
      const take = (known && same(mv, bv)) || choose({ key: `${kind}:${id}:${f}`, kind, id, name, field: f, base: bv ?? null, mine: mv ?? null, theirs: tv ?? null });
      if (!take) continue;
      if (tv === undefined) delete out[f]; else out[f] = tv;
      taken.push(f);
    }
    return { node: out, fields: taken };
  };

  // The heading.
  let heading = meta(mine);
  if (delta.meta) {
    const { base: b, theirs: t } = delta.meta;
    const fields = b
      ? Object.fromEntries(META_FIELDS.filter((f) => !same(b[f], t[f])).map((f) => [f, { ...(b[f] === undefined ? {} : { base: b[f] }), ...(t[f] === undefined ? {} : { theirs: t[f] }) }]))
      : theirsOnly(t, allKeys(heading, t));
    const r = mergeFields('coa', 'coa', mine.name, heading, fields, Boolean(b));
    heading = r.node;
    if (r.fields.length) applied.push({ kind: 'coa', id: 'coa', name: heading.name, action: 'change', fields: r.fields });
  }

  const lists = { symbols: [...mine.symbols], graphics: [...mine.graphics] };
  for (const c of delta.changes) {
    const list = lists[KINDS[c.kind]];
    const index = list.findIndex((x) => x.id === c.id);
    const m = index >= 0 ? list[index] : null;
    const base = c.was ? baseOf(c.kind, c.id) : null;
    const theirsItem = c.theirs ?? (c.fields && base ? patchItem(base, c.fields) : null);
    const name = nameOf(theirsItem) || nameOf(m) || nameOf(base) || (c.fields?.label?.theirs ?? '');
    const take = (action, fields) => applied.push({ kind: c.kind, id: c.id, name, action, ...(fields ? { fields } : {}) });

    if (c.theirs) { // they added it (or, with no base, they have it)
      if (!m) { list.push(c.theirs); take('add'); continue; }
      if (same(m, c.theirs)) { unchanged += 1; continue; }
      const before = conflicts.length;
      const r = mergeFields(c.kind, c.id, name, m, theirsOnly(c.theirs, allKeys(m, c.theirs)), false);
      list[index] = r.node;
      if (r.fields.length) take('change', r.fields); else if (conflicts.length === before) unchanged += 1;
      continue;
    }
    if (!c.fields) { // they removed it
      if (!m) { unchanged += 1; continue; }
      if (nodeHash(m) === c.was) { list.splice(index, 1); take('remove'); continue; }
      if (choose({ key: `${c.kind}:${c.id}:removed`, kind: c.kind, id: c.id, name, field: null, base, mine: m, theirs: null })) { list.splice(index, 1); take('remove'); }
      continue;
    }
    if (!m) { // I removed it; they changed it
      if (choose({ key: `${c.kind}:${c.id}:removed`, kind: c.kind, id: c.id, name, field: null, base, mine: null, theirs: theirsItem, ...(theirsItem ? {} : { unavailable: true }) })) { list.push(theirsItem); take('add'); }
      continue;
    }
    const before = conflicts.length;
    const r = mergeFields(c.kind, c.id, name, m, c.fields);
    list[index] = r.node;
    if (r.fields.length) take('change', r.fields); else if (conflicts.length === before) unchanged += 1; // a clash kept as mine is not "the same"
  }
  return { content: { ...heading, symbols: lists.symbols, graphics: lists.graphics }, applied, conflicts, unchanged };
}
