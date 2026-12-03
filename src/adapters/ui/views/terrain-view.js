// Terrain (D71): an elevation file (a USGS 1 arc-second DEM GeoTIFF) read for an area, its slope
// classed for mechanized and armored forces (ATP 2-01.3 table B-2), shown over the map, and written
// into a layer as areas: the first draft of the modified combined obstacle overlay, to correct by
// hand (slope is all elevation says: add water, vegetation and built-up areas yourself). The
// elevation is held while the app is open; the layer is what is kept.
import { el, describeError } from './dom.js';
import { readGeoTiff, GeoTiffError } from '../../files/geotiff.js';
import { mcooAreas, hillshade, SLOPE_CLASSES, TERRAIN_COLORS, DRAFT_CLASSES, draftedClass, terrainLegend } from '../../../domain/terrain.js';
import { readTopoZip, ShapefileError, sheetFile, sheetUrl } from '../../files/shapefile.js';
import { draftFeatures } from '../../../domain/map-features.js';

export const MCOO_LAYER = 'MCOO';
/** Drafted areas carry no label: their colour says what they are, with the legend (domain/terrain.js). */
export const MCOO_COLORS = TERRAIN_COLORS;
const CLASS_WORDS = Object.freeze({ 1: 'Restricted', 2: 'Severely restricted' });
export const isDrafted = (g) => draftedClass(g) !== null;
const SLOPE_IDS = Object.freeze(['restricted', 'severe']);
const FEATURE_CLASSES = DRAFT_CLASSES.filter((c) => !SLOPE_IDS.includes(c.id));

