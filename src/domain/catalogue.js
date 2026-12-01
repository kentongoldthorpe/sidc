// The equipment catalogue (D63): the project's systems list (name, role, ranges) read as the source of
// units' weapons. A unit's equipment names its systems ("SHORAD, HQ-17A x6"); each one the catalogue
// knows becomes a weapon, so its range rings are drawn without typing weapons in. Worked out, never
// stored: change a range in the catalogue and every ring follows.
import { MAX_UNIT_WEAPONS } from './weapon.js';

/** A name for matching: no case, no "(35mm)", no punctuation or spaces: "AA, ZBL-08AA (35mm)" → "aazbl08aa". */
export const systemKey = (name) => String(name ?? '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');

/** The catalogue system an equipment name is: the same name, else one name holding the other (4+ characters). */
export function matchSystem(name, systems = []) {
  const k = systemKey(name);
  if (!k) return null;
  return systems.find((s) => systemKey(s.name) === k)
    ?? systems.find((s) => { const sk = systemKey(s.name); return sk.length >= 4 && (k.includes(sk) || sk.includes(k)); })
    ?? null;
}

/** Weapons for an equipment list: one per catalogue system it holds (counts do not multiply rings). */
export function weaponsFromEquipment(equipment = [], systems = []) {
  const seen = new Set();
  const out = [];
  for (const item of equipment) {
    const s = matchSystem(item.name, systems);
    if (!s || seen.has(s.id ?? s.name)) continue;
    seen.add(s.id ?? s.name);
    out.push({ name: s.name, role: s.role, maxRange: s.maxRange, ...(s.minRange ? { minRange: s.minRange } : {}), arc: s.arc ?? 360 });
  }
  return out;
}

/** A unit's weapons with those its equipment brings (its own typed ones first; no name twice). */
export function withEquipmentWeapons(weapons = [], equipment = [], systems = []) {
  const named = new Set(weapons.map((w) => systemKey(w.name)));
  const derived = weaponsFromEquipment(equipment, systems).filter((w) => !named.has(systemKey(w.name)));
  return [...weapons, ...derived].slice(0, MAX_UNIT_WEAPONS);
}

/**
 * A catalogue CSV's rows as systems: columns name, role, maxRange, minRange?, arc? (ranges in metres,
 * or with km / m: "18 km"). @returns {{ systems: object[], problems: { row, column, reason }[] }}
 */
export function readCatalogueRows(rows) {
  const metres = (text) => {
    const m = /^\s*([\d.,]+)\s*(km|k|m)?\s*$/i.exec(String(text ?? ''));
    if (!m) return null;
    const n = Number(m[1].replace(/,/g, ''));
    return Number.isFinite(n) ? Math.round(/^k/i.test(m[2] ?? '') ? n * 1000 : n) : null;
  };
  const systems = [];
  const problems = [];
  rows.forEach(({ line, cells }) => {
    const name = (cells.name ?? '').trim();
    if (!name) return;
    const maxRange = metres(cells.maxRange);
    if (!maxRange) { problems.push({ row: line, column: 'maxRange', reason: `"${cells.maxRange ?? ''}" is not a range (metres, or 18 km)` }); return; }
    const minRange = cells.minRange?.trim() ? metres(cells.minRange) : null;
    const arc = cells.arc?.trim() ? Number(cells.arc) : 360;
    systems.push({ name, role: (cells.role ?? '').trim() || 'other', maxRange, ...(minRange ? { minRange } : {}), arc });
  });
  return { systems, problems };
}
