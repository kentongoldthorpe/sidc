// Template slide export (T-7): the play shown (formation or a threat COA) → a PNG, with the
// project's classification marking and slide shape, and today's DTG.
import { templateAsShown } from '../../../domain/task-org.js';
import { layoutTemplateSlide, playOf } from '../../export/template-slide.js';
import { paintSlide, canvasToPng } from '../../export/paint-slide.js';
import { formatDtg, slideFileName, SLIDE_SIZES } from '../../export/slide-layout.js';
import { describeError } from './dom.js';

const SYMBOL_SIZE = 40; // on a 1080-pixel-high slide

/** @returns {Promise<{ ok: true, fileName: string } | { ok: false, message: string }>} */
/** The slide itself (D142: the preview and the files are made from the same one). → { ok, slide, name, dtg } */
export async function templateSlide({ client, model, play, aspect = null, now = () => new Date().toISOString(), gridStep = 'auto', rangeShown = () => true, labels = true, labelMask = true, symbolScale = 100 }) {
  const shown = playOf(model, play);
  if (!shown) return { ok: false, message: 'That play no longer exists.' };
  const settings = await client.ask('settings.get');
  if (!settings.ok) return { ok: false, message: describeError(settings.error) };
  aspect = aspect ?? settings.value.frame?.aspect ?? '16:9';
  const size = Math.max(10, Math.min(200, Math.round(SYMBOL_SIZE * (SLIDE_SIZES[aspect][1] / 1080) * (symbolScale / 100)))); // D107
  // Units as task-organised (D60), with the rings their equipment brings (D63).
  const [orbats, systems] = await Promise.all([client.ask('orbat.list', { resolved: true }), client.ask('system.list')]);
  const template = orbats.ok ? templateAsShown(shown.template, orbats.value, { systems: systems.ok ? systems.value : [] }) : shown.template;
  const units = template.units;
  const shownModel = play === 'formation' ? { ...model, formation: template } : { ...model, coas: model.coas.map((c) => (c.id === play ? { ...c, template } : c)) };
  const previews = await Promise.all(units.map((u) => client.ask('symbol.preview', { sidc: u.sidc, label: labels ? u.label : '', modifiers: u.modifiers?.reinforcedReduced ? { reinforcedReduced: u.modifiers.reinforcedReduced } : {}, size, ...(labels && labelMask ? { labelMask: true } : {}) })));
  const failed = previews.find((r) => !r.ok);
  if (failed) return { ok: false, message: describeError(failed.error) };
  const dtg = formatDtg(now());
  const slide = layoutTemplateSlide({ model: shownModel, play, aspect, marking: settings.value.marking, dtg, symbols: previews.map((r) => r.value), gridStep, rangeShown });
  return { ok: true, slide, name: shown.title, dtg };
}

export async function exportTemplateSlide({ saveFile, doc, ...options }) {
  const made = await templateSlide(options);
  if (!made.ok) return made;
  const fileName = slideFileName(made.name, made.dtg);
  await saveFile(await canvasToPng(await paintSlide(made.slide, doc)), fileName);
  return { ok: true, fileName };
}
