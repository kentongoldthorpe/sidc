// Map view (driving adapter): base layers, the selected COA's units as milsymbol markers, and
// drag-to-move. Talks to the app only through the app client; redraws from coa.* / symbol.* events.
import { BASEMAPS, RELIEF, BASE_OPACITIES, baseOpacityOf } from '../../export/basemaps.js';
import { coaAsShown } from '../../../domain/task-org.js';
import { createGridLayer } from './grid-layer.js';
import { createMgrsLayer } from './mgrs-layer.js';
import { describeError } from './dom.js';
import { createSelection } from '../selection.js';
import { createPicker } from '../map-picker.js';
import { createMemoryPrefs } from '../prefs.js';
import { el } from './dom.js';
import { createActiveCoa } from '../active-coa.js';
import { wrapLng } from '../../../shared/values.js';
import { createMapMessage } from './map-message.js';
import { createIconCache, markHvt } from './drawing.js';

const SYMBOL_SIZE = 40;

const cssVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/**
 * @param {{ client: object, L: object, map: object, selection: object, symbolSelection?: object, picker?: object }} options
 *   symbolSelection: the unit being edited (clicking a marker selects it); picker: "Pick on map" requests;
 *   layersRoot: where the base-map choice is shown (the panel's Map section); prefs remembers the choice.
 *   activeCoa: the shared active-COA store (one is created when the view is mounted on its own).
 *   snapper: snaps dragged units and picked places (B-2), or null.
 *   mgrsGrid: the MGRS overlay (G-1), switched on and off here and remembered (shared with the snapper).
 * @returns {{ ready: Promise<void>, destroy(): void }}
 */