/** @param {{ client: object, root: HTMLElement, L: object, map: object, aoStore: object, summary?: HTMLElement|null, newId?: () => string }} options */
export function mountTerrainView({ client, root, L, map, aoStore, layers = null, prefs = null, summary = null, newId = () => `gfx-${crypto.randomUUID()}` }) {
  let destroyed = false;
  let file = null; // { name, bytes }
  let grid = null;
  let draft = null; // mcooAreas(grid, options)
  let overlay = null;
  let relief = null; // the relief shading, under everything drawn (kept only while the elevation is loaded)
  // Terrain pictures go under the lines, areas and units: their own pane between the base map and the overlays.
  if (!map.getPane('terrain')) { map.createPane('terrain'); map.getPane('terrain').style.zIndex = 250; map.getPane('terrain').style.pointerEvents = 'none'; }
  let drafted = []; // the legend entries of what the MCOO layer holds
  const sheets = new Map(); // map sheets read, by name (D72)

  const alert = el('p', { class: 'alert', attrs: { role: 'alert' } });
  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { terrainStatus: '' } });
  const stats = el('p', { class: 'hint', dataset: { terrainStats: '' } });
  const holds = el('p', { class: 'hint', dataset: { terrainHolds: '' } });
  const input = el('input', { attrs: { type: 'file', hidden: true, accept: '.tif,.tiff,image/tiff', 'aria-label': 'Elevation file (GeoTIFF)', tabindex: '-1' }, on: { change: onFile } });
  const num = (name, value, label, step = 'any') => el('input', { attrs: { name: `terrain-${name}`, type: 'number', step, value: String(value), 'aria-label': label, inputmode: 'decimal' } });
  const box = { north: num('north', '', 'North (latitude)'), west: num('west', '', 'West (longitude)'), south: num('south', '', 'South (latitude)'), east: num('east', '', 'East (longitude)') };
  const opts = { restricted: num('restricted', SLOPE_CLASSES.restricted, 'Restricted from (slope %)', 1), severe: num('severe', SLOPE_CLASSES.severe, 'Severely restricted from (slope %)', 1), block: num('block', 150, 'Block size (m)', 10), minKm2: num('min', 0.5, 'Smallest area (km²)', 0.1) };
  const show = el('input', { attrs: { type: 'checkbox', name: 'terrain-show', checked: true } });
  const shade = el('input', { attrs: { type: 'checkbox', name: 'terrain-relief', checked: true } });
  const legendOn = el('input', { attrs: { type: 'checkbox', name: 'terrain-legend', ...(prefs?.get('terrainLegend', true) === false ? {} : { checked: true }) } });
  // Only the ground inside the area of operations' outline (not the rectangle round it): on when the AO is used for the area.
  const within = el('input', { attrs: { type: 'checkbox', name: 'terrain-within' } });
  const withinLabel = el('label', { class: 'check' }, within, el('span', { text: 'Only inside the area of operations' }));
  const outline = () => (within.checked && aoStore.get()?.points?.length >= 3 ? aoStore.get().points : null);
  const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
  const fromAo = el('button', { class: 'link', attrs: { type: 'button' }, text: 'Use the area of operations', on: { click: () => { useAo(); analyse(); } } });
  const draftButton = el('button', { class: 'primary', attrs: { type: 'button', disabled: true }, dataset: { draftMcoo: '' }, text: 'Draft slope areas', on: { click: writeSlope } });

  root.replaceChildren(el('div', { class: 'stack' },
    el('p', { class: 'hint', text: 'Read an elevation file (USGS 1 arc-second DEM, GeoTIFF) for an area. The ground is classed by slope for mechanized and armored forces (ATP 2-01.3: restricted from 30 %, severely restricted from 45 %) and drafted into a layer as areas to correct by hand. Slope is all elevation says: add water, vegetation and built-up areas yourself.' }),
    alert, holds,
    el('div', { class: 'actions' }, el('button', { attrs: { type: 'button' }, dataset: { loadElevation: '' }, text: 'Load elevation…', on: { click: () => input.click() } }), input, fromAo),
    el('div', { class: 'position' }, field('North', box.north), field('West', box.west)),
    el('div', { class: 'position' }, field('South', box.south), field('East', box.east)),
    el('div', { class: 'position' }, field('Restricted from (%)', opts.restricted), field('Severely from (%)', opts.severe)),
    el('div', { class: 'position' }, field('Block (m)', opts.block), field('Smallest area (km²)', opts.minKm2)),
    withinLabel,
    el('label', { class: 'check' }, show, el('span', { text: 'Show the slope classes on the map' })),
    el('label', { class: 'check' }, shade, el('span', { text: 'Shade the relief (to find your way on the map; works offline)' })),
    el('label', { class: 'check' }, legendOn, el('span', { text: 'Show the legend on the map' })),
    stats,
    el('div', { class: 'actions' }, draftButton),
    status));
  for (const i of [...Object.values(box), ...Object.values(opts)]) i.addEventListener('change', () => analyse());
  show.addEventListener('change', () => drawOverlay());
  shade.addEventListener('change', () => drawRelief());
  legendOn.addEventListener('change', () => { prefs?.set('terrainLegend', legendOn.checked); showLegend(); });
  within.addEventListener('change', () => { analyse(); renderFeatures(); });

  const value = (i) => (i.value.trim() === '' ? NaN : Number(i.value));
  function useAo() {
    const ao = aoStore.get();
    if (!ao?.points?.length) { alert.textContent = 'No area of operations is set (Map › Area of operations).'; return false; }
    const lats = ao.points.map((p) => p.lat); const lngs = ao.points.map((p) => p.lng);
    box.north.value = Math.max(...lats).toFixed(4); box.south.value = Math.min(...lats).toFixed(4);
    box.west.value = Math.min(...lngs).toFixed(4); box.east.value = Math.max(...lngs).toFixed(4);
    within.checked = true;
    return true;
  }

  async function onFile() {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    status.textContent = `Reading ${f.name}…`;
    file = { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
    if (Object.values(box).every((i) => i.value.trim() === '')) useAo(); // the AO, when there is one and no area was typed
    alert.textContent = '';
    await analyse();
  }

  /** Read the area from the file and class its slope; called again when the area or an option changes. */
  async function analyse() {
    if (!file) return;
    const bbox = { north: value(box.north), west: value(box.west), south: value(box.south), east: value(box.east) };
    const typed = Object.values(bbox).every(Number.isFinite);
    if (typed && !(bbox.north > bbox.south && bbox.east > bbox.west)) { alert.textContent = 'The area needs north above south and east right of west (west longitudes are negative).'; return; }
    try {
      grid = await readGeoTiff(file.bytes, typed ? { bbox } : {});
    } catch (e) {
      if (!(e instanceof GeoTiffError)) throw e;
      alert.textContent = `${file.name} ${e.message}.`; grid = null; draft = null; render(); return;
    }
    if (destroyed) return;
    if (!typed) { // the whole file: say what it covers
      box.north.value = grid.north.toFixed(4); box.west.value = grid.west.toFixed(4);
      box.south.value = (grid.north - grid.rows * grid.dy).toFixed(4); box.east.value = (grid.west + grid.cols * grid.dx).toFixed(4);
    }
    const o = { restricted: value(opts.restricted), severe: value(opts.severe), block: value(opts.block), minKm2: value(opts.minKm2) };
    if (!(o.restricted > 0 && o.severe > o.restricted && o.block >= 30 && o.minKm2 >= 0)) { alert.textContent = 'Slopes must be above 0 with severely restricted the steeper; the block at least 30 m.'; return; }
    alert.textContent = '';
    draft = mcooAreas(grid, { ...o, within: outline() });
    render();
    const bounds = L.latLngBounds([grid.north - grid.rows * grid.dy, grid.west], [grid.north, grid.west + grid.cols * grid.dx]);
    if (!map.getBounds().intersects(bounds) || map.getBounds().contains(bounds.pad(2))) map.fitBounds(bounds, { animate: false }); // bring the area into view
    status.textContent = `Read ${file.name}.`;
  }

  function render() {
    draftButton.disabled = !draft;
    if (summary) summary.textContent = draft ? `${draft.areas.length} areas` : '';
    if (!draft) { stats.textContent = ''; drawOverlay(); drawRelief(); return; }
    const pct = (x) => `${Math.round(x * 100)} %`;
    const n = (level) => draft.areas.filter((a) => a.level === level).length;
    stats.textContent = `${draft.stats.km2.toLocaleString('en-US')} km²${outline() ? ' inside the area of operations' : ''} at ${Math.round(grid.dy * 111320)} m posts: ${pct(draft.stats.share[0])} unrestricted, ${pct(draft.stats.share[1])} restricted, ${pct(draft.stats.share[2])} severely restricted. Draft: ${n(1)} restricted and ${n(2)} severely restricted areas (blocks of ${draft.stats.block} m)${draft.stats.dropped ? `; ${draft.stats.dropped} of the smallest left out` : ''}.`;
    drawOverlay();
    drawRelief();
  }

  // The legend, on the map while the slope classes or drafted areas are shown.
  const legend = L.control({ position: 'bottomleft' });
  legend.onAdd = () => {
    const box = L.DomUtil.create('div', 'terrain-legend leaflet-bar');
    box.setAttribute('aria-label', 'Terrain legend');
    // What the layer holds, and the slope classes while their picture is shown.
    const slope = overlay ? DRAFT_CLASSES.filter((c) => SLOPE_IDS.includes(c.id)).map((c) => ({ id: c.id, color: c.color, text: c.text, line: false })) : [];
    const entries = [...slope, ...drafted.filter((d) => !slope.some((x) => x.id === d.id))];
    for (const e of DRAFT_CLASSES.map((c) => entries.find((x) => x.id === c.id)).filter(Boolean)) {
      const row = L.DomUtil.create('div', 'terrain-legend-row', box);
      const swatch = L.DomUtil.create('span', e.line ? 'terrain-swatch is-line' : 'terrain-swatch', row);
      swatch.style.background = e.color;
      const range = !grid ? '' : e.id === 'restricted' ? ` (slope ${value(opts.restricted)} to ${value(opts.severe)} %)` : e.id === 'severe' ? ` (slope over ${value(opts.severe)} %)` : '';
      L.DomUtil.create('span', '', row).textContent = `${e.text}${range}`;
    }
    return box;
  };
  let legendShown = false;
  function showLegend() {
    const want = legendOn.checked && (drafted.length > 0 || Boolean(overlay));
    if (legendShown) legend.remove();
    if (want) legend.addTo(map);
    legendShown = want;
  }
  /** Whether the MCOO layer holds drafted areas (after opening a workbook, too). */
  async function findDraft() {
    const listed = await client.ask('coa.list');
    const layer = listed.ok && Array.isArray(listed.value) ? listed.value.find((c) => c.layer && c.name.toLowerCase() === MCOO_LAYER.toLowerCase()) : null;
    const got = layer ? await client.ask('coa.get', { coaId: layer.id }) : null;
    if (destroyed) return;
    drafted = got?.ok ? terrainLegend(layers && layers.isShown(got.value.id) ? layers.visibleGraphics(got.value) : layers ? [] : got.value.graphics) : []; // the legend names only what is drawn (D95)
    // What the layer holds now, class by class: the elevation and the map sheets are not kept, the layer is.
    const graphics = got?.ok ? got.value.graphics : [];
    const count = (id) => graphics.filter((g) => draftedClass(g)?.id === id).length;
    const own = graphics.filter((g) => !isDrafted(g)).length;
    holds.textContent = !layer ? `No ${MCOO_LAYER} layer yet.`
      : `The ${MCOO_LAYER} layer holds: ${DRAFT_CLASSES.filter((c) => count(c.id)).map((c) => `${count(c.id)} ${c.text.toLowerCase().replace(/ \(.*/, '')}`).join(', ') || 'nothing drafted'}${own ? `, and ${own} of your own` : ''}.${layers?.isShown && !layers.isShown(layer.id) ? ' It is hidden (Layers).' : ''}`;
    showLegend();
  }

  /** The slope classes as a picture over the map (not kept: it is drawn again from the file). */
  function drawOverlay() {
    if (overlay) { overlay.remove(); overlay = null; }
    if (!grid || !draft || !show.checked) { showLegend(); return; }
    const classes = draft.classes; // as drafted: outside the outline is not drawn
    const rgba = [[0, 0, 0, 0], [46, 125, 50, 120], [138, 75, 8, 170], [0, 0, 0, 0]];
    overlay = picture((i) => rgba[classes[i]], 'terrain-overlay');
    showLegend();
  }

  /** A picture of the grid, one pixel per `step` posts, coloured by `pixel(index) → [r, g, b, a]`, placed on the map. */
  function picture(pixel, className, opacity = 1) {
    const step = Math.max(1, Math.ceil(Math.max(grid.cols, grid.rows) / 2000)); // at most 2000 pixels a side
    const w = Math.floor(grid.cols / step); const h = Math.floor(grid.rows / step);
    const canvas = root.ownerDocument.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const c = pixel(y * step * grid.cols + x * step);
      const p = (y * w + x) * 4;
      image.data[p] = c[0]; image.data[p + 1] = c[1]; image.data[p + 2] = c[2]; image.data[p + 3] = c[3];
    }
    ctx.putImageData(image, 0, 0);
    return L.imageOverlay(canvas.toDataURL('image/png'), [[grid.north - grid.rows * grid.dy, grid.west], [grid.north, grid.west + grid.cols * grid.dx]], { interactive: false, className, pane: 'terrain', opacity }).addTo(map);
  }

  /** The relief, shaded (not kept: it is drawn again from the file). */
  function drawRelief() {
    if (relief) { relief.remove(); relief = null; }
    if (!grid || !shade.checked) return;
    const lit = hillshade(grid);
    relief = picture((i) => [lit[i], lit[i], lit[i], 255], 'terrain-relief', 0.75);
    if (overlay) overlay.bringToFront();
  }

  /**
   * Drafted items into the MCOO layer: the layer's earlier drafted items of those classes are replaced;
   * the other classes and anything of your own stay.
   * @returns {Promise<{ kept: number }|null>} null when it could not be written (said in the alert)
   */
  async function writeLayer(classIds, items, note) {
    const listed = await client.ask('coa.list');
    if (destroyed) return null;
    if (!listed.ok) { alert.textContent = describeError(listed.error); return null; }
    let layer = listed.value.find((c) => c.layer && c.name.toLowerCase() === MCOO_LAYER.toLowerCase());
    if (!layer) {
      const made = await client.send('coa.create', { name: MCOO_LAYER, layer: { slides: true } });
      if (!made.ok) { alert.textContent = describeError(made.error); return null; }
      layer = made.value;
    }
    const got = await client.ask('coa.get', { coaId: layer.id });
    if (destroyed) return null;
    if (!got.ok) { alert.textContent = describeError(got.error); return null; }
    const coa = got.value;
    const kept = coa.graphics.filter((g) => !classIds.includes(draftedClass(g)?.id));
    const graphics = items.map((i) => ({ id: newId(), kind: i.kind, side: 'neutral', label: '', color: i.color, points: i.points }));
    const description = [coa.description, note].filter(Boolean).filter((x, i, all) => all.indexOf(x) === i).join(' ').slice(0, 2000);
    const r = await client.send('coa.restore', { coaId: coa.id, expectedRevision: coa.revision,
      content: { name: coa.name, description, ...(coa.frame ? { frame: coa.frame } : {}), symbols: coa.symbols, graphics: [...kept, ...graphics] } });
    if (destroyed) return null;
    if (!r.ok) { alert.textContent = (r.error.details?.problems ?? []).slice(0, 3).map((p) => `${p.field}: ${p.reason}`).join('; ') || describeError(r.error); return null; }
    alert.textContent = '';
    return { kept: kept.filter((g) => !isDrafted(g)).length };
  }

  async function writeSlope() {
    if (!draft) return;
    draftButton.disabled = true;
    const areas = draft.areas.map((a) => ({ kind: 'area', color: MCOO_COLORS[a.level], points: a.points }));
    const done = await writeLayer(SLOPE_IDS, areas, `Slope from ${file.name} (restricted from ${value(opts.restricted)} %, severely restricted from ${value(opts.severe)} %).`);
    draftButton.disabled = false;
    if (!done) return;
    show.checked = false; drawOverlay();
    status.textContent = `Drafted ${areas.length} areas into the layer ${MCOO_LAYER}${done.kept ? ` (${done.kept} of your own kept)` : ''}. Correct them like any area (give one a label and it is yours: drafting again leaves it); draft again to replace the rest.`;
  }

  // ---- water and roads (D72): the USGS topo map vector zips, one per 7.5-minute sheet ----
  const typedBox = () => { const b = { north: value(box.north), west: value(box.west), south: value(box.south), east: value(box.east) }; return Object.values(b).every(Number.isFinite) && b.north > b.south && b.east > b.west ? b : null; };
  /** The area features are drafted for: the one typed, else what the sheets read cover. */
  function featureBox() {
    const typed = typedBox();
    if (typed || !sheets.size) return typed;
    const own = [...sheets.values()].map((t) => t.sheet).filter(Boolean);
    return { west: Math.min(...own.map((c) => c.west)), south: Math.min(...own.map((c) => c.south)), east: Math.max(...own.map((c) => c.east)), north: Math.max(...own.map((c) => c.north)) };
  }
  const chosen = () => FEATURE_CLASSES.filter((c) => featureChecks[c.id].checked).map((c) => c.id);
  function features() {
    const all = { roads: [], flowlines: [], waterbodies: [], waterAreas: [] };
    for (const t of sheets.values()) for (const k of Object.keys(all)) all[k].push(...t[k]);
    const bbox = featureBox();
    const localKm = value(localFrom);
    return bbox ? draftFeatures(all, { bbox, classes: chosen(), within: outline(), ...(localKm >= 0 ? { localKm } : {}) }) : null;
  }
  function renderFeatures() {
    featureButton.disabled = sheets.size === 0;
    if (!sheets.size) { featureStats.textContent = ''; missing.hidden = true; return; }
    const d = features();
    const bbox = featureBox();
    // The sheets of the area that have not been read: each sheet names its neighbours.
    const E = 1e-6;
    const known = new Map();
    for (const t of sheets.values()) for (const c of t.cells) if (c.west < bbox.east - E && c.east > bbox.west + E && c.south < bbox.north - E && c.north > bbox.south + E) known.set(c.name, c);
    const need = [...known.values()].filter((c) => !sheets.has(c.name)).sort((a, b) => a.name.localeCompare(b.name));
    featureStats.textContent = `${sheets.size} map sheet${sheets.size === 1 ? '' : 's'} read. In the area: ${FEATURE_CLASSES.map((c) => `${d.counts[c.id].found.toLocaleString('en-US')} ${c.text.toLowerCase().replace(/ \(.*/, '')}${featureChecks[c.id].checked ? ` (${d.counts[c.id].drafted} to draft)` : ''}`).join(', ')}.${d.dropped ? ` ${d.dropped} of the shortest and smallest left out.` : ''}`;
    missing.hidden = need.length === 0;
    missingText.textContent = need.length ? `${need.length} more sheet${need.length === 1 ? '' : 's'} of this area not read yet: ${need.map((c) => c.name).join(', ')}. To download ${need.length === 1 ? 'it' : 'them'} (Terminal):` : '';
    missingCommands.value = need.map((c) => `curl -O ${sheetUrl(c)}`).join('\n');
    missingCommands.rows = Math.min(6, Math.max(2, need.length));
  }
  async function onSheets() {
    const files = [...(sheetInput.files ?? [])];
    sheetInput.value = '';
    if (!files.length) return;
    const failed = [];
    for (const f of files) {
      status.textContent = `Reading ${f.name}…`;
      try {
        const t = await readTopoZip(new Uint8Array(await f.arrayBuffer()));
        sheets.set(t.sheet?.name ?? f.name, t);
      } catch (e) {
        if (!(e instanceof ShapefileError)) throw e;
        failed.push(`${f.name} ${e.message}`);
      }
      if (destroyed) return;
    }
    alert.textContent = failed.join('; ');
    status.textContent = `Read ${files.length - failed.length} map sheet${files.length - failed.length === 1 ? '' : 's'}.`;
    renderFeatures();
  }
  async function writeFeatures() {
    const d = features();
    if (!d) return;
    featureButton.disabled = true;
    const done = await writeLayer(FEATURE_CLASSES.map((c) => c.id), d.items, 'Water and roads from the USGS topo map data.');
    featureButton.disabled = false;
    if (!done) return;
    status.textContent = `Drafted ${d.items.length} lines and areas of water and roads into the layer ${MCOO_LAYER}${done.kept ? ` (${done.kept} of your own kept)` : ''}.`;
  }
  const sheetInput = el('input', { attrs: { type: 'file', hidden: true, multiple: true, accept: '.zip,application/zip', 'aria-label': 'Topo map vector zips', tabindex: '-1' }, on: { change: onSheets } });
  const featureChecks = Object.fromEntries(FEATURE_CLASSES.map((c) => [c.id, el('input', { attrs: { type: 'checkbox', name: `terrain-class-${c.id}`, ...(c.on ? { checked: true } : {}) } })]));
  for (const i of Object.values(featureChecks)) i.addEventListener('change', () => renderFeatures());
  for (const i of Object.values(box)) i.addEventListener('change', () => renderFeatures());
  const localFrom = num('local-km', 2, 'Local roads from (km)', 0.5);
  localFrom.addEventListener('change', () => renderFeatures());
  const featureStats = el('p', { class: 'hint', dataset: { featureStats: '' } });
  const missingText = el('p', { class: 'hint is-warning' });
  const missingCommands = el('textarea', { attrs: { name: 'terrain-missing', readonly: true, rows: 2, spellcheck: 'false', 'aria-label': 'Download commands for the sheets not read yet' } });
  const missing = el('div', { class: 'stack', dataset: { missingSheets: '' } }, missingText, missingCommands);
  missing.hidden = true;
  const featureButton = el('button', { class: 'primary', attrs: { type: 'button', disabled: true }, dataset: { draftFeatures: '' }, text: 'Draft water and roads', on: { click: writeFeatures } });
  root.firstElementChild.insertBefore(el('fieldset', { class: 'group', dataset: { terrainFeatures: '' } }, el('legend', { text: 'Water and roads' }),
    el('p', { class: 'hint', text: 'From the USGS topo map data: one zip per 7.5-minute map sheet (US Topo Map Vector, Shapefile; about 1 MB each). Load one and the section lists the others your area needs.' }),
    el('div', { class: 'actions' }, el('button', { attrs: { type: 'button' }, dataset: { loadSheets: '' }, text: 'Load map sheets…', on: { click: () => sheetInput.click() } }), sheetInput),
    el('div', { class: 'stack feature-classes' }, ...FEATURE_CLASSES.map((c) => el('label', { class: 'check' }, featureChecks[c.id], el('span', { class: c.shape === 'line' ? 'terrain-swatch is-line' : 'terrain-swatch', attrs: { style: `background:${c.color}` } }), el('span', { text: c.text })))),
    el('label', { class: 'inline-field' }, el('span', { text: 'Local roads only from (km long)' }), localFrom),
    featureStats, missing,
    el('div', { class: 'actions' }, featureButton)), status);

  const offs = ['coa.*', 'graphic.*', 'project.*'].map((t) => client.subscribe(t, () => findDraft()));
  if (layers) offs.push(layers.subscribe(() => findDraft()));
  return { ready: findDraft(), state: () => ({ grid, draft }), destroy() { destroyed = true; offs.forEach((off) => off()); if (overlay) overlay.remove(); if (relief) relief.remove(); if (legendShown) legend.remove(); } };
}
