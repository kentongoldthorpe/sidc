// Terrain (D71): an elevation file (a USGS 1 arc-second DEM GeoTIFF) read for an area, its slope
// classed for mechanized and armored forces (ATP 2-01.3 table B-2), shown over the map, and written
// into a layer as areas: the first draft of the modified combined obstacle overlay, to correct by
// hand (slope is all elevation says: add water, vegetation and built-up areas yourself). The
// elevation is held while the app is open; the layer is what is kept.
import { el, describeError } from './dom.js';
import { readGeoTiff, GeoTiffError } from '../../files/geotiff.js';
import { slopePercent, classify, mcooAreas, SLOPE_CLASSES } from '../../../domain/terrain.js';

export const MCOO_LAYER = 'MCOO';
/** Drafted areas carry no label: their colour says what they are, with the legend on the map. */
export const MCOO_COLORS = Object.freeze({ 1: '#2e7d32', 2: '#8a4b08' });
const CLASS_WORDS = Object.freeze({ 1: 'Restricted', 2: 'Severely restricted' });
const EARLIER_LABELS = new Set(['R', 'SR', 'RESTRICTED', 'SEVERELY RESTRICTED']); // drafts made before the legend
/** An area this section drafted (so drafting again replaces it): one of its colours, and no label of your own. */
export const isDrafted = (g) => g.kind === 'area' && Object.values(MCOO_COLORS).includes((g.color ?? '').toLowerCase()) && (!g.label || EARLIER_LABELS.has(g.label));

