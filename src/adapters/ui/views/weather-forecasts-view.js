// Forecasts section (driving adapter, Epic 4): the project's forecasts for its area of operations.
// Create, select, import a CSV (docs/WEATHER-IMPORT.md) and delete. The selected forecast is shown on
// the weather board. From a location (D134): the NOAA forecast for a point (api.weather.gov, United
// States only, needs the network) and the light data worked out here for any place (no network).
import { el, describeError } from './dom.js';
import { readWeatherCsv, writeForecastCsv, writeLightCsv, writeMatrixCsv } from '../../files/weather-csv.js';
import { formatDtg, slideFileName } from '../../export/slide-layout.js';
import { exportWeatherSlides } from './weather-slide-export.js';
import { fetchNoaaForecast } from '../../weather/noaa.js';
import { lightForDays } from '../../../domain/light.js';
import { readTypedPoints } from '../../../domain/typed-points.js';
import { toMgrs } from '../../../domain/mgrs.js';

/**
 * @param {{ client: object, root: HTMLElement, forecastSelection: object, summary?: HTMLElement|null,
 *           saveFile?: (blob: Blob, name: string) => Promise<void>|void, now?: () => string }} options
 * saveFile: where exported weather files go (docs/WEATHER-IMPORT.md, "Exporting").
 * @returns {{ ready: Promise<void>, refresh(): Promise<void>, destroy(): void }}
 */
