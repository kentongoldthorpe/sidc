// Zone grid panel (D59): the template's zones front to back crossed by lanes, each named and sized,
// split into parts, reordered, and turned to face the way it will lie on the map; and the cell shown
// (picked here or by a click on the canvas) with its units, their order, its own arrangement, and
// units added from an order of battle or from the template. Every change goes through the store as a
// new template (threat-model.set-template); the domain lays the units out (zone-grid.js).
import { el, describeError } from './dom.js';
import {
  BAND_NAME_MAX, MAX_ARRANGE, MAX_BANDS, MAX_SIZE, MIN_SIZE, addBand, arrange, arrangementOf, assign, bandSize, cellUnits, cells, createGrid, joinBand, layout, leafName, leaves, moveBand, moveInCell, removeBand, renameBand, resizeBand, reverse, setFacing, splitBand, unassign, withGrid,
} from '../../../domain/zone-grid.js';
import { orbatTree } from '../../../domain/equipment.js';
import { taskOrganisation, templateAsShown } from '../../../domain/task-org.js';
import { coverageChecks, suggestCells, placeAllForCoverage, isSupportByFire } from '../../../domain/coverage.js';
import { distanceText } from './template-canvas.js';

const FACINGS = Object.freeze([[0, 'Up'], [90, 'Right'], [180, 'Down'], [270, 'Left']]);
const AXIS_WORDS = Object.freeze({ zones: { one: 'zone', title: 'Zones, front to back' }, lanes: { one: 'lane', title: 'Lanes, left to right (facing the front)' } });

