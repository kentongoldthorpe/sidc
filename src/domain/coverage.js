// Coverage rules for a threat template (D65), on the units as shown (their weapons, from their equipment
// too: D63). Checks first, then suggestions that satisfy them: a generated layout is a search for the
// positions that pass the checks.
//
//   coverageChecks(template)          → { uncoveredUnits, uncoveredPoints, points }
//   suggestCells(template, unitId)    → the cells where that unit covers the most, best first
//   placeAllForCoverage(template)     → each air defence and fires unit moved to its best cell in turn

import { cells as gridCells, assign, cellKey, leafName } from './zone-grid.js';
import { standardSidc } from './sidc.js';

const AREA_KINDS = new Set(['objective', 'engagementArea', 'nai', 'tai']);
const POINT_KINDS = new Set(['keyTerrain', 'decisionPoint', 'checkpoint', 'point', 'contactPoint']);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const has = (u, role) => (u.weapons ?? []).some((w) => w.role === role);
/**
 * A unit the layout may move for coverage: a fires unit by its symbol (2525D land unit, entity 13xxxx:
 * air defence, field artillery, missile, mortar) with air defence or indirect-fire rings. A manoeuvre
 * battalion's MANPADs or mortars count towards the cover, but it is not moved for them.
 */
export function isSupportByFire(u) {
  const s = standardSidc(u.sidc ?? '');
  return /^\d{20}/.test(s) && s.slice(4, 6) === '10' && s.slice(10, 12) === '13' && (has(u, 'airDefence') || has(u, 'indirect'));
}
const centroid = (points) => ({ x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length });

/** The points fires should reach: key terrain, decision points, checkpoints; objectives, EAs, NAIs, TAIs (their centres). */
export function keyPoints(template) {
  return template.graphics.flatMap((g) => {
    if (POINT_KINDS.has(g.kind) && g.points?.length) return [{ id: g.id, label: g.label || g.kind, at: g.points[0] }];
    if (AREA_KINDS.has(g.kind) && g.points?.length >= 3) return [{ id: g.id, label: g.label || g.kind, at: centroid(g.points) }];
    return [];
  });
}

const covers = (u, role, at, from = u) => (u.weapons ?? []).some((w) => w.role === role && dist(from, at) <= w.maxRange && dist(from, at) >= (w.minRange ?? 0));

/** Units with no air defence of their own outside every air defence ring; key points out of every indirect-fire ring. */
export function coverageChecks(template) {
  const ad = template.units.filter((u) => has(u, 'airDefence'));
  const fires = template.units.filter((u) => has(u, 'indirect'));
  const uncoveredUnits = ad.length ? template.units.filter((u) => !has(u, 'airDefence') && !ad.some((a) => covers(a, 'airDefence', u))) : [];
  const points = keyPoints(template);
  const uncoveredPoints = fires.length ? points.filter((p) => !fires.some((f) => covers(f, 'indirect', p.at))) : points;
  return { uncoveredUnits, uncoveredPoints, points, hasAirDefence: ad.length > 0, hasFires: fires.length > 0 };
}

/** How well a template is covered: units under air defence, key points under fires (fires count double). */
function covered(template) {
  const r = coverageChecks(template);
  const units = r.hasAirDefence ? template.units.length - r.uncoveredUnits.length : 0;
  const points = r.points.length - r.uncoveredPoints.length;
  return { units, points, score: units + points * 2 };
}

/**
 * The cells of the zone grid where this unit covers the most (tried there: it takes a slot in the cell and
 * the cell's units are arranged again), best first, scored on the whole template so a move never uncovers
 * more than it covers; ties go to its own cell, then the cell nearer the rear (air defence and fires
 * stand back). [{ key, zone, lane, name, here, units, points, score }]
 */
export function suggestCells(template, unitId, { limit = 3 } = {}) {
  const unit = template.units.find((u) => u.id === unitId);
  if (!unit || !template.grid || !isSupportByFire(unit)) return [];
  const now = covered(template);
  return gridCells(template.grid)
    .map((c, i) => {
      const here = unit.cell && cellKey(unit.cell.zone, unit.cell.lane) === c.key;
      const tried = here ? template : assign(template, [unit.id], { zone: c.zone.id, lane: c.lane.id });
      const then = covered(tried);
      // units / points: how many more are covered than now (negative: fewer); score: the whole template's.
      return { key: c.key, zone: c.zone.id, lane: c.lane.id, name: `${leafName(c.zone)} · ${leafName(c.lane)}`, order: i, here, units: then.units - now.units, points: then.points - now.points, score: then.score };
    })
    .sort((a, b) => b.score - a.score || Number(b.here) - Number(a.here) || b.order - a.order)
    .slice(0, limit);
}

/**
 * A generated layout: each air defence and fires unit (air defence first) moved to its best cell, in
 * passes until no move covers more (they depend on each other: fires want to stand under the air
 * defence umbrella, air defence follows what it protects). The other units stay where they are.
 */
export function placeAllForCoverage(template, { passes = 4 } = {}) {
  let t = template;
  const movers = t.units.filter(isSupportByFire).sort((a, b) => Number(has(b, 'airDefence')) - Number(has(a, 'airDefence')));
  const moved = new Map();
  for (let pass = 0; pass < passes; pass += 1) {
    let changed = false;
    for (const u of movers) {
      const [best] = suggestCells(t, u.id, { limit: 1 });
      if (!best || best.here || best.units + best.points * 2 <= 0) continue;
      t = assign(t, [u.id], { zone: best.zone, lane: best.lane });
      moved.set(u.id, { label: u.label, to: best.name });
      changed = true;
    }
    if (!changed) break;
  }
  return { template: t, moved: [...moved.values()] };
}
