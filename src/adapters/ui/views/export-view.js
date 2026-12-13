// Export view (driving adapter): the slide frame (shared, or a COA's own), its aspect ratio, the
// classification marking, and the frame drawn on the map with the outside shaded.
import { BASEMAPS, backgroundOf } from '../../export/basemaps.js';
import { el, describeError } from './dom.js';
import { coalesce } from './coalesce.js';
import { createMemoryPrefs } from '../prefs.js';
import { ASPECTS } from '../../../domain/frame.js';
import { textColorOn } from '../../export/colors.js';
import { SLIDE_GRIDS, SLIDE_SIZES, layoutSlide, formatDtg, slideFileName, mapAreaRatio, legendRowTexts } from '../../export/slide-layout.js';
import { LEGEND_MARKS, LEGEND_TEXT_MAX } from '../../../domain/settings.js';
import { withLayers, asShownOnMap } from '../layers-store.js';
import { paintSlide, canvasToPng, downloadBlob, svgToPng } from '../../export/paint-slide.js';
import { buildKmz } from '../../exchange/kmz.js';
import { buildTakPackage } from '../../exchange/cot.js';
import { DATA_FORMATS, writeCoaData, titleOf } from '../../files/coa-data.js';
import { coaAsShown } from '../../../domain/task-org.js';
import { wrapLng } from '../../../shared/values.js';
import { createActiveCoa } from '../active-coa.js';

/** The format each data file names in its header. */
const HEADER_FORMATS = Object.freeze({ json: ['coa-builder/import', 1], geojson: ['coa-builder/geojson', 2], csv: ['csv', 1], weapons: ['coa-builder/weapons-csv', 1], kml: ['kml', 1], kmz: ['kmz', 1], tak: ['cot-data-package', 1], nvg: ['nvg', 2] });
const ICON_SIZE = 48; // a KMZ unit icon, in pixels
const SLIDE_SYMBOL_SIZE = 40; // symbol size on a 1080-pixel-high slide (scaled for other heights)

const VIEW_MARGIN = 0.94; // "from current view": the largest frame that fits, with a small margin
const MARKING_PRESETS = Object.freeze([
  ['UNCLASSIFIED (green)', '#007a33'], ['CUI (purple)', '#502b85'], ['CONFIDENTIAL (blue)', '#0033a0'],
  ['SECRET (red)', '#c8102e'], ['TOP SECRET (orange)', '#ff8c00'],
]);

const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;