/** @param {{ client: object, root: HTMLElement, L: object, map: object, aoStore: object, summary?: HTMLElement|null, newId?: () => string }} options */
export function mountTerrainView({ client, root, L, map, aoStore, summary = null, newId = () => `gfx-${crypto.randomUUID()}` }) {
  let destroyed = false;
  let file = null; // { name, bytes }
  let grid = null;
  let draft = null; // mcooAreas(grid, options)
  let overlay = null;
  let hasDraft = false; // the MCOO layer holds drafted areas

  const alert = el('p', { class: 'alert', attrs: { role: 'alert' } });
  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { terrainStatus: '' } });
  const stats = el('p', { class: 'hint', dataset: { terrainStats: '' } });
  const input = el('input', { attrs: { type: 'file', hidden: true, accept: '.tif,.tiff,image/tiff', 'aria-label': 'Elevation file (GeoTIFF)', tabindex: '-1' }, on: { change: onFile } });
  const num = (name, value, label, step = 'any') => el('input', { attrs: { name: `terrain-${name}`, type: 'number', step, value: String(value), 'aria-label': label, inputmode: 'decimal' } });
  const box = { north: num('north', '', 'North (latitude)'), west: num('west', '', 'West (longitude)'), south: num('south', '', 'South (latitude)'), east: num('east', '', 'East (longitude)') };
  const opts = { restricted: num('restricted', SLOPE_CLASSES.restricted, 'Restricted from (slope %)', 1), severe: num('severe', SLOPE_CLASSES.severe, 'Severely restricted from (slope %)', 1), block: num('block', 150, 'Block size (m)', 10), minKm2: num('min', 0.5, 'Smallest area (km²)', 0.1) };
  const show = el('input', { attrs: { type: 'checkbox', name: 'terrain-show', checked: true } });
  const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
  const fromAo = el('button', { class: 'link', attrs: { type: 'button' }, text: 'Use the area of operations', on: { click: () => { useAo(); analyse(); } } });
  const draftButton = el('button', { class: 'primary', attrs: { type: 'button', disabled: true }, dataset: { draftMcoo: '' }, text: 'Draft MCOO layer', on: { click: writeLayer } });

  root.replaceChildren(el('div', { class: 'stack' },
    el('p', { class: 'hint', text: 'Read an elevation file (USGS 1 arc-second DEM, GeoTIFF) for an area. The ground is classed by slope for mechanized and armored forces (ATP 2-01.3: restricted from 30 %, severely restricted from 45 %) and drafted into a layer as areas to correct by hand. Slope is all elevation says: add water, vegetation and built-up areas yourself.' }),
    alert,
    el('div', { class: 'actions' }, el('button', { attrs: { type: 'button' }, dataset: { loadElevation: '' }, text: 'Load elevation…', on: { click: () => input.click() } }), input, fromAo),
    el('div', { class: 'position' }, field('North', box.north), field('West', box.west)),
    el('div', { class: 'position' }, field('South', box.south), field('East', box.east)),
    el('div', { class: 'position' }, field('Restricted from (%)', opts.restricted), field('Severely from (%)', opts.severe)),
    el('div', { class: 'position' }, field('Block (m)', opts.block), field('Smallest area (km²)', opts.minKm2)),
    el('label', { class: 'check' }, show, el('span', { text: 'Show the slope classes on the map' })),
    stats,
    el('div', { class: 'actions' }, draftButton),
    status));
  for (const i of [...Object.values(box), ...Object.values(opts)]) i.addEventListener('change', () => analyse());
  show.addEventListener('change', () => drawOverlay());

  const value = (i) => (i.value.trim() === '' ? NaN : Number(i.value));
  function useAo() {
    const ao = aoStore.get();
    if (!ao?.points?.length) { alert.textContent = 'No area of operations is set (Map › Area of operations).'; return false; }
    const lats = ao.points.map((p) => p.lat); const lngs = ao.points.map((p) => p.lng);
    box.north.value = Math.max(...lats).toFixed(4); box.south.value = Math.min(...lats).toFixed(4);
    box.west.value = Math.min(...lngs).toFixed(4); box.east.value = Math.max(...lngs).toFixed(4);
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
    draft = mcooAreas(grid, o);
    render();
    const bounds = L.latLngBounds([grid.north - grid.rows * grid.dy, grid.west], [grid.north, grid.west + grid.cols * grid.dx]);
    if (!map.getBounds().intersects(bounds) || map.getBounds().contains(bounds.pad(2))) map.fitBounds(bounds, { animate: false }); // bring the area into view
    status.textContent = `Read ${file.name}.`;
  }

  function render() {
    draftButton.disabled = !draft;
    if (summary) summary.textContent = draft ? `${draft.areas.length} areas` : '';
    if (!draft) { stats.textContent = ''; drawOverlay(); return; }
    const pct = (x) => `${Math.round(x * 100)} %`;
    const n = (level) => draft.areas.filter((a) => a.level === level).length;
    stats.textContent = `${draft.stats.km2.toLocaleString('en-US')} km² at ${Math.round(grid.dy * 111320)} m posts: ${pct(draft.stats.share[0])} unrestricted, ${pct(draft.stats.share[1])} restricted, ${pct(draft.stats.share[2])} severely restricted. Draft: ${n(1)} restricted and ${n(2)} severely restricted areas (blocks of ${draft.stats.block} m)${draft.stats.dropped ? `; ${draft.stats.dropped} of the smallest left out` : ''}.`;
    drawOverlay();
  }

  // The legend, on the map while the slope classes or drafted areas are shown.
  const legend = L.control({ position: 'bottomleft' });
  legend.onAdd = () => {
    const box = L.DomUtil.create('div', 'terrain-legend leaflet-bar');
    box.setAttribute('aria-label', 'Terrain legend');
    for (const level of [1, 2]) {
      const row = L.DomUtil.create('div', 'terrain-legend-row', box);
      const swatch = L.DomUtil.create('span', 'terrain-swatch', row);
      swatch.style.background = MCOO_COLORS[level];
      L.DomUtil.create('span', '', row).textContent = `${CLASS_WORDS[level]} (slope ${level === 1 ? `${value(opts.restricted)} to ${value(opts.severe)}` : `over ${value(opts.severe)}`} %)`;
    }
    return box;
  };
  let legendShown = false;
  function showLegend() {
    const want = hasDraft || Boolean(overlay);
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
    hasDraft = Boolean(got?.ok && got.value.graphics.some(isDrafted));
    showLegend();
  }

  /** The slope classes as a picture over the map (not kept: it is drawn again from the file). */
  function drawOverlay() {
    if (overlay) { overlay.remove(); overlay = null; }
    if (!grid || !draft || !show.checked) { showLegend(); return; }
    const classes = classify(slopePercent(grid), { restricted: value(opts.restricted), severe: value(opts.severe) });
    const step = Math.max(1, Math.ceil(Math.max(grid.cols, grid.rows) / 2000)); // at most 2000 pixels a side
    const w = Math.floor(grid.cols / step); const h = Math.floor(grid.rows / step);
    const canvas = root.ownerDocument.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(w, h);
    const rgba = [[0, 0, 0, 0], [46, 125, 50, 120], [138, 75, 8, 170]];
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const c = rgba[classes[y * step * grid.cols + x * step]];
      const p = (y * w + x) * 4;
      image.data[p] = c[0]; image.data[p + 1] = c[1]; image.data[p + 2] = c[2]; image.data[p + 3] = c[3];
    }
    ctx.putImageData(image, 0, 0);
    overlay = L.imageOverlay(canvas.toDataURL('image/png'), [[grid.north - grid.rows * grid.dy, grid.west], [grid.north, grid.west + grid.cols * grid.dx]], { interactive: false, className: 'terrain-overlay' }).addTo(map);
    showLegend();
  }

  /** The draft into the MCOO layer: its earlier drafted areas are replaced; anything else in it stays. */
  async function writeLayer() {
    if (!draft) return;
    draftButton.disabled = true;
    const listed = await client.ask('coa.list');
    if (destroyed) return;
    if (!listed.ok) { alert.textContent = describeError(listed.error); draftButton.disabled = false; return; }
    let layer = listed.value.find((c) => c.layer && c.name.toLowerCase() === MCOO_LAYER.toLowerCase());
    if (!layer) {
      const made = await client.send('coa.create', { name: MCOO_LAYER, layer: { slides: true } });
      if (!made.ok) { alert.textContent = describeError(made.error); draftButton.disabled = false; return; }
      layer = made.value;
    }
    const got = await client.ask('coa.get', { coaId: layer.id });
    if (destroyed) return;
    if (!got.ok) { alert.textContent = describeError(got.error); draftButton.disabled = false; return; }
    const coa = got.value;
    const kept = coa.graphics.filter((g) => !isDrafted(g));
    const areas = draft.areas.map((a) => ({ id: newId(), kind: 'area', side: 'neutral', label: '', color: MCOO_COLORS[a.level], points: a.points }));
    const r = await client.send('coa.restore', { coaId: coa.id, expectedRevision: coa.revision,
      content: { name: coa.name, description: coa.description || `Drafted from ${file.name} by slope (restricted from ${value(opts.restricted)} %, severely restricted from ${value(opts.severe)} %). Slope only: water, vegetation and built-up areas are not in it.`, ...(coa.frame ? { frame: coa.frame } : {}), symbols: coa.symbols, graphics: [...kept, ...areas] } });
    if (destroyed) return;
    draftButton.disabled = false;
    if (!r.ok) { alert.textContent = (r.error.details?.problems ?? []).slice(0, 3).map((p) => `${p.field}: ${p.reason}`).join('; ') || describeError(r.error); return; }
    show.checked = false; drawOverlay();
    status.textContent = `Drafted ${areas.length} areas into the layer ${MCOO_LAYER}${kept.length ? ` (${kept.length} of your own kept)` : ''}. Correct them like any area (give one a label and it is yours: drafting again leaves it); draft again to replace the rest.`;
  }

  const offs = ['coa.*', 'graphic.*', 'project.*'].map((t) => client.subscribe(t, () => findDraft()));
  return { ready: findDraft(), state: () => ({ grid, draft }), destroy() { destroyed = true; offs.forEach((off) => off()); if (overlay) overlay.remove(); if (legendShown) legend.remove(); } };
}
