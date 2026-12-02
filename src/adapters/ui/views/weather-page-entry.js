// Typing a forecast in from the weather page (D80): a grid with the page's rows in the page's
// order, a day per pair of columns (0600, 1800), every cell typed as it reads on the page.
import { el, describeError } from './dom.js';
import { PAGE_ROWS, PAGE_TIMES, PAGE_WEATHER, readPageGrid, pageCellText, pageDayLabel, addDays } from '../../files/weather-page.js';

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const cellKey = (row, date, half) => (row.perDay ? `${row.key}|${date}` : `${row.key}|${date}|${half}`);

/**
 * @param {{ client: object, forecast: () => object|null, unit: () => 'F'|'C', say: (text: string) => void, today?: () => string }} options
 * @returns {{ element: HTMLElement, show(): void }} show(): fill the grid from the forecast (after a load, or a change of unit)
 */
export function createWeatherPageEntry({ client, forecast, unit, say, today = localToday }) {
  let typed = {}; // cell key → text typed and not yet saved
  let startedFor = null;
  const start = el('input', { attrs: { type: 'date', name: 'page-start', 'aria-label': 'First day' } });
  const days = el('input', { attrs: { type: 'number', name: 'page-days', min: 1, max: 7, value: 4, 'aria-label': 'Days' } });
  const table = el('table', { class: 'weather-table page-entry' });
  const problems = el('ul', { class: 'import-problems' });
  const field = (text, control) => el('label', { class: 'field' }, el('span', { text }), control);
  const element = el('details', { class: 'weather-section weather-form', dataset: { pageEntry: '' } },
    el('summary', { text: 'Type it in from the weather page' }),
    el('div', { class: 'stack' },
      el('p', { class: 'hint', text: 'Same rows as the page, top to bottom. Type each cell as it reads there, units and all: W 2 kt, 3 - 17 kt, 16407.03 m, 27.41 in/Hg. A dash in Cloud Ceiling means no ceiling. An empty cell changes nothing.' }),
      el('div', { class: 'position' }, field('First day', start), field('Days', days)),
      el('div', { class: 'table-scroll' }, table),
      problems,
      el('div', { class: 'actions' }, el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { savePage: '' }, text: 'Save forecast', on: { click: onSave } }))));

  const dates = () => {
    const n = Math.min(7, Math.max(1, Math.round(Number(days.value)) || 1));
    return /^\d{4}-\d{2}-\d{2}$/.test(start.value) ? Array.from({ length: n }, (_, i) => addDays(start.value, i)) : [];
  };
  const kept = (date, half) => forecast()?.periods.find((p) => p.date === date && (half === undefined || p.half === half));

  function draw() {
    const list = dates();
    const control = (row, date, time) => {
      const key = cellKey(row, date, time?.half);
      const value = typed[key] ?? pageCellText(row.key, kept(date, time?.half), { temperatureUnit: unit() });
      const label = `${row.label}, ${pageDayLabel(date)}${time ? ` ${time.label}` : ''}`;
      const remember = (e) => { typed[key] = e.target.value; e.target.removeAttribute('aria-invalid'); };
      if (row.choice) {
        const select = el('select', { attrs: { name: `page-${row.key}-${date}-${time.label}`, 'aria-label': label }, dataset: { cell: key }, on: { change: remember } },
          el('option', { attrs: { value: '' }, text: '—' }), ...Object.entries(PAGE_WEATHER).map(([v, text]) => el('option', { attrs: { value: v }, text })));
        select.value = value;
        return select;
      }
      return el('input', { attrs: { name: `page-${row.key}-${date}${time ? `-${time.label}` : ''}`, autocomplete: 'off', 'aria-label': label, placeholder: row.example, value }, dataset: { cell: key }, on: { input: remember } });
    };
    table.replaceChildren(
      el('thead', {},
        el('tr', {}, el('th', { attrs: { scope: 'col', rowspan: 2 }, text: '' }), ...list.map((d) => el('th', { attrs: { scope: 'colgroup', colspan: 2 }, text: pageDayLabel(d) }))),
        el('tr', {}, ...list.flatMap(() => PAGE_TIMES.map((t) => el('th', { attrs: { scope: 'col' }, text: t.label }))))),
      el('tbody', {}, ...PAGE_ROWS.map((row) => el('tr', { dataset: { pageRow: row.key } },
        el('th', { attrs: { scope: 'row' }, text: row.label }),
        ...list.flatMap((d) => (row.perDay ? [el('td', { attrs: { colspan: 2 } }, control(row, d, null))] : PAGE_TIMES.map((t) => el('td', {}, control(row, d, t)))))))));
  }
  [start, days].forEach((c) => c.addEventListener('change', draw));

  function show() {
    const f = forecast();
    if (!f) return;
    if (startedFor !== f.id) { startedFor = f.id; typed = {}; problems.replaceChildren(); start.value = f.periods[0]?.date ?? today(); }
    draw();
  }

  async function onSave() {
    const f0 = forecast();
    if (!f0) return;
    problems.replaceChildren();
    const got = await client.ask('weather.get', { forecastId: f0.id });
    if (!got.ok) { problems.replaceChildren(el('li', { text: describeError(got.error) })); return; }
    const f = got.value;
    const cells = Object.fromEntries([...table.querySelectorAll('[data-cell]')].map((c) => [c.dataset.cell, c.value]));
    const read = readPageGrid({ dates: dates(), cells, existing: f.periods, temperatureUnit: unit() });
    if (read.problems.length) {
      for (const p of read.problems) table.querySelector(`[data-cell="${p.half ? `${p.key}|${p.date}|${p.half}` : `${p.key}|${p.date}`}"]`)?.setAttribute('aria-invalid', 'true');
      problems.replaceChildren(...read.problems.map((p) => el('li', { text: `${PAGE_ROWS.find((r) => r.key === p.key).label}, ${pageDayLabel(p.date)}${p.half ? ` ${PAGE_TIMES.find((t) => t.half === p.half).label}` : ''}: ${p.reason}` })));
      return;
    }
    if (!read.periods.length) { problems.replaceChildren(el('li', { text: 'Nothing typed yet.' })); return; }
    const result = await client.send('weather.import', { forecastId: f.id, expectedRevision: f.revision, periods: read.periods });
    if (!result.ok) { problems.replaceChildren(...(result.error.details?.problems ?? [{ field: '', reason: describeError(result.error) }]).map((p) => el('li', { text: `${p.field}: ${p.reason}` }))); return; }
    typed = {};
    draw();
    say(`Saved ${read.periods.length} period${read.periods.length === 1 ? '' : 's'}.`);
  }

  return { element, show };
}
