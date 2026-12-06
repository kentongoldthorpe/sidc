// Equipment and the roll-up of an order of battle (D55).
//
// A unit's `details.equipment` is what that unit holds itself: a battalion's is its headquarters'
// and anything not in a company; a company's is its own. An order of battle is a tree: a unit's
// parent is the unit of the same order of battle named in its `higherFormation`. On a COA, a placed
// unit stands for itself and every unit under it that is not placed on that COA too, so its total is
// its own equipment plus, for each unit under it, that unit's total if it is not placed (a placed
// one counts for itself). Put the battalion alone: it counts all its companies. Put one company too:
// the battalion's total drops by that company's.
//
//   equipment text: "ZBL-08 IFV x14; QW-18 x6" (name, then x or × and a count; no count: 1; a comma after a count separates too)

export const equipmentText = (list = []) => list.map((e) => `${e.name} x${e.count}`).join('; ');

/**
 * "ZBL-08 IFV x14; QW-18 x6" → [{ name, count }]. Blank → [].
 * A comma straight after a count also ends an item ("ZSL-08 x6, QW-18 x6"): people type lists that way.
 * A comma inside a name ("MTR, PLL-05 (120mm) x3") does not.
 */
export function readEquipmentText(text) {
  return String(text ?? '').replace(/([x×]\s*\d+)\s*,/gi, '$1;').split(';').map((s) => s.trim()).filter(Boolean).map((part) => {
    const m = /^(.*?)\s*[x×]\s*(\d+)$/i.exec(part);
    return m && m[1].trim() ? { name: m[1].trim(), count: Number(m[2]) } : { name: part, count: 1 };
  });
}

const key = (name) => String(name ?? '').trim().toLowerCase();

/**
 * Attach equipment to another unit (D105): `count` of the item named `name` leaves the unit `fromId`
 * and joins the unit `toId` (added to what it has of that name). Units are anything with an id and
 * details.equipment (an order of battle's, a threat model's, a COA's).
 * @returns {{ ok: true, units: object[], moved: { name: string, count: number } } | { ok: false, reason: string }}
 */
export function moveEquipment(units, fromId, toId, name, count) {
  const from = units.find((u) => u.id === fromId);
  const to = units.find((u) => u.id === toId);
  if (!from || !to) return { ok: false, reason: 'that unit is no longer there' };
  if (fromId === toId) return { ok: false, reason: 'choose another unit to attach it to' };
  const item = (from.details?.equipment ?? []).find((e) => key(e.name) === key(name));
  if (!item) return { ok: false, reason: `${from.label || 'the unit'} has no ${name}` };
  if (!Number.isInteger(count) || count < 1 || count > item.count) return { ok: false, reason: `the number must be from 1 to ${item.count}` };
  const withEquipment = (u, equipment) => {
    const { equipment: _old, ...rest } = u.details ?? {};
    const details = { ...rest, ...(equipment.length ? { equipment } : {}) };
    const { details: _d, ...unit } = u;
    return Object.keys(details).length ? { ...unit, details } : unit;
  };
  const left = from.details.equipment.flatMap((e) => (e === item ? (e.count > count ? [{ ...e, count: e.count - count }] : []) : [e]));
  return {
    ok: true, moved: { name: item.name, count },
    units: units.map((u) => (u.id === fromId ? withEquipment(u, left) : u.id === toId ? withEquipment(u, mergeEquipment(u.details?.equipment, [{ name: item.name, count }])) : u)),
  };
}

// Strength (D81): an order of battle at 45% has every unit's own equipment at 45%, line by line,
// rounded to the nearest whole number and never below 1 (3 → 1, 14 → 6, 2 → 1; 0 stays 0). No unit
// and no kind of equipment disappears, so the result is close to the percentage, not exactly it.
export const reducedCount = (count, percent) => (count <= 0 ? 0 : Math.max(1, Math.round((count * percent) / 100)));
const full = (percent) => !Number.isInteger(percent) || percent >= 100;
/** Units with their own equipment at the strength given (the same units when it is full). */
export function atStrength(units = [], percent) {
  if (full(percent)) return units;
  return units.map((u) => (u.details?.equipment?.length ? { ...u, details: { ...u.details, equipment: u.details.equipment.map((e) => ({ ...e, count: reducedCount(e.count, percent) })) } } : u));
}
/** What a strength comes to: { full, reduced, percent } over every item of every unit (percent to the nearest whole; null with nothing listed). */
export function strengthReached(units = [], percent) {
  const count = (list) => list.reduce((n, u) => n + (u.details?.equipment ?? []).reduce((m, e) => m + e.count, 0), 0);
  const whole = count(units);
  const reduced = count(atStrength(units, percent));
  return { full: whole, reduced, percent: whole ? Math.round((reduced / whole) * 100) : null };
}

/** Lists added together, item by item (names compared without case; the first spelling is kept). */
export function mergeEquipment(...lists) {
  const out = new Map();
  for (const list of lists) {
    for (const { name, count } of list ?? []) {
      const k = key(name);
      if (!k) continue;
      const had = out.get(k);
      out.set(k, had ? { name: had.name, count: had.count + count } : { name: name.trim(), count });
    }
  }
  return [...out.values()];
}

/** An order of battle's tree: each unit's parent (by higherFormation) and children, by unit label (no case). */
export function orbatTree(units = []) {
  const byLabel = new Map(units.filter((u) => key(u.label)).map((u) => [key(u.label), u]));
  const parent = new Map();
  const children = new Map();
  for (const u of units) {
    const p = key(u.modifiers?.higherFormation);
    if (!key(u.label) || !p || !byLabel.has(p) || p === key(u.label)) continue;
    parent.set(key(u.label), p);
    if (!children.has(p)) children.set(p, []);
    children.get(p).push(byLabel.get(key(u.label)));
  }
  return { byLabel, parent, children };
}

