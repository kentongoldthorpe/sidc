// Order-of-battle chart export (D94): the chosen order of battle → one PNG slide, or (D104) one PowerPoint
// slide of separate objects to rearrange there, with the project's
// classification marking and slide shape, and today's DTG.
import { orbatChartPlan, orbatChartSlide } from '../../export/orbat-chart.js';
import { paintSlide, canvasToPng, svgToPng } from '../../export/paint-slide.js';
import { slidePptx } from '../../export/pptx.js';
import { formatDtg, slideFileName } from '../../export/slide-layout.js';
import { describeError } from './dom.js';

/** @returns {Promise<{ ok: true, fileName: string, shown: number, total: number, scale: number } | { ok: false, message: string }>} */
/** The slide itself (D142). → { ok, slide, name, dtg, plan } */
export async function orbatSlide({ client, orbat, start = '', levels = 3, aspect = null, now = () => new Date().toISOString() }) {
  const settings = await client.ask('settings.get');
  if (!settings.ok) return { ok: false, message: describeError(settings.error) };
  const plan = orbatChartPlan({ orbat, start, levels, aspect: aspect ?? settings.value.frame?.aspect ?? '16:9' });
  const previews = await Promise.all(plan.nodes.map((n) => client.ask('symbol.preview', { sidc: n.sidc, size: plan.symbolSize })));
  const failed = previews.find((r) => !r.ok);
  if (failed) return { ok: false, message: describeError(failed.error) };
  const dtg = formatDtg(now());
  const slide = orbatChartSlide(plan, { marking: settings.value.marking, dtg, symbols: previews.map((r) => r.value) });
  return { ok: true, slide, name: `${plan.title.replace(/^Order of battle: /, '')} order of battle`, dtg, plan };
}

export async function exportOrbatChart({ format = 'png', saveFile, doc, ...options }) {
  const made = await orbatSlide(options);
  if (!made.ok) return made;
  const { slide, name, dtg, plan } = made;
  if (format === 'pptx') { // D104: PowerPoint's own objects: each symbol a picture (SVG), each name a text box, each line a line
    const fileName = slideFileName(name, dtg, 'pptx');
    const PNG_SCALE = 4; // the PNG beside each SVG, for versions of PowerPoint that cannot show SVG
    const bytes = await slidePptx(slide, { title: plan.title, pngOf: (svg, w, h) => svgToPng(svg, w * PNG_SCALE, h * PNG_SCALE, doc) });
    await saveFile(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), fileName);
    return { ok: true, fileName, shown: plan.shown, total: plan.total, scale: plan.scale };
  }
  const fileName = slideFileName(name, dtg);
  await saveFile(await canvasToPng(await paintSlide(slide, doc)), fileName);
  return { ok: true, fileName, shown: plan.shown, total: plan.total, scale: plan.scale };
}
