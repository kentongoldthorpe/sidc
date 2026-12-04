// The Measure tool (D86): a button on the map. While it is on, clicks lay a path; every leg says
// its distance and direction (true north, and mils), and the end says the total. Nothing is saved.
//   click: add a point · double-click or Enter: end the path (the next click starts a new one)
//   Backspace: remove the last point · Esc or the button again: clear and leave
// Clicks snap like drawing does (B-2). Units and graphics do not take clicks while measuring, so a
// path can start on one. Picking and drawing turn it off, and it turns them off.
import { el } from './dom.js';
import { toolFace } from './tool-button.js';
import { measure, distanceText, legText } from '../../../domain/measure.js';
import { corridorSize } from '../../../domain/mobility.js';

const LINE = { color: '#1b1b1b', weight: 2, dashArray: '6 4', interactive: false };
const DOT = { color: '#1b1b1b', weight: 2, radius: 4, fillColor: '#ffffff', fillOpacity: 1, interactive: false };

/**
 * @param {{ L: object, map: object, snapper?: object | null, picker?: object | null, drawer?: object | null, position?: string,
 *   client?: object | null, selection?: object | null }} options  client and selection (the selected COA or layer):
 *   with both, the last leg can be kept as a mobility corridor (D87)
 * @returns {{ isActive(): boolean, start(): void, stop(): void, destroy(): void }}
 */
