// The area of operations (Epic 6 E6-6, D47): set it from two corners (a box square to the grid), from
// 3 or more points, or from the map view; see it outlined on the map; clear it. Items outside it are
// flagged in the units list, the COA's panel, the unit editor and update previews (never refused).
import { el, describeError } from './dom.js';
import { boxAo } from '../../../domain/area-of-operations.js';
import { toMgrs } from '../../../domain/mgrs.js';
import { readTypedPoints } from '../../../domain/typed-points.js';

/**
 * @param {{ client: object, root: HTMLElement, L: object, map: object, aoStore: object }} options
 */
export function mountAoView({ client, root, L, map, aoStore }) {
  let destroyed = false;
  const outline = L.layerGroup().addTo(map);
  const summary = el('p', { dataset: { aoSummary: '' } });
  const name = el('input', { attrs: { name: 'ao-name', autocomplete: 'off', maxlength: 60, placeholder: 'e.g. AO IRON' } });
  const points = el('textarea', { attrs: { name: 'ao-points', rows: 3, spellcheck: 'false', placeholder: '18S UJ 2000 0000\n18S UJ 3000 1000' } });
  const error = el('p', { class: 'field-error', attrs: { role: 'alert' } });
  const note = el('p', { class: 'hint', dataset: { aoNote: '' } });
  const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
  const zoomButton = el('button', { attrs: { type: 'button', hidden: true }, dataset: { zoomAo: '' }, text: 'Zoom to it', on: { click: () => { const ao = aoStore.get(); if (ao?.points?.length) map.fitBounds(L.latLngBounds(ao.points.map((p) => [p.lat, p.lng])), { padding: [24, 24], animate: false }); } } });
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
    el('p', { class: 'hint', text: 'Units, lines and areas outside it are flagged ⚠, never refused: a point far outside is usually a mistyped grid.' })));

  function render(ao) {
    outline.clearLayers();
    zoomButton.hidden = !ao;
    if (!ao) { summary.textContent = 'Not set.'; return; }
    summary.textContent = `${ao.name || 'Set'}: ${ao.points.length} corners, the first at ${toMgrs(ao.points[0], 2) ?? 'outside MGRS'}.`;
    const poly = L.polygon(ao.points.map((p) => [p.lat, p.lng]), { className: 'ao-outline', interactive: false, fill: false, weight: 2.5, dashArray: '10 6' }).addTo(outline);
    if (ao.name) poly.bindTooltip(ao.name, { permanent: true, direction: 'center', className: 'ao-label', interactive: false });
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
  return { destroy() { destroyed = true; off(); outline.remove(); } };
}
