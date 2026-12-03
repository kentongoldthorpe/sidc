// The Layers section (Epic 8, D52): the project's own graphics (an event template, obstacles,
// boundaries), drawn under every COA. A layer is edited like a COA: select it, then draw in
// Lines & areas. Each can be hidden on this map, and kept off slides and printed overlays.
// The layers are drawn on the map by mountLayersOnMap, below the selected COA's own graphics.
import { el, describeError } from './dom.js';
import { MAP_SPACE, shapeLayer, symbolLayers, addLabel } from './drawing.js';
import { rangeToggles } from './range-toggles.js';

/** Every point of a COA or layer (its units, the corners of its lines and areas, the centres of its rings): what a zoom must show. */
export const pointsOf = (coa) => [...(coa.symbols ?? []).map((s) => s.position), ...(coa.graphics ?? []).flatMap((g) => g.points ?? (g.center ? [g.center] : []))].filter(Boolean);

/**
 * @param {{ client: object, root: HTMLElement, layers: ReturnType<import('../layers-store.js').createLayersStore>,
 *           selection: object, summary?: HTMLElement|null }} options
 */
export function mountLayersView({ client, root, layers, selection, summary = null, onZoom = null }) {
  let destroyed = false;
  let renaming = null;
  const alert = el('p', { class: 'alert', attrs: { role: 'alert' } });
  const list = el('ul', { class: 'graphic-items', dataset: { layers: '' }, attrs: { 'aria-label': 'Layers' } });
  // Labels (D82): the selected COA's own units and graphics; each layer has its own below.
  const coaLabels = el('input', { attrs: { type: 'checkbox', name: 'coa-labels', 'aria-label': 'Show the names of the selected COA\'s units and graphics on the map' }, on: { change: () => layers.setCoaLabels(coaLabels.checked) } });
  const aoLabel = el('input', { attrs: { type: 'checkbox', name: 'ao-label', 'aria-label': 'Show the name of the area of operations on the map' }, on: { change: () => layers.setAoLabel(aoLabel.checked) } });
  const aoRow = el('label', { class: 'check', dataset: { aoLabel: '' } }, aoLabel, el('span', { text: 'Label on the area of operations' }));
  const coaGrid = el('input', { attrs: { type: 'checkbox', name: 'coa-grid', 'aria-label': 'Show the selected COA\'s zone grid on the map' }, on: { change: () => layers.setZoneGrid(coaGrid.checked) } });
  const gridRow = el('label', { class: 'check', dataset: { coaGrid: '' } }, coaGrid, el('span', { text: 'Zone grid on the selected COA (its zones and lane lines)' }));
  const coaRow = el('label', { class: 'check', dataset: { coaLabels: '' } }, coaLabels, el('span', { text: 'Labels on the selected COA (its units and graphics)' }));
  const name = el('input', { attrs: { name: 'layer-name', autocomplete: 'off', maxlength: 120, placeholder: 'e.g. EVENT TEMP', 'aria-label': 'New layer name' } });
  const form = el('form', { class: 'row new-coa-row', attrs: { novalidate: true }, on: { submit: onCreate } }, name, el('button', { class: 'primary', attrs: { type: 'submit' }, text: 'Add layer' }));
  const confirmText = el('p', {});
  let pendingDelete = null;
  const dialog = el('dialog', { class: 'confirm', attrs: { 'aria-label': 'Delete layer' } }, confirmText,
    el('div', { class: 'actions' },
      el('button', { attrs: { type: 'button' }, text: 'Cancel', on: { click: () => dialog.close() } }),
      el('button', { class: 'danger', attrs: { type: 'button' }, text: 'Delete', on: { click: onConfirmDelete } })));
  root.replaceChildren(el('div', { class: 'stack' },
    el('p', { class: 'hint', text: 'The project\'s own lines, areas and points (an event template, obstacles, boundaries), drawn under every COA. Select a layer to draw in it.' }),
    el('p', { class: 'hint', text: 'Labels off draws the symbols and graphics without their names. Nothing is removed.' }),
    coaRow, gridRow, aoRow, el('p', { class: 'hint', text: 'Range rings shown, by type of fires (here and on the threat-model canvas):' }), rangeToggles({ layers }).element, alert, list, form, dialog));

  function render() {
    const all = layers.get();
    coaLabels.checked = layers.coaLabels();
    coaGrid.checked = layers.zoneGrid();
    aoLabel.checked = layers.aoLabel();
    if (summary) summary.textContent = all.length ? `${all.length} layer${all.length === 1 ? '' : 's'}` : '';
    if (!all.length) { list.replaceChildren(el('li', { class: 'hint', text: 'No layers yet.' })); return; }
    list.replaceChildren(...all.map((l) => {
      const editing = selection.get() === l.id;
      const shown = el('input', { attrs: { type: 'checkbox', name: 'layer-shown', 'aria-label': `Show ${l.name} on the map` } });
      shown.checked = layers.isShown(l.id);
      shown.addEventListener('change', () => layers.setShown(l.id, shown.checked));
      const labels = el('input', { attrs: { type: 'checkbox', name: 'layer-labels', 'aria-label': `Show the names in ${l.name} on the map` } });
      labels.checked = layers.labelsShown(l.id);
      labels.addEventListener('change', () => layers.setLabels(l.id, labels.checked));
      const slides = el('input', { attrs: { type: 'checkbox', name: 'layer-slides', 'aria-label': `Put ${l.name} on slides and overlays` } });
      slides.checked = l.layer?.slides !== false;
      slides.addEventListener('change', () => update(l, { layer: { slides: slides.checked } }));
      const head = renaming === l.id
        ? renameField(l)
        : el('button', { class: 'coa-select', attrs: { type: 'button', 'aria-current': editing ? 'true' : null }, on: { click: () => selection.set(editing ? null : l.id) } },
          el('span', { class: 'coa-name', dataset: { layerName: '' }, text: l.name }),
          el('span', { class: 'coa-meta', text: `${l.graphics.length} item${l.graphics.length === 1 ? '' : 's'}${editing ? ' · editing' : ''}` }));
      return el('li', { class: `coa-item${editing ? ' is-selected' : ''}`, dataset: { layerId: l.id } },
        head,
        el('div', { class: 'coa-actions' },
          el('label', { class: 'check' }, shown, el('span', { text: 'Map' })),
          el('label', { class: 'check' }, labels, el('span', { text: 'Labels' })),
          el('label', { class: 'check' }, slides, el('span', { text: 'Slides' })),
          onZoom && pointsOf(l).length ? el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Zoom to ${l.name}` }, dataset: { zoomLayer: '' }, text: 'Zoom', on: { click: () => onZoom(pointsOf(l)) } }) : null,
          el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Rename ${l.name}` }, text: 'Rename', on: { click: () => { renaming = l.id; render(); } } }),
          el('button', { class: 'link danger', attrs: { type: 'button', 'aria-label': `Delete ${l.name}` }, text: 'Delete', on: { click: () => askDelete(l) } })));
    }));
  }

  function renameField(l) {
    const input = el('input', { attrs: { name: 'layer-rename', 'aria-label': `New name for ${l.name}`, maxlength: 120 } });
    input.value = l.name;
    const save = () => { renaming = null; update(l, { name: input.value }); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') { renaming = null; render(); } });
    setTimeout(() => input.focus(), 0);
    return el('div', { class: 'rename' }, input, el('div', { class: 'rename-actions' },
      el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Save', on: { click: save } }),
      el('button', { attrs: { type: 'button' }, text: 'Cancel', on: { click: () => { renaming = null; render(); } } })));
  }

  async function update(l, changes) {
    const r = await client.send('coa.update', { coaId: l.id, ...changes });
    if (destroyed) return;
    alert.textContent = r.ok ? '' : describeError(r.error);
    if (!r.ok) render();
  }

  async function onCreate(e) {
    e.preventDefault();
    const r = await client.send('coa.create', { name: name.value, layer: { slides: true } });
    if (destroyed) return;
    if (!r.ok) { alert.textContent = describeError(r.error); return; }
    alert.textContent = '';
    name.value = '';
    selection.set(r.value.id); // draw in it at once
  }

  function askDelete(l) {
    pendingDelete = l;
    confirmText.textContent = `Delete the layer ${l.name} and its ${l.graphics.length} item${l.graphics.length === 1 ? '' : 's'}? Undo cannot bring a deleted layer back; the workbook you saved still has it.`;
    dialog.showModal();
  }
  async function onConfirmDelete() {
    dialog.close();
    const l = pendingDelete;
    pendingDelete = null;
    if (!l) return;
    const latest = await client.ask('coa.get', { coaId: l.id });
    if (destroyed || !latest.ok) return;
    if (selection.get() === l.id) selection.set(null);
    const r = await client.send('coa.delete', { coaId: l.id, expectedRevision: latest.value.revision });
    if (!destroyed && !r.ok) alert.textContent = describeError(r.error);
  }

  const offLayers = layers.subscribe(render);
  const offSelection = selection.subscribe(render);
  render();
  return { ready: layers.ready, destroy() { destroyed = true; offLayers(); offSelection(); } };
}

