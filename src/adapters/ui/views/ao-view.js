// The area of operations (Epic 6 E6-6, D47): set it from two corners (a box square to the grid), from
// 3 or more points, or from the map view; see it outlined on the map; clear it. Items outside it are
// flagged in the units list, the COA's panel, the unit editor and update previews (never refused).
import { el, describeError } from './dom.js';
import { boxAo, bufferOutline, longestIndirectFire } from '../../../domain/area-of-operations.js';
import { toMgrs } from '../../../domain/mgrs.js';
import { readTypedPoints } from '../../../domain/typed-points.js';

/**
 * @param {{ client: object, root: HTMLElement, L: object, map: object, aoStore: object }} options
 */
export const AOI_LAYER = 'AOI';

export function mountAoView({ client, root, L, map, aoStore, layers = null, newId = () => `gfx-${crypto.randomUUID()}` }) {
  let destroyed = false;
  const outline = L.layerGroup().addTo(map);
  const summary = el('p', { dataset: { aoSummary: '' } });
  const name = el('input', { attrs: { name: 'ao-name', autocomplete: 'off', maxlength: 60, placeholder: 'e.g. AO IRON' } });
  const points = el('textarea', { attrs: { name: 'ao-points', rows: 3, spellcheck: 'false', placeholder: '18S UJ 2000 0000\n18S UJ 3000 1000' } });
  const error = el('p', { class: 'field-error', attrs: { role: 'alert' } });
  const note = el('p', { class: 'hint', dataset: { aoNote: '' } });
  const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
  const zoomButton = el('button', { attrs: { type: 'button', hidden: true }, dataset: { zoomAo: '' }, text: 'Zoom to it', on: { click: () => { const ao = aoStore.get(); if (ao?.points?.length) map.fitBounds(L.latLngBounds(ao.points.map((p) => [p.lat, p.lng])), { padding: [24, 24], animate: false }); } } });
  // The area of interest by rule of thumb (D77): the area of operations pushed out by the reach of the enemy's artillery.
  const aoiKm = el('input', { attrs: { name: 'aoi-km', type: 'number', min: 1, max: 500, step: 1, inputmode: 'decimal', 'aria-label': 'Distance beyond the area of operations, km' } });
  const aoiWhy = el('p', { class: 'hint', dataset: { aoiWhy: '' } });
  const aoiStatus = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { aoiStatus: '' } });
  const aoiButton = el('button', { attrs: { type: 'button' }, dataset: { draftAoi: '' }, text: 'Draft area of interest', on: { click: onDraftAoi } });
  const aoiBox = el('fieldset', { class: 'group', dataset: { aoi: '' } }, el('legend', { text: 'Area of interest' }),
    el('p', { class: 'hint', text: 'A rule of thumb: the area of operations pushed out by the reach of the enemy\'s longest artillery. Drawn as an outline labelled AOI in a layer of that name; change the distance, or redraw it by hand.' }),
    el('div', { class: 'row' }, el('label', { class: 'field' }, el('span', { text: 'Distance beyond the AO (km)' }), aoiKm), aoiButton),
    aoiWhy, aoiStatus);
  let aoiTyped = false;
  aoiKm.addEventListener('input', () => { aoiTyped = true; });
  async function suggestAoi() {
    const [orbats, systems] = await Promise.all([client.ask('orbat.list', { resolved: true }), client.ask('system.list')]);
    if (destroyed || !orbats.ok || !systems.ok || !Array.isArray(orbats.value) || !Array.isArray(systems.value)) return;
    const best = longestIndirectFire(orbats.value, systems.value);
    aoiWhy.textContent = best ? `Longest indirect fire in the orders of battle: ${best.name}, ${Math.round(best.range / 100) / 10} km (${best.unit}).`
      : 'No artillery with a range in the orders of battle yet (Systems gives equipment its range): type a distance.';
    if (best && !aoiTyped) aoiKm.value = String(Math.ceil(best.range / 1000));
  }
  async function onDraftAoi() {
    const ao = aoStore.get();
    const km = Number(aoiKm.value);
    aoiStatus.textContent = '';
    if (!ao?.points?.length) { error.textContent = 'Set the area of operations first.'; return; }
    if (!(km > 0)) { error.textContent = 'Give the distance beyond the area of operations, in km.'; return; }
    const points = bufferOutline(ao.points, km * 1000);
    const listed = await client.ask('coa.list');
    if (destroyed) return;
    if (!listed.ok) { error.textContent = describeError(listed.error); return; }
    let layer = listed.value.find((c) => c.layer && c.name.toLowerCase() === AOI_LAYER.toLowerCase());
    if (!layer) {
      const made = await client.send('coa.create', { name: AOI_LAYER, layer: { slides: true } });
      if (!made.ok) { error.textContent = describeError(made.error); return; }
      layer = made.value;
    }
    const got = await client.ask('coa.get', { coaId: layer.id });
    if (destroyed) return;
    if (!got.ok) { error.textContent = describeError(got.error); return; }
    const coa = got.value;
    const isAoi = (g) => /^AOI\b/i.test(g.label ?? '');
    const note = `Area of interest: ${ao.name || 'the area of operations'} and ${km} km beyond it (${aoiWhy.textContent.replace(/\.$/, '') || 'a distance typed'}).`;
    const r = await client.send('coa.restore', { coaId: coa.id, expectedRevision: coa.revision,
      content: { name: coa.name, description: note.slice(0, 2000), ...(coa.frame ? { frame: coa.frame } : {}), symbols: coa.symbols,
        graphics: [...coa.graphics.filter((g) => !isAoi(g)), { id: newId(), kind: 'line', side: 'neutral', label: 'AOI', color: '#424242', points: [...points, points[0]] }] } });
    if (destroyed) return;
    if (!r.ok) { error.textContent = (r.error.details?.problems ?? []).slice(0, 3).map((p) => `${p.field}: ${p.reason}`).join('; ') || describeError(r.error); return; }
    error.textContent = '';
    aoiStatus.textContent = `Drafted: ${km} km beyond ${ao.name || 'the area of operations'}, in the layer ${AOI_LAYER}.`;
    map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [24, 24], animate: false });
  }

  root.replaceChildren(el('fieldset', { class: 'group', dataset: { ao: '' } }, el('legend', { text: 'Area of operations' }),
    summary,
    field('Name (optional)', name),
    field('Two corners for a box, or 3 or more points: grids or lat, lng, one per line or separated by ; (pasted GeoJSON or WKT works too)', points),
    error, note,
    el('div', { class: 'actions' },
      el('button', { attrs: { type: 'button' }, text: 'Set', on: { click: onSet } }),
      el('button', { attrs: { type: 'button' }, text: 'Use the map view', on: { click: onView } }),
      zoomButton,
      el('button', { class: 'link danger', attrs: { type: 'button' }, dataset: { clearAo: '' }, text: 'Clear', on: { click: () => save(null) } })),
    el('p', { class: 'hint', text: 'Units, lines and areas outside it are flagged ⚠, never refused: a point far outside is usually a mistyped grid.' })), aoiBox);

  function render(ao) {
    outline.eachLayer((layer) => layer.unbindTooltip?.()); // Leaflet can leave permanent tooltips behind
    outline.clearLayers();
    zoomButton.hidden = !ao;
    aoiButton.disabled = !ao;
    if (!ao) { summary.textContent = 'Not set.'; return; }
    summary.textContent = `${ao.name || 'Set'}: ${ao.points.length} corners, the first at ${toMgrs(ao.points[0], 2) ?? 'outside MGRS'}.`;
    const poly = L.polygon(ao.points.map((p) => [p.lat, p.lng]), { className: 'ao-outline', interactive: false, fill: false, weight: 2.5, dashArray: '10 6' }).addTo(outline);
    if (ao.name && (layers?.aoLabel() ?? true)) poly.bindTooltip(ao.name, { permanent: true, direction: 'center', className: 'ao-label', interactive: false });
  }

  async function save(ao) {
    const current = await client.ask('settings.get');
    if (destroyed) return;
    if (!current.ok) { error.textContent = describeError(current.error); return; }
    const result = await client.send('settings.update', { expectedRevision: current.value.revision, ao });
    if (destroyed) return;
    if (!result.ok) { error.textContent = describeError(result.error); return; }
    error.textContent = '';
    if (ao) { points.value = ''; }
  }

  function onSet() {
    const read = readTypedPoints(points.value);
    note.textContent = '';
    const unchanged = aoStore.get() ? ' The area of operations is unchanged.' : '';
    if (read.problem) { error.textContent = `Point ${read.problem.index + 1} ("${read.problem.text}") ${read.problem.reason}.${unchanged}`; return; }
    if (read.points.length < 2) { error.textContent = `Give two corners, or 3 or more points (${read.points.length} read).${unchanged}`; return; }
    note.textContent = read.notes.join(' ');
    save({ name: name.value, points: read.points.length === 2 ? boxAo(read.points[0], read.points[1]) : read.points });
  }
  function onView() {
    const b = map.getBounds();
    save({ name: name.value, points: boxAo({ lat: b.getSouth(), lng: b.getWest() }, { lat: b.getNorth(), lng: b.getEast() }) });
  }

  const off = aoStore.subscribe((ao) => { render(ao); if (ao) name.value = ao.name; });
  render(aoStore.get());
  const offs = ['orbat.*', 'system.*', 'unit-template.*', 'project.*'].map((t) => client.subscribe(t, () => suggestAoi()));
  let labelled = layers?.aoLabel() ?? true; // D82: the name on the outline, chosen in the Layers section
  if (layers) offs.push(layers.subscribe(() => { if (layers.aoLabel() !== labelled) { labelled = layers.aoLabel(); render(aoStore.get()); } }));
  return { ready: suggestAoi(), destroy() { destroyed = true; off(); offs.forEach((x) => x()); outline.remove(); } };
}