/** The frame's corners on the ground: top left, top right, bottom right, bottom left of the slide (turned by its rotation, D110). */
export function frameCorners(map, frame) {
  const centre = map.project([frame.center.lat, frame.center.lng], 0);
  const halfWidth = (frame.width / 360) * 256 / 2;
  const halfHeight = halfWidth / mapAreaRatio(frame.aspect); // the slide's map area: what you frame is what you get
  const turn = ((frame.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return [[-halfWidth, -halfHeight], [halfWidth, -halfHeight], [halfWidth, halfHeight], [-halfWidth, halfHeight]]
    .map(([sx, sy]) => map.unproject([centre.x + sx * cos - sy * sin, centre.y + sx * sin + sy * cos], 0));
}

/** The frame moved so its centre is at `latlng` (D111). */
export function frameMovedTo(frame, latlng) {
  return { ...frame, center: { lat: round(Math.max(-85, Math.min(85, latlng.lat)), 7), lng: round(wrapLng(latlng.lng), 7) } };
}

/** The frame made as large as needed for its edge to pass through `latlng`, its centre, shape and turn kept (D111). */
export function frameSizedTo(map, frame, latlng) {
  const centre = map.project([frame.center.lat, frame.center.lng], 0);
  const at = map.project(latlng, 0);
  const turn = ((frame.rotation ?? 0) * Math.PI) / 180;
  const dx = at.x - centre.x;
  const dy = at.y - centre.y;
  const sx = dx * Math.cos(turn) + dy * Math.sin(turn); // along the slide's width
  const sy = -dx * Math.sin(turn) + dy * Math.cos(turn);
  const halfWidth = Math.max(Math.abs(sx), Math.abs(sy) * mapAreaRatio(frame.aspect));
  return { ...frame, width: round(Math.max(0.0005, Math.min(360, (halfWidth * 2 * 360) / 256)), 9) };
}

/** The frame larger or smaller by `factor` about its centre (D111). */
export function frameScaled(frame, factor) {
  return { ...frame, width: round(Math.max(0.0005, Math.min(360, frame.width * factor)), 9) };
}

/** Geographic bounds of a frame, using the map's projection (Web Mercator) at zoom 0. */
export function frameBounds(L, map, frame) {
  return L.latLngBounds(frameCorners(map, frame));
}

/** The largest frame of `aspect` that fits inside the map's current view. */
function frameFromView(map, aspect) {
  const size = map.getSize();
  const widthPx = Math.min(size.x, size.y * mapAreaRatio(aspect)) * VIEW_MARGIN;
  const degreesPerPx = 360 / (256 * 2 ** map.getZoom());
  const c = map.getCenter();
  return { aspect, center: { lat: round(c.lat, 7), lng: round(wrapLng(c.lng), 7) }, width: round(widthPx * degreesPerPx, 9) };
}

/**
 * @param {{ client: object, root: HTMLElement, L: object, map: object, selection: object, prefs?: object,
 *           saveFile?: (blob: Blob, fileName: string) => Promise<void>, activeCoa?: object }} options
 *   activeCoa: the shared active-COA store (one is created when the view is mounted on its own).
 *   Exports still read each COA fresh (coa.get) at the moment of export.
 *   saveFile: where an exported file (PNG slide or data file) goes (default: a browser download).
 * @returns {{ ready: Promise<void>, destroy(): void }}
 */
const DATA_FORMAT_NAMES = Object.freeze({ json: 'JSON', geojson: 'GeoJSON', csv: 'CSV', weapons: 'Weapons', kml: 'KML', kmz: 'KMZ', tak: 'TAK', nvg: 'NVG' });
/** Every data file the view offers: the text formats, and KMZ (built here: it needs symbol icons). */
const EXPORT_FORMATS = Object.freeze({
  json: DATA_FORMATS.json, geojson: DATA_FORMATS.geojson, csv: DATA_FORMATS.csv, weapons: DATA_FORMATS.weapons, kml: DATA_FORMATS.kml,
  kmz: Object.freeze({ label: 'KMZ (KML with unit symbols)', extension: 'kmz', mimeType: 'application/vnd.google-earth.kmz' }),
  tak: Object.freeze({ label: 'TAK data package (Cursor-on-Target)', extension: 'zip', mimeType: 'application/zip' }),
  nvg: DATA_FORMATS.nvg,
});
/** What each data format is for (shown under the format choice). */
const DATA_FORMAT_HINTS = Object.freeze({
  json: 'Everything (units, lines, frames, descriptions). Import it again with Import COAs…',
  geojson: 'Units and lines as map features, for GIS tools. Re-importable.',
  csv: 'One row per unit, for spreadsheets. Units only.',
  weapons: 'One row per weapon per unit, keyed by unit id, to join to the units in a GIS.',
  kml: 'For Google Earth, TAK and C2 viewers: a folder per COA, coloured, every field kept.',
  kmz: 'KML with each unit\'s 2525 symbol as its icon, in one file.',
  tak: 'A data package for ATAK, WinTAK and iTAK: units as Cursor-on-Target markers, lines and areas as drawings. Sending it again updates them.',
  nvg: 'NATO Vector Graphics 2.0, for C2 systems that take NVG overlays.',
});

export function mountExportView({ client, root, L, map, selection, prefs = createMemoryPrefs(), saveFile = (blob, name) => downloadBlob(blob, name), activeCoa, layers = null, aoStore = null }) {
  let destroyed = false;
  const ownStore = activeCoa ? null : createActiveCoa({ client, selection });
  const store = activeCoa ?? ownStore;
  let settings = null;
  let coa = null;
  let showFrame = prefs.get('showExportFrame', true) !== false;
  let preferredAspect = prefs.get('exportAspect', '16:9') in ASPECTS ? prefs.get('exportAspect', '16:9') : '16:9';

  const frameInUse = () => coa?.frame ?? settings?.frame ?? null;

  // ---- controls ----
  const alert = el('div', { class: 'alert', attrs: { role: 'alert' } });
  const aspectRadios = Object.keys(ASPECTS).map((aspect) => el('input', {
    attrs: { type: 'radio', name: 'aspect', value: aspect }, on: { change: () => onAspect(aspect) },
  }));
  const status = el('p', { class: 'hint', dataset: { frameStatus: '' } });
  const setShared = el('button', { attrs: { type: 'button' }, text: 'Set shared frame from current view', on: { click: onSetShared } });
  const setOwn = el('button', { attrs: { type: 'button' }, text: 'Give this COA its own frame', on: { click: onSetOwn } });
  const useShared = el('button', { attrs: { type: 'button' }, text: 'Use shared frame', on: { click: onUseShared } });
  const zoomTo = el('button', { attrs: { type: 'button' }, text: 'Zoom to frame', on: { click: onZoomTo } });
  // The slide centred on the area of operations: the map is fitted to it, then that view is the shared frame.
  const frameAo = el('button', { attrs: { type: 'button', hidden: true }, dataset: { frameAo: '' }, text: 'Frame the area of operations', on: { click: onFrameAo } });
  const offAo = aoStore?.subscribe((ao) => { frameAo.hidden = !ao; }) ?? null;
  frameAo.hidden = !aoStore?.get();
  let asOnMap = prefs.get('slidesAsOnMap', true) !== false; // D93
  const asOnMapToggle = el('input', { attrs: { type: 'checkbox', name: 'slides-as-on-map' }, on: { change: (e) => { asOnMap = e.target.checked; prefs.set('slidesAsOnMap', asOnMap); } } });
  asOnMapToggle.checked = asOnMap;
  let withLegend = prefs.get('slidesLegend', true) !== false; // D108
  const legendToggle = el('input', { attrs: { type: 'checkbox', name: 'slides-legend' }, on: { change: (e) => { withLegend = e.target.checked; prefs.set('slidesLegend', withLegend); } } });
  legendToggle.checked = withLegend;
  // D109: the slide's background: the plain grid, a map service, or whichever the map is showing.
  const BACKGROUNDS = [['plain', 'Plain grid'], ['map', 'As on the map'], ...Object.entries(BASEMAPS).map(([key, b]) => [key, b.label])];
  let background = BACKGROUNDS.some(([key]) => key === prefs.get('slidesBackground', 'plain')) ? prefs.get('slidesBackground', 'plain') : 'plain';
  const backgroundPick = el('select', { attrs: { name: 'slides-background' }, on: { change: (e) => { background = e.target.value; prefs.set('slidesBackground', background); } } },
    ...BACKGROUNDS.map(([key, label]) => el('option', { attrs: { value: key }, text: label })));
  backgroundPick.value = background;
  // D116: the grid drawn on a map slide.
  let slideGrid = Object.hasOwn(SLIDE_GRIDS, prefs.get('slidesGrid', 'latlng')) ? prefs.get('slidesGrid', 'latlng') : 'latlng';
  const gridPick = el('select', { attrs: { name: 'slides-grid' }, on: { change: (e) => { slideGrid = e.target.value; prefs.set('slidesGrid', slideGrid); } } },
    ...Object.entries(SLIDE_GRIDS).map(([key, label]) => el('option', { attrs: { value: key }, text: label })));
  gridPick.value = slideGrid;
  // D117: the map's shaded relief and base map opacity go on the slide with any map background.
  const basemapInUse = () => (background === 'plain' ? null : backgroundOf(background === 'map' ? prefs.get('baseLayer', 'grid') : background, { relief: prefs.get('reliefUnder', false) === true, opacity: prefs.get('baseOpacity', 100) }));
  const exportPng = el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Export PNG', on: { click: onExportPng } });
  const exportAll = el('button', { attrs: { type: 'button' }, text: 'Export all COAs', on: { click: onExportAll } });
  let dataFormat = Object.hasOwn(EXPORT_FORMATS, prefs.get('dataFormat', 'json')) ? prefs.get('dataFormat', 'json') : 'json';
  const dataHint = el('p', { class: 'hint' });
  const showDataHint = () => { dataHint.textContent = DATA_FORMAT_HINTS[dataFormat]; };
  const dataRadios = Object.entries(EXPORT_FORMATS).map(([value, f]) => el('input', {
    attrs: { type: 'radio', name: 'data-format', value, 'aria-label': f.label },
    on: { change: () => { dataFormat = value; prefs.set('dataFormat', value); showDataHint(); } },
  }));
  dataRadios.forEach((r) => { r.checked = r.value === dataFormat; });
  showDataHint();
  const downloadOne = el('button', { attrs: { type: 'button' }, text: 'Download this COA', on: { click: onDownloadOne } });
  const downloadAll = el('button', { attrs: { type: 'button' }, text: 'Download all COAs', on: { click: onDownloadAll } });
  const useOwnFrames = el('input', { attrs: { type: 'checkbox', name: 'use-own-frames' } });
  const exportStatus = el('p', { class: 'status', attrs: { role: 'status' } });
  // D110: the bearing at the top of the slide; a placed threat model gives its own.
  const rotationInput = el('input', { attrs: { type: 'number', name: 'frame-rotation', min: '0', max: '359', step: '1', inputmode: 'numeric' }, on: { change: () => onRotation(Number(rotationInput.value)) } });
  const followModel = el('button', { attrs: { type: 'button' }, dataset: { frameFollow: '' }, text: 'Turn to the threat model', on: { click: onFollowModel } });
  const northUp = el('button', { attrs: { type: 'button' }, dataset: { frameNorthUp: '' }, text: 'North up', on: { click: () => onRotation(0) } });
  let northArrow = prefs.get('slidesNorthArrow', true) !== false;
  const northToggle = el('input', { attrs: { type: 'checkbox', name: 'slides-north-arrow' }, on: { change: (e) => { northArrow = e.target.checked; prefs.set('slidesNorthArrow', northArrow); } } });
  northToggle.checked = northArrow;
  const larger = el('button', { attrs: { type: 'button' }, dataset: { frameLarger: '' }, text: 'Larger', on: { click: () => onScale(1.1) } });
  const smaller = el('button', { attrs: { type: 'button' }, dataset: { frameSmaller: '' }, text: 'Smaller', on: { click: () => onScale(1 / 1.1) } });
  // D113: the legend's rows, to take out or add to. Kept with the project (settings.legend).
  const legendRows = el('ul', { class: 'legend-rows', dataset: { legendRows: '' } });
  const legendAdded = el('ul', { class: 'legend-rows', dataset: { legendAdded: '' } });
  const legendText = el('input', { attrs: { type: 'text', name: 'legend-add-text', maxlength: String(LEGEND_TEXT_MAX), placeholder: 'e.g. Obstacle belt', 'aria-label': 'Text of the new legend row' } });
  const MARK_NAMES = { line: 'Line', dashed: 'Dashed line', area: 'Area', point: 'Point' };
  const legendMark = el('select', { attrs: { name: 'legend-add-mark', 'aria-label': 'Mark of the new legend row' } }, ...LEGEND_MARKS.map((m) => el('option', { attrs: { value: m }, text: MARK_NAMES[m] })));
  const legendColor = el('input', { attrs: { type: 'color', name: 'legend-add-color', value: '#d0021b', 'aria-label': 'Colour of the new legend row' } });
  const legendAdd = el('button', { attrs: { type: 'button' }, dataset: { legendAdd: '' }, text: 'Add to legend', on: { click: onLegendAdd } });
  const legendReset = el('button', { attrs: { type: 'button' }, dataset: { legendReset: '' }, text: 'Show every row again', on: { click: () => saveLegend({ hidden: [], added: settings?.legend?.added ?? [] }) } });
  const legendHint = el('p', { class: 'hint', dataset: { legendHint: '' } });
  const showToggle = el('input', { attrs: { type: 'checkbox', name: 'show-frame' }, on: { change: (e) => { showFrame = e.target.checked; prefs.set('showExportFrame', showFrame); drawOverlay(); } } });

  const markingText = el('input', { attrs: { name: 'marking-text', autocomplete: 'off', 'aria-describedby': 'marking-text-error' }, on: { input: renderMarkingPreview } });
  const markingColor = el('input', { attrs: { type: 'color', name: 'marking-color', 'aria-label': 'Banner colour' }, on: { input: renderMarkingPreview } });
  const markingError = el('p', { class: 'field-error', dataset: { errorFor: 'marking-text' }, attrs: { id: 'marking-text-error' } });
  const markingPreview = el('div', { class: 'marking-preview', dataset: { markingPreview: '' } });

  const segment = (radio, text) => el('label', {}, radio, el('span', { text }));
  root.replaceChildren(el('div', { class: 'export-panel' },
    alert,
    el('fieldset', { class: 'group' }, el('legend', { text: 'Slide frame' }),
      el('div', { class: 'segmented', attrs: { 'aria-label': 'Slide shape' } }, ...aspectRadios.map((r) => segment(r, r.value))),
      status,
      el('div', { class: 'actions' }, setShared, setOwn, useShared, zoomTo, frameAo),
      el('div', { class: 'actions' }, larger, smaller),
      el('p', { class: 'hint', dataset: { frameHint: '' }, text: 'On the map: drag the square in the middle to move the frame, the round handle at its corner to make it larger or smaller.' }),
      el('label', { class: 'field' }, el('span', { text: 'Top of the slide is (degrees true; 0 is north)' }), rotationInput),
      el('div', { class: 'actions' }, followModel, northUp),
      el('label', { class: 'check' }, showToggle, el('span', { text: 'Show frame on map' }))),
    el('fieldset', { class: 'group' }, el('legend', { text: 'Classification marking' }),
      el('label', { class: 'field' }, el('span', { text: 'Banner text' }), markingText),
      markingError,
      el('div', { class: 'marking-colors' }, markingColor,
        ...MARKING_PRESETS.map(([label, color]) => el('button', {
          class: 'swatch', attrs: { type: 'button', title: label, style: `--swatch: ${color}` }, text: label,
          on: { click: () => { markingColor.value = color; renderMarkingPreview(); } },
        }))),
      markingPreview,
      el('div', { class: 'actions' }, el('button', { attrs: { type: 'button' }, text: 'Save marking', on: { click: onSaveMarking } }))),
    el('fieldset', { class: 'group' }, el('legend', { text: 'Slides (PNG)' }),
      el('div', { class: 'actions' }, exportPng, exportAll),
      el('label', { class: 'check' }, useOwnFrames, el('span', { text: 'Use each COA\'s own frame where set' })),
      el('label', { class: 'check' }, asOnMapToggle, el('span', { text: 'As the map shows it: layers, labels, range rings and zone grid as chosen in Layers' })),
      el('label', { class: 'check' }, legendToggle, el('span', { text: 'Include the legend' })),
      el('label', { class: 'check' }, northToggle, el('span', { text: 'Include a north arrow' })),
      el('label', { class: 'field' }, el('span', { text: 'Grid' }), gridPick),
      el('label', { class: 'field' }, el('span', { text: 'Map background' }), backgroundPick),
      el('p', { class: 'hint', text: 'OSM, USGS topo and Imagery need the internet; the USGS ones cover the United States. Shaded relief and base map opacity are as set under Base map in Layers.' })),
    el('fieldset', { class: 'group', dataset: { legendEditor: '' } }, el('legend', { text: 'Legend' }),
      legendHint,
      legendRows,
      el('div', { class: 'actions' }, legendReset),
      el('p', { class: 'hint', text: 'Rows of your own, shown on every slide:' }),
      legendAdded,
      el('div', { class: 'legend-add' }, legendText, legendMark, legendColor, legendAdd)),
    el('fieldset', { class: 'group' }, el('legend', { text: 'Data file' }),
      el('div', { class: 'segmented segmented-grid', attrs: { 'aria-label': 'Data format' } }, ...dataRadios.map((r) => segment(r, DATA_FORMAT_NAMES[r.value]))),
      dataHint,
      el('div', { class: 'actions' }, downloadOne, downloadAll)),
    exportStatus));

  function renderMarkingPreview() {
    markingPreview.textContent = markingText.value.trim() || ' ';
    markingPreview.style.backgroundColor = markingColor.value;
    markingPreview.style.color = textColorOn(markingColor.value);
  }

  function render() {
    if (destroyed) return;
    const frame = frameInUse();
    const aspect = frame?.aspect ?? preferredAspect;
    aspectRadios.forEach((r) => { r.checked = r.value === aspect; });
    const turned = frame?.rotation ? ` Turned: ${frame.rotation}° is up.` : '';
    status.textContent = coa?.frame ? `This COA has its own frame.${turned}`
      : settings?.frame ? `Using the shared frame.${turned}`
        : 'No frame yet: pan and zoom the map to the area for your slides, then set the shared frame.';
    setOwn.disabled = coa === null;
    useShared.hidden = !coa?.frame;
    zoomTo.hidden = frame === null;
    larger.disabled = smaller.disabled = frame === null;
    showToggle.checked = showFrame;
    renderLegend();
    const modelBearing = coa?.source?.bearing;
    rotationInput.value = frame ? String(frame.rotation ?? 0) : '';
    rotationInput.disabled = frame === null;
    northUp.hidden = !frame?.rotation;
    followModel.hidden = !Number.isFinite(modelBearing);
    followModel.disabled = frame === null;
    if (Number.isFinite(modelBearing)) followModel.title = `This COA was placed from a threat model along ${Math.round(modelBearing)}°: that direction goes to the top, as on the threat model canvas. The COA gets its own frame.`;
    drawOverlay();
  }

  // ---- the frame on the map ----
  let overlay = null;
  const WORLD = [[-85, -540], [85, -540], [85, 540], [-85, 540]];
  const handleIcon = (kind, title) => L.divIcon({ className: `frame-handle frame-handle-${kind}`, html: `<span title="${title}"></span>`, iconSize: [22, 22], iconAnchor: [11, 11] });
  function drawOverlay() {
    overlay?.remove();
    overlay = null;
    const frame = frameInUse();
    if (!frame || !showFrame || destroyed) return;
    const ring = frameCorners(map, frame);
    const shade = L.polygon([WORLD, ring], { className: 'export-frame-shade', stroke: false, fillColor: '#000', fillOpacity: 0.28, interactive: false });
    // noClip: keep the outline exact when part of it is off-screen (Leaflet clips paths by default).
    const outline = L.polygon(ring, { className: 'export-frame', weight: 2, dashArray: '6 4', fill: false, interactive: false, noClip: true });
    // A turned frame shows which edge is the top of the slide.
    const top = frame.rotation ? L.polyline([ring[0], ring[1]], { className: 'export-frame export-frame-top', weight: 5, interactive: false, noClip: true }) : null;
    // D111: drag the middle to move the frame, the corner to make it larger or smaller.
    const mover = L.marker([frame.center.lat, frame.center.lng], { icon: handleIcon('move', 'Drag to move the frame'), draggable: true, keyboard: false, zIndexOffset: 2000 });
    const sizer = L.marker(ring[2], { icon: handleIcon('size', 'Drag to make the frame larger or smaller'), draggable: true, keyboard: false, zIndexOffset: 2000 });
    const show = (f) => {
      const r = frameCorners(map, f);
      shade.setLatLngs([WORLD, r]);
      outline.setLatLngs(r);
      top?.setLatLngs([r[0], r[1]]);
      return r;
    };
    let dragged = frame;
    mover.on('drag', () => { dragged = frameMovedTo(frame, mover.getLatLng()); sizer.setLatLng(show(dragged)[2]); });
    sizer.on('drag', () => { dragged = frameSizedTo(map, frame, sizer.getLatLng()); show(dragged); });
    const drop = () => saveFrame(dragged);
    mover.on('dragend', drop);
    sizer.on('dragend', drop);
    overlay = L.layerGroup([shade, outline, ...(top ? [top] : []), mover, sizer]).addTo(map);
  }

  // ---- loading ----
  async function loadSettings() {
    const result = await client.ask('settings.get', {});
    if (destroyed) return;
    if (!result.ok) { alert.textContent = describeError(result.error); return; }
    settings = result.value;
    markingText.value = settings.marking.text;
    markingColor.value = settings.marking.color;
    renderMarkingPreview();
    render();
  }

  const applyCoa = (next) => { if (!destroyed) { coa = next; render(); } };

  // ---- actions ----
  const report = (result) => { alert.textContent = result.ok ? '' : describeError(result.error); return result.ok; };

  async function onAspect(aspect) {
    preferredAspect = aspect;
    prefs.set('exportAspect', aspect);
    const frame = frameInUse();
    if (!frame || frame.aspect === aspect) { render(); return; }
    if (coa?.frame) report(await client.send('coa.update', { coaId: coa.id, frame: { ...coa.frame, aspect } }));
    else report(await client.send('settings.update', { expectedRevision: settings.revision, frame: { ...settings.frame, aspect } }));
  }

  /** A frame set again from the view stays turned as the frame in use is. */
  const keepTurn = (frame) => (frameInUse()?.rotation ? { ...frame, rotation: frameInUse().rotation } : frame);

  // ---- the legend's rows (D113) ----
  async function saveLegend(next) {
    if (!settings) return;
    report(await client.send('settings.update', { expectedRevision: settings.revision, legend: next.hidden.length || next.added.length ? next : null }));
  }
  function renderLegend() {
    const custom = settings?.legend ?? { hidden: [], added: [] };
    const out = new Set(custom.hidden);
    const texts = coa ? legendRowTexts(withLayers(coa, layers?.get() ?? [])) : [];
    legendHint.textContent = !coa ? 'Select a COA to see its legend rows.' : texts.length ? 'Untick a row to leave it out of the legend. A name left out is left out on every COA.' : 'This COA has no units or terrain to list.';
    legendRows.replaceChildren(...texts.map((text) => {
      const box = el('input', { attrs: { type: 'checkbox', name: 'legend-row', value: text }, on: { change: () => saveLegend({ hidden: box.checked ? custom.hidden.filter((t) => t !== text) : [...custom.hidden, text], added: custom.added }) } });
      box.checked = !out.has(text);
      return el('li', {}, el('label', { class: 'check' }, box, el('span', { text })));
    }));
    legendReset.hidden = custom.hidden.length === 0;
    legendAdded.replaceChildren(...custom.added.map((row, i) => el('li', { class: 'legend-added-row' },
      el('span', { class: `legend-mark legend-mark-${row.mark}`, attrs: { style: `--swatch: ${row.color}` } }),
      el('span', { text: `${row.text} (${MARK_NAMES[row.mark].toLowerCase()})` }),
      el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Remove ${row.text} from the legend` }, text: 'Remove', on: { click: () => saveLegend({ hidden: custom.hidden, added: custom.added.filter((_, n) => n !== i) }) } }))));
  }
  async function onLegendAdd() {
    const text = legendText.value.trim();
    if (!text) { legendText.focus(); return; }
    const custom = settings?.legend ?? { hidden: [], added: [] };
    await saveLegend({ hidden: custom.hidden, added: [...custom.added, { text, color: legendColor.value, mark: legendMark.value }] });
    legendText.value = '';
  }

  /** Save a change to the frame in use: the COA's own where it has one, else the shared frame. The overlay is redrawn either way. */
  async function saveFrame(next) {
    if (coa?.frame) report(await client.send('coa.update', { coaId: coa.id, frame: next }));
    else report(await client.send('settings.update', { expectedRevision: settings.revision, frame: next }));
    render();
  }
  const onScale = (factor) => { const frame = frameInUse(); if (frame) saveFrame(frameScaled(frame, factor)); };

  /** Turn the frame in use (the COA's own, or the shared one) so `degrees` true is at the top. */
  async function onRotation(degrees) {
    const frame = frameInUse();
    if (!frame) return;
    if (!Number.isFinite(degrees)) { render(); return; }
    const rotation = ((Math.round(degrees) % 360) + 360) % 360;
    const { rotation: _was, ...rest } = frame;
    const next = rotation ? { ...rest, rotation } : rest;
    await saveFrame(next);
  }

  /** The placed threat model's direction to the top, as its canvas shows it. Only this COA turns: it gets its own frame. */
  async function onFollowModel() {
    const frame = frameInUse();
    if (!coa || !frame || !Number.isFinite(coa.source?.bearing)) return;
    const rotation = ((Math.round(coa.source.bearing) % 360) + 360) % 360;
    const { rotation: _was, ...rest } = frame;
    report(await client.send('coa.update', { coaId: coa.id, frame: rotation ? { ...rest, rotation } : rest }));
  }

  async function onSetShared() {
    report(await client.send('settings.update', { expectedRevision: settings.revision, frame: keepTurn(frameFromView(map, preferredAspect)) }));
  }

  async function onFrameAo() {
    const ao = aoStore?.get();
    if (!ao?.points?.length) return;
    map.fitBounds(L.latLngBounds(ao.points.map((p) => [p.lat, p.lng])), { padding: [24, 24], animate: false });
    await onSetShared();
  }

  async function onSetOwn() {
    if (coa) report(await client.send('coa.update', { coaId: coa.id, frame: keepTurn(frameFromView(map, preferredAspect)) }));
  }

  /** Render one COA as a PNG slide with `frame`. @returns {Promise<{ ok: true, png: Blob, fileName: string } | { ok: false, message: string }>} */
  async function renderSlide(coaOnly, frame, dtg) {
    const built = await buildSlide(coaOnly, frame, dtg);
    if (!built.ok) return built;
    const { slide, name } = built;
    const canvas = await paintSlide(slide, root.ownerDocument);
    const missing = Number(canvas.dataset.missingTiles ?? 0);
    const note = missing === 0 ? '' : missing === Number(canvas.dataset.tiles) ? ' The map background did not load (no internet, or outside its coverage): the slide has a plain background.' : ` ${missing} of ${canvas.dataset.tiles} pieces of the map background did not load: those parts are plain.`;
    return { ok: true, png: await canvasToPng(canvas), fileName: slideFileName(name, dtg), note };
  }
  /** The slide itself, as a display list (D142: the Export tab's preview, PowerPoint and pages are made from it). */
  async function buildSlide(coaOnly, frame, dtg) {
    // The project's layers under the COA (Epic 8); its units as task-organised (D60).
    const [orbats, systems] = await Promise.all([client.ask('orbat.list', { resolved: true }), client.ask('system.list')]);
    const organised = orbats.ok ? coaAsShown(coaOnly, orbats.value, { systems: systems.ok ? systems.value : [] }) : coaOnly;
    const whole = withLayers(organised, layers?.get() ?? []);
    // As the map shows it (D93): hidden layers, names, range rings and the zone grid follow the Layers section.
    const shown = asOnMap && layers ? asShownOnMap(organised, layers) : { coa: whole, view: {} };
    const target = shown.coa;
    const k = SLIDE_SIZES[frame.aspect][1] / 1080;
    const size = Math.max(10, Math.min(200, Math.round(SLIDE_SYMBOL_SIZE * k * ((layers?.symbolScale?.() ?? 100) / 100)))); // D107: as large as chosen in Map layers
    const bare = shown.view.unitLabels === false; // names off on the map: the symbol alone
    const previews = await Promise.all(target.symbols.map((s) => client.ask('symbol.preview', bare ? { sidc: s.sidc, size } : { sidc: s.sidc, label: s.label, modifiers: s.modifiers, size })));
    // The legend shows the bare symbol: label and modifier text would only shrink it there.
    const plain = !withLegend ? [] : await Promise.all(target.symbols.map((s) => client.ask('symbol.preview', { sidc: s.sidc, size })));
    const failed = [...previews, ...plain].find((r) => !r.ok);
    if (failed) return { ok: false, message: describeError(failed.error) };
    const slide = layoutSlide({
      coa: target, frame, marking: settings.marking, dtg,
      symbols: previews.map((r) => r.value), legendSymbols: plain.map((r) => r.value), view: shown.view, versionOf: whole, legend: withLegend, legendOptions: settings?.legend ?? null, basemap: basemapInUse(), northArrow, grid: slideGrid,
    });
    return { ok: true, slide, name: target.name };
  }
  /** A frame round what there is to show, when none was set: the COA's own units and graphics, else the AO. */
  function frameAround(points, aspect) {
    if (!points.length) return null;
    const lats = points.map((q) => q.lat); const lngs = points.map((q) => q.lng);
    const center = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
    const tall = ((Math.max(...lats) - Math.min(...lats)) / Math.max(0.2, Math.cos((center.lat * Math.PI) / 180))) * mapAreaRatio(aspect);
    return { aspect, center, width: Math.min(360, Math.max(0.02, Math.max(Math.max(...lngs) - Math.min(...lngs), tall) * 1.25)) };
  }
  /** The slide of a COA or a layer, in the shape asked for (D142). → { ok, slide, name, dtg } | { ok: false, message } */
  async function slideFor({ coaId, aspect = null, now = () => new Date().toISOString() }) {
    if (!settings) await loadSettings();
    const latest = await client.ask('coa.get', { coaId });
    if (!latest.ok) return { ok: false, message: describeError(latest.error) };
    const set = latest.value.frame ?? settings?.frame ?? null;
    const shape = aspect ?? set?.aspect ?? '16:9';
    const own = [...latest.value.symbols.map((x) => x.position), ...latest.value.graphics.flatMap((g) => g.points ?? (g.center ? [g.center] : []))];
    const frame = set ? { ...set, aspect: shape } : frameAround(own.length ? own : aoStore?.get()?.points ?? [], shape);
    if (!frame) return { ok: false, message: 'Nothing to frame yet: give the AO its corners, or a unit its grid, then Check and apply.' };
    const dtg = formatDtg(now());
    const built = await buildSlide(latest.value, frame, dtg);
    return built.ok ? { ...built, dtg } : built;
  }

  /** Run an export with the buttons disabled and errors reported in the status line. */
  async function exporting(work) {
    const buttons = [exportPng, exportAll, downloadOne, downloadAll];
    buttons.forEach((b) => { b.disabled = true; });
    exportStatus.textContent = 'Exporting…';
    try {
      exportStatus.textContent = await work();
    } catch (error) {
      exportStatus.textContent = `Export failed: ${error?.message ?? error}`;
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  }

  async function onExportPng() {
    const frame = frameInUse();
    if (coa === null) { exportStatus.textContent = 'Select a COA first.'; return; }
    if (!frame) { exportStatus.textContent = 'Set a frame first (Set shared frame from current view).'; return; }
    await exporting(async () => {
      // Read the COA fresh: units may have changed since this section last loaded it.
      const latest = await client.ask('coa.get', { coaId: coa.id });
      if (!latest.ok) return describeError(latest.error);
      const slide = await renderSlide(latest.value, latest.value.frame ?? settings.frame, formatDtg(new Date().toISOString()));
      if (!slide.ok) return slide.message;
      await saveFile(slide.png, slide.fileName);
      return `Exported ${slide.fileName}.${slide.note}`;
    });
  }

  /** One slide per COA, in name order, same frame and same DTG, for a comparison brief. */
  async function onExportAll() {
    if (!settings?.frame) { exportStatus.textContent = 'Set the shared frame first (Set shared frame from current view).'; return; }
    await exporting(async () => {
      const listed = await client.ask('coa.list', {});
      if (!listed.ok) return describeError(listed.error);
      const ids = listed.value.filter((x) => !x.layer).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((x) => x.id); // a slide per COA; layers go under each
      const dtg = formatDtg(new Date().toISOString());
      let count = 0;
      let note = '';
      for (const id of ids) {
        const loaded = await client.ask('coa.get', { coaId: id });
        if (!loaded.ok) return describeError(loaded.error);
        const frame = useOwnFrames.checked && loaded.value.frame ? loaded.value.frame : settings.frame;
        const slide = await renderSlide(loaded.value, frame, dtg);
        if (!slide.ok) return `${loaded.value.name}: ${slide.message}`;
        await saveFile(slide.png, slide.fileName);
        note ||= slide.note;
        count += 1;
      }
      return `Exported ${count} slide${count === 1 ? '' : 's'}.${note}`;
    });
  }

  // ---- data files ----
  /** A unit's plain 2525 symbol as PNG bytes, for a KMZ icon. */
  async function renderIcon(sidc) {
    const preview = await client.ask('symbol.preview', { sidc, size: ICON_SIZE });
    return preview.ok ? svgToPng(preview.value.svg, preview.value.width, preview.value.height, root.ownerDocument) : null;
  }
  /** Read COAs fresh, write them in the chosen format and save the file. */
  async function saveData(ids, baseName) {
    const coas = [];
    for (const id of ids) {
      const loaded = await client.ask('coa.get', { coaId: id });
      if (!loaded.ok) return describeError(loaded.error);
      coas.push(loaded.value);
    }
    let titled = coas;
    // Other systems get each unit as task-organised ((-), (+), HQ: D60) with its equipment and the units
    // under it that are not on the map (D55); the app's own files (JSON, CSV) keep each unit as stored.
    if (!['json', 'csv', 'weapons'].includes(dataFormat)) {
      const [orbats, systems] = await Promise.all([client.ask('orbat.list', { resolved: true }), client.ask('system.list')]);
      if (orbats.ok) coas.splice(0, coas.length, ...coas.map((c) => coaAsShown(c, orbats.value, { totals: true, systems: systems.ok ? systems.value : [] })));
      // The project's layers that go on slides (the MCOO, an event template) go to other systems too, each
      // once, as a group of its own beside the COAs (so its items keep one identity whichever COAs are sent).
      titled = [...coas]; // the file is named for the COAs, not for the layers that go with them
      const have = new Set(coas.map((c) => c.id));
      coas.push(...(layers?.get() ?? []).filter((l) => l.layer?.slides !== false && !have.has(l.id) && (l.graphics.length || l.symbols.length)));
    }
    const format = EXPORT_FORMATS[dataFormat];
    const fileName = slideFileName(baseName, formatDtg(new Date().toISOString()), format.extension);
    const [headerFormat, formatVersion] = HEADER_FORMATS[dataFormat];
    const header = await client.ask('export.header', { format: headerFormat, formatVersion, coaIds: coas.map((c) => c.id) }); // with each COA's version (E6-3)
    if (!header.ok) return describeError(header.error);
    const body = dataFormat === 'kmz' ? await buildKmz({ coas, header: header.value, title: titleOf(titled), renderIcon })
      : dataFormat === 'tak' ? buildTakPackage({ coas, header: header.value, title: titleOf(titled) })
        : writeCoaData(dataFormat, coas, { header: header.value });
    await saveFile(new Blob([body], { type: format.mimeType }), fileName);
    return `Saved ${fileName}`;
  }

  async function onDownloadOne() {
    if (coa === null) { exportStatus.textContent = 'Select a COA first.'; return; }
    await exporting(() => saveData([coa.id], coa.name));
  }

  async function onDownloadAll() {
    await exporting(async () => {
      const listed = await client.ask('coa.list', {});
      if (!listed.ok) return describeError(listed.error);
      if (listed.value.length === 0) return 'There are no COAs to download.';
      const ids = [...listed.value].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((x) => x.id);
      return saveData(ids, 'coas');
    });
  }

  function onZoomTo() {
    const frame = frameInUse();
    if (frame) map.fitBounds(frameBounds(L, map, frame), { padding: [16, 16], animate: false });
  }

  async function onUseShared() {
    if (coa) report(await client.send('coa.update', { coaId: coa.id, frame: null }));
  }

  async function onSaveMarking() {
    markingError.textContent = '';
    markingText.removeAttribute('aria-invalid');
    const result = await client.send('settings.update', { expectedRevision: settings.revision, marking: { text: markingText.value, color: markingColor.value } });
    if (result.ok) { alert.textContent = ''; return; }
    const problem = result.error.details?.problems?.find((p) => p.field === 'marking.text');
    if (problem) {
      markingError.textContent = problem.reason.replace(/^./, (c) => c.toUpperCase());
      markingText.setAttribute('aria-invalid', 'true');
    } else {
      alert.textContent = describeError(result.error);
    }
  }

  // ---- wiring ----
  const reloadSettings = coalesce(() => { if (!destroyed) loadSettings(); });
  const unsubscribes = [
    client.subscribe('settings.*', reloadSettings),
    store.subscribe(applyCoa),
  ];

  return {
    ready: Promise.all([loadSettings(), store.ready]).then(() => applyCoa(store.get())),
    slideFor,
    /** Reload the shared frame and marking (e.g. after a change in another window). */
    refreshSettings: () => loadSettings(),
    destroy() {
      offAo?.();
      destroyed = true;
      unsubscribes.forEach((off) => off());
      ownStore?.destroy();
      overlay?.remove();
      overlay = null;
    },
  };
}
