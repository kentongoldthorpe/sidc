// Event matrix (D69; ATP 2-01.3): the table that goes with the event template. One row per indicator:
// the NAI it would be seen in, when (from H-hour), the threat COA it points to, a decision point.
// Shown in time order, with what does not line up with the map (an NAI not drawn, an NAI with no
// indicator, an NAI that does not tell the COAs apart). The rows are also the workbook's Events sheet.
import { el, describeError } from './dom.js';
import { byTime } from '../../../domain/event-matrix.js';

/** @param {{ client: object, root: HTMLElement, summary?: HTMLElement|null }} options */
export function mountEventMatrixView({ client, root, summary = null }) {
  let destroyed = false;
  let matrix = { revision: 0, rows: [], checks: null };
  let editing = null; // a row id, 'new', or null

  const alert = el('p', { class: 'alert', attrs: { role: 'alert' } });
  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { eventStatus: '' } });
  const checks = el('div', { class: 'stack', dataset: { eventChecks: '' } });
  const list = el('ul', { class: 'graphic-items', dataset: { eventRows: '' }, attrs: { 'aria-label': 'Event matrix' } });
  const editor = el('div', {});
  root.replaceChildren(el('div', { class: 'stack' },
    el('p', { class: 'hint', text: 'For each named area of interest: what would be seen there, when (from H-hour), and the threat COA it points to. Draw the NAIs and decision points in a layer; name them here as they are labelled. In the workbook this is the Events sheet.' }),
    alert, checks, list,
    el('div', { class: 'actions' }, el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { addEvent: '' }, text: 'Add indicator', on: { click: () => { editing = 'new'; renderEditor(); } } })),
    editor, status));

  const listText = (items) => `${items.slice(0, 6).join(', ')}${items.length > 6 ? ', …' : ''}`;

  function render() {
    const { rows, checks: c } = matrix;
    if (summary) summary.textContent = rows.length ? `${rows.length}` : '';
    const warn = (key, text) => el('p', { class: 'hint is-warning', dataset: { eventCheck: key }, text });
    const backwards = rows.filter((r) => c?.backwards.includes(r.id));
    checks.replaceChildren(...(!c ? [] : [
      c.unknownNais.length ? warn('unknownNais', `Not drawn on the map: ${listText(c.unknownNais)}.`) : null,
      c.emptyNais.length ? warn('emptyNais', `NAIs with no indicator: ${listText(c.emptyNais)}.`) : null,
      c.unknownDps.length ? warn('unknownDps', `Decision points not drawn: ${listText(c.unknownDps)}.`) : null,
      c.unknownCoas.length ? warn('unknownCoas', `Not a threat COA, threat model or COA here: ${listText(c.unknownCoas)}.`) : null,
      c.silentCoas.length ? warn('silentCoas', `Threat COAs no indicator points to: ${listText(c.silentCoas)}.`) : null,
      c.sameForAll.length ? warn('sameForAll', `Point to every COA alike (do not tell them apart): ${listText(c.sameForAll)}.`) : null,
      backwards.length ? warn('backwards', `Latest is before earliest: ${listText(backwards.map((r) => r.nai))}.`) : null,
    ].filter(Boolean)));
    const when = (r) => (r.earliest && r.latest ? `${r.earliest} to ${r.latest}` : r.earliest ? `from ${r.earliest}` : r.latest ? `by ${r.latest}` : '');
    list.replaceChildren(...byTime(rows).map((r) => el('li', { dataset: { eventRow: r.id } },
      el('div', { class: 'list-row' },
        el('span', { class: 'unit-label', text: r.nai }),
        el('span', { class: 'system-meta', text: [when(r), r.coa ? `→ ${r.coa}` : '', r.dp].filter(Boolean).join(' · ') }),
        el('span', { class: 'actions' },
          el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Edit ${r.nai}: ${r.indicator}` }, text: 'Edit', on: { click: () => { editing = r.id; renderEditor(); } } }),
          el('button', { class: 'link danger', attrs: { type: 'button', 'aria-label': `Remove ${r.nai}: ${r.indicator}` }, text: 'Remove', on: { click: () => save(matrix.rows.filter((x) => x.id !== r.id), 'Removed.') } }))),
      el('p', { class: 'hint orbat-equipment', text: `${r.indicator}${r.notes ? ` (${r.notes})` : ''}` }))));
    if (!rows.length) list.replaceChildren(el('li', { class: 'placeholder', text: 'No indicators yet.' }));
  }

  async function save(rows, done) {
    const r = await client.send('event-matrix.set', { expectedRevision: matrix.revision, rows });
    if (destroyed) return false;
    if (!r.ok) { alert.textContent = (r.error.details?.problems ?? []).map((p) => `${p.field.replace(/^rows\[\d+\]\.?/, '')}: ${p.reason}`).join('; ') || describeError(r.error); return false; }
    alert.textContent = ''; status.textContent = done;
    return true;
  }

  function renderEditor() {
    if (!editing) { editor.replaceChildren(); return; }
    const r = matrix.rows.find((x) => x.id === editing) ?? null;
    const input = (name, max, placeholder) => el('input', { attrs: { name: `event-${name}`, autocomplete: 'off', maxlength: max, value: r?.[name] ?? '', placeholder } });
    const f = { nai: input('nai', 40, 'e.g. NAI 1'), indicator: input('indicator', 300, 'what would be seen there'), earliest: input('earliest', 12, 'H-48'), latest: input('latest', 12, 'H+2'),
      coa: input('coa', 120, 'threat COA it points to (; between several)'), dp: input('dp', 40, 'e.g. DP 1'), notes: input('notes', 300, '') };
    const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
    const onSave = async () => {
      const row = { ...(r ? { id: r.id } : {}), ...Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value.trim()]).filter(([, v]) => v)) };
      const rows = r ? matrix.rows.map((x) => (x.id === r.id ? row : x)) : [...matrix.rows, row];
      if (await save(rows, `${r ? 'Saved' : 'Added'} ${row.nai ?? ''}.`)) { editing = r ? null : 'new'; renderEditor(); }
    };
    editor.replaceChildren(el('fieldset', { class: 'group', dataset: { eventEditor: '' } }, el('legend', { text: r ? `Edit ${r.nai}` : 'New indicator' }),
      el('div', { class: 'position' }, field('NAI', f.nai), field('Decision point', f.dp)),
      field('Indicator', f.indicator),
      el('div', { class: 'position' }, field('Earliest', f.earliest), field('Latest', f.latest)),
      field('Points to', f.coa), field('Notes', f.notes),
      el('div', { class: 'actions' },
        el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Save', on: { click: onSave } }),
        el('button', { attrs: { type: 'button' }, text: 'Close', on: { click: () => { editing = null; renderEditor(); } } }))));
    f.nai.focus();
  }

  async function load() {
    const r = await client.ask('event-matrix.get');
    if (destroyed) return;
    if (r.ok && Array.isArray(r.value?.rows)) matrix = r.value; else if (!r.ok) alert.textContent = describeError(r.error);
    render();
  }
  // The checks depend on what is drawn and on the threat COAs: read again when any of them changes.
  const offs = ['event-matrix.*', 'graphic.*', 'coa.*', 'threat-model.*', 'project.*'].map((t) => client.subscribe(t, () => load()));
  return { ready: load(), destroy() { destroyed = true; offs.forEach((off) => off()); } };
}
