// Units to place (D106): an order of battle's units as a list beside the threat model canvas. Click a
// unit, then click the spot for it: it goes into the cell clicked (the grid lays it out), or at the
// point clicked where there is no grid. The next unit not yet placed is then ready, so a formation is
// built by clicking down the list. A unit already in the template (by name) is marked and not offered.
import { el, describeError } from './dom.js';
import { orbatTree } from '../../../domain/equipment.js';
import { cellAt, cellUnits, leafName } from '../../../domain/zone-grid.js';

const key = (s) => String(s ?? '').trim().toLowerCase();
/** An order of battle unit as a template unit (what "Add to cell" copies too). */
const asTemplateUnit = (u) => ({ sidc: u.sidc, label: u.label, x: 0, y: 0, facing: 0, hvt: u.hvt === true, weapons: u.weapons ?? [],
  ...(u.details ? { details: u.details } : {}), ...(u.modifiers && Object.keys(u.modifiers).length ? { modifiers: u.modifiers } : {}) });

/** @param {{ client: object, root: HTMLElement, store: object, canvas: object, unitSelection?: object|null, prefs?: object|null, summary?: HTMLElement|null }} options */
export function mountUnitTrayView({ client, root, store, canvas, unitSelection = null, prefs = null, summary = null }) {
  let destroyed = false;
  let orbats = [];
  let armed = null; // the order-of-battle unit waiting for a click on the canvas
  let cancelPick = null;
  const doc = root.ownerDocument;

  const source = el('select', { attrs: { name: 'tray-orbat', 'aria-label': 'Order of battle' } });
  const under = el('select', { attrs: { name: 'tray-under', 'aria-label': 'Units under' } });
  const list = el('ul', { class: 'graphic-items unit-tray', dataset: { unitTray: '' }, attrs: { 'aria-label': 'Units to place' } });
  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { trayStatus: '' } });
  const alert = el('p', { class: 'alert', attrs: { role: 'alert' } });
  const stop = el('button', { attrs: { type: 'button', hidden: true }, dataset: { trayStop: '' }, text: 'Stop placing', on: { click: () => disarm('Stopped.') } });
  const body = el('div', { class: 'stack' });
  root.replaceChildren(body);
  source.addEventListener('change', () => { prefs?.set('trayOrbat', source.value); under.value = ''; disarm(); render(); });
  under.addEventListener('change', () => { disarm(); render(); });

  const orbat = () => orbats.find((o) => o.id === source.value) ?? null;
  const placedLabels = () => new Set((store.template()?.units ?? []).map((u) => key(u.label)));

  /** The units listed: the whole order of battle, or one unit and all under it, each with its depth. */
  function listed() {
    const o = orbat();
    if (!o) return [];
    const tree = orbatTree(o.units);
    const depthOf = (u) => { let d = 0; let k = key(u.label); while (tree.parent.has(k) && d < 8) { k = tree.parent.get(k); d += 1; } return d; };
    const start = under.value ? tree.byLabel.get(key(under.value)) : null;
    const below = (u) => (tree.children.get(key(u.label)) ?? []).flatMap((c) => [c, ...below(c)]);
    const units = start ? [start, ...below(start)] : o.units;
    const base = start ? depthOf(start) : 0;
    return units.map((u) => ({ unit: u, depth: Math.max(0, depthOf(u) - base) }));
  }

  function render() {
    if (destroyed) return;
    const model = store.get();
    if (!model) { body.replaceChildren(el('p', { class: 'placeholder', text: 'Select a threat model to place units in it.' })); if (summary) summary.textContent = ''; return; }
    if (!orbats.length) { body.replaceChildren(el('p', { class: 'hint', text: 'Make or import an order of battle (Map workspace, Orders of battle) to place its units here.' })); if (summary) summary.textContent = ''; return; }
    const o = orbat();
    const tree = o ? orbatTree(o.units) : null;
    const keepUnder = under.value;
    under.replaceChildren(el('option', { attrs: { value: '' }, text: 'All units' }),
      ...(o?.units ?? []).filter((u) => tree.children.has(key(u.label))).map((u) => el('option', { attrs: { value: u.label }, text: `${u.label} and its units` })));
    under.value = [...under.options].some((x) => x.value === keepUnder) ? keepUnder : '';
    const placed = placedLabels();
    const rows = listed();
    const left = rows.filter((r) => !placed.has(key(r.unit.label))).length;
    list.replaceChildren(...rows.map(({ unit, depth }) => {
      const done = placed.has(key(unit.label));
      const on = armed === unit;
      return el('li', { dataset: { trayUnit: unit.label } },
        el('button', { class: `list-row tray-row${on ? ' is-armed' : ''}${done ? ' is-placed' : ''}`, attrs: { type: 'button', disabled: done, 'aria-pressed': on ? 'true' : 'false', style: `padding-left: ${8 + depth * 14}px` },
          on: { click: () => (on ? disarm('Stopped.') : arm(unit)) } },
        el('span', { class: 'system-name', text: unit.label || unit.sidc }),
        el('span', { class: 'system-meta', text: done ? 'placed' : on ? 'click its spot' : '' })));
    }));
    stop.hidden = !armed;
    if (summary) summary.textContent = rows.length ? `${rows.length - left} of ${rows.length} placed` : '';
    if (!body.contains(list)) {
      body.replaceChildren(alert,
        el('p', { class: 'hint', text: 'Click a unit, then click where it goes on the canvas: a cell of the zone grid, or any spot where there is no grid. The next unit is then ready. Escape stops.' }),
        el('div', { class: 'position' }, el('label', { class: 'field' }, el('span', { text: 'Order of battle' }), source), el('label', { class: 'field' }, el('span', { text: 'Show' }), under)),
        el('div', { class: 'actions' }, stop), status, list);
    }
  }

  function arm(unit) {
    if (store.phased?.()) { alert.textContent = 'This COA is laid out by phase: place units in the formation.'; return; }
    cancelPick?.();
    armed = unit;
    alert.textContent = '';
    status.textContent = `Click the spot for ${unit.label} on the canvas.`;
    cancelPick = canvas.picker.request((point) => place(unit, point));
    render();
  }
  function disarm(text = '') {
    const had = armed;
    armed = null;
    const cancel = cancelPick; cancelPick = null;
    cancel?.();
    if (had && text) status.textContent = text;
    if (had) render();
  }

  async function place(unit, point) {
    cancelPick = null;
    let where = '';
    const result = await store.saveTemplate((t) => {
      const cell = t.grid ? cellAt(t.grid, point) : null;
      const added = asTemplateUnit(unit);
      if (cell) { added.cell = { zone: cell.zone.id, lane: cell.lane.id, slot: 10000 + cellUnits(t, cell.zone.id, cell.lane.id).length }; where = `${leafName(cell.zone)} · ${leafName(cell.lane)}`; } else { added.x = Math.round(point.x); added.y = Math.round(point.y); where = `${added.x}, ${added.y} m`; }
      return { ...t, units: [...t.units, added] };
    });
    if (destroyed) return;
    armed = null;
    if (!result.ok) { alert.textContent = describeError(result.error); status.textContent = ''; render(); return; }
    const placed = placedLabels();
    const rows = listed().map((r) => r.unit);
    const next = [...rows.slice(rows.indexOf(unit) + 1), ...rows.slice(0, rows.indexOf(unit))].find((u) => !placed.has(key(u.label)));
    if (next) { arm(next); status.textContent = `Placed ${unit.label} in ${where}. Now click the spot for ${next.label}.`; } else { status.textContent = `Placed ${unit.label} in ${where}. Every unit listed is placed.`; render(); }
  }

  async function loadOrbats() {
    const r = await client.ask('orbat.list');
    if (destroyed) return;
    orbats = r.ok ? r.value : [];
    const keep = source.value || prefs?.get('trayOrbat', '') || '';
    source.replaceChildren(...orbats.map((o) => el('option', { attrs: { value: o.id }, text: o.name })));
    if (orbats.some((o) => o.id === keep)) source.value = keep;
    if (armed && !orbat()?.units.includes(armed)) disarm();
    render();
  }

  const onKey = (e) => { if (e.key === 'Escape' && armed) disarm('Stopped.'); };
  doc.addEventListener('keydown', onKey);
  const offs = [
    store.subscribe((model, { switched }) => { if (switched) disarm(); render(); }),
    client.subscribe('orbat.*', () => { loadOrbats(); }),
    canvas.picker.subscribe((active) => { if (!active && armed && cancelPick) { armed = null; cancelPick = null; status.textContent = 'Stopped.'; render(); } }), // another tool took the canvas
    () => doc.removeEventListener('keydown', onKey),
  ];
  void unitSelection;

  return {
    ready: Promise.all([store.ready, loadOrbats()]).then(() => render()),
    destroy() { destroyed = true; cancelPick?.(); offs.forEach((off) => off()); },
  };
}