export function mountMeasureTool({ L, map, snapper = null, picker = null, drawer = null, position = 'topleft', client = null, selection = null }) {
  let on = false;
  let points = [];
  let cursor = null;
  let ended = false; // the path is finished: it stays shown until the next click
  let zoomWasOn = false;
  // Its own pane, above the units and their labels: a measurement is read over everything else.
  const PANE = 'measure';
  if (!map.getPane(PANE)) { const pane = map.createPane(PANE); pane.style.zIndex = '660'; pane.style.pointerEvents = 'none'; }
  const shown = L.layerGroup();
  let button = null;
  let readout = null;
  let panel = null;
  let keep = null; // the button that keeps the last leg as a mobility corridor
  let note = null;

  const plain = (ll) => ({ lat: ll.lat, lng: ll.lng });
  function at(e) {
    if (!snapper) return e.latlng;
    const snapped = snapper.snap(e.latlng, { from: points.at(-1) ?? null, event: e.originalEvent });
    snapper.show(snapped.latlng, snapped.snap);
    return snapped.latlng;
  }

  function redraw() {
    shown.clearLayers();
    const path = cursor && !ended ? [...points, cursor] : points;
    const m = measure(path.map(plain));
    if (path.length > 1) L.polyline(path, { ...LINE, pane: PANE }).addTo(shown);
    points.forEach((p) => L.circleMarker(p, { ...DOT, pane: PANE }).addTo(shown));
    // Labels are plain markers, not tooltips: a tooltip fades out, so an old leg would linger.
    const label = (at, text, total = false) => L.marker(at, { interactive: false, keyboard: false, pane: PANE,
      icon: L.divIcon({ className: `measure-label${total ? ' is-total' : ''}`, html: el('span', { text }).outerHTML, iconSize: null }) }).addTo(shown);
    for (const leg of m.legs) label([(leg.from.lat + leg.to.lat) / 2, (leg.from.lng + leg.to.lng) / 2], legText(leg));
    if (m.legs.length > 1) label(path.at(-1), `Total ${distanceText(m.total)}`, true);
    if (readout) {
      readout.textContent = m.legs.length === 0 ? 'Click the map to start.'
        : m.legs.length === 1 ? legText(m.legs[0])
          : `Total ${distanceText(m.total)} · last leg ${legText(m.legs.at(-1))}`;
    }
    if (keep) {
      const leg = measure(points.map(plain)).legs.at(-1); // a leg that was clicked, not the one to the cursor
      keep.disabled = !leg || !selection?.get();
      keep.textContent = leg ? `Add as mobility corridor (${corridorSize(leg.metres).size})` : 'Add as mobility corridor';
    }
  }

  function sync() {
    if (button) {
      toolFace(button, 'measure', on ? 'Measure on' : 'Measure');
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    if (panel) panel.hidden = !on;
    map.getContainer().classList.toggle('is-measuring', on);
  }

  function start() {
    if (on) return;
    picker?.cancel();
    drawer?.cancel();
    on = true;
    points = []; cursor = null; ended = false;
    shown.addTo(map);
    zoomWasOn = map.doubleClickZoom.enabled();
    map.doubleClickZoom.disable();
    sync();
    redraw();
  }
  function stop() {
    if (!on) return;
    on = false;
    points = []; cursor = null; ended = false;
    snapper?.hide();
    shown.clearLayers();
    shown.remove();
    if (zoomWasOn) map.doubleClickZoom.enable();
    sync();
  }

  /** Keep the last leg as a mobility corridor in the selected COA or layer: its width; the symbol lies across it. */
  async function keepCorridor() {
    const leg = measure(points.map(plain)).legs.at(-1);
    const coaId = selection?.get();
    if (!leg || !coaId || !client) return;
    const result = await client.send('graphic.add', { coaId, kind: 'mobilityCorridor', side: 'neutral', label: '', points: [leg.from, leg.to] });
    if (note) note.textContent = result.ok ? `Added: ${distanceText(leg.metres)}, ${corridorSize(leg.metres).size}.` : 'Could not add it: select a COA or layer first.';
    if (result.ok) { points = []; cursor = null; ended = false; redraw(); }
  }

  const near = (a, b) => map.latLngToContainerPoint(a).distanceTo(map.latLngToContainerPoint(b)) < 4;
  const onClick = (e) => {
    if (!on) return;
    if (ended) { points = []; ended = false; }
    points.push(at(e));
    redraw();
  };
  const onDblClick = () => {
    if (!on || ended) return;
    while (points.length > 1 && near(points.at(-1), points.at(-2))) points.pop(); // the double-click's own two clicks
    ended = true;
    cursor = null;
    snapper?.hide();
    redraw();
  };
  const onMove = (e) => { if (on && !ended) { cursor = at(e); redraw(); } };
  const onKey = (e) => {
    if (!on) return;
    if (e.key === 'Escape') stop();
    else if (e.key === 'Enter' && !ended && points.length > 1) { e.preventDefault(); ended = true; cursor = null; redraw(); }
    else if (e.key === 'Backspace' && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '')) {
      e.preventDefault();
      points.pop();
      ended = false;
      redraw();
    }
  };

  const control = L.control({ position });
  control.onAdd = () => {
    button = el('button', { class: 'snap-toggle measure-toggle', attrs: { type: 'button', 'aria-pressed': 'false' } });
    readout = el('p', { class: 'measure-readout', attrs: { role: 'status' }, dataset: { measureReadout: '' } });
    if (client && selection) {
      keep = el('button', { class: 'measure-keep', attrs: { type: 'button', disabled: true }, dataset: { measureKeep: '' }, text: 'Add as mobility corridor' });
      note = el('p', { class: 'hint', attrs: { role: 'status' }, dataset: { measureNote: '' } });
      keep.addEventListener('click', keepCorridor);
    }
    panel = el('div', { class: 'snap-panel measure-panel', attrs: { hidden: true } }, readout, keep, note,
      keep ? el('p', { class: 'hint', text: 'The last leg is kept as the corridor\'s width, in the selected COA or layer; its symbol lies across it.' }) : null,
      el('p', { class: 'hint', text: 'Click to add points. Double-click or Enter ends the line. Backspace removes the last point. Esc clears. Directions are from true north.' }));
    const box = el('div', { class: 'leaflet-bar snap-control tool-control measure-control', dataset: { measureControl: '' } }, button, panel);
    button.addEventListener('click', () => (on ? stop() : start()));
    L.DomEvent.disableClickPropagation(box);
    L.DomEvent.disableScrollPropagation(box);
    return box;
  };
  control.addTo(map);
  sync();

  const offs = [
    picker?.subscribe((active) => { if (active) stop(); }),
    drawer?.subscribe((request) => { if (request) stop(); }),
    selection?.subscribe(() => { if (on) redraw(); }),
  ];
  map.on('click', onClick);
  map.on('dblclick', onDblClick);
  map.on('mousemove', onMove);
  document.addEventListener('keydown', onKey);

  return {
    isActive: () => on,
    start,
    stop,
    destroy() {
      stop();
      offs.forEach((off) => off?.());
      map.off('click', onClick);
      map.off('dblclick', onDblClick);
      map.off('mousemove', onMove);
      document.removeEventListener('keydown', onKey);
      control.remove();
    },
  };
}
