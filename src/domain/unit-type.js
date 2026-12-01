// Unit types (D66): a unit template is a type, and an order-of-battle unit that names one (`template`)
// IS one of it: what the unit does not say itself (its equipment, strength and the other details, its
// weapons) is the type's, looked up when shown, never copied. Change the type and every unit of it
// follows; type a unit's own equipment and that unit differs (an override).
//
//   resolveUnit(unit, typeOf)   → the unit with what its type gives it
//   withTypes(orbats, types)    → the orders of battle with every unit resolved
//   typeUse(orbats, types)      → Map type name (lower case) → { units, overrides } (how many units are of it)

const key = (text) => String(text ?? '').trim().toLowerCase();
const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** The types by name (lower case). */
export const typesByName = (types = []) => new Map(types.map((t) => [key(t.name), t]));

/** What of its details a unit takes from its type: the keys it does not give itself. */
export function inheritedDetails(unit, type) {
  if (!type?.details) return [];
  return Object.keys(type.details).filter((k) => !isEmpty(type.details[k]) && isEmpty(unit.details?.[k]));
}

/** A unit with what its type gives it; a unit of no (or an unknown) type is returned as it is. */
export function resolveUnit(unit, byName) {
  const type = unit.template ? byName.get(key(unit.template)) : null;
  if (!type) return unit;
  const keys = inheritedDetails(unit, type);
  const weapons = isEmpty(unit.weapons) && !isEmpty(type.weapons);
  if (!keys.length && !weapons) return unit;
  return {
    ...unit,
    ...(keys.length ? { details: { ...(unit.details ?? {}), ...Object.fromEntries(keys.map((k) => [k, type.details[k]])) } } : {}),
    ...(weapons ? { weapons: type.weapons } : {}),
  };
}

/** Orders of battle with every unit resolved against the types. */
export function withTypes(orbats = [], types = []) {
  if (!types.length) return orbats;
  const byName = typesByName(types);
  return orbats.map((o) => {
    const units = o.units.map((u) => resolveUnit(u, byName));
    return units.every((u, i) => u === o.units[i]) ? o : { ...o, units };
  });
}

/** How each type is used: units of it, and how many of those give their own equipment; and the names no type has. */
export function typeUse(orbats = [], types = []) {
  const byName = typesByName(types);
  const use = new Map(types.map((t) => [key(t.name), { units: 0, overrides: 0 }]));
  const unknown = new Set();
  for (const o of orbats) for (const u of o.units) {
    if (!u.template) continue;
    const t = use.get(key(u.template));
    if (!t) { unknown.add(u.template); continue; }
    t.units += 1;
    if (!isEmpty(u.details?.equipment) && !isEmpty(byName.get(key(u.template)).details?.equipment)) t.overrides += 1;
  }
  return { use, unknown: [...unknown] };
}