/**
 * Draw the shown layers on the map, under the COA graphics, except the one being edited (that one
 * is drawn, editable, by the graphics layer). Not interactive.
 */
export function mountLayersOnMap({ L, map, layers, selection }) {
  const pane = map.getPane('project-layers') ?? map.createPane('project-layers');
  pane.style.zIndex = '390'; // under the COA's own graphics (overlayPane, 400)
  const group = L.layerGroup().addTo(map);
  const doc = map.getContainer().ownerDocument;
  function draw() {
    group.clearLayers();
    for (const l of layers.get()) {
      if (l.id === selection.get() || !layers.isShown(l.id)) continue;
      for (const g of l.graphics) {
        const layer = shapeLayer(L, g, MAP_SPACE, { pane: 'project-layers', interactive: false, opacity: 0.85 });
        group.addLayer(layer);
        // An avenue of approach's arrow, a mobility corridor's symbol (D87).
        for (const part of symbolLayers(L, g, MAP_SPACE, { pane: 'project-layers', interactive: false, opacity: 0.85, weight: 2.5, className: `layer-symbol graphic-${g.kind}` })) group.addLayer(part);
        if (layers.labelsShown(l.id)) addLabel(L, group, layer, g, MAP_SPACE, doc);
      }
    }
  }
  const off = layers.subscribe(draw);
  const offSel = selection.subscribe(draw);
  draw();
  return { ready: layers.ready, destroy() { off(); offSel(); group.remove(); } };
}
