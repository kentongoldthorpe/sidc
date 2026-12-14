// One way to draw a drawing (M10-4b, D30): the same units' weapon ranges, lines, areas, rings and
// sectors, and the same symbol icons, on the map (lat/lng), on the template canvas (metres, flat)
// and in the placement preview. A *space* says how a drawing's points become Leaflet positions and
// how a sector's outline is worked out there.
import { sectorOutlineGeo, destination } from '../../../domain/geodesy.js';
import { sectorOutline, pointAt } from '../../../domain/template-geometry.js';
import { graphicColor, graphicText, shapeOf, isDashed } from '../../../domain/graphic.js';
import { coverageGraphics } from '../../../domain/weapon.js';
import { avenueOutline, corridorSymbol } from '../../../domain/mobility.js';
import { TASKS, isTask, taskSymbol, sizeTyped } from '../../../domain/tactical-task.js';
import { isObstacle, obstacleMarks, obstacleSymbol } from '../../../domain/obstacle.js';

/** Map space: { lat, lng } points, geodesic sectors. */
export const MAP_SPACE = Object.freeze({
  toLatLng: (p) => [p.lat, p.lng],
  sector: (g) => sectorOutlineGeo(g.center, g),
  along: (center, bearing, metres) => destination(center, bearing, metres),
  above: (center, metres) => ({ lat: center.lat + metres / 111195, lng: center.lng }),
  symbols: true, // avenues of approach and mobility corridors are drawn as their symbols (D87)
});

/** Template space: { x, y } metres, +y the direction of attack (Leaflet CRS.Simple: latlng = [y, x]). */
export const TEMPLATE_SPACE = Object.freeze({
  toLatLng: (p) => [p.y, p.x],
  sector: (g) => sectorOutline(g.center, g),
  along: (center, bearing, metres) => pointAt(center, bearing, metres),
  above: (center, metres) => ({ x: center.x, y: center.y + metres }),
});

export const HOSTILE_DASH = '10 6';

/**
 * A Leaflet layer for one line, area, ring or sector. `style` adds to or overrides the defaults
 * (colour from the side or `color`, dashed for hostile, filled for areas, rings and sectors).
 */
export function shapeLayer(L, graphic, space, style = {}) {
  const shape = shapeOf(graphic.kind);
  const base = { color: graphicColor(graphic), weight: 3, dashArray: isDashed(graphic) ? HOSTILE_DASH : null, ...style };
  if (shape === 'circle') return L.circle(space.toLatLng(graphic.center), { fillOpacity: 0.05, ...base, radius: graphic.radius });
  if (shape === 'sector') return L.polygon(space.sector(graphic).map(space.toLatLng), { fillOpacity: 0.1, ...base });
  if (shape === 'area') return L.polygon(graphic.points.map(space.toLatLng), { fillOpacity: 0.12, ...base });
  if (shape === 'point') return L.circleMarker(space.toLatLng(graphic.points[0]), { radius: 7, fillOpacity: graphic.kind === 'mine' ? 1 : 0.3, ...base, dashArray: null }); // a mine is a filled mark (D112)
  // An avenue of approach's or a tactical task's own path is not drawn (its symbol is, symbolLayers); a mobility corridor's
  // measured width is a fine dotted line under its symbol. Both stay there to be clicked and edited.
  if (space.symbols && (graphic.kind === 'avenueOfApproach' || isTask(graphic.kind))) return L.polyline(graphic.points.map(space.toLatLng), { ...base, fill: false, opacity: 0, weight: 14, dashArray: null });
  if (space.symbols && graphic.kind === 'mobilityCorridor') return L.polyline(graphic.points.map(space.toLatLng), { ...base, fill: false, weight: 1.5, opacity: 0.6, dashArray: '2 5' });
  return L.polyline(graphic.points.map(space.toLatLng), { ...base, fill: false });
}

/**
 * The symbol of an avenue of approach (a hollow arrow), a mobility corridor (>-||-<) or a tactical
 * task (D88), as layers
 * to draw over its line (D87). Only where the space is the ground (the map): a template's flat
 * metres draw these as plain lines. @returns {object[]}
 */
