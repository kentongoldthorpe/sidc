// The slide of the sheet shown (D142): the Export tab of the Form quadrant and, while it is open, the
// Picture quadrant. The picture is the very canvas that is saved as the PNG, repainted as the data
// changes; PowerPoint is the same slide as PowerPoint's own objects (text boxes, lines, SVG pictures),
// to be edited there.
//
//   slidesOfSheet({ client, sheet, sheets, aspect, forecast, temperatureUnit, now }) → { ok, slides: { slide, name }[], dtg, note? } | { ok: false, message }
//   hasSlide(sheet) → boolean
//   mountSheetSlideView({ client, root, board, saveFile, prefs, temperatureUnit }) → { show(sheet, sheets, values), destroy() }
import { el, describeError } from './dom.js';
import { TABS, readSheetName, sheetCodes, cellText } from '../../files/workbook.js';
import { layoutTableSlides } from '../../export/table-slide.js';
import { SLIDE_SIZES, formatDtg, slideFileName } from '../../export/slide-layout.js';
import { paintSlide, canvasToPng, svgToPng } from '../../export/paint-slide.js';
import { slidePptx } from '../../export/pptx.js';
import { weatherSlides } from './weather-slide-export.js';
import { orbatSlide } from './orbat-chart-export.js';
import { templateSlide } from './template-slide-export.js';
import { coalesce } from './coalesce.js';

const lower = (x) => String(x ?? '').trim().toLowerCase();
const TABLES = [TABS.gaps, TABS.events, TABS.systems, TABS.types, TABS.criteria, TABS.threatCoas, TABS.phases].map(lower);
const WEATHER = [TABS.forecast, TABS.light].map(lower);

/** Whether the sheet has a slide of its own here (a COA's is made from the map: the Export tab there is the map's). */
export function hasSlide(sheet) {
  const kind = readSheetName(sheet).kind;
  return TABLES.includes(lower(sheet)) || WEATHER.includes(lower(sheet)) || kind === 'orbat' || kind === 'threat';
}

export async function slidesOfSheet({ client, sheet, sheets = [], aspect = '16:9', forecast = '', temperatureUnit = 'F', now = () => new Date().toISOString() }) {
  const fail = (r) => ({ ok: false, message: describeError(r.error) });
  const name = lower(sheet);
  const read = readSheetName(sheet);
  if (WEATHER.includes(name)) {
    const listed = await client.ask('weather.list');
    if (!listed.ok) return fail(listed);
    const found = listed.value.find((f) => lower(f.name) === lower(forecast)) ?? listed.value[0];
    if (!found) return { ok: false, message: 'No forecast yet: add rows to the Forecast sheet, then Check and apply.' };
    return weatherSlides({ client, forecastId: found.id, aspect, now, temperatureUnit });
  }
  if (read.kind === 'orbat' || read.kind === 'threat') {
    const project = await client.ask('project.export');
    if (!project.ok) return fail(project);
    const codes = sheetCodes(project.value);
    const idOf = (list) => (list ?? []).find((x) => lower(codes.get(x.id)) === lower(read.code))?.id;
    if (read.kind === 'orbat') {
      const id = idOf(project.value.orbats);
      const got = id ? await client.ask('orbat.get', { orbatId: id }) : null;
      if (!got?.ok) return { ok: false, message: 'This order of battle is not applied yet: Check and apply, then its chart is drawn.' };
      const made = await orbatSlide({ client, orbat: got.value, aspect, now });
      return made.ok ? { ok: true, dtg: made.dtg, slides: [{ slide: made.slide, name: made.name }], note: made.plan.shown < made.plan.total ? `${made.plan.shown} of ${made.plan.total} units shown (three levels).` : '' } : made;
    }
    const id = idOf(project.value.threatModels);
    const got = id ? await client.ask('threat-model.get', { modelId: id }) : null;
    if (!got?.ok) return { ok: false, message: 'This threat model is not applied yet: Check and apply, then its template is drawn.' };
    const made = await templateSlide({ client, model: got.value, play: 'formation', aspect, now });
    return made.ok ? { ok: true, dtg: made.dtg, slides: [{ slide: made.slide, name: made.name }] } : made;
  }
  if (TABLES.includes(name)) { // straight from the sheet as it stands, so it fills as it is typed
    const settings = await client.ask('settings.get');
    if (!settings.ok) return fail(settings);
    const rows = sheets.find((x) => lower(x.name) === name)?.rows ?? [];
    const dtg = formatDtg(now());
    const slides = layoutTableSlides({ title: sheet, header: (rows[0] ?? []).map(cellText), rows: rows.slice(1).map((r) => r.map(cellText)), aspect, marking: settings.value.marking, dtg });
    return { ok: true, dtg, slides: slides.map((slide, i) => ({ slide, name: `${sheet}${slides.length > 1 ? ` ${i + 1}` : ''}` })) };
  }
  return { ok: false, message: `${sheet} has no slide.` };
}