/**
 * Totals with the units under each one, leaving out those placed on their own.
 * @param {object[]} units an order of battle's units
 * @param {{ placed?: Set<string>, own?: (unit) => {name,count}[] }} options
 *   placed: labels (any case) placed on their own; own: a unit's own equipment (default its details.equipment)
 * @returns {Map<string, { equipment: {name,count}[], includes: string[] }>} by label (lower case)
 */
export function rollUp(units = [], { placed = new Set(), own = (u) => u.details?.equipment ?? [] } = {}) {
  const tree = orbatTree(units);
  const isPlaced = new Set([...placed].map(key));
  const memo = new Map();
  const total = (u, visiting) => {
    const k = key(u.label);
    if (memo.has(k)) return memo.get(k);
    if (visiting.has(k)) return { equipment: own(u), includes: [] }; // a loop in higherFormation: stop
    visiting.add(k);
    const under = (tree.children.get(k) ?? []).filter((c) => !isPlaced.has(key(c.label))).map((c) => ({ c, t: total(c, visiting) }));
    const result = {
      equipment: mergeEquipment(own(u), ...under.map((x) => x.t.equipment)),
      includes: under.flatMap((x) => [x.c.label, ...x.t.includes]),
    };
    visiting.delete(k);
    memo.set(k, result);
    return result;
  };
  for (const u of units) if (key(u.label)) total(u, new Set());
  return memo;
}

/**
 * Which order-of-battle unit each COA unit is (D62): by its `orbatRef` (the unit's id there, so a
 * renamed unit stays that unit), else by its label when exactly one order of battle has it.
 * @returns {{ units: object[], matched: Map<string, { orbat: object, unit: object }>, ambiguous: string[] }}
 *   units: the COA units with `label` set to the order-of-battle unit's (what the roll-up and task
 *   organisation compare); ambiguous: labels found in more than one order of battle (the first is used).
 */
export function matchOrbatUnits(symbols = [], orbats = []) {
  const byId = new Map();
  const byLabel = new Map();
  for (const o of orbats) for (const u of o.units) {
    if (u.id) byId.set(u.id, { orbat: o, unit: u });
    const k = key(u.label);
    if (k) byLabel.set(k, [...(byLabel.get(k) ?? []), { orbat: o, unit: u }]);
  }
  const matched = new Map();
  const ambiguous = new Set();
  const units = symbols.map((s) => {
    const byRef = s.orbatRef ? byId.get(s.orbatRef) : null;
    const named = byLabel.get(key(s.label)) ?? [];
    if (!byRef && named.length > 1) ambiguous.add(s.label);
    const m = byRef ?? named[0] ?? null;
    if (!m) return s;
    matched.set(s.id, m);
    return m.unit.label === s.label ? s : { ...s, label: m.unit.label };
  });
  return { units, matched, ambiguous: [...ambiguous] };
}

/**
 * Each COA unit's equipment with the units under it that are not on the COA (from the order of battle
 * that has a unit of its name; the first such). A unit no order of battle names has its own only.
 * @returns {Map<string, { own: object[], total: object[], includes: string[], orbat: string|null }>} by symbol id
 */
export function coaStrength(coa, orbats = []) {
  const match = matchOrbatUnits(coa?.symbols ?? [], orbats);
  const symbols = match.units; // by orbatRef, else label (D62)
  const placed = new Set(symbols.map((s) => key(s.label)).filter(Boolean));
  // A unit on the COA counts its own equipment as the COA has it (edits there count); with none there,
  // its order-of-battle unit's (which may be its type's, D66).
  // The COA holds full-strength numbers: a unit of an order of battle at a strength is reduced like the rest of it (D81).
  const reduced = (s) => { const pct = match.matched.get(s.id)?.orbat.strength; return full(pct) ? s.details.equipment : s.details.equipment.map((e) => ({ ...e, count: reducedCount(e.count, pct) })); };
  const ownOnCoa = new Map(symbols.filter((s) => key(s.label) && s.details?.equipment?.length).map((s) => [key(s.label), reduced(s)]));
  const inOrbat = new Map();
  for (const o of orbats) for (const u of o.units) if (key(u.label) && !inOrbat.has(key(u.label))) inOrbat.set(key(u.label), u.details?.equipment ?? []);
  const tables = orbats.map((o) => ({ orbat: o, totals: rollUp(o.units, { placed, own: (u) => ownOnCoa.get(key(u.label)) ?? u.details?.equipment ?? [] }), labels: new Set(o.units.map((u) => key(u.label))) }));
  const out = new Map();
  for (const s of symbols) {
    const own = ownOnCoa.get(key(s.label)) ?? (s.details?.equipment?.length ? reduced(s) : inOrbat.get(key(s.label)) ?? []);
    const found = tables.find((t) => t.labels.has(key(s.label)));
    if (!found) { out.set(s.id, { own, total: own, includes: [], orbat: null }); continue; }
    const t = found.totals.get(key(s.label));
    out.set(s.id, { own, total: t.equipment, includes: t.includes, orbat: found.orbat.name });
  }
  return out;
}

/** The COA with each unit's equipment as its total (for other systems: the symbol stands for them all). */
export function coaWithTotals(coa, orbats = []) {
  const strength = coaStrength(coa, orbats);
  return {
    ...coa,
    symbols: coa.symbols.map((s) => {
      const t = strength.get(s.id);
      if (!t || t.includes.length === 0) return s;
      return { ...s, details: { ...(s.details ?? {}), equipment: t.total } };
    }),
  };
}