export function mountWeatherForecastsView({ client, root, forecastSelection, summary = null, saveFile = async () => {}, now = () => new Date().toISOString(), temperatureUnit = null, aoStore = null, fetchFn = (...args) => globalThis.fetch(...args), offsetHours = () => -new Date().getTimezoneOffset() / 60 }) {
  let destroyed = false;
  let forecasts = [];
  let seq = 0;

  const alert = el('div', { class: 'alert', attrs: { role: 'alert' } });
  const status = el('p', { class: 'status', attrs: { role: 'status' } });
  const name = el('input', { attrs: { name: 'forecast-name', autocomplete: 'off', maxlength: 80, placeholder: 'e.g. AO IRON, 25–27 NOV', 'aria-label': 'New forecast name' } });
  const area = el('input', { attrs: { name: 'forecast-area', autocomplete: 'off', maxlength: 120, placeholder: 'Area (optional)', 'aria-label': 'Area of the new forecast' } });
  const form = el('form', { class: 'stack', dataset: { newForecast: '' }, attrs: { novalidate: true }, on: { submit: onCreate } },
    el('div', { class: 'row new-coa-row' }, name, el('button', { class: 'primary', attrs: { type: 'submit' }, text: 'Create' })), area);
  const empty = el('p', { class: 'placeholder', text: 'No forecasts yet. Create one, then import a CSV or type the periods in.' });
  const list = el('ul', { class: 'system-items', attrs: { 'aria-label': 'Forecasts' } });
  const mode = el('select', { attrs: { name: 'import-mode', 'aria-label': 'Import mode' } },
    el('option', { attrs: { value: 'merge' }, text: 'Merge' }), el('option', { attrs: { value: 'replace' }, text: 'Replace all' }));
  const fileInput = el('input', { attrs: { type: 'file', hidden: true, accept: '.csv,text/csv', 'aria-label': 'Import weather from a CSV file', tabindex: '-1' }, on: { change: onImportFile } });
  const problems = el('ul', { class: 'import-problems' });
  // From a location (D134)
  const localDate = () => new Date(Date.parse(now()) + offsetHours() * 3600000).toISOString().slice(0, 10);
  const place = el('input', { attrs: { name: 'weather-place', autocomplete: 'off', spellcheck: 'false', placeholder: '11S NV 1234 5678 or 35.26, -116.68', 'aria-label': 'Place: a grid or a latitude and longitude' } });
  const offset = el('input', { attrs: { name: 'weather-offset', type: 'number', step: '0.25', min: '-12', max: '14', value: String(offsetHours()), 'aria-label': 'Local time: hours ahead of UTC (west is minus)' } });
  const fromDate = el('input', { attrs: { name: 'weather-from', type: 'date', value: localDate(), 'aria-label': 'Light data from this day' } });
  const dayCount = el('input', { attrs: { name: 'weather-days', type: 'number', min: '1', max: '60', step: '1', value: '7', 'aria-label': 'Light data for this many days' } });
  const aoButton = el('button', { attrs: { type: 'button' }, dataset: { weatherAo: '' }, text: 'AO centre', on: { click: useAo } });
  const noaaButton = el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { weatherNoaa: '' }, text: 'Get NOAA forecast', on: { click: onNoaa } });
  const lightButton = el('button', { attrs: { type: 'button' }, dataset: { weatherLight: '' }, text: 'Work out light data', on: { click: onLight } });
  const fromPlace = el('fieldset', { class: 'group', dataset: { weatherPlace: '' } }, el('legend', { text: 'From a location' }),
    el('div', { class: 'row new-coa-row' }, place, aoButton),
    el('div', { class: 'row' },
      el('label', {}, el('span', { class: 'hint', text: 'UTC offset (h) ' }), offset),
      el('label', {}, el('span', { class: 'hint', text: 'From ' }), fromDate),
      el('label', {}, el('span', { class: 'hint', text: 'Days ' }), dayCount)),
    el('div', { class: 'actions' }, noaaButton, lightButton),
    el('p', { class: 'hint', text: 'NOAA forecast: about seven days from now for a point in the United States, from api.weather.gov (needs the network); each half day keeps its worst hour, and the light data for those days comes with it. Light data: worked out here for any place and any days, no network: BMNT and EENT are nautical twilight, illumination is the moon at 2400, times are local at the UTC offset. Both add to the selected forecast and overwrite the same days.' }));
  const selectedTools = el('fieldset', { class: 'group', dataset: { forecastTools: '' } }, el('legend', { text: 'Selected forecast' }),
    el('div', { class: 'row new-coa-row' }, mode, el('button', { attrs: { type: 'button' }, text: 'Import CSV…', on: { click: () => fileInput.click() } }), fileInput),
    el('p', { class: 'hint', text: 'A forecast file (one row per 0000–1200 or 1200–2400 period) or a light-data file (one row per day). See docs/WEATHER-IMPORT.md.' }),
    problems,
    fromPlace,
    el('div', { class: 'actions', dataset: { weatherExport: '' } }, el('span', { class: 'hint', text: 'Export:' }),
      el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { exportKind: 'slide' }, text: 'Slide (PNG)', on: { click: onSlide } }),
      ...[['forecast', 'Forecast CSV'], ['light', 'Light data CSV'], ['matrix', 'Effects matrix CSV'], ['json', 'All as JSON']]
        .map(([kind, text]) => el('button', { attrs: { type: 'button' }, dataset: { exportKind: kind }, text, on: { click: () => onExport(kind) } }))),
    el('div', { class: 'actions' }, el('button', { class: 'danger', attrs: { type: 'button' }, text: 'Delete forecast', on: { click: askDelete } })));
  const confirmText = el('p', {});
  const dialog = el('dialog', { class: 'confirm', attrs: { 'aria-label': 'Confirm delete' } }, confirmText,
    el('div', { class: 'actions' },
      el('button', { attrs: { type: 'button' }, text: 'Cancel', on: { click: () => dialog.close() } }),
      el('button', { class: 'danger', attrs: { type: 'button' }, text: 'Delete', on: { click: onConfirmDelete } })));
  root.replaceChildren(el('div', { class: 'stack' }, alert, form, empty, list, selectedTools, status, dialog));

  const say = (text) => { status.textContent = text; alert.textContent = ''; status.scrollIntoView?.({ block: 'nearest' }); };
  const fail = (text) => { alert.textContent = text; status.textContent = ''; alert.scrollIntoView?.({ block: 'nearest' }); };
  const days = (f) => (f.firstDate ? (f.firstDate === f.lastDate ? f.firstDate : `${f.firstDate} to ${f.lastDate}`) : 'no periods yet');

  function render() {
    empty.hidden = forecasts.length > 0;
    selectedTools.hidden = !forecasts.some((f) => f.id === forecastSelection.get());
    if (summary) summary.textContent = forecasts.length ? String(forecasts.length) : '';
    list.replaceChildren(...forecasts.map((f) => el('li', { dataset: { forecastId: f.id } },
      el('button', { class: 'list-row system-select', attrs: { type: 'button', 'aria-current': forecastSelection.get() === f.id ? 'true' : null }, on: { click: () => forecastSelection.set(f.id) } },
        el('span', { class: 'system-name', text: f.name }),
        el('span', { class: 'system-meta', text: `${f.area ? `${f.area} · ` : ''}${f.periodCount} period${f.periodCount === 1 ? '' : 's'} · ${days(f)}` })))));
  }

  async function load() {
    const mine = ++seq;
    const listed = await client.ask('weather.list');
    if (destroyed || mine !== seq) return;
    if (!listed.ok) { fail(describeError(listed.error)); return; }
    forecasts = listed.value;
    if (forecastSelection.get() === null && forecasts.length) forecastSelection.set(forecasts[0].id);
    else if (forecastSelection.get() !== null && !forecasts.some((f) => f.id === forecastSelection.get())) forecastSelection.set(forecasts[0]?.id ?? null);
    render();
  }

  async function onCreate(event) {
    event.preventDefault();
    const fields = { name: name.value, ...(area.value.trim() ? { area: area.value } : {}) };
    const result = await client.send('weather.create', fields);
    if (destroyed) return;
    if (!result.ok) { fail(describeError(result.error)); return; }
    name.value = ''; area.value = '';
    say(`Created ${result.value.name}.`);
    await load();
    forecastSelection.set(result.value.id);
  }

  async function onImportFile() {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    problems.replaceChildren();
    if (!file) return;
    const read = readWeatherCsv(await file.text());
    if (!read.ok) { showProblems(file.name, read.error.details.problems.map((p) => `${p.field}: ${p.reason}`)); return; }
    const latest = await client.ask('weather.get', { forecastId: forecastSelection.get() });
    if (!latest.ok) { fail(describeError(latest.error)); return; }
    const result = await client.send('weather.import', {
      forecastId: latest.value.id, expectedRevision: latest.value.revision, mode: mode.value,
      ...(read.value.periods ? { periods: read.value.periods } : { light: read.value.light }),
    });
    if (destroyed) return;
    if (!result.ok) { showProblems(file.name, (result.error.details?.problems ?? [{ field: '', reason: describeError(result.error) }]).map((p) => `${read.value.where(p.field)}: ${p.reason}`)); return; }
    const n = read.value.periods?.length ?? read.value.light.length;
    say(`Imported ${n} ${read.value.periods ? `period${n === 1 ? '' : 's'}` : `day${n === 1 ? '' : 's'} of light data`} from ${file.name}.`);
  }

  async function onSlide(event) {
    const forecastId = forecastSelection.get();
    if (!forecastId) return;
    const button = event.currentTarget;
    button.disabled = true;
    say('Making the slide…');
    const result = await exportWeatherSlides({ client, forecastId, saveFile, doc: root.ownerDocument, now, temperatureUnit: temperatureUnit?.get() ?? 'C' });
    button.disabled = false;
    if (destroyed) return;
    if (result.ok) say(`Exported ${result.fileNames.join(', ')}.`); else fail(result.message);
  }

  async function onExport(kind) {
    const forecastId = forecastSelection.get();
    if (!forecastId) return;
    const doc = await client.ask('weather.export', { forecastId });
    if (destroyed) return;
    if (!doc.ok) { fail(describeError(doc.error)); return; }
    const { forecast, matrix } = doc.value;
    const csvHeader = async () => { const h = await client.ask('export.header', { format: 'coa-builder/weather-csv' }); return h.ok ? h.value : null; };
    const stamp = formatDtg(now());
    let body; let name; let type = 'text/csv';
    if (kind === 'json') { body = `${JSON.stringify(doc.value, null, 2)}\n`; name = slideFileName(`${forecast.name} weather`, stamp, 'json'); type = 'application/json'; }
    else if (kind === 'forecast') { body = writeForecastCsv(forecast, await csvHeader()); name = slideFileName(`${forecast.name} forecast`, stamp, 'csv'); }
    else if (kind === 'light') { body = writeLightCsv(forecast, await csvHeader()); name = slideFileName(`${forecast.name} light data`, stamp, 'csv'); }
    else { body = writeMatrixCsv(matrix, await csvHeader()); name = slideFileName(`${forecast.name} effects matrix`, stamp, 'csv'); }
    if (destroyed) return;
    await saveFile(new Blob([body], { type }), name);
    say(`Exported ${name}.`);
  }

  // ---- from a location (D134) ----
  function useAo() {
    const points = aoStore?.get()?.points ?? [];
    if (!points.length) { fail('No area of operations yet: fill the AO sheet, or type a grid here.'); return; }
    const centre = { lat: points.reduce((n, q) => n + q.lat, 0) / points.length, lng: points.reduce((n, q) => n + q.lng, 0) / points.length };
    place.value = toMgrs(centre, 4) ?? `${centre.lat.toFixed(4)}, ${centre.lng.toFixed(4)}`;
    say(`The middle of ${aoStore.get().name || 'the area of operations'}.`);
  }
  /** The place and local time typed, or null with the mistake shown. */
  function readPlace() {
    if (!place.value.trim()) { fail('Type a grid or a latitude and longitude, or use the AO centre.'); place.focus(); return null; }
    const read = readTypedPoints(place.value);
    if (read.problem || !read.points?.length) { fail(`The place ${read.problem ? `"${read.problem.text}" ${read.problem.reason}` : 'could not be read'}.`); place.focus(); return null; }
    const hours = Number(offset.value);
    if (offset.value.trim() === '' || !Number.isFinite(hours) || hours < -12 || hours > 14) { fail('The UTC offset is hours ahead of UTC, from -12 to 14 (Pacific standard time is -8).'); offset.focus(); return null; }
    return { ...read.points[0], offsetMinutes: Math.round(hours * 60) };
  }
  async function importRows(rows, done) {
    const latest = await client.ask('weather.get', { forecastId: forecastSelection.get() });
    if (!latest.ok) { fail(describeError(latest.error)); return; }
    const result = await client.send('weather.import', { forecastId: latest.value.id, expectedRevision: latest.value.revision, mode: 'merge', ...rows });
    if (destroyed) return;
    if (!result.ok) { fail(`Not added: ${(result.error.details?.problems ?? []).slice(0, 3).map((x) => `${x.field}: ${x.reason}`).join('; ') || describeError(result.error)}`); return; }
    say(done);
  }
  const busy = (on) => { noaaButton.disabled = on; lightButton.disabled = on; };
  async function onNoaa() {
    problems.replaceChildren();
    const at = readPlace();
    if (!at) return;
    busy(true);
    say('Asking api.weather.gov…');
    const got = await fetchNoaaForecast({ fetch: fetchFn, lat: at.lat, lng: at.lng, today: localDate() });
    if (destroyed) return;
    busy(false);
    if (!got.ok) { fail(got.reason); return; }
    const v = got.value;
    offset.value = String(v.offsetMinutes / 60); // the point's own local time, so the light data matches
    const dates = [...new Set(v.periods.map((x) => x.date))];
    const light = lightForDays({ lat: at.lat, lng: at.lng, from: dates[0], days: dates.length, offsetMinutes: v.offsetMinutes });
    await importRows({ periods: v.periods, light },
      `NOAA forecast${v.place ? ` near ${v.place}` : ''}${v.office ? ` (office ${v.office})` : ''}: ${v.periods.length} periods, ${dates[0]} to ${dates[dates.length - 1]}, with light data${v.updated ? `; issued ${v.updated.slice(0, 16).replace('T', ' ')}Z` : ''}. Local time is UTC${v.offsetMinutes < 0 ? '−' : '+'}${Math.abs(v.offsetMinutes / 60)}.`);
  }
  async function onLight() {
    problems.replaceChildren();
    const at = readPlace();
    if (!at) return;
    const days = Number(dayCount.value);
    if (!fromDate.value || !Number.isInteger(days) || days < 1 || days > 60) { fail('Light data needs a first day and 1 to 60 days.'); return; }
    const light = lightForDays({ lat: at.lat, lng: at.lng, from: fromDate.value, days, offsetMinutes: at.offsetMinutes });
    if (!light.length) { fail('The light data could not be worked out for that place and day.'); return; }
    busy(true);
    await importRows({ light }, `Light data worked out for ${days} day${days === 1 ? '' : 's'} from ${fromDate.value}, local time UTC${at.offsetMinutes < 0 ? '−' : '+'}${Math.abs(at.offsetMinutes / 60)}.`);
    busy(false);
  }

  function showProblems(fileName, lines) {
    fail(`${fileName} was not imported: ${lines.length} problem${lines.length === 1 ? '' : 's'}.`);
    problems.replaceChildren(...lines.slice(0, 20).map((text) => el('li', { text })), ...(lines.length > 20 ? [el('li', { text: `… and ${lines.length - 20} more` })] : []));
  }

  function askDelete() {
    const f = forecasts.find((x) => x.id === forecastSelection.get());
    if (!f) return;
    confirmText.textContent = `Delete the forecast ${f.name} and all its periods and light data?`;
    dialog.showModal();
  }
  async function onConfirmDelete() {
    dialog.close();
    const latest = await client.ask('weather.get', { forecastId: forecastSelection.get() });
    if (!latest.ok) { fail(describeError(latest.error)); return; }
    const result = await client.send('weather.delete', { forecastId: latest.value.id, expectedRevision: latest.value.revision });
    if (destroyed) return;
    if (result.ok) say(`Deleted ${latest.value.name}.`); else fail(describeError(result.error));
  }

  const offs = [client.subscribe('weather.*', () => { load(); }), forecastSelection.subscribe(render)];
  return { ready: load(), refresh: load, destroy() { destroyed = true; offs.forEach((off) => off()); if (dialog.open) dialog.close(); } };
}
