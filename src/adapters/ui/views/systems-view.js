// Systems: the equipment catalogue (D63). Each system (name, role, ranges) gives range rings to every
// unit whose equipment names it, on the map and the threat canvas, with no weapons typed in. Add or
// edit one here, or import a CSV (name, role, maxRange, minRange, arc). Lists the equipment of the
// orders of battle the catalogue does not know yet, so the gaps are plain.
import { el, describeError } from './dom.js';
import { WEAPON_ROLES } from '../../../domain/weapon.js';
import { ROLE_NAMES, describeWeapon } from './weapons-editor.js';
import { matchSystem, readCatalogueRows } from '../../../domain/catalogue.js';
import { readCsv, undefuse } from '../../files/csv.js';

/** @param {{ client: object, root: HTMLElement, summary?: HTMLElement|null }} options */
export function mountSystemsView({ client, root, summary = null }) {
  let destroyed = false;
  let systems = [];
  let orbats = [];
  let editing = null; // a system id, 'new', or null

  const alert = el('p', { class: 'alert', attrs: { role: 'alert' } });
  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { systemsStatus: '' } });
  const list = el('ul', { class: 'graphic-items', dataset: { systemList: '' }, attrs: { 'aria-label': 'Systems' } });
  const gaps = el('p', { class: 'hint', dataset: { systemGaps: '' } });
  const editor = el('div', {});
  const fileInput = el('input', { attrs: { type: 'file', hidden: true, accept: '.csv,text/csv', 'aria-label': 'Import systems from a CSV file', tabindex: '-1' }, on: { change: onImport } });
  root.replaceChildren(el('div', { class: 'stack' },
    el('p', { class: 'hint', text: 'Each system gives its range rings to every unit whose equipment names it ("SHORAD, HQ-17A x6"): on the map, the threat canvas, slides and overlays. A battalion standing for its companies gets their systems’ rings.' }),
    alert, list, gaps,
    el('div', { class: 'actions' },
      el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { addSystem: '' }, text: 'Add system', on: { click: () => { editing = 'new'; renderEditor(); } } }),
      el('button', { attrs: { type: 'button' }, text: 'Import CSV…', on: { click: () => fileInput.click() } }), fileInput),
    editor, status));
  const say = (text) => { status.textContent = text; alert.textContent = ''; };

  function render() {
    if (summary) summary.textContent = systems.length ? `${systems.length}` : '';
    list.replaceChildren(...systems.map((s) => el('li', { dataset: { systemId: s.id } },
      el('div', { class: 'list-row' },
        el('span', { class: 'unit-label', text: s.name }),
        el('span', { class: 'system-meta', text: describeWeapon(s) }),
        el('span', { class: 'actions' },
          el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Edit ${s.name}` }, text: 'Edit', on: { click: () => { editing = s.id; renderEditor(); } } }),
          el('button', { class: 'link danger', attrs: { type: 'button', 'aria-label': `Delete ${s.name}` }, text: 'Delete', on: { click: () => remove(s) } }))))));
    if (!systems.length) list.replaceChildren(el('li', { class: 'placeholder', text: 'No systems yet: add one, or import the catalogue (docs/orbats/olvana-systems.csv).' }));
    // Equipment in the orders of battle that no system matches: the rings that cannot be drawn yet.
    const missing = new Map();
    for (const o of orbats) for (const u of o.units) for (const e of u.details?.equipment ?? []) if (!matchSystem(e.name, systems)) missing.set(e.name.toLowerCase(), e.name);
    gaps.textContent = missing.size ? `Equipment with no system (no rings): ${[...missing.values()].slice(0, 12).join('; ')}${missing.size > 12 ? '; …' : ''}.` : orbats.length ? 'Every equipment item in the orders of battle has a system.' : '';
  }

  function renderEditor() {
    const s = systems.find((x) => x.id === editing) ?? null;
    if (!editing) { editor.replaceChildren(); return; }
    const km = (m) => (m ? String(m / 1000) : '');
    const name = el('input', { attrs: { name: 'system-name', autocomplete: 'off', maxlength: 60, value: s?.name ?? '', placeholder: 'as in the equipment, e.g. SHORAD, HQ-17A' } });
    const role = el('select', { attrs: { name: 'system-role' } }, ...WEAPON_ROLES.map((r) => el('option', { attrs: { value: r }, text: ROLE_NAMES[r] })));
    role.value = s?.role ?? 'direct';
    const max = el('input', { attrs: { name: 'system-max', inputmode: 'decimal', autocomplete: 'off', value: km(s?.maxRange), placeholder: 'km' } });
    const min = el('input', { attrs: { name: 'system-min', inputmode: 'decimal', autocomplete: 'off', value: km(s?.minRange), placeholder: 'km (optional)' } });
    const arc = el('input', { attrs: { name: 'system-arc', inputmode: 'numeric', autocomplete: 'off', value: String(s?.arc ?? 360), placeholder: '360' } });
    const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
    const save = async () => {
      const n = (t) => (t.trim() === '' ? undefined : Number(t.replace(',', '.')));
      const fields = { name: name.value.trim(), role: role.value, maxRange: Math.round((n(max.value) ?? NaN) * 1000), arc: n(arc.value) ?? 360, ...(n(min.value) ? { minRange: Math.round(n(min.value) * 1000) } : {}) };
      const r = s ? await client.send('system.update', { systemId: s.id, expectedRevision: s.revision, ...fields, ...(s.minRange && !fields.minRange ? { minRange: null } : {}) }) : await client.send('system.create', fields);
      if (destroyed) return;
      if (!r.ok) { alert.textContent = (r.error.details?.problems ?? []).map((p) => `${p.field}: ${p.reason}`).join('; ') || describeError(r.error); return; }
      editing = null; renderEditor(); say(`${s ? 'Saved' : 'Added'} ${fields.name}.`);
    };
    editor.replaceChildren(el('fieldset', { class: 'group', dataset: { systemEditor: '' } }, el('legend', { text: s ? `Edit ${s.name}` : 'New system' }),
      field('Name', name),
      el('div', { class: 'position' }, field('Role', role), field('Arc (degrees, 360 all round)', arc)),
      el('div', { class: 'position' }, field('Max range (km)', max), field('Min range (km)', min)),
      el('div', { class: 'actions' },
        el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Save', on: { click: save } }),
        el('button', { attrs: { type: 'button' }, text: 'Cancel', on: { click: () => { editing = null; renderEditor(); } } }))));
    name.focus();
  }

  async function remove(s) {
    if (!root.ownerDocument.defaultView.confirm(`Delete ${s.name}? Units lose the rings it gave them.`)) return;
    const r = await client.send('system.delete', { systemId: s.id, expectedRevision: s.revision });
    if (!destroyed) (r.ok ? say(`Deleted ${s.name}.`) : (alert.textContent = describeError(r.error)));
  }

  /** A CSV (name, role, maxRange, minRange?, arc?): new names are added, known ones updated. */
  async function onImport() {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    const read = readCsv(await file.text());
    if (!read.ok) { alert.textContent = `${file.name}, line ${read.line}: ${read.reason}`; return; }
    const [head, ...rows] = read.rows;
    const columns = head.cells.map((c) => undefuse(c).trim());
    const parsed = readCatalogueRows(rows.map(({ line, cells }) => ({ line, cells: Object.fromEntries(columns.map((c, i) => [c, undefuse(cells[i] ?? '')])) })));
    if (parsed.problems.length) { alert.textContent = parsed.problems.map((p) => `${file.name}, row ${p.row}, ${p.column}: ${p.reason}`).join('; '); return; }
    let added = 0; let updated = 0; const failed = [];
    for (const sys of parsed.systems) {
      const known = systems.find((x) => x.name.toLowerCase() === sys.name.toLowerCase());
      const r = known ? await client.send('system.update', { systemId: known.id, expectedRevision: known.revision, ...sys, ...(known.minRange && !sys.minRange ? { minRange: null } : {}) }) : await client.send('system.create', sys);
      if (r.ok) { if (known) updated += 1; else added += 1; } else failed.push(`${sys.name}: ${(r.error.details?.problems ?? []).map((p) => `${p.field} ${p.reason}`).join(', ') || r.error.message}`);
      if (destroyed) return;
    }
    say(`From ${file.name}: ${added} added, ${updated} updated.`);
    if (failed.length) alert.textContent = `Not imported: ${failed.join('; ')}`;
  }

  async function load() {
    const [s, o] = await Promise.all([client.ask('system.list'), client.ask('orbat.list', { resolved: true })]);
    if (destroyed) return;
    systems = s.ok ? s.value : [];
    orbats = o.ok ? o.value : [];
    render();
    if (editing && editing !== 'new' && !systems.some((x) => x.id === editing)) { editing = null; renderEditor(); }
  }
  const offs = [client.subscribe('system.*', () => load()), client.subscribe('orbat.*', () => load())];
  return { ready: load(), destroy() { destroyed = true; offs.forEach((off) => off()); } };
}
