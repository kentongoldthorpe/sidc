// An order of battle as a line-and-block chart on a slide (D94). Pure layout, in two steps, because
// the symbols are drawn at a size the layout decides:
//   orbatChartPlan  the tree laid out and fitted to the slide → where each unit goes, the lines
//                   between them and the symbol size to ask the renderer for
//   orbatChartSlide the plan with the rendered symbols → a slide display list (paint-slide.js)
// The chart reads top-down. A unit's subordinates sit in a row under it, joined by a bar; where
// none of them has shown subordinates of its own they are stacked under it instead (a ladder), so
// the lowest level takes one column per parent, not one per unit.
import { orbatTree } from '../../domain/equipment.js';
const COLORS = { text: '#111111', muted: '#555555' };
import { SLIDE_SIZES, bands, slideChrome } from './slide-layout.js';

export const CHART_LEVELS = Object.freeze([2, 3, 4, 0]); // 0: every level
const COL = 190; // a column, in slide pixels at full size (1080 high)
const ROW = 150;
const LADDER_ROW = 112;
const INDENT = 0.42; // a ladder's units sit this far right of their parent, in columns
const SYMBOL = 38; // the renderer's symbol size at full size
const STEM = 0.7; // where the line down from a unit starts, in rows: below its name
const key = (s) => String(s ?? '').trim().toLowerCase();

/** The units with subordinates, in order: the choices to start a chart at. */
export function chartRoots(units = []) {
  const tree = orbatTree(units);
  return units.filter((u) => tree.children.has(key(u.label)));
}

/**
 * Lay the tree out in columns and rows (no pixels yet).
 * @returns {{ w: number, h: number, nodes: { unit, x, y }[], lines: [number, number][][] }} x: column centre, y: row top
 */
function arrange(unit, tree, levels, top = false) {
  const kids = levels === 1 ? [] : (tree.children.get(key(unit.label)) ?? []);
  if (!kids.length) return { w: 1, h: 1, nodes: [{ unit, x: 0.5, y: 0 }], lines: [] };
  const below = levels ? levels - 1 : 0;
  const grand = (k) => below !== 1 && (tree.children.get(key(k.label)) ?? []).length > 0;
  const rowH = 1; // rows are measured in full rows
  // The unit the chart starts at always gets a row; a ladder under it would waste the slide's width.
  if (!top && !kids.some(grand)) { // a ladder: the units stacked under this one, a trunk down its middle
    const step = LADDER_ROW / ROW;
    const nodes = [{ unit, x: 0.5, y: 0 }, ...kids.map((k, i) => ({ unit: k, x: 0.5 + INDENT, y: rowH + i * step }))];
    const lines = [[[0.5, STEM], [0.5, rowH + (kids.length - 1) * step + 0.3]], ...kids.map((_, i) => [[0.5, rowH + i * step + 0.3], [0.5 + INDENT - 0.2, rowH + i * step + 0.3]])];
    return { w: 1 + INDENT, h: rowH + (kids.length - 1) * step + 1, nodes, lines };
  }
  const parts = kids.map((k) => arrange(k, tree, below));
  const nodes = []; const lines = [];
  let x = 0;
  const tops = [];
  for (const part of parts) {
    for (const n of part.nodes) nodes.push({ ...n, x: n.x + x, y: n.y + rowH });
    for (const l of part.lines) lines.push(l.map(([lx, ly]) => [lx + x, ly + rowH]));
    tops.push(part.nodes[0].x + x); // each part's own unit is its first node
    x += part.w;
  }
  const centre = (tops[0] + tops.at(-1)) / 2;
  const bar = rowH - 0.14;
  lines.push([[centre, STEM], [centre, bar]], [[tops[0], bar], [tops.at(-1), bar]], ...tops.map((t) => [[t, bar], [t, rowH + 0.02]]));
  return { w: x, h: rowH + Math.max(...parts.map((p) => p.h)), nodes: [{ unit, x: centre, y: 0 }, ...nodes], lines };
}

/**
 * @param {{ orbat: { name: string, units: object[] }, start?: string, levels?: number, aspect?: string }} input
 *   start: the label of the unit the chart starts at ('' or unknown: the whole order of battle);
 *   levels: how many levels to show, counting the top one (0: all)
 * @returns {{ title: string, aspect: string, symbolSize: number, scale: number, shown: number, total: number,
 *            nodes: { id: string, sidc: string, label: string, x: number, y: number }[], lines: { x, y }[][] }}
 *   nodes: x the centre, y the middle of the symbol, in slide pixels
 */
