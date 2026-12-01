// Task organisation on a COA (D60): what each placed unit stands for, worked out from what is placed
// (never stored, so it cannot go stale).
//
//   whole     a placed unit none of whose units is placed: it stands for all of them
//   reduced   some unit under it is placed on its own (or attached elsewhere): it is "(-)"
//   hq        every unit directly under it is placed on its own: it is its headquarters (flag staff)
//   + "(+)"   a placed unit attached to it from elsewhere; "(±)" both reduced and reinforced
//
// A placed unit's parent is its order of battle's (by higherFormation there), unless the unit on the
// COA names another unit in its own higherFormation: then it is attached to that one for this COA.
// Every order-of-battle unit is accounted for: placed, inside a placed unit above it, or missing.
import { orbatTree, coaStrength, matchOrbatUnits } from './equipment.js';
import { standardSidc, sidcExtras, joinSidcExtras } from './sidc.js';
import { withEquipmentWeapons } from './catalogue.js';

const key = (text) => String(text ?? '').trim().toLowerCase();
export const AMPLIFIERS = Object.freeze({ reduced: '(-)', reinforced: '(+)', both: '(±)' });

/**
 * @param {{ id: string, label: string, modifiers?: object }[]} placed the units on the COA (or in a template)
 * @param {{ name: string, units: object[] }[]} orbats
 * @returns {{ units: Map<string, { orbat: string, state: 'whole'|'reduced'|'hq', amplifier: string, detached: string[], attached: string[], parent: string|null }>,
 *             accounting: { orbat: string, rows: { label: string, status: 'placed'|'inside'|'missing', inside: string|null }[] }[] }}
 */
export function taskOrganisation(given = [], orbats = []) {
  const placed = matchOrbatUnits(given, orbats).units; // by orbatRef, else label (D62)
  const byLabel = new Map(placed.filter((u) => key(u.label)).map((u) => [key(u.label), u]));
  const isPlaced = (label) => byLabel.has(key(label));
  const units = new Map();
  const accounting = [];
  const gains = new Map(); // parent label (key) → labels attached to it from elsewhere
  const orbatOf = new Map(); // label (key) → { orbat, tree }
  for (const o of orbats) {
    const tree = orbatTree(o.units);
    for (const u of o.units) if (!orbatOf.has(key(u.label))) orbatOf.set(key(u.label), { orbat: o, tree });
  }
  // Attachments: a placed unit whose higherFormation on the COA is not its order-of-battle parent.
  const parentOn = new Map();
  for (const u of placed) {
    const k = key(u.label);
    const home = orbatOf.get(k);
    const orbatParent = home?.tree.parent.get(k) ?? null;
    const named = key(u.modifiers?.higherFormation);
    const parent = named && (isPlaced(named) || orbatOf.has(named)) ? named : orbatParent;
    parentOn.set(k, parent);
    if (parent && parent !== orbatParent) { if (!gains.has(parent)) gains.set(parent, []); gains.get(parent).push(u.label); }
  }

  for (const u of placed) {
    const k = key(u.label);
    const home = orbatOf.get(k);
    const attached = gains.get(k) ?? [];
    if (!home) { if (attached.length) units.set(u.id, { orbat: null, state: 'whole', amplifier: AMPLIFIERS.reinforced, detached: [], attached, parent: parentOn.get(k) ?? null }); continue; }
    const { tree } = home;
    const children = tree.children.get(k) ?? [];
    // Placed units under it, the top-most of each branch (a company placed, not also its platoons).
    const detached = [];
    const walk = (list) => { for (const c of list) { if (isPlaced(c.label)) detached.push(c.label); else walk(tree.children.get(key(c.label)) ?? []); } };
    walk(children);
    const hq = children.length > 0 && children.every((c) => isPlaced(c.label));
    const reduced = detached.length > 0;
    const amplifier = reduced && attached.length && !hq ? AMPLIFIERS.both : attached.length ? AMPLIFIERS.reinforced : reduced && !hq ? AMPLIFIERS.reduced : '';
    units.set(u.id, { orbat: home.orbat.name, state: hq ? 'hq' : reduced ? 'reduced' : 'whole', amplifier, detached, attached, parent: parentOn.get(k) ?? null });
  }

  // Accounting for each order of battle with a unit on the COA.
  for (const o of orbats) {
    if (!o.units.some((u) => isPlaced(u.label))) continue;
    const tree = orbatTree(o.units);
    const rows = o.units.map((u) => {
      if (isPlaced(u.label)) return { label: u.label, status: 'placed', inside: null };
      let p = tree.parent.get(key(u.label));
      for (let guard = 0; p && guard < 50; guard += 1) {
        if (isPlaced(p)) return { label: u.label, status: 'inside', inside: byLabel.get(p).label };
        p = tree.parent.get(p);
      }
      return { label: u.label, status: 'missing', inside: null };
    });
    accounting.push({ orbat: o.name, rows });
  }
  return { units, accounting };
}

/** A SIDC drawn as a headquarters: digit 8 (HQ / task force / dummy) gains HQ; extensions kept. */
export function asHeadquarters(sidc) {
  const s = standardSidc(sidc);
  if (!/^\d{20}(\d{10})?$/.test(s)) return sidc;
  const d = Number(s[7]);
  const withHq = String(d | 2); // 0→2, 1→3, 4→6, 5→7: keeps task force and dummy
  return joinSidcExtras(s.slice(0, 7) + withHq + s.slice(8), sidcExtras(sidc) ?? {});
}

/**
 * The COA as it is shown and sent to other systems: each unit with its task-organisation amplifier,
 * drawn as its headquarters when everything under it is placed, and (with `totals`) its equipment
 * with the units under it that are not placed (D55).
 */
export function coaAsShown(coa, orbats = [], { totals = false, systems = [] } = {}) {
  const { units } = taskOrganisation(coa.symbols, orbats);
  const strength = totals || systems.length ? coaStrength(coa, orbats) : null;
  return {
    ...coa,
    symbols: coa.symbols.map((s) => {
      const t = units.get(s.id);
      const total = strength?.get(s.id);
      let out = s;
      if (t?.state === 'hq') out = { ...out, sidc: asHeadquarters(out.sidc) };
      if (t?.amplifier) out = { ...out, modifiers: { ...(out.modifiers ?? {}), reinforcedReduced: t.amplifier } };
      if (totals && total && total.includes.length) out = { ...out, details: { ...(out.details ?? {}), equipment: total.total } };
      // Weapons from its equipment (D63): what it stands for, so a battalion's rings cover its companies' systems.
      if (systems.length) out = { ...out, weapons: withEquipmentWeapons(out.weapons ?? [], total?.total ?? out.details?.equipment ?? [], systems) };
      return out;
    }),
  };
}

/** The same for a threat template's units (they are "placed" in the template). */
export function templateAsShown(template, orbats = [], { systems = [] } = {}) {
  const shown = coaAsShown({ symbols: template.units.map((u) => ({ ...u, modifiers: u.modifiers ?? {} })) }, orbats, { systems });
  return { ...template, units: shown.symbols };
}