export function mountSheetSlideView({ client, root, board, saveFile, prefs = null, temperatureUnit = null, now = () => new Date().toISOString() }) {
  const doc = root.ownerDocument;
  let destroyed = false;
  let shown = null; // { sheet, sheets, values }
  let made = null;
  let seq = 0;
  let aspect = prefs?.get('slideAspect', '16:9') in SLIDE_SIZES ? prefs.get('slideAspect', '16:9') : '16:9';
  const shape = el('select', { attrs: { name: 'slide-aspect', 'aria-label': 'Slide shape' }, on: { change: () => { aspect = shape.value; prefs?.set('slideAspect', aspect); paint(); } } },
    ...Object.keys(SLIDE_SIZES).map((a) => el('option', { attrs: { value: a }, text: a === '2:1' ? '2:1 (16:8: a 16:9 slide less a header and footer)' : a })));
  shape.value = aspect;
  const status = el('p', { class: 'hint', attrs: { role: 'status' }, dataset: { slideStatus: '' } });
  const pngButton = el('button', { class: 'primary', attrs: { type: 'button' }, dataset: { slidePng: '' }, text: 'Save PNG', on: { click: () => save('png') } });
  const pptxButton = el('button', { attrs: { type: 'button', title: 'The same slide as PowerPoint objects: text boxes, lines and SVG pictures, to edit there' }, dataset: { slidePptx: '' }, text: 'Save PowerPoint', on: { click: () => save('pptx') } });
  root.replaceChildren(
    el('p', { class: 'hint', text: 'The picture is the slide, exactly as it is saved. It follows the sheet: a table fills as it is typed; a chart, a template or the weather is redrawn when the sheet is applied.' }),
    el('label', { class: 'field' }, el('span', { text: 'Slide shape' }), shape),
    el('div', { class: 'actions' }, pngButton, pptxButton), status);
  const stage = el('div', { class: 'slide-stage', dataset: { slideStage: '' } });
  board.replaceChildren(stage);

  const paint = coalesce(async () => {
    if (destroyed || !shown) return;
    const mine = ++seq;
    const result = await slidesOfSheet({ client, sheet: shown.sheet, sheets: shown.sheets, aspect, forecast: shown.values?.forecast ?? '', temperatureUnit: temperatureUnit?.get() ?? 'F', now });
    if (destroyed || mine !== seq) return;
    made = result.ok ? result : null;
    pngButton.disabled = pptxButton.disabled = !made;
    if (!result.ok) { stage.replaceChildren(el('p', { class: 'hint', text: result.message })); status.textContent = ''; return; }
    const canvases = await Promise.all(result.slides.map(({ slide }) => paintSlide(slide, doc)));
    if (destroyed || mine !== seq) return;
    canvases.forEach((c, i) => { c.className = 'slide-canvas'; c.dataset.slide = result.slides[i].name; c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Slide: ${result.slides[i].name}`); });
    stage.replaceChildren(...canvases);
    status.textContent = `${result.slides.length} slide${result.slides.length === 1 ? '' : 's'}, ${canvases[0].width} × ${canvases[0].height} px.${result.note ? ` ${result.note}` : ''}`;
  });

  async function save(format) {
    if (!made) return;
    const names = [];
    for (const { slide, name } of made.slides) {
      const fileName = slideFileName(name, made.dtg, format);
      if (format === 'pptx') {
        const bytes = await slidePptx(slide, { title: name, pngOf: (svg, w, h) => svgToPng(svg, w * 4, h * 4, doc) });
        await saveFile(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), fileName);
      } else await saveFile(await canvasToPng(await paintSlide(slide, doc)), fileName);
      names.push(fileName);
    }
    status.textContent = `Saved ${names.join(', ')}.`;
  }

  const off = client.subscribe?.('*', () => { if (shown) paint(); });
  return {
    /** The sheet whose slide to show (and its rows as they stand, the row's cells for which forecast). null: nothing. */
    show(sheet, sheets = [], values = null) { shown = sheet ? { sheet, sheets, values: values ?? shown?.values ?? null } : null; if (shown) paint(); },
    destroy() { destroyed = true; off?.(); root.replaceChildren(); board.replaceChildren(); },
  };
}