export function orbatChartPlan({ orbat, start = '', levels = 3, aspect = '16:9' }) {
  const units = orbat.units ?? [];
  const tree = orbatTree(units);
  const from = tree.byLabel.get(key(start)) ?? null;
  const tops = from ? [from] : units.filter((u) => !tree.parent.has(key(u.label)));
  // Several units at the top (or none named): they stand side by side, with no line joining them.
  const parts = tops.map((u) => arrange(u, tree, levels, true));
  const laid = { w: 0, h: 0, nodes: [], lines: [] };
  for (const part of parts) {
    laid.nodes.push(...part.nodes.map((n) => ({ ...n, x: n.x + laid.w })));
    laid.lines.push(...part.lines.map((l) => l.map(([x, y]) => [x + laid.w, y])));
    laid.w += part.w; laid.h = Math.max(laid.h, part.h);
  }
  // A chart that starts at one unit counts that unit and all under it, not the whole order of battle.
  const under = (unit) => 1 + (tree.children.get(key(unit.label)) ?? []).reduce((n, c) => n + under(c), 0);
  const [W, H] = SLIDE_SIZES[aspect] ?? SLIDE_SIZES['16:9'];
  const { k, bannerH, headerH } = bands(H);
  const pad = 28 * k;
  const area = { x: pad, y: bannerH + headerH + pad, w: W - 2 * pad, h: H - 2 * bannerH - headerH - 2 * pad };
  const scale = laid.w && laid.h ? Math.min(1, area.w / (laid.w * COL * k), area.h / (laid.h * ROW * k)) : 1;
  const col = COL * k * scale; const row = ROW * k * scale;
  const left = area.x + (area.w - laid.w * col) / 2;
  const px = ([x, y]) => ({ x: left + x * col, y: area.y + y * row });
  const wanted = SYMBOL * k * scale;
  const symbolSize = Math.min(200, Math.max(10, Math.round(wanted))); // what the renderer accepts
  return {
    symbolScale: wanted / symbolSize, // the slide draws each symbol this much smaller or larger than rendered
    title: `Order of battle: ${from ? `${from.label} (${orbat.name})` : orbat.name}`, aspect, scale,
    symbolSize, shown: laid.nodes.length, total: from ? under(from) : units.length,
    nodes: laid.nodes.map(({ unit, x, y }) => ({ id: unit.id, sidc: unit.sidc, label: unit.label, ...px([x, y + 0.3]) })),
    lines: laid.lines.map((l) => l.map(px)),
  };
}

/**
 * @param {object} plan from orbatChartPlan
 * @param {{ marking: { text, color }, dtg: string, symbols: { svg, width, height, anchor: { x, y } }[] }} input
 *   symbols: one per plan node, in order, rendered at plan.symbolSize
 * @returns {{ width: number, height: number, title: string, items: object[] }}
 */
export function orbatChartSlide(plan, { marking, dtg, symbols }) {
  const [W, H] = SLIDE_SIZES[plan.aspect] ?? SLIDE_SIZES['16:9'];
  const { k } = bands(H);
  const items = slideChrome({ W, H, marking, title: plan.title, dtg });
  if (!plan.nodes.length) {
    items.push({ kind: 'text', role: 'empty', x: W / 2, y: H / 2, text: 'No units in this order of battle yet.', size: 28 * k, weight: 400, color: COLORS.muted, align: 'center' });
    return { width: W, height: H, title: plan.title, items };
  }
  const s = plan.scale;
  for (const line of plan.lines) items.push({ kind: 'path', role: 'chart-line', points: line, closed: false, color: COLORS.text, width: Math.max(1, 2.5 * k * s), dash: null, fill: null });
  const half = (COL * k * s) / 2;
  plan.nodes.forEach((node, i) => {
    const z = plan.symbolScale ?? 1;
    const sym = { width: symbols[i].width * z, height: symbols[i].height * z, anchor: { x: symbols[i].anchor.x * z, y: symbols[i].anchor.y * z }, svg: symbols[i].svg };
    // A white plate under each symbol, so the lines stop at it.
    items.push({ kind: 'rect', role: 'chart-plate', id: node.id, x: node.x - sym.width / 2 - 3 * k * s, y: node.y - sym.anchor.y - 2 * k * s, w: sym.width + 6 * k * s, h: sym.height + 4 * k * s, fill: '#ffffff' });
    items.push({ kind: 'image', role: 'chart-unit', id: node.id, x: node.x - sym.anchor.x, y: node.y - sym.anchor.y, w: sym.width, h: sym.height, svg: sym.svg });
    items.push({ kind: 'text', role: 'chart-name', id: node.id, x: node.x, y: node.y - sym.anchor.y + sym.height + 13 * k * s, text: node.label, size: 17 * k * s, weight: 600, color: COLORS.text, align: 'center', maxWidth: half * 2 - 8 * k * s, halo: '#ffffff' });
  });
  if (plan.shown < plan.total) {
    items.push({ kind: 'text', role: 'chart-note', x: W - 28 * k, y: H - bands(H).bannerH - 20 * k, text: `${plan.shown} of ${plan.total} units shown`, size: 16 * k, weight: 400, color: COLORS.muted, align: 'right' });
  }
  return { width: W, height: H, title: plan.title, items };
}
