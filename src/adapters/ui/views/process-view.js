// Process (D75): the four steps of IPOE as a checklist read from the project (nothing is ticked by
// hand), the one thing to do next with a way to go there, and the gaps: what the order does not say,
// the assumption used meanwhile, and whether it is still open. The gaps are also the workbook's Gaps sheet.
import { el, describeError } from './dom.js';
import { gapOpen } from '../../../domain/gaps.js';

/** @param {{ client: object, root: HTMLElement, summary?: HTMLElement|null, onGo?: (item: { sheet?: string, mode?: string, section: string }) => void }} options */
export function mountProcessView({ client, root, summary = null, onGo = () => {} }) {
  let destroyed = false;
  let process = null;
  let gaps = { revision: 0, rows: [] };
  let editing = null; // a gap id, 'new', or null
  const opened = new Set(); // steps opened or closed by hand: { n: boolean } as "n:1" / "n:0"

  const alert = el('p', { class: 'alert', attrs: { role: 'alert' } });
  const status = el('p', { class: 'status', attrs: { role: 'status' } });
  const next = el('div', { class: 'process-next', dataset: { processNext: '' } });
  const steps = el('div', { class: 'stack', dataset: { processSteps: '' } });
  const list = el('ul', { class: 'graphic-items', dataset: { gapRows: '' }, attrs: { 'aria-label': 'Gaps' } });
  const editor = el('div', {});
  root.replaceChildren(el('div', { class: 'stack' },
    next, steps,
    el('fieldset', { class: 'group', dataset: { gaps: '' } }, el('legend', { text: 'Gaps and assumptions' }),
      el('p', { class: 'hint', text: 'What the order or the data does not say, and what you assume meanwhile. Open until its status starts with decided, answered, closed, done or resolved. It is the Gaps sheet.' }),
      alert, list,
      el('div', { class: 'actions' }, el('button', { attrs: { type: 'button' }, dataset: { addGap: '' }, text: 'Add gap', on: { click: () => { editing = 'new'; renderEditor(); } } })),
      editor, status)));

  // Where an item is done (D133): a sheet, else a mode's tools. The words on the button say which.
  const MODES = { map: 'Map', mcoo: 'MCOO', threat: 'Threat models', weather: 'Weather', export: 'Export', sheets: 'Sheets' };
  const place = (i) => (i.sheet ? `${i.sheet.replace(/_$/, '')} sheet` : MODES[i.mode] ?? 'Tools');
  const hasPlace = (i) => Boolean(i.sheet) || i.section !== 'process';
  const go = (i) => (!hasPlace(i) ? null : el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Go to: ${i.text} (${place(i)})`, title: place(i) }, dataset: { go: i.sheet ?? i.section }, text: 'Go', on: { click: () => onGo(i) } }));

  function renderProcess() {
    if (!process) { next.replaceChildren(); steps.replaceChildren(); return; }
    if (summary) summary.textContent = `${process.done} of ${process.total}`;
    const n = process.next;
    next.replaceChildren(...(n
      ? [el('p', { class: 'process-next-title' }, el('span', { class: 'hint', text: `Next · step ${n.step}` }), el('strong', { text: n.text })),
        el('p', { class: 'hint', text: n.detail }),
        !hasPlace(n) ? null : el('div', { class: 'actions' }, el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { goNext: n.sheet ?? n.section }, text: `Open: ${place(n)}`, on: { click: () => onGo(n) } }))]
      : [el('p', { class: 'process-next-title' }, el('strong', { text: 'Every step has its data.' })), el('p', { class: 'hint', text: 'Check the open gaps, then make the products in Export.' }), el('div', { class: 'actions' }, el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { goNext: 'export' }, text: 'Open: Export', on: { click: () => onGo({ mode: 'export', section: 'export' }) } }))]));
    steps.replaceChildren(...process.steps.map((s) => {
      const done = s.items.filter((i) => i.done).length;
      const open = opened.has(`${s.n}:1`) || (!opened.has(`${s.n}:0`) && n?.step === s.n);
      const box = el('details', { class: 'grid-group', dataset: { processStep: String(s.n) }, attrs: { open } },
        el('summary', {}, el('span', { text: `${s.n}. ${s.title}` }), el('span', { class: 'system-meta', text: ` ${done} of ${s.items.length}` })),
        el('ul', { class: 'process-items' }, ...s.items.map((i) => el('li', { class: i.done ? 'is-done' : n?.key === i.key ? 'is-next' : '', dataset: { processItem: i.key, done: String(i.done) } },
          el('span', { class: 'process-mark', attrs: { 'aria-hidden': 'true' }, text: i.done ? '✓' : '○' }),
          el('span', { class: 'process-text' }, el('span', { text: i.text }), el('span', { class: 'visually-hidden', text: i.done ? ' (done)' : ' (to do)' }), el('span', { class: 'hint', text: i.detail })),
          go(i)))));
      box.addEventListener('toggle', () => { opened.delete(`${s.n}:1`); opened.delete(`${s.n}:0`); opened.add(`${s.n}:${box.open ? 1 : 0}`); });
      return box;
    }));
  }

  function renderGaps() {
    const rows = [...gaps.rows.filter(gapOpen), ...gaps.rows.filter((g) => !gapOpen(g))];
    list.replaceChildren(...rows.map((g) => el('li', { class: gapOpen(g) ? '' : 'is-closed', dataset: { gapRow: g.id, open: String(gapOpen(g)) } },
      el('div', { class: 'list-row' },
        el('span', { class: 'process-text' }, el('span', { text: g.gap })),
        el('span', { class: 'system-meta', text: g.status || 'open' }),
        el('span', { class: 'actions' },
          el('button', { class: 'link', attrs: { type: 'button', 'aria-label': `Edit gap: ${g.gap}` }, text: 'Edit', on: { click: () => { editing = g.id; renderEditor(); } } }),
          el('button', { class: 'link danger', attrs: { type: 'button', 'aria-label': `Remove gap: ${g.gap}` }, text: 'Remove', on: { click: () => save(gaps.rows.filter((x) => x.id !== g.id), 'Removed.') } }))),
      g.assumption ? el('p', { class: 'hint orbat-equipment', text: `Assumed: ${g.assumption}` }) : null)));
    if (!rows.length) list.replaceChildren(el('li', { class: 'placeholder', text: 'No gaps written down yet.' }));
  }

  async function save(rows, done) {
    const r = await client.send('gaps.set', { expectedRevision: gaps.revision, rows });
    if (destroyed) return false;
    if (!r.ok) { alert.textContent = (r.error.details?.problems ?? []).map((p) => `${p.field.replace(/^rows\[\d+\]\.?/, '')}: ${p.reason}`).join('; ') || describeError(r.error); return false; }
    alert.textContent = ''; status.textContent = done;
    return true;
  }

  function renderEditor() {
    if (!editing) { editor.replaceChildren(); return; }
    const g = gaps.rows.find((x) => x.id === editing) ?? null;
    const area = (name, max, placeholder) => { const t = el('textarea', { attrs: { name: `gap-${name}`, rows: 2, maxlength: max, placeholder } }); t.value = g?.[name] ?? ''; return t; };
    const f = { gap: area('gap', 400, 'what is missing or does not agree'), why: area('why', 300, 'what it holds up'), assumption: area('assumption', 500, 'what you use until it is answered'),
      status: el('input', { attrs: { name: 'gap-status', autocomplete: 'off', maxlength: 60, value: g?.status ?? '', placeholder: 'open, RFI, decided, answered …', list: 'gap-statuses' } }) };
    const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
    const onSave = async () => {
      const row = { ...(g ? { id: g.id } : {}), ...Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value.trim()]).filter(([, v]) => v)) };
      const rows = g ? gaps.rows.map((x) => (x.id === g.id ? row : x)) : [...gaps.rows, row];
      if (await save(rows, g ? 'Saved.' : 'Added.')) { editing = g ? null : 'new'; renderEditor(); }
    };
    editor.replaceChildren(el('fieldset', { class: 'group', dataset: { gapEditor: '' } }, el('legend', { text: g ? 'Edit gap' : 'New gap' }),
      field('Gap', f.gap), field('Why it matters', f.why), field('Assumption', f.assumption), field('Status', f.status),
      el('datalist', { attrs: { id: 'gap-statuses' } }, ...['open', 'RFI', 'decided', 'answered', 'closed'].map((v) => el('option', { attrs: { value: v } }))),
      el('div', { class: 'actions' },
        el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Save', on: { click: onSave } }),
        el('button', { attrs: { type: 'button' }, text: 'Close', on: { click: () => { editing = null; renderEditor(); } } }))));
    f.gap.focus();
  }

  let loading = null; let again = false;
  async function load() {
    if (loading) { again = true; return loading; } // many events arrive together: read once more after this read
    loading = (async () => {
      const [p, g] = await Promise.all([client.ask('process.get'), client.ask('gaps.get')]);
      if (destroyed) return;
      if (p.ok && Array.isArray(p.value?.steps)) process = p.value;
      if (g.ok && Array.isArray(g.value?.rows)) gaps = g.value; else if (!g.ok) alert.textContent = describeError(g.error);
      renderProcess(); renderGaps();
    })();
    await loading; loading = null;
    if (again && !destroyed) { again = false; return load(); }
    return undefined;
  }
  const offs = ['gaps.*', 'event-matrix.*', 'graphic.*', 'coa.*', 'symbol.*', 'threat-model.*', 'threat-coa.*', 'orbat.*', 'system.*', 'settings.*', 'weather.*', 'project.*'].map((t) => client.subscribe(t, () => load()));
  return { ready: load(), refresh: load, destroy() { destroyed = true; offs.forEach((off) => off()); } };
}