/** @param {{ client: object, root: HTMLElement, store: object, cellSelection: object, summary?: HTMLElement|null }} options */
export function mountZoneGridView({ client, root, store, cellSelection, summary = null }) {
  let destroyed = false;
  let orbats = []; // as stored: what a unit added to a cell is copied from
  let shownOrbats = []; // with what each unit's type gives it (D66): what is worked out from
  let systems = [];
  let ids = 0;
  const newId = (p) => `${p}${Date.now().toString(36)}${(ids += 1)}`;

  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { gridStatus: '' } });
  const alert = el('p', { class: 'alert', attrs: { role: 'alert' } });
  const body = el('div', { class: 'stack' });
  root.replaceChildren(el('div', { class: 'stack' }, alert, body, status));
  const say = (text) => { status.textContent = text; alert.textContent = ''; };

  /** Apply a change to the template; say what happened. */
  async function change(fn, done) {
    const result = await store.saveTemplate(fn);
    if (destroyed) return false;
    if (!result.ok) { alert.textContent = (result.error.details?.problems ?? []).map((p) => `${p.field}: ${p.reason}`).join('; ') || describeError(result.error); return false; }
    say(done ?? '');
    return true;
  }

  const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
  const number = (name, value, label) => el('input', { attrs: { name, type: 'number', min: MIN_SIZE, max: MAX_SIZE, step: 100, value: String(value), 'aria-label': label, inputmode: 'numeric' } });
  const button = (text, onClick, attrs = {}) => el('button', { class: 'link', attrs: { type: 'button', ...attrs }, text, on: { click: onClick } });

  function renderCreate() {
    const zones = el('input', { attrs: { name: 'grid-zones', type: 'number', min: 1, max: MAX_BANDS, value: '5' } });
    const lanes = el('input', { attrs: { name: 'grid-lanes', type: 'number', min: 1, max: MAX_BANDS, value: '3' } });
    const zoneSize = number('grid-zone-size', 3000, 'Zone depth (m)');
    const laneSize = number('grid-lane-size', 3000, 'Lane width (m)');
    const facing = el('select', { attrs: { name: 'grid-facing' } }, ...FACINGS.map(([v, t]) => el('option', { attrs: { value: String(v) }, text: t })));
    const make = () => change((t) => layout({ ...t, grid: createGrid({ zones: Number(zones.value), lanes: Number(lanes.value), zoneSize: Number(zoneSize.value), laneSize: Number(laneSize.value), facing: Number(facing.value) }, newId) }),
      'Zone grid made. Click a cell on the canvas (or pick it below) to put units in it.');
    body.replaceChildren(
      el('p', { class: 'hint', text: 'Lay the template out as zones front to back (five: ATP 7-100.3’s defensive zones) crossed by lanes. Each can be renamed, resized and split; units go in the cells, arranged on each cell’s own grid. Build it facing the way it will lie on the map: placed at bearing 0, it lands as drawn, centred on the point you pick.' }),
      el('div', { class: 'position' }, field('Zones (front to back)', zones), field('Lanes', lanes)),
      el('div', { class: 'position' }, field('Zone depth (m)', zoneSize), field('Lane width (m)', laneSize)),
      field('Front faces', facing),
      el('div', { class: 'actions' }, el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { makeGrid: '' }, text: 'Make zone grid', on: { click: make } })));
  }

  // Groups the person opened or closed stay so across redraws (D61).
  const open = new Map([['zones', true], ['lanes', true], ['cell', true]]);
  const group = (name, title, dataset, ...children) => {
    const d = el('details', { class: 'group grid-group', dataset }, el('summary', { text: title }), ...children);
    d.open = open.get(name) ?? true;
    d.addEventListener('toggle', () => open.set(name, d.open));
    return d;
  };

  /** One line per zone or lane: its name, its size, and an actions menu (D61). */
  function bandRows(t, axis) {
    const grid = t.grid;
    const words = AXIS_WORDS[axis];
    const row = (band, { part = false, first, last } = {}) => {
      const name = el('input', { attrs: { name: `${axis}-name`, value: band.name, maxlength: BAND_NAME_MAX, 'aria-label': `${words.one} name` }, dataset: { band: band.id } });
      name.addEventListener('change', () => change((x) => renameBand(x, axis, band.id, name.value.trim()), `Renamed to ${name.value.trim()}.`));
      const whole = !part && band.parts?.length;
      const size = number(`${axis}-size`, bandSize(band), `${band.name}: size in metres`);
      if (whole) size.title = 'The parts together: resizing scales them';
      size.addEventListener('change', () => change((x) => resizeBand(x, axis, band.id, Number(size.value)), `${band.name}: ${distanceText(Number(size.value))}.`));
      const actions = [
        ['up', axis === 'zones' ? 'Move forward' : 'Move left', !first, () => change((x) => moveBand(x, axis, band.id, -1))],
        ['down', axis === 'zones' ? 'Move back' : 'Move right', !last, () => change((x) => moveBand(x, axis, band.id, 1))],
        ...(part ? [] : whole ? [['join', 'Join its parts', true, () => change((x) => joinBand(x, axis, band.id), `${band.name} is whole again.`)]]
          : [['split', 'Split in 2', true, () => change((x) => splitBand(x, axis, band.id, 2, newId), `${band.name} split in 2.`)]]),
        ['add', part ? 'Add a part after it' : `Add a ${words.one} after it`, true, () => change((x) => addBand(x, axis, { afterId: band.id }, newId))],
        ['remove', 'Remove', part || grid[axis].length > 1, () => change((x) => removeBand(x, axis, band.id), `Removed ${band.name}; its units left the grid.`)],
      ];
      const menu = el('select', { class: 'band-actions', attrs: { name: `${axis}-actions`, 'aria-label': `Actions for ${band.name}` }, dataset: { bandActions: band.id } },
        el('option', { attrs: { value: '', hidden: true }, text: '⋯' }),
        ...actions.map(([value, text, enabled]) => el('option', { attrs: { value, ...(enabled ? {} : { disabled: true }) }, text })));
      menu.addEventListener('change', () => { const a = actions.find(([v]) => v === menu.value); menu.value = ''; a?.[3](); });
      return el('li', { class: `grid-band${part ? ' is-part' : ''}`, dataset: { bandRow: band.id } },
        el('div', { class: 'band-line' }, name, size, el('span', { class: 'hint', text: 'm' }), menu),
        whole ? el('ul', { class: 'grid-parts' }, ...band.parts.map((p, k) => row(p, { part: true, first: k === 0, last: k === band.parts.length - 1 }))) : null);
    };
    const total = grid[axis].reduce((n, b) => n + bandSize(b), 0);
    return group(axis, `${words.title} · ${leaves(grid[axis]).length}, ${distanceText(total)}`, { gridAxis: axis },
      el('ul', { class: 'grid-bands' }, ...grid[axis].map((b, k) => row(b, { first: k === 0, last: k === grid[axis].length - 1 }))));
  }

  /** A unit's other actions in a cell: take it out of the grid, or remove it. */
  const unitMenu = (u) => {
    const menu = el('select', { class: 'band-actions', attrs: { name: 'cell-unit-actions', 'aria-label': `Actions for ${u.label}` }, dataset: { unitActions: u.id } },
      el('option', { attrs: { value: '', hidden: true }, text: '⋯' }),
      el('option', { attrs: { value: 'out' }, text: 'Take out of the grid (move it freely)' }),
      el('option', { attrs: { value: 'remove' }, text: 'Remove from the template' }));
    menu.addEventListener('change', () => {
      const v = menu.value; menu.value = '';
      if (v === 'out') change((x) => unassign(x, u.id), `${u.label} is out of the grid: move it freely.`);
      if (v === 'remove') change((x) => ({ ...x, units: x.units.filter((y) => y.id !== u.id) }), `Removed ${u.label}.`);
    });
    return menu;
  };

  /** What a unit does in its cell and why (D67): typed here or in the workbook's TM_…_units sheet. */
  const taskLine = (u) => {
    const input = (key, max, placeholder, label) => {
      const i = el('input', { class: `unit-${key}`, attrs: { name: `cell-unit-${key}`, value: u[key] ?? '', maxlength: max, placeholder, autocomplete: 'off', 'aria-label': `${label}: ${u.label}` } });
      i.addEventListener('change', () => change((x) => ({ ...x, units: x.units.map((y) => { if (y.id !== u.id) return y; const { [key]: _old, ...rest } = y; return i.value.trim() ? { ...rest, [key]: i.value.trim() } : rest; }) }), `${u.label}: ${key} ${i.value.trim() ? 'set' : 'cleared'}.`));
      return i;
    };
    return el('div', { class: 'band-line task-line' }, input('task', 60, 'task', 'Task'), input('purpose', 160, 'purpose', 'Purpose'));
  };

  const stateText = (o) => (!o ? '' : o.state === 'hq' ? ' · HQ only' : o.amplifier ? ` ${o.amplifier}` : '');

  /** Every order-of-battle unit with a unit in the template: placed, inside a placed one, or missing (D60). */
  function accounting(t) {
    const { accounting: rows } = taskOrganisation(t.units, shownOrbats);
    if (!rows.length) return null;
    return el('div', { class: 'stack', dataset: { gridAccounting: '' } }, ...rows.map((a) => {
      const count = (s) => a.rows.filter((r) => r.status === s);
      const missing = count('missing');
      return el('p', { class: missing.length ? 'hint is-warning' : 'hint', text: `${a.orbat}: ${count('placed').length} placed, ${count('inside').length} inside a placed unit, ${missing.length} missing${missing.length ? ` (${missing.slice(0, 8).map((r) => r.label).join(', ')}${missing.length > 8 ? ', …' : ''})` : ''}.` });
    }));
  }

  /**
   * Coverage (D65): units outside every air defence ring, key points out of every fires ring, and for
   * each air defence and fires unit the cell where it covers the most; or all of them placed at once.
   * Worked out on the units as shown, with the rings their equipment gives them (D63).
   */
  function coverage(t) {
    const shown = templateAsShown(t, shownOrbats, { systems });
    const r = coverageChecks(shown);
    const movers = shown.units.filter(isSupportByFire);
    const anyRings = shown.units.some((u) => (u.weapons ?? []).some((w) => w.role === 'airDefence' || w.role === 'indirect'));
    const names = (list, f) => `${list.slice(0, 6).map(f).join(', ')}${list.length > 6 ? ', …' : ''}`;
    const lines = [];
    if (!anyRings) lines.push(el('p', { class: 'hint', text: 'No unit here has air defence or indirect-fire rings. Rings come from equipment and the Systems catalogue.' }));
    else {
      lines.push(el('p', { class: r.uncoveredUnits.length ? 'hint is-warning' : 'hint', dataset: { coverageAd: '' },
        text: !r.hasAirDefence ? 'No air defence: every unit is uncovered.' : r.uncoveredUnits.length ? `Outside air defence: ${names(r.uncoveredUnits, (u) => u.label || u.sidc)}.` : 'Every unit is under air defence.' }));
      lines.push(el('p', { class: r.uncoveredPoints.length ? 'hint is-warning' : 'hint', dataset: { coverageFires: '' },
        text: !r.points.length ? 'No key points yet: add key terrain, decision points, objectives or NAIs/TAIs for fires to cover.' : r.uncoveredPoints.length ? `Out of fires range: ${names(r.uncoveredPoints, (p) => p.label)}.` : `Fires reach every key point (${r.points.length}).` }));
      const moves = movers.map((u) => ({ u, best: suggestCells(shown, u.id, { limit: 1 })[0] })).filter(({ best }) => best && !best.here && best.units + best.points * 2 > 0);
      if (moves.length) {
        lines.push(el('ul', { class: 'graphic-items', dataset: { coverageMoves: '' } }, ...moves.map(({ u, best }) => el('li', { dataset: { coverageMove: u.id } },
          el('div', { class: 'list-row' }, el('span', { class: 'unit-label', text: `${u.label || u.sidc} → ${best.name}` }),
            el('span', { class: 'system-meta', text: [best.units > 0 ? `+${best.units} under AD` : '', best.points > 0 ? `+${best.points} in range` : '', best.units < 0 ? `${best.units} under AD` : '', best.points < 0 ? `${best.points} in range` : ''].filter(Boolean).join(', ') }),
            el('span', { class: 'actions' }, button('Move there', () => change((x) => assign(x, [u.id], { zone: best.zone, lane: best.lane }), `${u.label} moved to ${best.name}.`))))))));
        lines.push(el('div', { class: 'actions' }, el('button', { attrs: { type: 'button' }, dataset: { placeForCoverage: '' }, text: 'Place all for coverage', on: { click: placeAll } })));
      } else lines.push(el('p', { class: 'hint', text: movers.length ? 'No move of an air defence or fires unit covers more without uncovering something else.' : 'No air defence or fires unit to move (by its symbol).' }));
    }
    return group('coverage', `Coverage${anyRings ? ` · ${r.uncoveredUnits.length + r.uncoveredPoints.length} gap${r.uncoveredUnits.length + r.uncoveredPoints.length === 1 ? '' : 's'}` : ''}`, { gridCoverage: '' }, ...lines);
  }

  /** A generated layout: every air defence and fires unit to its best cell; the others stay. */
  function placeAll() {
    let moved = [];
    change((x) => {
      const result = placeAllForCoverage(templateAsShown(x, shownOrbats, { systems }));
      moved = result.moved;
      const cellOf = new Map(result.template.units.map((u) => [u.id, u.cell]));
      return withGrid({ ...x, units: x.units.map((u) => (cellOf.get(u.id) ? { ...u, cell: cellOf.get(u.id) } : u)) }, (g) => g);
    }).then((ok) => { if (ok) say(moved.length ? `Moved ${moved.map((m) => `${m.label} to ${m.to}`).join('; ')}.` : 'Already placed for the best coverage.'); });
  }

  function renderCell(t) {
    const grid = t.grid;
    const all = cells(grid);
    const key = all.some((c) => c.key === cellSelection.get()) ? cellSelection.get() : all[0].key;
    const cell = all.find((c) => c.key === key);
    const pick = el('select', { attrs: { name: 'grid-cell', 'aria-label': 'Cell' } }, ...all.map((c) => el('option', { attrs: { value: c.key }, text: `${leafName(c.zone)} · ${leafName(c.lane)}` })));
    pick.value = key;
    pick.addEventListener('change', () => cellSelection.set(pick.value));
    const inCell = cellUnits(t, cell.zone.id, cell.lane.id);
    const org = taskOrganisation(t.units, shownOrbats); // D60: (-), (+), HQ
    const shape = arrangementOf(grid, key, inCell.length, cell.width, cell.depth);
    const set = grid.cells?.[key]; // what was asked for; rows grow to fit more units
    const auto = el('input', { attrs: { type: 'checkbox', name: 'grid-auto', ...(shape.auto ? { checked: true } : {}) } });
    const rows = el('input', { attrs: { name: 'grid-rows', type: 'number', min: 1, max: MAX_ARRANGE, value: String(set?.rows ?? shape.rows), 'aria-label': 'Rows in the cell' } });
    const cols = el('input', { attrs: { name: 'grid-cols', type: 'number', min: 1, max: MAX_ARRANGE, value: String(set?.cols ?? shape.cols), 'aria-label': 'Columns in the cell' } });
    rows.disabled = cols.disabled = shape.auto;
    const setShape = () => change((x) => arrange(x, key, auto.checked ? null : { rows: Number(rows.value), cols: Number(cols.value) }));
    auto.addEventListener('change', setShape); rows.addEventListener('change', setShape); cols.addEventListener('change', setShape);

    const list = el('ol', { class: 'graphic-items', dataset: { cellUnits: '' } }, ...inCell.map((u, i) => el('li', { dataset: { cellUnit: u.id } },
      el('div', { class: 'list-row' }, el('span', { class: 'unit-label', text: `${u.label || u.sidc}${stateText(org.units.get(u.id))}` }),
        el('span', { class: 'actions' },
          button('↑', () => change((x) => moveInCell(x, u.id, -1)), { 'aria-label': `Earlier: ${u.label}`, ...(i === 0 ? { disabled: true } : {}) }),
          button('↓', () => change((x) => moveInCell(x, u.id, 1)), { 'aria-label': `Later: ${u.label}`, ...(i === inCell.length - 1 ? { disabled: true } : {}) }),
          unitMenu(u))),
      taskLine(u))));

    // Add: from an order of battle (a unit, or with every unit under it), or a template unit not in a cell.
    const source = el('select', { attrs: { name: 'grid-orbat', 'aria-label': 'Order of battle' } }, ...orbats.map((o) => el('option', { attrs: { value: o.id }, text: o.name })));
    const unitPick = el('select', { attrs: { name: 'grid-orbat-unit', 'aria-label': 'Unit' } });
    const fillUnits = () => {
      const o = orbats.find((x) => x.id === source.value);
      const depth = new Map();
      if (o) { const tree = orbatTree(o.units); for (const u of o.units) { let d = 0; let k = u.label.trim().toLowerCase(); while (tree.parent.has(k) && d < 6) { k = tree.parent.get(k); d += 1; } depth.set(u, d); } }
      unitPick.replaceChildren(...(o?.units ?? []).map((u, i) => el('option', { attrs: { value: String(i) }, text: `${'· '.repeat(depth.get(u) ?? 0)}${u.label || u.sidc}` })));
    };
    source.addEventListener('change', fillUnits);
    fillUnits();
    const fromOrbat = (withUnder) => {
      const o = orbats.find((x) => x.id === source.value);
      const u = o?.units[Number(unitPick.value)];
      if (!u) return;
      let picked = [u];
      if (withUnder) {
        const tree = orbatTree(o.units);
        const under = (x) => (tree.children.get(x.label.trim().toLowerCase()) ?? []).flatMap((c) => [c, ...under(c)]);
        picked = [u, ...under(u)];
      }
      const added = picked.map((x, i) => ({ sidc: x.sidc, label: x.label, x: 0, y: 0, facing: 0, hvt: x.hvt === true, weapons: x.weapons ?? [], ...(x.details ? { details: x.details } : {}), ...(x.modifiers && Object.keys(x.modifiers).length ? { modifiers: x.modifiers } : {}), cell: { zone: cell.zone.id, lane: cell.lane.id, slot: 10000 + i } }));
      change((x) => ({ ...x, units: [...x.units, ...added] }), `Added ${picked.length === 1 ? u.label : `${picked.length} units`} to ${leafName(cell.zone)} · ${leafName(cell.lane)}.`);
    };
    const loose = t.units.filter((u) => !u.cell);
    const loosePick = el('select', { attrs: { name: 'grid-loose', 'aria-label': 'Template unit not in a cell' } }, ...loose.map((u) => el('option', { attrs: { value: u.id }, text: u.label || u.sidc })));

    return group('cell', `Cell · ${leafName(cell.zone)} · ${leafName(cell.lane)}`, { gridCell: key },
      field('Cell (or click one on the canvas)', pick),
      el('p', { class: 'hint', dataset: { cellShape: '' }, text: `${distanceText(cell.width)} wide × ${distanceText(cell.depth)} deep · ${inCell.length} unit${inCell.length === 1 ? '' : 's'}${inCell.length ? `, laid out ${shape.rows} × ${shape.cols}` : ''}${set && shape.rows > set.rows ? ' (more rows to fit them all)' : ''}` }),
      el('div', { class: 'cell-arrange' }, el('label', { class: 'check' }, auto, el('span', { text: 'Arrange to fit' })),
        el('label', { class: 'inline-field' }, el('span', { text: 'Rows' }), rows), el('label', { class: 'inline-field' }, el('span', { text: 'Columns' }), cols)),
      list,
      orbats.length
        ? el('div', { class: 'stack' }, el('div', { class: 'position' }, field('From order of battle', source), field('Unit', unitPick)),
          el('div', { class: 'actions' }, el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { addToCell: '' }, text: 'Add to cell', on: { click: () => fromOrbat(false) } }),
            el('button', { attrs: { type: 'button' }, text: 'Add with its units', on: { click: () => fromOrbat(true) } })))
        : el('p', { class: 'hint', text: 'Make an order of battle (map workspace) to add its units here.' }),
      loose.length ? el('div', { class: 'row new-coa-row' }, loosePick, el('button', { attrs: { type: 'button' }, text: 'Put in cell', on: { click: () => change((x) => assign(x, [loosePick.value], { zone: cell.zone.id, lane: cell.lane.id })) } })) : null);
  }

  function render() {
    const model = store.get();
    const t = model ? store.template() : null;
    if (!t) { body.replaceChildren(el('p', { class: 'placeholder', text: 'Select or create a threat model to give it a zone grid.' })); if (summary) summary.textContent = ''; return; }
    if (!t.grid) { renderCreate(); if (summary) summary.textContent = ''; return; }
    const grid = t.grid;
    const width = grid.lanes.reduce((n, b) => n + bandSize(b), 0);
    const depth = grid.zones.reduce((n, b) => n + bandSize(b), 0);
    const nCells = cells(grid).length;
    if (summary) summary.textContent = `${leaves(grid.zones).length} × ${leaves(grid.lanes).length}`;
    const facing = el('select', { attrs: { name: 'grid-facing' } }, ...FACINGS.map(([v, text]) => el('option', { attrs: { value: String(v) }, text })), el('option', { attrs: { value: 'other' }, text: 'Other (degrees)' }));
    const degrees = el('input', { attrs: { name: 'grid-facing-degrees', type: 'number', min: 0, max: 359, value: String(grid.facing), 'aria-label': 'Front faces (degrees clockwise from up)' } });
    const known = FACINGS.some(([v]) => v === grid.facing);
    facing.value = known ? String(grid.facing) : 'other';
    degrees.hidden = known;
    facing.addEventListener('change', () => { if (facing.value === 'other') { degrees.hidden = false; degrees.focus(); } else change((x) => setFacing(x, Number(facing.value)), `The front faces ${facing.selectedOptions[0].text.toLowerCase()}.`); });
    degrees.addEventListener('change', () => change((x) => setFacing(x, Number(degrees.value))));
    body.replaceChildren(
      el('p', { class: 'hint', dataset: { gridSize: '' }, text: `${distanceText(width)} wide × ${distanceText(depth)} deep · ${nCells} cells · centred on the reference point.` }),
      el('div', { class: 'position' }, field('Front faces', facing), degrees),
      el('div', { class: 'actions' },
        button('Turn 90°', () => change((x) => setFacing(x, x.grid.facing + 90))),
        button('Reverse front and rear', () => change((x) => reverse(x), 'Front and rear reversed.'))),
      accounting(t),
      coverage(t),
      bandRows(t, 'zones'), bandRows(t, 'lanes'),
      renderCell(t),
      el('div', { class: 'actions' }, button('Remove zone grid', () => { if (root.ownerDocument.defaultView.confirm('Remove the zone grid? Its units stay where they are.')) change((x) => withGrid(x, () => null), 'Zone grid removed; the units stay where they are.'); }, { class: 'link danger' })));
  }

  async function loadOrbats() {
    const [r, s, shown] = await Promise.all([client.ask('orbat.list'), client.ask('system.list'), client.ask('orbat.list', { resolved: true })]);
    if (destroyed) return;
    orbats = r.ok ? r.value : [];
    shownOrbats = shown.ok ? shown.value : orbats;
    systems = s.ok ? s.value : [];
    render();
  }

  const offs = [
    store.subscribe(() => render()),
    cellSelection.subscribe(() => render()),
    client.subscribe('orbat.*', () => loadOrbats()),
    client.subscribe('system.*', () => loadOrbats()),
    client.subscribe('unit-template.*', () => loadOrbats()),
  ];
  return { ready: store.ready.then(loadOrbats), destroy() { destroyed = true; offs.forEach((off) => off()); } };
}