export function symbolLayers(L, graphic, space, style = {}) {
  if (isObstacle(graphic.kind) && graphic.points) { // wire and mines (D112): in either space, their marks are worked out in metres
    const color = graphicColor(graphic);
    const look = { color, weight: 2.5, dashArray: null, lineJoin: 'round', ...style };
    const marks = space.symbols ? obstacleSymbol(graphic.kind, graphic.points) : obstacleMarks(graphic.kind, graphic.points);
    return [
      ...marks.lines.map((line) => L.polyline(line.map(space.toLatLng), { ...look, fill: false })),
      ...marks.filled.map((ring) => L.polygon(ring.map(space.toLatLng), { ...look, weight: 1, fill: true, fillColor: color, fillOpacity: 1 })),
    ];
  }
  if (!space.symbols) return [];
  const color = graphicColor(graphic);
  const look = { color, weight: 3, dashArray: null, lineJoin: 'round', ...style };
  if (graphic.kind === 'avenueOfApproach') {
    const arrow = avenueOutline(graphic.points);
    return arrow ? [L.polyline(arrow.outline.map(space.toLatLng), { ...look, fill: false })] : []; // an outline only: the ground shows through
  }
  if (graphic.kind === 'mobilityCorridor') {
    const symbol = corridorSymbol(graphic.points, graphic.annotation);
    if (!symbol) return [];
    return [
      ...symbol.lines.map((line) => L.polyline(line.map(space.toLatLng), { ...look, fill: false })),
      ...symbol.dots.map((dot) => L.circleMarker(space.toLatLng(dot), { ...look, radius: Math.max(2, look.weight), fill: true, fillColor: color, fillOpacity: 1 })),
    ];
  }
  if (isTask(graphic.kind)) { // screen, block, counterattack… (D88)
    const symbol = taskSymbol(graphic.kind, graphic.points, graphic.annotation);
    if (!symbol) return [];
    return [
      ...symbol.lines.map((line, i) => L.polyline(line.map(space.toLatLng), { ...look, dashArray: symbol.dashed ? HOSTILE_DASH : null, ...(symbol.hollow && i === 0 ? { fill: true, fillColor: '#ffffff', fillOpacity: 0.4 } : { fill: false }) })),
      ...symbol.dots.map((dot) => L.circleMarker(space.toLatLng(dot), { ...look, radius: Math.max(2, look.weight), fill: true, fillColor: color, fillOpacity: 1 })),
    ];
  }
  return [];
}

/**
 * A caption pinned at a place: a marker of no size with the text hung on it by CSS. Not a Leaflet
 * tooltip: a tooltip measures itself when placed, so the browser laid the page out once per caption (D145).
 */
function pinLabel(L, group, latLng, content) {
  return L.marker(latLng, { icon: L.divIcon({ className: 'pinned-label-anchor', iconSize: [0, 0], html: content }), pane: 'tooltipPane', interactive: false, keyboard: false }).addTo(group);
}

/**
 * The label of a graphic: above the middle of a line (its annotation, if any, above the name), in the middle of an area, on the top edge of
 * a ring (its centre is often a unit) and two thirds along a sector's centre line (clear of the
 * weapon). Labels are text nodes: they can come from files. @returns {object[]} layers added to `group`
 */