export function mountMapView({ client, L, map, selection, symbolSelection = createSelection(), picker = createPicker(), layersRoot = null, prefs = createMemoryPrefs(), activeCoa, snapper = null, mgrsGrid = createMgrsLayer(L), orbatList = null, layers = null, editable = () => true }) {
  let destroyed = false;
  let showSeq = 0;
  const ownStore = activeCoa ? null : createActiveCoa({ client, selection });
  const store = activeCoa ?? ownStore;
  let fitPending = false; // fit once the selected COA has units (it may have none yet)

  // ---- layers and controls ----
  const grid = createGridLayer(L, { lineColor: cssVar('--color-border', '#a9ada3'), labelColor: cssVar('--color-text-muted', '#5b6157') });
  // OpenStreetMap, and the USGS National Map's base maps (public domain; United States only): the topographic map, and imagery.
  // The same list gives slides their background (D109).
  const tiles = (key) => L.tileLayer(BASEMAPS[key].template, { ...(BASEMAPS[key].maxZoom < 19 ? { maxNativeZoom: BASEMAPS[key].maxZoom } : {}), maxZoom: 19, zIndex: 2, attribution: key === 'osm' ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' : BASEMAPS[key].credit });
  const baseLayers = { grid: { label: 'Grid', layer: grid }, ...Object.fromEntries(Object.keys(BASEMAPS).map((key) => [key, { label: BASEMAPS[key].label, layer: tiles(key) }])) };
  let base = prefs.get('baseLayer', 'grid') in baseLayers ? prefs.get('baseLayer', 'grid') : 'grid';
  const useBase = (key) => {
    for (const [k, { layer }] of Object.entries(baseLayers)) {
      if (k === key) map.addLayer(layer); else map.removeLayer(layer);
    }
    base = key;
    prefs.set('baseLayer', key);
  };
  useBase(base);
  // D117: shaded relief under the base map, and how solid the base map is over it. Slides follow both.
  const relief = L.tileLayer(RELIEF.template, { maxNativeZoom: RELIEF.maxZoom, maxZoom: 19, zIndex: 1, className: 'relief-tiles', attribution: RELIEF.credit });
  const setRelief = (on) => {
    if (on) map.addLayer(relief); else map.removeLayer(relief);
    prefs.set('reliefUnder', on);
  };
  const reliefOn = prefs.get('reliefUnder', false) === true;
  setRelief(reliefOn);
  let baseOpacity = baseOpacityOf(prefs.get('baseOpacity', 100));
  const setBaseOpacity = (percent) => {
    baseOpacity = baseOpacityOf(percent);
    for (const key of Object.keys(BASEMAPS)) baseLayers[key].layer.setOpacity(baseOpacity / 100);
    prefs.set('baseOpacity', baseOpacity);
  };
  setBaseOpacity(baseOpacity);
  const setTranslucent = (on) => {
    map.getContainer().classList.toggle('units-translucent', on);
    prefs.set('translucentUnits', on);
  };
  const translucent = prefs.get('translucentUnits', false) === true;
  setTranslucent(translucent);
  const setMgrs = (on) => {
    if (on) map.addLayer(mgrsGrid.layer); else map.removeLayer(mgrsGrid.layer);
    prefs.set('mgrsGrid', on);
  };
  // Labels (D82, chosen in the Layers section): off, units are drawn without their name and text modifiers. Nothing is removed from the COA.
  let labelsOn = true;
  let unitsOn = true; // D95: the COA's units drawn, chosen in the Map layers section
  const mgrsOn = prefs.get('mgrsGrid', false) === true;
  setMgrs(mgrsOn);
  layersRoot?.replaceChildren(
    el('fieldset', { class: 'group' },
      el('legend', { text: 'Base map' }),
      el('div', { class: 'segmented' },
        ...Object.entries(baseLayers).map(([key, { label }]) => el('label', {},
          el('input', { attrs: { type: 'radio', name: 'base-layer', value: key, checked: key === base }, on: { change: () => useBase(key) } }),
          el('span', { text: label })))),
      el('p', { class: 'hint', text: 'The grid works offline. OSM (OpenStreetMap), the USGS topographic map and USGS imagery need the internet; the USGS ones cover the United States. Offline, Terrain can shade the relief from an elevation file.' }),
      el('label', { class: 'check' },
        el('input', { attrs: { type: 'checkbox', name: 'relief-under', checked: reliefOn }, on: { change: (e) => setRelief(e.target.checked) } }),
        el('span', { text: 'Shaded relief underneath (USGS; United States, needs the internet)' })),
      el('label', { class: 'field' }, el('span', { text: 'Base map opacity (OSM, topo, imagery)' }),
        el('select', { attrs: { name: 'base-opacity' }, on: { change: (e) => setBaseOpacity(e.target.value) } },
          ...BASE_OPACITIES.map((n) => el('option', { attrs: { value: String(n), ...(n === baseOpacity ? { selected: '' } : {}) }, text: `${n}%` })))),
      el('p', { class: 'hint', text: 'Lower the opacity to let the relief show through the imagery or map, or just to fade the base map under your symbols. Slides with a map background follow both.' }),
      el('label', { class: 'check' },
        el('input', { attrs: { type: 'checkbox', name: 'mgrs-grid', checked: mgrsOn }, on: { change: (e) => setMgrs(e.target.checked) } }),
        el('span', { text: 'MGRS grid (over either base map)' })),
      el('label', { class: 'check' },
        el('input', { attrs: { type: 'checkbox', name: 'translucent-units', checked: translucent }, on: { change: (e) => setTranslucent(e.target.checked) } }),
        el('span', { text: 'Semi-transparent units (50%)' }))));
  const units = L.layerGroup().addTo(map);

  const message = createMapMessage(L, map);
  const say = message.say;

  // ---- markers ----
  const iconFor = createIconCache(client, SYMBOL_SIZE); // renderer SVG (milsymbol escapes label and modifier text)
  let symbolScale = 100; // D107, from the Map layers section
  const iconOptionsFor = async (symbol) => { const icon = await iconFor(labelsOn ? symbol : { sidc: symbol.sidc }, { scale: symbolScale }); return icon ? { ...icon, className: 'unit-marker' } : null; };

  // Markers are kept between renders (H-5): a change rebuilds only the markers whose symbol looks
  // different, and moves the ones whose position changed. id → { marker, look, symbol, coaId }
  const markers = new Map();
  const lookOf = (symbol) => JSON.stringify([symbol.sidc, symbol.label, symbol.modifiers, symbol.hvt === true, symbol.link?.moved === true, labelsOn, symbolScale]);

  function addMarker(coaId, symbol, iconOptions) {
    const entry = { coaId, symbol, look: lookOf(symbol) };
    const marker = L.marker([symbol.position.lat, symbol.position.lng], {
      icon: iconOptions ? L.divIcon(iconOptions) : new L.Icon.Default(),
      draggable: editable(), // D141: with a workbook, only a placed threat model's units are moved on the map
      title: symbol.label || symbol.sidc,
      riseOnHover: true,
    }).addTo(units);
    entry.marker = marker;
    marker.getElement().dataset.symbolId = symbol.id;
    marker.getElement().classList.add('unit-marker');
    if (symbol.link?.moved) marker.getElement().classList.add('is-off-template'); // fitted to the ground, off its template position (D30)
    markHvt(marker.getElement(), symbol.hvt, iconOptions); // the HVT badge sits under the symbol's anchor (D23, D28)
    marker.getElement().classList.toggle('is-selected', symbol.id === symbolSelection.get());
    marker.on('click', () => { if (editable()) symbolSelection.set(entry.symbol.id); });
    if (snapper) { // B-2: a dragged unit snaps to points (not its own start) or the grid
      marker.on('dragstart', () => { entry.dragFrom = marker.getLatLng(); });
      marker.on('drag', (e) => {
        const snapped = snapper.snap(marker.getLatLng(), { exclude: entry.dragFrom, event: e.originalEvent, angle: false });
        if (snapped.snap) marker.setLatLng(snapped.latlng);
        snapper.show(snapped.latlng, snapped.snap);
      });
    }
    marker.on('dragend', async () => {
      snapper?.hide();
      const { lat, lng } = marker.getLatLng();
      const result = await client.send('symbol.move', { coaId: entry.coaId, symbolId: entry.symbol.id, position: { lat, lng } });
      if (!result.ok && !destroyed) {
        marker.setLatLng([entry.symbol.position.lat, entry.symbol.position.lng]); // snap back
        say(`Move not saved: ${describeError(result.error)}`);
      }
    });
    markers.set(symbol.id, entry);
  }

  function removeMarker(id) {
    units.removeLayer(markers.get(id).marker);
    markers.delete(id);
  }

  /** Bring the markers in line with the COA's units, re-using every marker that still fits. */
  function syncMarkers(coa, icons) {
    const wanted = new Set(coa.symbols.map((s) => s.id));
    for (const [id, entry] of markers) if (!wanted.has(id) || entry.coaId !== coa.id) removeMarker(id);
    coa.symbols.forEach((symbol, i) => {
      const entry = markers.get(symbol.id);
      if (entry && entry.look !== lookOf(symbol)) removeMarker(symbol.id);
      if (!markers.has(symbol.id)) { addMarker(coa.id, symbol, icons[i]); return; }
      const kept = markers.get(symbol.id);
      kept.symbol = symbol;
      const at = kept.marker.getLatLng();
      if (at.lat !== symbol.position.lat || at.lng !== symbol.position.lng) kept.marker.setLatLng([symbol.position.lat, symbol.position.lng]);
    });
  }

  /** Everything on the COA: units, line and area points, and ring extents. */
  function extentOf(coa) {
    const points = coa.symbols.map((s) => [s.position.lat, s.position.lng]);
    for (const g of coa.graphics) {
      if (g.points) points.push(...g.points.map((p) => [p.lat, p.lng]));
      else {
        const ring = L.latLng(g.center.lat, g.center.lng).toBounds(g.radius * 2); // a square around the ring
        points.push([ring.getSouth(), ring.getWest()], [ring.getNorth(), ring.getEast()]);
      }
    }
    return points;
  }

  /** Show the active COA (from the shared store). Fits the map when a different COA was selected. */
  async function apply(coa, { switched = false, error = null } = {}) {
    const seq = ++showSeq;
    if (switched) fitPending = true;
    if (error) say(describeError(error));
    if (coa === null) { units.clearLayers(); markers.clear(); return; }
    labelsOn = layers ? layers.labelsFor(coa) : true;
    // As task-organised (D60): (-), (+), (±), or the headquarters when everything under it is placed.
    coa = orbatList ? coaAsShown(coa, orbatList.get(), { systems: orbatList.systems() }) : coa;
    unitsOn = layers ? layers.coaUnits() : true;
    symbolScale = layers?.symbolScale?.() ?? 100;
    if (!unitsOn) coa = { ...coa, symbols: [] };
    const icons = await Promise.all(coa.symbols.map(iconOptionsFor));
    if (destroyed || seq !== showSeq) return;
    syncMarkers(coa, icons);
    const extent = extentOf(coa);
    if (fitPending && extent.length > 0) {
      fitPending = false;
      map.fitBounds(L.latLngBounds(extent), { padding: [48, 48], maxZoom: 12 });
    }
  }

  // ---- unit selection and "Pick on map" ----
  const markSelected = (id) => {
    units.eachLayer((marker) => {
      const selected = marker.getElement()?.dataset.symbolId === id;
      marker.getElement()?.classList.toggle('is-selected', selected);
      if (selected && !map.getBounds().contains(marker.getLatLng())) map.panTo(marker.getLatLng());
    });
  };
  const onMapClick = (event) => {
    if (!picker.isActive()) return;
    const { latlng } = snapper ? snapper.snap(event.latlng, { event: event.originalEvent, angle: false }) : event;
    snapper?.hide();
    picker.resolve({ lat: latlng.lat, lng: wrapLng(latlng.lng) });
  };
  const onKeydown = (event) => { if (event.key === 'Escape' && picker.isActive()) picker.cancel(); };
  // While picking, say so on the map (on a narrow screen the panel steps aside, so this is all you see).
  let pickHint = null;
  const showPickHint = (active) => {
    pickHint?.remove();
    pickHint = null;
    if (!active || destroyed) return;
    pickHint = L.control({ position: 'topright' });
    pickHint.onAdd = () => {
      const box = L.DomUtil.create('div', 'pick-hint');
      box.dataset.pickHint = '';
      box.setAttribute('role', 'status');
      box.append('Click the map to place the unit ');
      const cancel = L.DomUtil.create('button', 'link', box);
      cancel.type = 'button';
      cancel.textContent = 'Cancel';
      L.DomEvent.disableClickPropagation(box); // a click on the hint is not a pick
      L.DomEvent.on(cancel, 'click', () => picker.cancel());
      return box;
    };
    pickHint.addTo(map);
  };
  map.on('click', onMapClick);
  document.addEventListener('keydown', onKeydown);

  // ---- wiring ----
  const unsubscribes = [
    store.subscribe(apply),
    ...(orbatList ? [orbatList.subscribe(() => apply(store.get()))] : []),
    ...(layers ? [layers.subscribe(() => { if (store.get() && (layers.labelsFor(store.get()) !== labelsOn || layers.coaUnits() !== unitsOn || (layers.symbolScale?.() ?? 100) !== symbolScale)) apply(store.get()); })] : []),
    symbolSelection.subscribe(markSelected),
    picker.subscribe((active) => { map.getContainer().classList.toggle('is-picking', active); showPickHint(active); }),
  ];

  return {
    ready: store.ready.then(() => apply(store.get(), { switched: true })),
    destroy() {
      destroyed = true;
      unsubscribes.forEach((off) => off());
      ownStore?.destroy();
      message.remove();
      pickHint?.remove();
      map.off('click', onMapClick);
      document.removeEventListener('keydown', onKeydown);
      map.getContainer().classList.remove('is-picking', 'units-translucent');
      [units, relief, ...Object.values(baseLayers).map((b) => b.layer), mgrsGrid.layer].forEach((layer) => map.removeLayer(layer));
      layersRoot?.replaceChildren();
    },
  };
}
