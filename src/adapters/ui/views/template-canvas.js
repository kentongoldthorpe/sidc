// Template canvas (driving adapter, Epic 3 T-2b): a threat model's doctrinal template drawn to scale
// without terrain. Leaflet with a flat CRS where one unit is one metre: template (x, y) is
// latlng [y, x], so +y (the direction of attack) is up and east is right. Shows a metric grid, the
// reference point, a scale bar, frontage and depth, units (draggable; HVTs marked), each unit's
// systems to scale (rings and sectors of fire), and the template's lines and areas.
// Snapping (B-2): the Snap control turns on snapping to points, the grid and angles, and sets the
// grid spacing (auto, or 50 m to 10 km); drawing, dragging units and click-to-place all snap.
// The zone grid (D59): its cells outlined, zones and lanes named; a click on a cell selects it
// (cellSelection, shared with the Zone grid panel); units in cells are placed by the grid, not dragged.
import { templateAsShown } from '../../../domain/task-org.js';
import { SYMBOL_SCALES } from '../layers-store.js';
import { createPicker } from '../map-picker.js';
import { createDrawer } from '../map-drawer.js';
import { mountDrawTool } from './draw-tool.js';
import { createMapMessage } from './map-message.js';
import { el, describeError } from './dom.js';
import { formationExtent } from '../../../domain/template-geometry.js';
import { TEMPLATE_SPACE, shapeLayer, symbolLayers, addLabel, addRangeLabel, weaponRanges, createIconCache, markHvt } from './drawing.js';
import { gridSpacing, roundTo } from '../../../domain/snap.js';
import { createSnapSettings, createSnapper, templateSnapTargets } from '../snapper.js';
import { createMemoryPrefs } from '../prefs.js';
import { mountSnapControl } from './snap-control.js';
import { toolFace } from './tool-button.js';
import { rangeToggles } from './range-toggles.js';
import { createSelection } from '../selection.js';
import { cells as gridCells, leaves, leafName, toTemplate, bandSize } from '../../../domain/zone-grid.js';

const SYMBOL_SIZE = 36;

const toLatLng = (p) => [p.y, p.x];
const metres = (ll) => ({ x: Math.round(ll.lng), y: Math.round(ll.lat) });
/** "850 m" or "1.6 km" */
export const distanceText = (m) => (m < 1000 ? `${Math.round(m)} m` : `${Number((m / 1000).toFixed(1))} km`);

/**
 * @param {{ client: object, L: object, container: HTMLElement, store: object, unitSelection: object, snapSettings?: object }} options
 *   snapSettings: what snaps, and the grid spacing (shared with the map; snapper.js)
 * @returns {{ map: object, picker: object, drawer: object, ready: Promise<void>, invalidate(): void, destroy(): void }}
 */