export function addLabel(L, group, layer, graphic, space, doc) {
  const shape = shapeOf(graphic.kind);
  const onLine = shape === 'line';
  const task = Boolean(space.symbols) && isTask(graphic.kind) ? taskSymbol(graphic.kind, graphic.points, graphic.annotation) : null;
  const symbol = Boolean(space.symbols) && (graphic.kind === 'avenueOfApproach' || graphic.kind === 'mobilityCorridor' || Boolean(task));
  // A mobility corridor's annotation is its size typed by hand, when it reads as one: drawn, not written.
  const annotation = onLine && !sizeTyped(graphic) ? graphic.annotation ?? '' : '';
  const name = graphicText(graphic); // a point: its code and name (CP 1)
  if (!name && !annotation) return [];
  const inside = symbol && (graphic.kind === 'avenueOfApproach' || Boolean(task)); // an avenue's name sits in its arrow, a task's letter on its symbol
  const options = { permanent: true, direction: onLine && !inside ? 'top' : shape === 'point' ? 'right' : 'center', offset: onLine && !inside ? [0, -4] : shape === 'point' ? [8, 0] : [0, 0], className: `graphic-label${symbol ? ' is-symbol' : ''}`, interactive: false };
  let text = doc.createTextNode(name);
  if (annotation) { // a line's annotation (a time, H+2…) sits above its name, both above the line
    text = doc.createElement('span');
    text.className = 'graphic-label-lines';
    const line = (cls, value) => { const s = doc.createElement('span'); s.className = cls; s.textContent = value; return s; };
    text.append(line('graphic-annotation', annotation), ...((task ? name : graphic.label) ? [line('graphic-name', task ? name : graphic.label)] : []));
  }
  const pinned = (content) => { const box = doc.createElement('span'); box.className = `pinned-label ${options.className}`; box.append(content); return box; };
  if (task) {
    const tips = [pinLabel(L, group, space.toLatLng(task.textAt), pinned(text))];
    // A screen's letter is written on its other arm too.
    if (task.alsoAt && !graphic.noLetter) tips.push(pinLabel(L, group, space.toLatLng(task.alsoAt), pinned(doc.createTextNode(TASKS[graphic.kind].letter))));
    return tips;
  }
  if (shape === 'circle') return [pinLabel(L, group, space.toLatLng(space.above(graphic.center, graphic.radius)), pinned(text))];
  if (shape === 'sector') return [pinLabel(L, group, space.toLatLng(space.along(graphic.center, graphic.bearing, graphic.radius * 0.66)), pinned(text))];
  const box = pinned(text);
  box.classList.add(onLine && !inside ? 'is-above' : shape === 'point' ? 'is-right' : 'is-centred');
  return [pinLabel(L, group, layer.getCenter?.() ?? layer.getLatLng(), box)];
}

/**
 * A weapon range's caption (D83): what it is from and its reach, in the role's colour with no box,
 * subdued (air defence, indirect fires) or fainter (the rest). On a ring's top edge; along a sector.
 */
export function addRangeLabel(L, group, graphic, space, doc) {
  if (!graphic.caption) return [];
  const ring = shapeOf(graphic.kind) === 'circle';
  const at = ring ? space.above(graphic.center, graphic.radius) : space.along(graphic.center, graphic.bearing, graphic.radius * 0.66);
  const label = doc.createElement('span');
  label.className = `pinned-label range-label ${ring ? 'is-above' : 'is-centred'} role-${graphic.role} is-${graphic.emphasis}`;
  label.textContent = graphic.caption;
  const tip = pinLabel(L, group, space.toLatLng(at), label);
  return [tip];
}

/** Every unit's weapon ranges as graphics, in the units' space (`positionOf` gives a unit's centre). */
export function weaponRanges(units, positionOf = (u) => u.position) {
  return units.flatMap((u) => coverageGraphics({ ...u, position: positionOf(u) }).map((g) => ({ ...g, coverage: true, unitId: u.id })));
}

/**
 * Symbol icons from the app's renderer, fetched once per look and shared by everything drawn with
 * this cache. `labelMask` (here, or for one symbol) puts a white box behind the label (D97).
 * @returns {(symbol: { sidc, label?, modifiers? }, look?: { labelMask?: boolean, scale?: number }) => Promise<{ html, iconSize, iconAnchor } | null>}
 */
export function createIconCache(client, size, { labelMask = false } = {}) {
  const cache = new Map();
  return (symbol, look = {}) => {
    const masked = look.labelMask ?? labelMask;
    const drawn = Math.max(10, Math.min(200, Math.round((size * (look.scale ?? 100)) / 100))); // D107: larger or smaller by choice
    const key = JSON.stringify([symbol.sidc, symbol.label ?? '', symbol.modifiers ?? {}, masked, drawn]);
    if (!cache.has(key)) {
      cache.set(key, client.ask('symbol.preview', { sidc: symbol.sidc, label: symbol.label ?? '', modifiers: symbol.modifiers ?? {}, size: drawn, ...(masked ? { labelMask: true } : {}) })
        .then((r) => (r.ok ? { html: r.value.svg, iconSize: [Math.round(r.value.width), Math.round(r.value.height)], iconAnchor: [Math.round(r.value.anchor.x), Math.round(r.value.anchor.y)] } : null)));
    }
    return cache.get(key);
  };
}

/** Put the HVT badge (CSS) under the symbol's anchor. */
export function markHvt(element, hvt, icon) {
  element.classList.toggle('is-hvt', hvt === true);
  if (hvt && icon) {
    element.style.setProperty('--anchor-x', `${icon.iconAnchor[0]}px`);
    element.style.setProperty('--anchor-y', `${icon.iconAnchor[1]}px`);
  }
}
