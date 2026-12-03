// The parts of a layer or COA (D95): its graphics grouped by what they are, so each group can be
// shown or hidden on its own. Nothing is stored: a part is worked out from the graphics themselves.
// A line or area the terrain draft made is grouped by its class (restricted terrain, water, roads);
// everything else by its kind (mobility corridors, NAIs, phase lines). A placed threat model's zone
// grid is one part.
import { GRAPHIC_KINDS } from './graphic.js';
import { DRAFT_CLASSES, draftedClass } from './terrain.js';
import { isGridGraphic } from './zone-grid.js';

export const GRID_PART = 'grid';
const ORDER = [...DRAFT_CLASSES.map((c) => `draft:${c.id}`), ...Object.keys(GRAPHIC_KINDS).map((k) => `kind:${k}`), GRID_PART];

/** The id of the part a graphic belongs to: `draft:<class>`, `grid`, or `kind:<kind>`. */
export function partOf(graphic) {
  if (isGridGraphic(graphic)) return GRID_PART;
  const drafted = draftedClass(graphic);
  return drafted ? `draft:${drafted.id}` : `kind:${graphic.kind}`;
}

/**
 * @param {object[]} graphics
 * @returns {{ id: string, kind: string|null, draft: string|null, count: number }[]} in a fixed order:
 *   the terrain draft's classes, then the kinds as the app lists them, then the zone grid
 */
export function layerParts(graphics = []) {
  const counts = new Map();
  for (const g of graphics) counts.set(partOf(g), (counts.get(partOf(g)) ?? 0) + 1);
  return [...counts.keys()].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((id) => ({
    id, count: counts.get(id),
    kind: id.startsWith('kind:') ? id.slice(5) : null,
    draft: id.startsWith('draft:') ? id.slice(6) : null,
  }));
}