export function mountTemplateCanvas({ client, L, container, store, unitSelection, snapSettings = createSnapSettings(createMemoryPrefs()), cellSelection = createSelection(), orbatList = null, layers = null }) {
  let destroyed = false;
  const map = L.map(container, {
    crs: L.CRS.Simple, center: [0, 0], zoom: -3, minZoom: -7, maxZoom: 3, zoomSnap: 0.25, zoomDelta: 0.5, attributionControl: false,
  });
  container.classList.add('template-canvas-map');
  const picker = createPicker();
  const drawer = createDrawer();
  /** The grid at this zoom: the spacing points snap to, the lines drawn and the lines labelled (metres). */
  const spacing = () => gridSpacing(snapSettings.get().templateGrid, 2 ** map.getZoom());
  const snapper = createSnapper({
    L, map, settings: snapSettings,
    targets: () => templateSnapTargets(store.get() ? store.template() : null),
    gridAt: (ll) => { const step = spacing().snap; return { lat: roundTo(ll.lat, step), lng: roundTo(ll.lng, step) }; },
  });
  const drawTool = mountDrawTool({ L, map, drawer, snapper });
  const message = createMapMessage(L, map);

  const grid = L.layerGroup().addTo(map);
  const zones = L.layerGroup().addTo(map); // the zone grid (D59)
  const coverage = L.layerGroup().addTo(map);
  const graphics = L.layerGroup().addTo(map);
  const units = L.layerGroup().addTo(map);
  L.control.scale({ imperial: false, maxWidth: 160, position: 'bottomright' }).addTo(map);

  // The reference point (0, 0).
  L.marker([0, 0], {
    interactive: false, keyboard: false,
    icon: L.divIcon({ className: 'template-origin', iconSize: [28, 28], iconAnchor: [14, 14], html: '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 0v28M0 14h28" stroke="currentColor" stroke-width="1"/></svg>' }),
  }).addTo(map);

  // Fit: a button under the zoom buttons. The direction of attack (always up), frontage and depth:
  // a quiet line beside the scale bar, so nothing covers the drawing.
  const fitControl = L.control({ position: 'topleft' });
  fitControl.onAdd = () => {
    const bar = L.DomUtil.create('div', 'leaflet-bar tool-control template-fit');
    const fit = L.DomUtil.create('button', '', bar);
    fit.type = 'button';
    toolFace(fit, 'fit', 'Fit');
    L.DomEvent.disableClickPropagation(bar);
    L.DomEvent.on(fit, 'click', () => fitToFormation(store.get()));
    return bar;
  };
  fitControl.addTo(map);
  const snapControl = mountSnapControl({ L, map, settings: snapSettings, templateGrid: true });
  const extentControl = L.control({ position: 'bottomright' });
  let extentEl;
  let gridEl;
  extentControl.onAdd = () => {
    const line = L.DomUtil.create('div', 'template-legend');
    const attack = L.DomUtil.create('span', 'template-attack', line);
    attack.textContent = '↑ Attack';
    attack.title = 'Direction of attack: up the canvas';
    gridEl = L.DomUtil.create('span', 'template-grid-spacing', line);
    gridEl.dataset.gridSpacing = '';
    gridEl.title = 'Grid spacing (set it in Snap)';
    extentEl = L.DomUtil.create('span', 'template-extent', line);
    extentEl.dataset.extent = '';
    extentEl.title = 'Frontage (across the direction of attack) and depth (along it)';
    return line;
  };
  extentControl.addTo(map);
  // Which ranges are drawn, by type of fires (D84): the same choice as the map's.
  const toggles = layers ? rangeToggles({ layers }) : null;
  let offLook = () => {};
  if (toggles) {
    // Unit labels, and the white box behind them (D98): kept per browser, followed by the slide.
    const check = (name, text, get, set) => {
      const box = el('input', { attrs: { type: 'checkbox', name }, on: { change: () => set(box.checked) } });
      return { box, label: el('label', { class: 'check' }, box, el('span', { text })), sync: () => { box.checked = get(); } };
    };
    const labelsBox = check('template-labels', 'Labels', () => layers.templateLabels(), (v) => layers.setTemplateLabels(v));
    const masksBox = check('template-masks', 'White behind labels', () => layers.templateMasks(), (v) => layers.setTemplateMasks(v));
    // Symbol size (D107): the same choice as the map's.
    const sizePick = el('select', { attrs: { name: 'symbol-scale', 'aria-label': 'Symbol size' }, on: { change: () => layers.setSymbolScale(Number(sizePick.value)) } },
      ...SYMBOL_SCALES.map((n) => el('option', { attrs: { value: String(n) }, text: `${n}%` })));
    const sizeLabel = el('label', { class: 'check symbol-scale' }, el('span', { text: 'Symbol size' }), sizePick);
    const syncLook = () => { labelsBox.sync(); masksBox.sync(); masksBox.box.disabled = !layers.templateLabels(); sizePick.value = String(layers.symbolScale()); };
    syncLook();
    offLook = layers.subscribe(syncLook);
    toggles.element.append(el('span', { class: 'range-toggles-gap', attrs: { 'aria-hidden': 'true' } }), labelsBox.label, masksBox.label, sizeLabel);
    const control = L.control({ position: 'bottomleft' });
    control.onAdd = () => { toggles.element.classList.add('on-canvas'); L.DomEvent.disableClickPropagation(toggles.element); return toggles.element; };
    control.addTo(map);
  }

  // ---- metric grid ----
  function drawGrid() {
    grid.clearLayers();
    const { snap, line: step, label } = spacing();
    const fixed = snapSettings.get().templateGrid !== 'auto';
    if (gridEl) gridEl.textContent = `Grid ${distanceText(snap)}${fixed ? '' : ' (auto)'}${step !== snap ? `, lines every ${distanceText(step)}` : ''}`;
    const labelled = (v) => v !== 0 && Math.abs(roundTo(v, label) - v) < 1e-6;
    const b = map.getBounds();
    const [west, east, south, north] = [b.getWest(), b.getEast(), b.getSouth(), b.getNorth()];
    for (let x = Math.ceil(west / step) * step; x <= east; x += step) {
      L.polyline([[south, x], [north, x]], { className: `template-grid-line${x === 0 ? ' is-axis' : ''}`, interactive: false, weight: 1 }).addTo(grid);
      if (labelled(x)) L.marker([south, x], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'template-grid-label is-x', html: '', iconSize: null }) }).addTo(grid).getElement().textContent = distanceText(Math.abs(x));
    }
    for (let y = Math.ceil(south / step) * step; y <= north; y += step) {
      L.polyline([[y, west], [y, east]], { className: `template-grid-line${y === 0 ? ' is-axis' : ''}`, interactive: false, weight: 1 }).addTo(grid);
      if (labelled(y)) L.marker([y, west], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'template-grid-label is-y', html: '', iconSize: null }) }).addTo(grid).getElement().textContent = `${y > 0 ? '+' : '−'}${distanceText(Math.abs(y))}`;
    }
  }
  map.on('moveend zoomend resize', drawGrid);

  // ---- units ----
  const iconFor = createIconCache(client, SYMBOL_SIZE);
  const bare = (u) => ({ ...u, label: '', modifiers: u.modifiers?.reinforcedReduced ? { reinforcedReduced: u.modifiers.reinforcedReduced } : {} });

  async function moveUnit(id, to) {
    const result = await store.saveTemplate((t) => ({ ...t, units: t.units.map((u) => (u.id === id ? { ...u, ...to } : u)) }));
    if (!result.ok && !destroyed) { message.say(`Move not saved: ${describeError(result.error)}`); render(store.get()); }
  }

  /** An arrowhead at the end of a move (screen angle; the flat CRS keeps angles at every zoom). */
  function moveArrowhead(from, to) {
    const angle = (Math.atan2(-(to.y - from.y), to.x - from.x) * 180) / Math.PI;
    return L.marker(toLatLng(to), {
      interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'template-move-head', iconSize: [40, 40], iconAnchor: [20, 20], html: `<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><g transform="rotate(${angle.toFixed(1)} 20 20)"><polygon points="6,20 -8,13 -8,27" fill="currentColor"/></g></svg>` }),
    });
  }

  /** The zone grid: each cell outlined (the selected one marked), zone names along the left, lane names along the front. */
  function drawZones(template) {
    zones.clearLayers();
    const g = template?.grid;
    if (!g) return;
    const label = (at, text, cls) => {
      const m = L.marker(toLatLng(at), { interactive: false, keyboard: false, icon: L.divIcon({ className: `zone-label ${cls}`, html: '', iconSize: null }) }).addTo(zones);
      m.getElement().textContent = text;
    };
    for (const c of gridCells(g)) {
      const poly = L.polygon(c.corners.map(toLatLng), { className: `zone-cell${c.key === cellSelection.get() ? ' is-selected' : ''}`, weight: 1, fillOpacity: c.key === cellSelection.get() ? 0.12 : 0.02, bubblingMouseEvents: true }).addTo(zones);
      poly.getElement().dataset.cell = c.key;
      poly.on('click', () => { if (!picker.isActive() && !drawer.isActive()) cellSelection.set(c.key); });
    }
    const width = g.lanes.reduce((n, b) => n + bandSize(b), 0);
    const depth = g.zones.reduce((n, b) => n + bandSize(b), 0);
    let v = depth / 2;
    for (const z of leaves(g.zones)) { label(toTemplate(g, -width / 2, v - z.size / 2), leafName(z), 'is-zone'); v -= z.size; }
    let u = -width / 2;
    for (const l of leaves(g.lanes)) { label(toTemplate(g, u + l.size / 2, depth / 2), leafName(l), 'is-lane'); u += l.size; }
    label(toTemplate(g, 0, depth / 2 + Math.max(depth, width) * 0.06), '▲ FRONT', 'is-front');
  }

  let renderSeq = 0;
  async function render(model) {
    const seq = ++renderSeq;
    const formation = (model ? store.template() : null) ?? { units: [], graphics: [] }; // the formation or a COA's play
    // Units as task-organised within the template (D60): (-), (+), or the headquarters.
    const shownUnits = orbatList ? templateAsShown(formation, orbatList.get(), { systems: orbatList.systems() }).units : formation.units;
    // Labels and the white box behind them can be switched off (D98); the symbol and its (+)/(-) stay.
    const labelsOn = layers?.templateLabels() ?? true;
    const look = { labelMask: labelsOn && (layers?.templateMasks() ?? true), scale: layers?.symbolScale?.() ?? 100 };
    const icons = await Promise.all(shownUnits.map((u) => iconFor(labelsOn ? u : bare(u), look)));
    if (destroyed || seq !== renderSeq) return;
    units.clearLayers();
    coverage.clearLayers();
    drawZones(formation);
    graphics.eachLayer((layer) => layer.unbindTooltip?.());
    graphics.clearLayers();

    // Weapon ranges, drawn like the map's (D30). In a play a unit fights where it ends up: show them there.
    for (const g of weaponRanges(shownUnits, (u) => (u.end ? { x: u.end.x, y: u.end.y } : { x: u.x, y: u.y }))) { // rings from equipment too (D63)
      if (layers && !layers.rangeShown(g.role)) continue; // switched off by type of fires (D84)
      const ring = g.kind === 'rangeRing';
      shapeLayer(L, g, TEMPLATE_SPACE, { weight: 1.5, fillOpacity: 0.07, dashArray: null, interactive: false, className: `coverage coverage-${ring ? 'ring' : 'sector'} role-${g.role}` }).addTo(coverage);
      addRangeLabel(L, coverage, g, TEMPLATE_SPACE, container.ownerDocument);
    }

    for (const g of formation.graphics) {
      const layer = shapeLayer(L, g, TEMPLATE_SPACE, { className: `template-graphic graphic-${g.kind}`, interactive: false }).addTo(graphics);
      layer.getElement().dataset.graphicId = g.id;
      for (const part of symbolLayers(L, g, TEMPLATE_SPACE, { className: `template-graphic graphic-symbol graphic-${g.kind}`, interactive: false })) part.addTo(graphics); // wire and mines (D112)
      addLabel(L, graphics, layer, g, TEMPLATE_SPACE, container.ownerDocument);
    }

    const addMarker = (unit, icon, at, { role, onDrop }) => {
      const marker = L.marker(toLatLng(at), {
        draggable: !(unit.cell && role === 'unit'), title: `${unit.label || unit.sidc}${role === 'start' ? ' (start)' : ''}${unit.cell && role === 'unit' ? ' (placed by the zone grid)' : ''}`, riseOnHover: true,
        icon: icon ? L.divIcon({ ...icon, className: 'template-unit' }) : new L.Icon.Default(),
      }).addTo(units);
      const el = marker.getElement();
      el.classList.add('template-unit');
      if (role === 'start') { el.classList.add('is-start'); el.dataset.startOf = unit.id; } else { el.dataset.unitId = unit.id; }
      el.classList.toggle('is-end', role === 'end');
      markHvt(el, unit.hvt && role !== 'start', icon);
      el.classList.toggle('is-selected', unit.id === unitSelection.get());
      marker.on('click', () => unitSelection.set(unit.id));
      const start = L.latLng(toLatLng(at));
      marker.on('drag', (e) => { // B-2: snap to points (not its own start), the grid, or an angle from the start of a move
        const snapped = snapper.snap(marker.getLatLng(), { exclude: start, from: role === 'end' ? L.latLng(toLatLng(unit)) : null, angle: role === 'end', event: e.originalEvent });
        if (snapped.snap) marker.setLatLng(snapped.latlng);
        snapper.show(snapped.latlng, snapped.snap);
      });
      marker.on('dragend', () => { snapper.hide(); onDrop(metres(marker.getLatLng())); });
    };
    formation.units.forEach((unit, i) => {
      if (!unit.end) { addMarker(unit, icons[i], unit, { role: 'unit', onDrop: (p) => moveUnit(unit.id, p) }); return; }
      // A move in a COA's play (D26): the start faded, an arrow, the end solid; both can be dragged.
      L.polyline([toLatLng(unit), toLatLng(unit.end)], { className: 'template-move', weight: 2, dashArray: '6 4', interactive: false }).addTo(units);
      moveArrowhead(unit, unit.end).addTo(units);
      addMarker(unit, icons[i], unit, { role: 'start', onDrop: (p) => moveUnit(unit.id, p) });
      addMarker(unit, icons[i], unit.end, { role: 'end', onDrop: (p) => moveUnit(unit.id, { end: p }) });
    });

    const { frontage, depth } = formationExtent(formation.units);
    extentEl.textContent = formation.units.length > 1 ? `Frontage ${distanceText(frontage)} · Depth ${distanceText(depth)}` : 'Place units to see frontage and depth';
  }

  /** Zoom to everything in the template: units, their coverage, lines and areas (and the reference point). */
  function fitToFormation(model) {
    const formation = model ? store.template() : null;
    if (!formation) return;
    const points = [[0, 0]];
    for (const unit of formation.units) {
      points.push(toLatLng(unit));
      if (unit.end) points.push(toLatLng(unit.end));
      for (const g of weaponRanges([unit], (u) => ({ x: u.x, y: u.y }))) {
        if (g.kind === 'rangeRing') points.push([g.center.y - g.radius, g.center.x - g.radius], [g.center.y + g.radius, g.center.x + g.radius]);
        else points.push(...TEMPLATE_SPACE.sector(g).map(toLatLng));
      }
    }
    for (const c of formation.grid ? gridCells(formation.grid) : []) points.push(...c.corners.map(toLatLng));
    if (formation.grid) { // and the FRONT label beyond it
      const g = formation.grid;
      const width = g.lanes.reduce((n, b) => n + bandSize(b), 0);
      const depth = g.zones.reduce((n, b) => n + bandSize(b), 0);
      points.push(toLatLng(toTemplate(g, 0, depth / 2 + Math.max(depth, width) * 0.12)));
    }
    for (const g of formation.graphics) {
      if (g.points) points.push(...g.points.map(toLatLng));
      else points.push([g.center.y - g.radius, g.center.x - g.radius], [g.center.y + g.radius, g.center.x + g.radius]);
    }
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 0, animate: false });
  }

  const markSelected = (id) => units.eachLayer((m) => m.getElement()?.classList.toggle('is-selected', m.getElement().dataset.unitId === id));
  const onClick = (e) => {
    if (!picker.isActive()) return;
    const { latlng } = snapper.snap(e.latlng, { event: e.originalEvent, angle: false });
    snapper.hide();
    picker.resolve(metres(latlng));
  };
  map.on('click', onClick);
  const offs = [
    store.subscribe((model, { switched, error }) => {
      if (error) message.say(describeError(error));
      render(model);
      if (switched && container.offsetParent !== null) fitToFormation(model); // a newly selected model: show all of it
    }),
    unitSelection.subscribe(markSelected),
    cellSelection.subscribe(() => drawZones(store.get() ? store.template() : null)),
    ...(orbatList ? [orbatList.subscribe(() => render(store.get()))] : []),
    ...(layers ? [layers.subscribe(() => render(store.get())), () => toggles.destroy(), () => offLook()] : []),
    picker.subscribe((active) => container.classList.toggle('is-picking', active)),
    drawer.subscribe((request) => { if (request) picker.cancel(); }),
    snapSettings.subscribe(drawGrid),
  ];
  drawGrid();

  return {
    map, picker, drawer,
    ready: store.ready.then(async () => { await render(store.get()); if (container.offsetParent !== null) fitToFormation(store.get()); }),
    /** Zoom to the whole formation and its coverage. */
    fit: () => fitToFormation(store.get()),
    /** After the canvas was hidden (workspace switch): fix its size and redraw the grid. */
    invalidate() { map.invalidateSize(); fitToFormation(store.get()); drawGrid(); },
    destroy() {
      destroyed = true;
      offs.forEach((off) => off());
      drawTool.destroy();
      snapControl.destroy();
      snapper.destroy();
      message.remove();
      map.remove();
    },
  };
}
