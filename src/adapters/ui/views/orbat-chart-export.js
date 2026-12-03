// Order-of-battle chart export (D94): the chosen order of battle → one PNG slide, with the project's
// classification marking and slide shape, and today's DTG.
import { orbatChartPlan, orbatChartSlide } from '../../export/orbat-chart.js';
import { paintSlide, canvasToPng } from '../../export/paint-slide.js';
import { formatDtg, slideFileName } from '../../export/slide-layout.js';
import { describeError } from './dom.js';

/** @returns {Promise<{ ok: true, fileName: string, shown: number, total: number, scale: number } | { ok: false, message: string }>} */
export async function exportOrbatChart({ client, orbat, start = '', levels = 3, saveFile, doc, now = () => new Date().toISOString() }) {
  const settings = await client.ask('settings.get');
  if (!settings.ok) return { ok: false, message: describeError(settings.error) };
  const plan = orbatChartPlan({ orbat, start, levels, aspect: settings.value.frame?.aspect ?? '16:9' });
  const previews = await Promise.all(plan.nodes.map((n) => client.ask('symbol.preview', { sidc: n.sidc, size: plan.symbolSize })));
  const failed = previews.find((r) => !r.ok);
  if (failed) return { ok: false, message: describeError(failed.error) };
  const dtg = formatDtg(now());
  const slide = orbatChartSlide(plan, { marking: settings.value.marking, dtg, symbols: previews.map((r) => r.value) });
  const fileName = slideFileName(`${plan.title.replace(/^Order of battle: /, '')} order of battle`, dtg);
  await saveFile(await canvasToPng(await paintSlide(slide, doc)), fileName);
  return { ok: true, fileName, shown: plan.shown, total: plan.total, scale: plan.scale };
}
