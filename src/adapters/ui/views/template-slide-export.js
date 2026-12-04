// Template slide export (T-7): the play shown (formation or a threat COA) → a PNG, with the
// project's classification marking and slide shape, and today's DTG. Also as SVG, whole or in
// pieces (D100), for PowerPoint.
import { templateAsShown } from '../../../domain/task-org.js';
import { layoutTemplateSlide, playOf } from '../../export/template-slide.js';
import { paintSlide, canvasToPng } from '../../export/paint-slide.js';
import { slideToSvg, slidePieces } from '../../export/slide-svg.js';
import { writeZip } from '../../exchange/zip.js';
import { formatDtg, slideFileName } from '../../export/slide-layout.js';
import { symbolName } from './symbol-picker.js';
import { describeError } from './dom.js';

const SYMBOL_SIZE = 40; // on a 1080-pixel-high slide
/** Fitted, units drawn smaller than this (times their size) are hard to read on a projected slide. */
const SMALL = 0.6;

const PIECES_README = `Threat template in pieces, for PowerPoint

slide.svg     the whole slide
zones.svg     the zones and lanes, with their names
lines.svg     lines, areas and moves (when the template has any)
key.svg       the key
units/        each unit as drawn on the slide: its symbol, its number when it is a stack, its name
symbols/      each kind of symbol on its own

In PowerPoint (2019, 2021 or Microsoft 365): Insert > Pictures > This Device, and choose the files.
Each comes in at the size it has on the slide. They stay sharp at any size.
To change a picture's parts (move one unit, recolour a line, edit a name): select it, then
Graphics Format > Convert to Shape. slide.svg converted this way becomes the whole slide as
separate shapes: each unit, the zones, the key.
PowerPoint 2016 and earlier cannot read SVG: use Slide (PNG) there.

Check the classification marking before you pass these files on: only slide.svg carries the banners.
`;

/**
 * @param {{ format?: 'png'|'svg'|'pieces', fit?: boolean, stack?: boolean }} options
 *   format: a PNG slide, the same slide as one SVG, or a ZIP of SVG pieces (D100).
 *   fit: a template with a zone grid is drawn with its zones sized to their units; stack: like units of a cell as one.
 * @returns {Promise<{ ok: true, fileName: string, note: string } | { ok: false, message: string }>}
 */
export async function exportTemplateSlide({ client, model, play, saveFile, doc, now = () => new Date().toISOString(), gridStep = 'auto', rangeShown = () => true, labels = true, labelMask = true,
  format = 'png', fit = true, stack = true }) {
  const shown = playOf(model, play);
  if (!shown) return { ok: false, message: 'That play no longer exists.' };
  const settings = await client.ask('settings.get');
  if (!settings.ok) return { ok: false, message: describeError(settings.error) };
  const aspect = settings.value.frame?.aspect ?? '16:9';
  const size = Math.round(SYMBOL_SIZE * ((aspect === '16:9' ? 1080 : 1200) / 1080));
  // Units as task-organised (D60), with the rings their equipment brings (D63).
  const [orbats, systems] = await Promise.all([client.ask('orbat.list', { resolved: true }), client.ask('system.list')]);
  const template = orbats.ok ? templateAsShown(shown.template, orbats.value, { systems: systems.ok ? systems.value : [] }) : shown.template;
  const units = template.units;
  const shownModel = play === 'formation' ? { ...model, formation: template } : { ...model, coas: model.coas.map((c) => (c.id === play ? { ...c, template } : c)) };
  // Fitted, the slide writes each name itself under the symbol, so the symbols are asked for without it.
  const fitting = fit && Boolean(template.grid);
  const named = labels && !fitting;
  const amplifier = (u) => (u.modifiers?.reinforcedReduced ? { reinforcedReduced: u.modifiers.reinforcedReduced } : {});
  // One symbol per kind for the key, without label or (+)/(-).
  const kinds = [...new Set(units.map((u) => u.sidc))];
  const [previews, bare] = await Promise.all([
    Promise.all(units.map((u) => client.ask('symbol.preview', { sidc: u.sidc, label: named ? u.label : '', modifiers: amplifier(u), size, ...(named && labelMask ? { labelMask: true } : {}) }))),
    Promise.all(kinds.map((sidc) => client.ask('symbol.preview', { sidc, size }))),
  ]);
  const failed = [...previews, ...bare].find((r) => !r.ok);
  if (failed) return { ok: false, message: describeError(failed.error) };
  const keyOf = new Map(kinds.map((sidc, i) => [sidc, bare[i].value]));
  const dtg = formatDtg(now());
  const slide = layoutTemplateSlide({ model: shownModel, play, aspect, marking: settings.value.marking, dtg, symbols: previews.map((r) => r.value), gridStep, rangeShown,
    fit, stack, labels, keySymbols: units.map((u) => keyOf.get(u.sidc)), symbolName });
  const note = slide.fitted && slide.unitScale < SMALL
    ? ` Units are drawn at ${Math.round(slide.unitScale * 100)}% to fit, which is small to read: ${stack ? '' : 'stack like units, '}${labels ? 'untick Labels on the canvas, ' : ''}or make a slide of fewer units.` : '';
  if (format === 'svg') {
    const fileName = slideFileName(shown.title, dtg, 'svg');
    await saveFile(new Blob([slideToSvg(slide, { title: shown.title })], { type: 'image/svg+xml' }), fileName);
    return { ok: true, fileName, note };
  }
  if (format === 'pieces') {
    const label = new Map(units.map((u) => [String(u.id), u.label || u.sidc]));
    const pieces = slidePieces(slide, { title: shown.title, unitName: (id) => label.get(id) ?? id, symbolName });
    const fileName = slideFileName(`${shown.title} pieces`, dtg, 'zip');
    await saveFile(new Blob([writeZip([{ name: 'README.txt', data: PIECES_README }, ...pieces.map((p) => ({ name: p.name, data: p.svg }))])], { type: 'application/zip' }), fileName);
    return { ok: true, fileName, note };
  }
  const fileName = slideFileName(shown.title, dtg);
  await saveFile(await canvasToPng(await paintSlide(slide, doc)), fileName);
  return { ok: true, fileName, note };
}
