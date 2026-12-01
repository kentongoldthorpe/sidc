// Import from a battle book (D64): pick the PDF, pick an organisation chart in it, name the order of
// battle, check the symbol and equipment page of each kind of unit (filled in from what was used
// before), and import. What is set here is remembered in this browser for the next chart of the kind.
import { el, describeError } from './dom.js';
import { readBook, buildOrbat, unitKey } from '../../../domain/battle-book.js';
import { dictionaryFor } from '../../../domain/battle-book-symbols.js';
import { importPlan, importOrbats, importTypes } from '../../files/orbat-import.js';
import { readPdfPages } from '../../files/pdf-text.js';

const SAVED = 'battleBookSymbols';

/** @param {{ client: object, root: HTMLElement, prefs?: object|null, readPages?: Function, base?: string }} options */
export function mountBattleBookImport({ client, root, prefs = null, readPages = null, base = '' }) {
  let destroyed = false;
  let book = null;
  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { bookStatus: '' } });
  const panel = el('div', { dataset: { bookPanel: '' } });
  const input = el('input', { attrs: { type: 'file', hidden: true, accept: '.pdf,application/pdf', 'aria-label': 'Import from a battle book (PDF)', tabindex: '-1' }, on: { change: onFile } });
  root.replaceChildren(el('div', { class: 'stack' },
    el('div', { class: 'actions' }, el('button', { attrs: { type: 'button' }, dataset: { importBook: '' }, text: 'Import from battle book (PDF)…', on: { click: () => input.click() } }), input),
    panel, status));

  async function onFile() {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    panel.replaceChildren();
    status.textContent = `Reading ${file.name}…`;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pages = readPages ? await readPages(bytes) : await readPdfPages(bytes, { doc: root.ownerDocument, base, onPage: (n, of) => { if (n % 10 === 0) status.textContent = `Reading ${file.name}: page ${n} of ${of}…`; } });
      if (destroyed) return;
      book = readBook(pages);
    } catch (e) { status.textContent = `${file.name} could not be read: ${e.message}`; return; }
    status.textContent = book.charts.length ? `${file.name}: ${book.charts.length} organisation chart${book.charts.length === 1 ? '' : 's'}, ${Object.keys(book.toes).length} equipment pages.` : `${file.name}: no organisation chart found (labels with echelon marks).`;
    if (book.charts.length) renderPick();
  }

  function renderPick() {
    const pick = el('select', { attrs: { name: 'book-chart', 'aria-label': 'Organisation chart' } }, ...book.charts.map((c, i) => el('option', { attrs: { value: String(i) }, text: `p.${c.page} ${c.title} · ${c.chart.units.length} units` })));
    const name = el('input', { attrs: { name: 'book-name', autocomplete: 'off', maxlength: 60, placeholder: 'e.g. 21 MECH APC BDE' } });
    const number = el('input', { attrs: { name: 'book-number', autocomplete: 'off', maxlength: 8, placeholder: 'e.g. 21' } });
    const review = el('div', {});
    const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
    const show = () => renderReview(review, book.charts[Number(pick.value)], name, number);
    pick.addEventListener('change', show);
    panel.replaceChildren(el('fieldset', { class: 'group', dataset: { bookImport: '' } }, el('legend', { text: 'From the battle book' }),
      field('Organisation chart', pick),
      el('div', { class: 'position' }, field('Order of battle name', name), field('Number (battalions 1-21…)', number)),
      review));
    show();
  }

  function renderReview(box, entry, nameInput, numberInput) {
    const saved = prefs?.get(SAVED, {}) ?? {};
    const dictionary = { ...dictionaryFor(entry.type, saved) };
    const counts = new Map();
    for (const u of entry.chart.units) counts.set(unitKey(u), (counts.get(unitKey(u)) ?? 0) + 1);
    const toeTitles = Object.keys(book.toes).sort();
    const thumbs = new Map();
    const rows = [...counts].map(([key, n]) => {
      const d = dictionary[key] ?? {};
      const sidc = el('input', { attrs: { name: 'book-sidc', autocomplete: 'off', spellcheck: 'false', value: d.sidc ?? '', placeholder: 'SIDC', 'aria-label': `Symbol for ${key}` }, dataset: { bookKey: key } });
      const toe = el('select', { attrs: { name: 'book-toe', 'aria-label': `Equipment page for ${key}` } }, el('option', { attrs: { value: '' }, text: 'No equipment page' }), ...toeTitles.map((t) => el('option', { attrs: { value: t }, text: `${t} (p.${book.toes[t].page})` })));
      toe.value = d.toe && book.toes[d.toe] ? d.toe : '';
      const thumb = el('span', { class: 'unit-thumb', attrs: { 'aria-hidden': 'true' } });
      const draw = async () => { const r = await client.ask('symbol.preview', { sidc: sidc.value.trim() || '10061000000000000000', size: 24 }); thumb.innerHTML = r.ok ? r.value.svg : ''; thumb.classList.toggle('is-invalid', !sidc.value.trim() || !(r.ok && r.value.valid)); };
      sidc.addEventListener('input', draw);
      thumbs.set(key, { sidc, toe });
      draw();
      const [label, parent] = key.split('|');
      return el('li', { class: `book-row${d.sidc ? '' : ' is-unknown'}${d.guess ? ' is-guess' : ''}`, dataset: { bookRow: key } },
        el('div', { class: 'list-row' }, thumb, el('span', { class: 'unit-label', text: `${label} · ${parent}` }), el('span', { class: 'system-meta', text: `×${n}${d.guess ? ` · as in ${d.guess}: check` : d.sidc ? '' : ' · needs a symbol'}` })),
        el('div', { class: 'band-line book-line' }, sidc, toe));
    });
    const go = el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { bookGo: '' }, text: 'Import order of battle', on: { click: run } });
    box.replaceChildren(el('p', { class: 'hint', text: 'Each kind of unit on the chart: its symbol, and the page listing its equipment. Filled in from before; set the rest once (the symbol picker in Orders of battle › Add unit writes codes to copy).' }),
      el('ul', { class: 'graphic-items book-rows' }, ...rows),
      el('div', { class: 'actions' }, go));

    async function run() {
      const name = nameInput.value.trim();
      const number = numberInput.value.trim();
      if (!name || !number) { status.textContent = 'Give the order of battle a name and a number first.'; return; }
      const set = Object.fromEntries([...thumbs].map(([k, c]) => [k, { ...(c.sidc.value.trim() ? { sidc: c.sidc.value.trim() } : {}), ...(c.toe.value ? { toe: c.toe.value } : {}) }]));
      const built = buildOrbat(entry.chart, { name, number, dictionary: set, toes: book.toes });
      if (built.unknown.length) { status.textContent = `Set a symbol for: ${built.unknown.join(', ')}.`; return; }
      prefs?.set(SAVED, { ...saved, [entry.type]: { ...(saved[entry.type] ?? {}), ...set } }); // remembered for the next chart of this kind
      const existing = await client.ask('orbat.list');
      const types = await importTypes(client, built.types); // each equipment page a unit type (D66), before the units that name them
      const r = types.problems.length ? { ok: false, problems: types.problems } : await importOrbats(client, importPlan([{ name, units: built.units }], existing.ok ? existing.value : []));
      if (destroyed) return;
      if (!r.ok) { status.textContent = `Not imported: ${r.problems.slice(0, 6).map((p) => `${p.column ? `${p.column} ` : ''}${p.reason}${p.row ? ` (unit ${p.row - 1})` : ''}`).join('; ')}`; return; }
      panel.replaceChildren();
      status.textContent = `Imported ${name}: ${built.units.length} units of ${built.types.length} unit types from p.${entry.page}.`;
    }
  }

  return { destroy() { destroyed = true; } };
}
