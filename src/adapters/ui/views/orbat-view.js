// Orders of battle (Epic 8, D52): a force's units with no position, built here (the symbol builder
// makes the SIDC), placed on the selected COA by a click on the map, and checked against it: each
// unit is "placed" when the COA has a unit of that name. In the workbook each ORBAT is a sheet
// (ORBAT_<name>) whose columns are the first columns of a COA's units sheet, to copy rows across.
import { copyOrbatUnits, unitWithSubordinates, copyFindGuess } from '../../../domain/orbat-copy.js';
import { CHART_LEVELS, chartRoots } from '../../export/orbat-chart.js';
import { exportOrbatChart } from './orbat-chart-export.js';
import { downloadBlob } from '../../export/paint-slide.js';
import { el, describeError } from './dom.js';
import { mountSymbolPicker } from './symbol-picker.js';
import { equipmentText, readEquipmentText, rollUp, orbatTree, matchOrbatUnits, atStrength, strengthReached } from '../../../domain/equipment.js';
import { taskOrganisation } from '../../../domain/task-org.js';
import { unitFromOrbat } from '../../../domain/orbat.js';
import { withTypes, typesByName } from '../../../domain/unit-type.js';
import { mountBattleBookImport } from './battle-book-view.js';
import { readOrbatFile, importPlan, importOrbats, importTypes } from '../../files/orbat-import.js';

const DEFAULT_SIDC = '10061000001211000000';
const THUMB = 28;

/**
 * @param {{ client: object, root: HTMLElement, activeCoa: object, picker: object, summary?: HTMLElement|null, prefs?: object }} options
 */
export function mountOrbatView({ client, root, activeCoa, picker, summary = null, prefs = null, bookPages = null, saveFile = (blob, name) => downloadBlob(blob, name), now = () => new Date().toISOString() }) {
  let destroyed = false;
  let orbats = [];
  let templates = [];
  let currentId = prefs?.get('orbat', null) ?? null;
  let editing = null; // { index | null }
  // D102: what the last unit saved here had, offered when the next one is added (not its name, comments or HVT mark).
  let lastUsed = null;
  const thumbs = new Map();

  const alert = el('p', { class: 'alert', attrs: { role: 'alert' } });
  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { orbatStatus: '' } });
  const pick = el('select', { attrs: { name: 'orbat', 'aria-label': 'Order of battle' } });
  const newName = el('input', { attrs: { name: 'orbat-name', autocomplete: 'off', maxlength: 60, placeholder: 'e.g. 21 APC', 'aria-label': 'New order of battle name' } });
  const placedLine = el('p', { class: 'hint', dataset: { orbatPlaced: '' } });
  // Strength (D81): the whole force at a percentage; the units keep their full numbers.
  const strengthInput = el('input', { attrs: { type: 'number', name: 'orbat-strength', min: 1, max: 100, step: 1, placeholder: '100', 'aria-label': 'Strength of the order of battle, percent' }, on: { change: onStrength } });
  const strengthLine = el('span', { class: 'hint', dataset: { orbatStrength: '' } });
  const strengthRow = el('label', { class: 'row', dataset: { orbatStrengthRow: '' } }, el('span', { text: 'Strength %' }), strengthInput, strengthLine);
  // The chart (D94): the order of battle as a line-and-block chart on a slide.
  const chartStart = el('select', { attrs: { name: 'chart-start', 'aria-label': 'Start the chart at' } });
  const chartLevels = el('select', { attrs: { name: 'chart-levels', 'aria-label': 'Levels shown on the chart' } },
    ...CHART_LEVELS.map((n) => el('option', { attrs: { value: String(n) }, text: n ? `${n} levels` : 'All levels' })));
  chartLevels.value = String(prefs?.get('orbatChartLevels', 3) ?? 3);
  chartLevels.addEventListener('change', () => prefs?.set('orbatChartLevels', Number(chartLevels.value)));
  const chartButton = el('button', { attrs: { type: 'button' }, dataset: { orbatChart: '' }, text: 'Export chart (PNG)', on: { click: () => onChart('png') } });
  const chartPptxButton = el('button', { attrs: { type: 'button', title: 'One slide of separate objects: each symbol a picture (SVG), each name a text box, to rearrange in PowerPoint' }, dataset: { orbatChartPptx: '' }, text: 'Export chart (PowerPoint)', on: { click: () => onChart('pptx') } });
  const chartStatus = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { orbatChartStatus: '' } });
  const chartBox = el('fieldset', { class: 'group', dataset: { orbatChartBox: '' } }, el('legend', { text: 'Chart' }),
    el('p', { class: 'hint', text: 'The order of battle as a line chart on a slide: each unit under the one named as its higher formation. Start at one unit to chart it alone; fewer levels keep a large force readable.' }),
    el('div', { class: 'row' }, chartStart, chartLevels), el('div', { class: 'actions' }, chartButton, chartPptxButton), chartStatus);
  const table = el('ul', { class: 'graphic-items', dataset: { orbatUnits: '' }, attrs: { 'aria-label': 'Units of the order of battle' } });
  const editor = el('div', {});
  // Import (D56): ORBAT sheets from any workbook, or a CSV in their columns, added to this project.
  const importInput = el('input', { attrs: { type: 'file', hidden: true, accept: '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv', 'aria-label': 'Import orders of battle from a file', tabindex: '-1' }, on: { change: onImportFile } });
  const importPanel = el('div', { dataset: { orbatImport: '' } });
  const bookSlot = el('div', { dataset: { bookSlot: '' } }); // import from a battle book (D64)
  let importId = 0;
  const current = () => orbats.find((o) => o.id === currentId) ?? null;
  pick.addEventListener('change', () => { currentId = pick.value || null; prefs?.set('orbat', currentId); editing = null; render(); });

  root.replaceChildren(el('div', { class: 'stack' },
    el('p', { class: 'hint', text: 'A force\'s units with no position, to place on COAs. Units are matched by name: a COA unit called like one of these is that unit. In the workbook each is a sheet you can copy rows from into a COA\'s units sheet.' }),
    alert,
    el('div', { class: 'row new-coa-row' }, pick,
      el('button', { class: 'link', attrs: { type: 'button' }, text: 'Rename', on: { click: onRename } }),
      el('button', { class: 'link danger', attrs: { type: 'button' }, text: 'Delete', on: { click: onDelete } })),
    el('form', { class: 'row new-coa-row', attrs: { novalidate: true }, on: { submit: onCreate } }, newName, el('button', { attrs: { type: 'submit' }, text: 'New ORBAT' })),
    el('div', { class: 'actions' }, el('button', { attrs: { type: 'button' }, dataset: { importOrbat: '' }, text: 'Import ORBAT…', on: { click: () => importInput.click() } }), importInput),
    el('p', { class: 'hint', text: 'From a workbook (its ORBAT_ sheets: one saved by this app, the master ORBAT, or one made by hand) or a CSV in the ORBAT columns. Only orders of battle are taken; an order of battle with the same name is replaced.' }),
    importPanel,
    bookSlot,
    strengthRow, chartBox, placedLine, table,
    el('div', { class: 'actions' }, el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { addOrbatUnit: '' }, text: 'Add unit', on: { click: () => openEditor(null) } })),
    editor, status));

  const thumb = (sidc) => {
    if (!thumbs.has(sidc)) thumbs.set(sidc, client.ask('symbol.preview', { sidc, size: THUMB }).then((r) => (r.ok ? r.value.svg : '')));
    const span = el('span', { class: 'unit-thumb', attrs: { 'aria-hidden': 'true' } });
    thumbs.get(sidc).then((svg) => { span.innerHTML = svg; }); // the app's own renderer's SVG
    return span;
  };

  function render() {
    pick.replaceChildren(el('option', { attrs: { value: '' }, text: orbats.length ? 'Choose an order of battle' : 'No orders of battle yet' }),
      ...orbats.map((o) => el('option', { attrs: { value: o.id }, text: `${o.name} (${o.units.length})` })));
    pick.value = current() ? currentId : '';
    if (summary) summary.textContent = current()?.name ?? '';
    const o = current();
    strengthRow.hidden = !o;
    chartBox.hidden = !o;
    const startWas = chartStart.value;
    chartStart.replaceChildren(el('option', { attrs: { value: '' }, text: 'Whole order of battle' }), ...chartRoots(o?.units ?? []).map((u) => el('option', { attrs: { value: u.label }, text: `From ${u.label}` })));
    chartStart.value = [...chartStart.options].some((x) => x.value === startWas) ? startWas : '';
    if (!o) { table.replaceChildren(); placedLine.textContent = ''; editor.replaceChildren(); return; }
    const coa = activeCoa.get();
    // A COA unit is an ORBAT unit by its orbatRef (kept through renames), else by its label (D62).
    const match = matchOrbatUnits(coa?.symbols ?? [], orbats);
    const placedNames = new Set([...match.matched.values()].filter((m) => m.orbat.id === o.id).map((m) => m.unit.label.trim().toLowerCase()));
    const isPlaced = (u) => u.label && placedNames.has(u.label.trim().toLowerCase());
    const placed = o.units.filter(isPlaced).length;
    // The tracker (D60): each unit placed, inside a placed unit above it, or missing; placed units' state.
    const onCoa = coa && !coa.layer ? taskOrganisation(coa.symbols, [o]) : null;
    const rowOf = new Map((onCoa?.accounting[0]?.rows ?? []).map((r) => [r.label, r]));
    const stateOf = new Map(coa && onCoa ? coa.symbols.filter((s) => onCoa.units.has(s.id)).map((s) => [(match.matched.get(s.id)?.unit.label ?? s.label).trim().toLowerCase(), onCoa.units.get(s.id)]) : []);
    const missing = o.units.filter((u) => rowOf.get(u.label)?.status === 'missing' || (!onCoa?.accounting.length && !isPlaced(u)));
    const inside = o.units.filter((u) => rowOf.get(u.label)?.status === 'inside').length;
    const twice = match.ambiguous.length ? ` Named in more than one order of battle (place it from the one you mean, or rename): ${match.ambiguous.slice(0, 5).join(', ')}.` : '';
    placedLine.textContent = coa && !coa.layer
      ? `In ${coa.name}: ${placed} placed, ${inside} inside a placed unit, ${missing.length} missing${missing.length ? ` (${missing.map((u) => u.label || '(no name)').slice(0, 8).join(', ')}${missing.length > 8 ? ', …' : ''})` : ''}.${twice}`
      : 'Select a COA to place these units in it.';
    const statusText = (u) => {
      if (!onCoa) return '';
      const r = rowOf.get(u.label);
      if (r?.status === 'inside') return `in ${r.inside}`;
      if (r?.status === 'missing' || !r) return '✗ missing';
      const t = stateOf.get(u.label.trim().toLowerCase());
      return `✓ placed${t?.state === 'hq' ? ' (HQ only)' : ''}${t?.amplifier ? ` ${t.amplifier}` : ''}`;
    };
    // Each unit's equipment: its own, and with every unit under it (D55; the master view: nothing placed).
    // A unit of a type has the type's equipment unless it gives its own (D66).
    const whole = withTypes([o], templates)[0].units;
    const resolved = new Map(atStrength(whole, o.strength).map((x) => [x.id, x]));
    const reached = strengthReached(whole, o.strength);
    strengthInput.value = o.strength ?? '';
    strengthLine.textContent = !o.strength ? 'Full strength.' : reached.full ? `Counts below are at ${o.strength}%: each rounded, never below 1. ${reached.reduced} of ${reached.full} items (${reached.percent}%).` : `At ${o.strength}%: no equipment listed yet.`;
    const types = typesByName(templates);
    const typeText = (u) => (!u.template ? '' : !types.has(u.template.trim().toLowerCase()) ? `type ${u.template} (not found)` : u.details?.equipment?.length && types.get(u.template.trim().toLowerCase()).details?.equipment?.length ? `${u.template}, its own equipment` : u.template);
    const totals = rollUp([...resolved.values()]);
    const under = orbatTree(o.units).children;
    const equipmentLine = (u) => {
      const own = equipmentText(resolved.get(u.id)?.details?.equipment);
      const k = u.label.trim().toLowerCase();
      if (!under.has(k)) return own;
      return `${equipmentText(totals.get(k)?.equipment) || 'none listed'} with its ${under.get(k).length} unit${under.get(k).length === 1 ? '' : 's'}${own ? ` (its own: ${own})` : ''}`;
    };
    table.replaceChildren(...o.units.map((u, i) => el('li', { class: `orbat-unit${isPlaced(u) ? ' is-placed' : ''}`, dataset: { orbatUnit: u.label } },
      el('div', { class: 'list-row' },
        thumb(u.sidc),
        el('span', { class: 'unit-label', text: `${u.label || '(no name)'}${u.hvt ? ' · HVT' : ''}` }),
        el('span', { class: 'system-meta', dataset: { orbatTrack: rowOf.get(u.label)?.status ?? '' }, text: [typeText(u), u.modifiers.higherFormation, u.modifiers.quantity ? `×${u.modifiers.quantity}` : '', statusText(u)].filter(Boolean).join(' · ') }),
        el('span', { class: 'actions' },
          el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Place ${u.label} on the map` }, dataset: { placeUnit: '' }, text: 'Place', on: { click: () => place(u) } }),
          el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Edit ${u.label}` }, text: 'Edit', on: { click: () => openEditor(i) } }),
          el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Copy ${u.label}` }, dataset: { copyUnit: '' }, text: 'Copy', on: { click: () => openCopy(u.id) } }),
          el('button', { class: 'link danger', attrs: { type: 'button', 'aria-label': `Remove ${u.label}` }, text: 'Remove', on: { click: () => saveUnits((list) => list.filter((x) => x.id !== u.id), `Removed ${u.label}.`) } }))),
      equipmentLine(u) ? el('p', { class: 'hint orbat-equipment', dataset: { orbatEquipment: '' }, text: equipmentLine(u) }) : null)));
  }

  async function onChart(format) {
    const o = current();
    if (!o) return;
    chartButton.disabled = true; chartPptxButton.disabled = true;
    chartStatus.textContent = 'Making the chart…';
    const result = await exportOrbatChart({ client, orbat: o, start: chartStart.value, levels: Number(chartLevels.value), format, saveFile, doc: root.ownerDocument, now });
    chartButton.disabled = false; chartPptxButton.disabled = false;
    if (destroyed) return;
    chartStatus.textContent = !result.ok ? result.message
      : `Exported ${result.fileName}: ${result.shown} of ${result.total} units${result.scale < 0.55 ? '. It is small at this size: show fewer levels, or start at one unit.' : '.'}`;
  }

  async function onImportFile() {
    const file = importInput.files?.[0];
    importInput.value = '';
    importPanel.replaceChildren();
    alert.textContent = '';
    if (!file) return;
    const read = await readOrbatFile(new Uint8Array(await file.arrayBuffer()), { fileName: file.name, newId: (p) => `${p}-import-${++importId}` });
    if (destroyed) return;
    const problemList = (list) => el('ul', { class: 'import-problems' }, ...list.slice(0, 30).map((p) => el('li', { text: `${p.tab}${p.row ? `, row ${p.row}` : ''}${p.column ? `, column ${p.column}` : ''}: ${p.reason}` })));
    if (read.problems.length) {
      importPanel.replaceChildren(el('p', { class: 'alert', attrs: { role: 'alert' }, text: `${file.name} was not imported: fix these and try again.` }), problemList(read.problems));
      return;
    }
    if (!read.orbats.length) { alert.textContent = read.notes[0] ?? `${file.name} has no order of battle.`; return; }
    const plan = importPlan(read.orbats, orbats);
    const confirm = async () => {
      const types = await importTypes(client, read.types ?? []); // the unit types its units name come with it (D66)
      const r = types.problems.length ? { ok: false, imported: [], problems: types.problems } : await importOrbats(client, plan);
      if (destroyed) return;
      if (!r.ok) { importPanel.replaceChildren(el('p', { class: 'alert', attrs: { role: 'alert' }, text: `Imported ${r.imported.length ? r.imported.join(', ') : 'nothing'}; these were not:` }), problemList(r.problems)); return; }
      importPanel.replaceChildren();
      await load();
      const first = orbats.find((o) => o.name.toLowerCase() === plan[0].name.toLowerCase());
      if (first) { currentId = first.id; prefs?.set('orbat', currentId); render(); }
      status.textContent = `Imported ${r.imported.join(', ')} from ${file.name}.`;
    };
    importPanel.replaceChildren(el('fieldset', { class: 'group' }, el('legend', { text: `Import from ${file.name}` }),
      (read.types ?? []).length ? el('p', { class: 'hint', dataset: { importTypes: '' }, text: `With ${read.types.length} unit type${read.types.length === 1 ? '' : 's'} its units name (${read.types.slice(0, 4).map((t) => t.name).join(', ')}${read.types.length > 4 ? ', …' : ''}): a type of the same name here is made the same.` }) : null,
      el('ul', { class: 'plain' }, ...plan.map((o) => el('li', { dataset: { importRow: o.name }, text: `${o.name}: ${o.units.length} unit${o.units.length === 1 ? '' : 's'}${o.replaces ? ` (replaces the ${o.name} here, ${o.replaces.units} unit${o.replaces.units === 1 ? '' : 's'})` : ' (new)'}` }))),
      el('div', { class: 'actions' },
        el('button', { class: 'primary', attrs: { type: 'button' }, text: plan.length === 1 ? 'Import it' : `Import all ${plan.length}`, on: { click: confirm } }),
        el('button', { attrs: { type: 'button' }, text: 'Cancel', on: { click: () => importPanel.replaceChildren() } }))));
  }

  async function load() {
    const [listed, tpl] = await Promise.all([client.ask('orbat.list'), client.ask('unit-template.list')]);
    if (destroyed) return;
    if (!listed.ok) { alert.textContent = describeError(listed.error); return; }
    orbats = listed.value;
    templates = tpl.ok ? tpl.value : [];
    if (!current() && orbats.length) currentId = orbats[0].id;
    render();
  }

  /** Save the units: `change` gets the latest list (read now, not when the editor opened). */
  async function saveUnits(change, done) {
    const shown = current();
    if (!shown) return false;
    const latest = await client.ask('orbat.get', { orbatId: shown.id });
    if (destroyed) return false;
    if (!latest.ok) { alert.textContent = describeError(latest.error); return false; }
    const o = latest.value;
    const units = typeof change === 'function' ? change(o.units) : change;
    const r = await client.send('orbat.update', { orbatId: o.id, expectedRevision: o.revision, units });
    if (destroyed) return false;
    if (!r.ok) {
      const problems = r.error.details?.problems ?? [];
      alert.textContent = problems.length ? problems.map((p) => `${p.field.replace(/^units\[(\d+)\]/, (_, i) => `Unit ${Number(i) + 1}`)}: ${p.reason}`).join('; ') : describeError(r.error);
      return false;
    }
    alert.textContent = '';
    status.textContent = done ?? '';
    return true;
  }

  function openEditor(index) {
    const o = current();
    if (!o) { alert.textContent = 'Make or choose an order of battle first.'; return; }
    const u = index === null ? null : o.units[index];
    const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
    const select = (name, options) => el('select', { attrs: { name } }, ...options.map(([v, text]) => el('option', { attrs: { value: v }, text })));
    const fromTemplate = select('orbat-template', [['', 'None'], ...templates.map((t) => [t.name, t.name])]);
    const sidc = el('input', { attrs: { name: 'orbat-sidc', autocomplete: 'off', spellcheck: 'false', value: DEFAULT_SIDC } });
    const symbol = mountSymbolPicker({ input: sidc, name: 'orbat-symbol' });
    const label = el('input', { attrs: { name: 'orbat-label', autocomplete: 'off', maxlength: 30, placeholder: 'e.g. 1/21' } });
    const higher = el('input', { attrs: { name: 'orbat-higher', autocomplete: 'off', maxlength: 21 } });
    const quantity = el('input', { attrs: { name: 'orbat-quantity', autocomplete: 'off', maxlength: 9 } });
    const comments = el('input', { attrs: { name: 'orbat-comments', autocomplete: 'off', maxlength: 20 } });
    const hvt = el('input', { attrs: { type: 'checkbox', name: 'orbat-hvt' } });
    const equipment = el('input', { attrs: { name: 'orbat-equipment', autocomplete: 'off', placeholder: 'e.g. ZBL-08 IFV x14 (its own, not its sub-units\u2019)' } });
    const preview = el('span', { class: 'unit-thumb' });
    const showSidc = (value) => {
      symbol.set(value);
      preview.replaceChildren(thumb(value));
    };
    sidc.addEventListener('input', () => preview.replaceChildren(thumb(sidc.value.trim())));
    const from = u ?? (lastUsed ? { sidc: lastUsed.sidc, modifiers: { higherFormation: lastUsed.higherFormation, quantity: lastUsed.quantity }, template: lastUsed.template, details: lastUsed.equipment.length ? { equipment: lastUsed.equipment } : {} } : null);
    let weapons = u?.weapons ?? [];
    let details = from?.details ?? {};
    fromTemplate.addEventListener('change', () => {
      const t = templates.find((x) => x.name === fromTemplate.value);
      if (!t) return;
      showSidc(t.sidc);
      if (!label.value) label.value = t.label ?? '';
      hvt.checked = t.hvt === true;
      showTypeEquipment(); // the unit is one of the type: its equipment is looked up, not copied (D66)
    });
    const showTypeEquipment = () => {
      const t = templates.find((x) => x.name === fromTemplate.value);
      const text = equipmentText(t?.details?.equipment);
      equipment.placeholder = text ? `from its type: ${text}` : 'e.g. ZBL-08 IFV x14 (its own, not its sub-units\u2019)';
    };
    showSidc(from?.sidc ?? DEFAULT_SIDC);
    label.value = u?.label ?? '';
    higher.value = from?.modifiers.higherFormation ?? (o.units[0]?.modifiers.higherFormation ?? '');
    quantity.value = from?.modifiers.quantity ?? '';
    comments.value = u?.modifiers.staffComments ?? '';
    hvt.checked = u?.hvt === true;
    fromTemplate.value = from?.template ?? '';
    equipment.value = equipmentText(details.equipment);
    showTypeEquipment();

    async function onSave() {
      const own = readEquipmentText(equipment.value); // the unit's own (D55): its sub-units' are theirs
      const { equipment: _old, ...otherDetails } = details;
      details = { ...otherDetails, ...(own.length ? { equipment: own } : {}) };
      const modifiers = { ...(u?.modifiers ?? {}), higherFormation: higher.value.trim(), quantity: quantity.value.trim(), staffComments: comments.value.trim() };
      for (const k of Object.keys(modifiers)) if (!modifiers[k]) delete modifiers[k];
      const next = { ...(u?.id ? { id: u.id } : {}), sidc: sidc.value.trim(), label: label.value.trim(), modifiers, ...(hvt.checked ? { hvt: true } : {}),
        ...(weapons.length ? { weapons } : {}), ...(Object.keys(details).length ? { details } : {}), ...(fromTemplate.value ? { template: fromTemplate.value } : {}) };
      const change = (list) => (u ? list.map((x) => (x.id === u.id ? next : x)) : [...list, next]);
      if (await saveUnits(change, `${u ? 'Saved' : 'Added'} ${next.label || 'the unit'}.`)) {
        lastUsed = { sidc: next.sidc, higherFormation: modifiers.higherFormation ?? '', quantity: modifiers.quantity ?? '', template: next.template ?? '', equipment: own };
        editing = null; editor.replaceChildren(); if (!u) openEditor(null);
      }
    }
    editing = { index };
    editor.replaceChildren(el('fieldset', { class: 'group', dataset: { orbatEditor: '' } }, el('legend', { text: u ? `Edit ${u.label || 'unit'}` : `Add a unit to ${o.name}` }),
      field('Unit type (optional): gives the unit its equipment', fromTemplate),
      symbol.element,
      el('div', { class: 'preview-row' }, field('SIDC', sidc), preview),
      el('div', { class: 'position' }, field('Name', label), field('Higher formation', higher)),
      el('div', { class: 'position' }, field('Quantity', quantity), field('Staff comments', comments)),
      field('Equipment, its own (empty: its type\u2019s)', equipment),
      el('label', { class: 'check' }, hvt, el('span', { text: 'High-value target (HVT)' })),
      el('div', { class: 'actions' },
        el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Save', on: { click: onSave } }),
        el('button', { attrs: { type: 'button' }, text: 'Close', on: { click: () => { editing = null; editor.replaceChildren(); } } }))));
    label.focus();
  }

  /** Copy a unit, with what is under it, under new names (D101): text in the names is replaced. */
  function openCopy(unitId) {
    const o = current();
    const u = o?.units.find((x) => x.id === unitId);
    if (!u) return;
    const under = unitWithSubordinates(o.units, unitId).length - 1;
    const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
    const find = el('input', { attrs: { name: 'copy-find', autocomplete: 'off', spellcheck: 'false' } });
    const replace = el('input', { attrs: { name: 'copy-replace', autocomplete: 'off', spellcheck: 'false', placeholder: 'e.g. 6-21' } });
    const withSubs = el('input', { attrs: { type: 'checkbox', name: 'copy-subordinates' } });
    withSubs.checked = under > 0;
    find.value = copyFindGuess(u.label);
    const preview = el('p', { class: 'hint', attrs: { role: 'status' }, dataset: { copyPreview: '' } });
    const go = el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { copyGo: '' }, text: 'Copy' });
    const how = () => ({ find: find.value, replace: replace.value, withSubordinates: withSubs.checked });
    const show = () => {
      const r = copyOrbatUnits(current()?.units ?? [], unitId, how());
      go.disabled = !r.ok;
      preview.textContent = r.ok
        ? `Makes ${r.copies.length} unit${r.copies.length === 1 ? '' : 's'}: ${r.copies.slice(0, 5).map((c) => c.label).join(', ')}${r.copies.length > 5 ? ` and ${r.copies.length - 5} more` : ''}.`
        : (replace.value.trim() ? r.problems.join(' ') : 'Type what the copy is called in place of that text.');
    };
    for (const input of [find, replace]) input.addEventListener('input', show);
    withSubs.addEventListener('change', show);
    go.addEventListener('click', async () => {
      let made = 0;
      const ok = await saveUnits((list) => {
        const r = copyOrbatUnits(list, unitId, how());
        if (!r.ok) return list;
        made = r.copies.length;
        return r.units;
      }, null);
      if (!ok) return;
      if (!made) { show(); return; }
      status.textContent = `Copied ${u.label}: ${made} unit${made === 1 ? '' : 's'} added.`;
      editing = null; editor.replaceChildren();
    });
    editing = null;
    editor.replaceChildren(el('fieldset', { class: 'group', dataset: { orbatCopy: '' } }, el('legend', { text: `Copy ${u.label || 'unit'}` }),
      el('p', { class: 'hint', text: 'The copy needs its own name: units are matched by name. Say which text in the name changes; the same change is made in the names of the units under it.' }),
      el('div', { class: 'position' }, field('In the names, replace', find), field('with', replace)),
      under > 0 ? el('label', { class: 'check' }, withSubs, el('span', { text: `With the ${under} unit${under === 1 ? '' : 's'} under it` })) : null,
      preview,
      el('div', { class: 'actions' }, go, el('button', { attrs: { type: 'button' }, text: 'Close', on: { click: () => editor.replaceChildren() } }))));
    show();
    replace.focus();
  }

  /** Place a unit on the selected COA at the next map click (a copy, matched by its name). */
  function place(u) {
    const coa = activeCoa.get();
    if (!coa || coa.layer) { status.textContent = 'Select a COA to place the unit in.'; return; }
    status.textContent = `Click the map where ${u.label || 'the unit'} goes (Esc cancels).`;
    picker.request(async ({ lat, lng }) => {
      const target = activeCoa.get();
      if (!target || target.layer) return;
      const r = await client.send('symbol.add', { coaId: target.id, expectedRevision: target.revision, ...unitFromOrbat(u), position: { lat, lng } });
      if (destroyed) return;
      status.textContent = r.ok ? `Placed ${u.label} in ${target.name}.` : describeError(r.error);
    });
  }

  async function onCreate(e) {
    e.preventDefault();
    const r = await client.send('orbat.create', { name: newName.value });
    if (destroyed) return;
    if (!r.ok) { alert.textContent = describeError(r.error); return; }
    newName.value = '';
    currentId = r.value.id;
    prefs?.set('orbat', currentId);
    alert.textContent = '';
  }
  async function onStrength() {
    const o = current();
    if (!o) return;
    const t = strengthInput.value.trim();
    const r = await client.send('orbat.update', { orbatId: o.id, expectedRevision: o.revision, strength: t === '' ? null : Number(t) });
    if (destroyed) return;
    alert.textContent = r.ok ? '' : (r.error.details?.problems?.[0] ? `Strength ${r.error.details.problems[0].reason}.` : describeError(r.error));
    if (!r.ok) strengthInput.value = o.strength ?? '';
  }
  async function onRename() {
    const o = current();
    if (!o) return;
    const name = root.ownerDocument.defaultView.prompt('New name of the order of battle', o.name);
    if (name === null) return;
    const r = await client.send('orbat.update', { orbatId: o.id, expectedRevision: o.revision, name });
    if (!destroyed) alert.textContent = r.ok ? '' : describeError(r.error);
  }
  async function onDelete() {
    const o = current();
    if (!o || !root.ownerDocument.defaultView.confirm(`Delete the order of battle ${o.name} and its ${o.units.length} units? Units already placed on COAs stay.`)) return;
    const r = await client.send('orbat.delete', { orbatId: o.id, expectedRevision: o.revision });
    if (!destroyed) alert.textContent = r.ok ? '' : describeError(r.error);
  }

  const offs = [
    client.subscribe('orbat.*', () => { load(); }),
    client.subscribe('unit-template.*', () => { load(); }),
    activeCoa.subscribe(() => render()),
  ];
  const book = mountBattleBookImport({ client, root: bookSlot, prefs, readPages: bookPages });
  return { ready: load(), refresh: load, destroy() { destroyed = true; book.destroy(); offs.forEach((off) => off()); } };
}
