// Template slide (Epic 3 T-7): a threat model's formation or one threat COA's play as a PNG slide.
// Pure layout → the same display list map slides use (painted by paint-slide.js).
//
//   ┌──────────────────────── classification banner ────────────────────────┐
//   │ MRB in the attack · COA 1 Penetration (MLCOA)                 DTG …   │
//   ├──────────────────────────────────────────────┬────────────────────────┤
//   │ ↑ Direction of attack                        │ COA statement          │
//   │   metric grid, the play to scale: starts     │ WHO  …                 │
//   │   faded, moves, ends, weapon ranges, lines,  │ WHAT …                 │
//   │   HVT badges                                 │ …                      │
//   │                     Frontage · Depth  ▭ 5 km │ END STATE …  · Units   │
//   └──────────────────────── classification banner ────────────────────────┘
//
// Two ways to draw a template with a zone grid (D100): to scale, as above, or fitted (`fit`): no
// metric grid and no ranges; each zone and lane as big as its units need, like units stacked with
// their number, every unit's name under it, and a key in the panel. Every item carries a `group`
// (frame, zones, unit:<id>, key…) so the slide can also be written as SVG in pieces (slide-svg.js).
import { gridSpacing } from '../../domain/snap.js';
import { SLIDE_SIZES, COLORS, bands, slideChrome, halfway } from './slide-layout.js';
import { withAlpha } from './colors.js';
import { graphicColor, graphicText, shapeOf } from '../../domain/graphic.js';
import { coverageGraphics } from '../../domain/weapon.js';
import { sectorOutline, pointAt, formationExtent } from '../../domain/template-geometry.js';
import { cells as gridCells, leaves, leafName, bandSize, toTemplate } from '../../domain/zone-grid.js';
import { STATEMENT_PARTS } from '../../domain/threat-model.js';
import { stacksOf, fitGrid, densify, clipLines } from './template-fit.js';

const HVT_COLOR = '#c8102e';
/** Fitted (D100), symbols are drawn from this small to this large, times the size they were rendered at. */
const MIN_UNIT_SCALE = 0.3;
const MAX_UNIT_SCALE = 1.5;
const ZONE_COLOR = '#2f5d1e';
const RANK_TEXT = Object.freeze({ mostLikely: 'Most likely COA (MLCOA)', mostDangerous: 'Most dangerous COA (MDCOA)', other: 'Threat COA' });
const RANK_BADGE = Object.freeze({ mostLikely: 'MLCOA', mostDangerous: 'MDCOA', other: '' });
/** "850 m" or "1.6 km" */
const distanceText = (m) => (m < 1000 ? `${Math.round(m)} m` : `${Number((m / 1000).toFixed(1))} km`);
const textWidth = (text, size) => text.length * size * 0.56;
const ring = (center, radius) => Array.from({ length: 96 }, (_, i) => pointAt(center, (i * 360) / 96, radius));

/** Split text into lines of at most `chars` characters, at spaces (a long word is cut). */
export function wrapText(text, chars) {
  const lines = [];
  for (const paragraph of String(text).split(/\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      for (let w = word; w.length; w = w.slice(chars)) {
        const piece = w.slice(0, chars);
        if (!line) line = piece;
        else if (line.length + 1 + piece.length <= chars) line += ` ${piece}`;
        else { lines.push(line); line = piece; }
        if (w.length <= chars) break;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** The play shown: { title, rank, template, statement?, endState?, description? }, or null. */
export function playOf(model, play) {
  if (play === 'formation') return { title: `${model.name} · Formation`, rank: null, template: model.formation, description: model.description };
  const coa = model.coas.find((c) => c.id === play);
  if (!coa) return null;
  const badge = RANK_BADGE[coa.rank];
  return { title: `${model.name} · ${coa.name}${badge ? ` (${badge})` : ''}`, rank: coa.rank, template: coa.template, statement: coa.statement, endState: coa.endState };
}

/**
 * @param {{ model: object, play: 'formation' | string, aspect?: '16:9'|'4:3'|'5:4', marking: { text, color }, dtg: string,
 *           symbols: { svg, width, height, anchor }[], rangeShown?: (role: string) => boolean }} input
 *   symbols: one rendered symbol per unit of the play, in order. rangeShown: which weapon ranges are drawn (the canvas's
 *   choice, D84); a range left out does not count towards the fit either.
 *   fit (D100): a template with a zone grid is drawn fitted, not to scale; `symbols` are then without their labels (the
 *   slide writes them, when `labels`), and `stack` draws the like units of a cell as one.
 *   keySymbols: one bare symbol per unit, for the key in the panel (none: no key); symbolName: what a symbol is called there.
 * @returns {{ width, height, area: { x, y, w, h }, metresPerPixel: number|null, fitted: boolean, unitScale: number, items: object[] } | null}
 *   null when the play does not exist. Fitted: metresPerPixel is null, and unitScale says how much the units were shrunk to fit.
 */
export function layoutTemplateSlide({ model, play, aspect = '16:9', marking, dtg, symbols, gridStep = 'auto', rangeShown = () => true,
  fit = false, stack = true, labels: unitLabels = true, keySymbols = null, symbolName = (sidc) => sidc }) {
  const shown = playOf(model, play);
  if (!shown) return null;
  const { template } = shown;
  const [W, H] = SLIDE_SIZES[aspect];
  const { k, bannerH, headerH } = bands(H);
  const items = slideChrome({ W, H, marking, title: shown.title, dtg });
  /** Everything added since the last call belongs to `group`. */
  const mark = (group) => { for (const item of items) item.group ??= group; };
  mark('frame');

  // ---- layout: the drawing on the left, the statement on the right ----
  const body = { y: bannerH + headerH, h: H - 2 * bannerH - headerH };
  const panelW = Math.round(W * 0.3);
  const area = { x: 0, y: body.y, w: W - panelW, h: body.h };
  const panel = { x: area.w, y: body.y, w: panelW, h: body.h };
  items.push({ kind: 'rect', role: 'template-area', x: area.x, y: area.y, w: area.w, h: area.h, fill: COLORS.map });

  // ---- fit the play: every unit (start and end), weapon range, line and the reference point ----
  const at = (u) => (u.end ? { x: u.end.x, y: u.end.y } : { x: u.x, y: u.y });
  // The zone grid (D89): its cells, with the names of the zones down the left and of the lanes along the front.
  const zoneGrid = template.grid ?? null;
  const fitting = fit && zoneGrid !== null;
  // Fitted, nothing is to scale, so a range would say nothing true: none is drawn.
  const ranges = fitting ? [] : template.units.flatMap((u) => coverageGraphics({ ...u, position: at(u) })).filter((g) => rangeShown(g.role));
  const gridCorners = zoneGrid ? gridCells(zoneGrid).flatMap((c) => c.corners) : [];
  const outlineOf = (g) => (shapeOf(g.kind) === 'circle' ? ring(g.center, g.radius) : shapeOf(g.kind) === 'sector' ? sectorOutline(g.center, g) : g.points);
  const pts = [{ x: 0, y: 0 }, ...template.units.flatMap((u) => [{ x: u.x, y: u.y }, ...(u.end ? [u.end] : [])]),
    ...ranges.flatMap(outlineOf), ...template.graphics.flatMap(outlineOf), ...gridCorners];
  const xs = pts.map((p) => p.x); const ys = pts.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const margin = 70 * k;
  // Zone names sit left of the grid: room is kept for the longest.
  const gutter = zoneGrid ? Math.min(area.w * 0.25, Math.max(...leaves(zoneGrid.zones).map((z) => leafName(z).length)) * 15 * k * 0.56 + 16 * k) : 0;
  const scale = Math.min((area.w - 2 * margin - gutter) / Math.max(maxX - minX, 500), (area.h - 2 * margin) / Math.max(maxY - minY, 500)); // px per metre
  const midX = (minX + maxX) / 2; const midY = (minY + maxY) / 2;
  const scaled = (p) => ({ x: area.x + (area.w + gutter) / 2 + (p.x - midX) * scale, y: area.y + area.h / 2 - (p.y - midY) * scale });
  const fitted = fitting ? fitTemplate({ template, zoneGrid, symbols, area, k, margin, stack, unitLabels }) : null;
  const toSlide = fitted ? fitted.grid.toSlide : scaled;
  /** A shape's outline on the slide; fitted, its straight edges bend where the zones change size. */
  const drawn = (g) => (fitted ? densify(outlineOf(g), shapeOf(g.kind) !== 'line') : outlineOf(g)).map(toSlide);
  const toMetres = (sx, sy) => ({ x: midX + (sx - area.x - (area.w + gutter) / 2) / scale, y: midY - (sy - area.y - area.h / 2) / scale });

  // Boxes that sit over the drawing: grid labels under them are left out.
  const attackBox = { x: area.x + 16 * k, y: area.y + 16 * k, w: 280 * k, h: 40 * k };
  const scaleBox = { x: area.x + area.w * 0.45, y: area.y + area.h - 70 * k, w: area.w * 0.55, h: 70 * k };
  const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const textBox = (t) => {
    const w = t.text.length * t.size * 0.56;
    const x = t.align === 'center' ? t.x - w / 2 : t.align === 'right' ? t.x - w : t.x;
    return { x, y: t.y - t.size * 0.6, w, h: t.size * 1.2 };
  };
  const free = (t) => ![attackBox, scaleBox].some((b) => overlaps(textBox(t), b));

  mark('drawing');
  items.push({ kind: 'clip-start', x: area.x, y: area.y, w: area.w, h: area.h });
  if (!fitted) {
  // Metric grid, with the axes through the reference point drawn darker.
  // The grid spacing chosen on the canvas (B-2), or one that suits the scale; labels on wider multiples when lines crowd.
  const { line: step, label: labelStep } = gridSpacing(gridStep, scale, { minLine: 40 * k, minLabel: 110 * k });
  const labelled = (v) => v !== 0 && Math.abs(Math.round(v / labelStep) * labelStep - v) < 1e-6;
  const tl = toMetres(area.x, area.y); const br = toMetres(area.x + area.w, area.y + area.h);
  const label = { size: 15 * k, weight: 400, color: COLORS.muted };
  for (let x = Math.ceil(tl.x / step) * step; x <= br.x; x += step) {
    const sx = toSlide({ x, y: 0 }).x;
    items.push({ kind: 'line', role: x === 0 ? 'grid-axis' : 'grid', x1: sx, y1: area.y, x2: sx, y2: area.y + area.h, color: x === 0 ? COLORS.muted : COLORS.grid, width: x === 0 ? 1.5 : 1 });
    const t = { kind: 'text', role: 'grid-label', x: sx + 4 * k, y: area.y + area.h - 12 * k, text: distanceText(Math.abs(x)), align: 'left', ...label };
    if (labelled(x) && free(t)) items.push(t);
  }
  for (let y = Math.ceil(br.y / step) * step; y <= tl.y; y += step) {
    const sy = toSlide({ x: 0, y }).y;
    items.push({ kind: 'line', role: y === 0 ? 'grid-axis' : 'grid', x1: area.x, y1: sy, x2: area.x + area.w, y2: sy, color: y === 0 ? COLORS.muted : COLORS.grid, width: y === 0 ? 1.5 : 1 });
    const t = { kind: 'text', role: 'grid-label', x: area.x + 8 * k, y: sy - 11 * k, text: `${y > 0 ? '+' : '−'}${distanceText(Math.abs(y))}`, align: 'left', ...label };
    if (labelled(y) && free(t)) items.push(t);
  }
  }
  mark('scale-grid');

  // Weapon ranges (under), then the template's lines and areas, then moves, then units.
  const pathOf = (g, role, width, fillAlpha) => {
    const shape = shapeOf(g.kind);
    const color = graphicColor(g);
    return {
      kind: 'path', role, id: g.id, points: drawn(g), closed: shape !== 'line', color, width: width * k,
      dash: g.side === 'hostile' && role === 'graphic' ? [18 * k, 10 * k] : null, fill: shape === 'line' ? null : withAlpha(color, fillAlpha),
    };
  };
  const labels = [];
  if (fitted) items.push(...fitted.zoneItems);
  else if (zoneGrid) {
    for (const c of gridCells(zoneGrid)) items.push({ kind: 'path', role: 'zone-cell', id: c.key, points: c.corners.map(toSlide), closed: true, color: ZONE_COLOR, width: 1.5 * k, dash: [8 * k, 6 * k], fill: withAlpha(ZONE_COLOR, 0.03) });
    const width = zoneGrid.lanes.reduce((n, b) => n + bandSize(b), 0);
    const depth = zoneGrid.zones.reduce((n, b) => n + bandSize(b), 0);
    const name = (p, text, align, dy = 0) => items.push({ kind: 'text', role: 'zone-label', x: p.x - (align === 'right' ? 8 * k : 0), y: p.y + dy, text, size: 15 * k, weight: 700, color: ZONE_COLOR, align, halo: 'rgba(255, 255, 255, 0.85)' });
    let v = depth / 2;
    for (const z of leaves(zoneGrid.zones)) { name(toSlide(toTemplate(zoneGrid, -width / 2, v - z.size / 2)), leafName(z), 'right'); v -= z.size; }
    let u = -width / 2;
    for (const l of leaves(zoneGrid.lanes)) { name(toSlide(toTemplate(zoneGrid, u + l.size / 2, depth / 2)), leafName(l), 'center', -14 * k); u += l.size; }
  }
  mark('zones');
  // A label that would overlap one already placed is left out (several units often carry the same weapon).
  // Each label tries its places in turn and takes the first that is free.
  const labelAt = (g, ...places) => labelTextAt(g, { role: 'graphic-label', text: graphicText(g), size: 18 * k, weight: 700 }, ...places);
  const labelTextAt = (g, style, ...places) => {
    for (const p of places) {
      const t = { kind: 'text', id: g.id, x: p.x, y: p.y, color: COLORS.text, align: 'center', halo: '#ffffff', ...style };
      if (!labels.some((l) => overlaps(textBox(l), textBox(t))) && free(t)) { labels.push(t); return; }
    }
  };
  for (const g of ranges) {
    items.push(pathOf(g, 'unit-coverage', 2.5, 0.08));
    const places = g.kind === 'rangeRing' ? [0, 90, 180, 270].map((b) => pointAt(g.center, b, g.radius)) : [0.66, 0.9, 0.45].map((f) => pointAt(g.center, g.bearing, g.radius * f));
    // The range's caption (D83): what it is from and its reach, in its colour; fainter for direct fires.
    const faint = g.emphasis === 'faint';
    labelTextAt(g, { role: 'range-label', text: g.caption, size: (faint ? 11 : 13) * k, weight: faint ? 400 : 600, color: withAlpha(g.color, faint ? 0.55 : 0.85), halo: 'rgba(255, 255, 255, 0.7)' }, ...places.map(toSlide));
  }
  mark('ranges');
  for (const g of template.graphics) {
    if (shapeOf(g.kind) === 'point') { // a ring marker, its code and name to the right (CP 1)
      const c = toSlide(g.points[0]);
      const r = 11 * k;
      const color = graphicColor(g);
      items.push({ kind: 'path', role: 'graphic', id: g.id, closed: true, color, width: 4 * k, dash: null, fill: withAlpha(color, 0.3),
        points: Array.from({ length: 24 }, (_, i) => ({ x: c.x + r * Math.cos((i / 24) * 2 * Math.PI), y: c.y + r * Math.sin((i / 24) * 2 * Math.PI) })) });
      labelTextAt(g, { role: 'graphic-label', text: graphicText(g), size: 18 * k, weight: 700, align: 'left' }, { x: c.x + r + 8 * k, y: c.y });
      continue;
    }
    items.push(pathOf(g, 'graphic', 4, 0.1));
    if (g.kind === 'axisOfAdvance') items.push(...arrowhead(g.points.slice(-2).map(toSlide), graphicColor(g), k, 'graphic-arrow'));
    if (graphicText(g)) {
      const shape = shapeOf(g.kind);
      const pts2 = drawn(g);
      labelAt(g, shape === 'line' ? (({ x, y }) => ({ x, y: y - 18 * k }))(halfway(pts2)) : shape === 'circle' ? toSlide({ x: g.center.x, y: g.center.y + g.radius })
        : { x: pts2.reduce((a, p) => a + p.x, 0) / pts2.length, y: pts2.reduce((a, p) => a + p.y, 0) / pts2.length });
    }
    if (g.annotation && shapeOf(g.kind) === 'line') { // above the name
      const mid = halfway(drawn(g));
      labelTextAt(g, { role: 'graphic-annotation', text: g.annotation, size: 16 * k, weight: 500 }, { x: mid.x, y: mid.y - (g.label ? 40 : 18) * k });
    }
  }
  items.push(...labels);
  mark('lines');
  const startOf = (u, i) => fitted?.startOf(i) ?? toSlide(u);
  template.units.forEach((u, i) => {
    if (!u.end) return;
    const [a, b] = [startOf(u, i), toSlide(u.end)];
    items.push({ kind: 'path', role: 'move', id: u.id, points: [a, b], closed: false, color: COLORS.muted, width: 2.5 * k, dash: [12 * k, 8 * k], fill: null });
    items.push(...arrowhead([a, b], COLORS.muted, k, 'move-arrow', u.id));
  });
  mark('moves');
  if (fitted) items.push(...fitted.unitItems);
  else template.units.forEach((u, i) => {
    const sym = symbols[i];
    if (u.end) { const s = toSlide(u); items.push({ kind: 'image', role: 'unit-start', id: u.id, x: s.x - sym.anchor.x, y: s.y - sym.anchor.y, w: sym.width, h: sym.height, svg: sym.svg, alpha: 0.35 }); }
    const p = toSlide(at(u));
    items.push({ kind: 'image', role: 'unit', id: u.id, x: p.x - sym.anchor.x, y: p.y - sym.anchor.y, w: sym.width, h: sym.height, svg: sym.svg });
    if (u.hvt) {
      const bw = 50 * k; const bh = 22 * k; const by = p.y - sym.anchor.y + sym.height + 4 * k;
      items.push({ kind: 'rect', role: 'hvt-badge', id: u.id, x: p.x - bw / 2, y: by, w: bw, h: bh, fill: HVT_COLOR });
      items.push({ kind: 'text', role: 'hvt-text', id: u.id, x: p.x, y: by + bh / 2, text: 'HVT', size: 16 * k, weight: 700, color: '#ffffff', align: 'center' });
    }
    mark(`unit:${u.id}`);
  });
  // The reference point.
  const origin = toSlide({ x: 0, y: 0 });
  if (!fitted) items.push({ kind: 'path', role: 'reference-point', points: ring({ x: 0, y: 0 }, 7 * k).map((p) => ({ x: origin.x + p.x, y: origin.y - p.y })), closed: true, color: COLORS.text, width: 2 * k, dash: null, fill: null });
  mark('reference-point');
  items.push({ kind: 'clip-end', group: 'drawing' });

  // Direction of attack (top left), extent and scale bar (bottom right of the drawing).
  items.push({ kind: 'rect', role: 'attack-box', ...attackBox, fill: 'rgba(255, 255, 255, 0.85)', stroke: COLORS.border });
  items.push({ kind: 'text', role: 'attack', x: area.x + 30 * k, y: area.y + 36 * k, text: '↑ Direction of attack', size: 21 * k, weight: 700, color: COLORS.text, align: 'left' });
  mark('direction');
  if (fitted) {
    const text = 'Not to scale: zones sized to fit their units';
    const w = textWidth(text, 17 * k) + 24 * k;
    items.push({ kind: 'rect', role: 'scale-box', x: area.x + area.w - w - 16 * k, y: area.y + area.h - 50 * k, w, h: 34 * k, fill: 'rgba(255, 255, 255, 0.85)', stroke: COLORS.border });
    items.push({ kind: 'text', role: 'not-to-scale', x: area.x + area.w - 28 * k, y: area.y + area.h - 33 * k, text, size: 17 * k, weight: 600, color: COLORS.text, align: 'right' });
  } else {
  const barMetres = [100, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000].filter((m) => m * scale <= area.w * 0.22).at(-1) ?? 100;
  const barW = barMetres * scale;
  const barX = area.x + area.w - 24 * k - barW; const barY = area.y + area.h - 34 * k;
  items.push({ kind: 'rect', role: 'scale-box', x: barX - 12 * k, y: barY - 34 * k, w: barW + 24 * k, h: 56 * k, fill: 'rgba(255, 255, 255, 0.85)' });
  items.push({ kind: 'line', role: 'scale-bar', x1: barX, y1: barY, x2: barX + barW, y2: barY, color: COLORS.text, width: 4 * k });
  for (const x of [barX, barX + barW]) items.push({ kind: 'line', role: 'scale-tick', x1: x, y1: barY - 8 * k, x2: x, y2: barY + 8 * k, color: COLORS.text, width: 2 * k });
  items.push({ kind: 'text', role: 'scale-text', x: barX + barW / 2, y: barY - 18 * k, text: distanceText(barMetres), size: 18 * k, weight: 700, color: COLORS.text, align: 'center' });
  if (template.units.length > 1) {
    const { frontage, depth } = formationExtent(template.units);
    items.push({ kind: 'text', role: 'extent', x: barX - 24 * k, y: barY - 4 * k, text: `Frontage ${distanceText(frontage)} · Depth ${distanceText(depth)}`, size: 18 * k, weight: 400, color: COLORS.text, align: 'right', halo: '#ffffff' });
  }
  }
  mark('scale');

  // ---- the statement panel ----
  const inset = 28 * k;
  const textW = panel.w - 2 * inset;
  const chars = Math.max(10, Math.floor(textW / (17 * k * 0.55)));
  let y = panel.y + inset;
  const bottom = panel.y + panel.h - inset;
  const line = (text, { size = 17, weight = 400, color = COLORS.text, role = 'statement-text', gap = 1.35 } = {}) => {
    if (y + size * k > bottom) return false;
    items.push({ kind: 'text', role, x: panel.x + inset, y: y + (size * k) / 2, text, size: size * k, weight, color, align: 'left', maxWidth: textW });
    y += size * k * gap;
    return true;
  };
  const paragraph = (heading, text) => {
    if (heading && !line(heading, { size: 15, weight: 700, color: COLORS.muted, role: 'statement-heading', gap: 1.5 })) return;
    for (const l of wrapText(text, chars)) if (!line(l)) { line('…', { color: COLORS.muted }); return; }
    y += 10 * k;
  };
  line(shown.rank ? RANK_TEXT[shown.rank] : 'Doctrinal template (formation)', { size: 24, weight: 700, role: 'statement-title', gap: 1.6 });
  if (shown.statement) {
    for (const part of STATEMENT_PARTS) if (shown.statement[part]) paragraph(part.toUpperCase(), shown.statement[part]);
    if (shown.endState) paragraph('END STATE', shown.endState);
  } else if (shown.description) {
    paragraph(null, shown.description);
  }
  mark('statement');
  // The key (D100): each symbol on the slide once, what it is and how many; then the marks the slide uses.
  if (keySymbols && template.units.length && y + 80 * k < bottom) {
    y += 6 * k;
    line('KEY', { size: 15, weight: 700, color: COLORS.muted, role: 'statement-heading', gap: 1.5 });
    const kinds = new Map();
    template.units.forEach((u, i) => { const kind = kinds.get(u.sidc); if (kind) kind.count += 1; else kinds.set(u.sidc, { sidc: u.sidc, symbol: keySymbols[i], count: 1 }); });
    // The marks the slide uses come last; room is kept for them.
    const marks = [
      ...(fitted?.stacked ? [[(x, top) => items.push(...countBadge({ right: x + box.w / 2 + 12 * k, bottom: top + box.h / 2 + 10 * k, count: 3, s: 1, k, role: 'key-count' })), 'Like units of a cell drawn as one, with their number']] : []),
      ...(template.units.some((u) => u.hvt) ? [[(x, top) => {
        items.push({ kind: 'rect', role: 'key-hvt', x: x + (box.w - 44 * k) / 2, y: top + (box.h - 20 * k) / 2, w: 44 * k, h: 20 * k, fill: HVT_COLOR });
        items.push({ kind: 'text', role: 'key-hvt-text', x: x + box.w / 2, y: top + box.h / 2, text: 'HVT', size: 14 * k, weight: 700, color: '#ffffff', align: 'center' });
      }, 'High-value target']] : []),
      ...(zoneGrid ? [[(x, top) => items.push({ kind: 'path', role: 'key-zone', points: [{ x: x + 4 * k, y: top + box.h / 2 }, { x: x + box.w - 4 * k, y: top + box.h / 2 }], closed: false, color: ZONE_COLOR, width: 1.5 * k, dash: [8 * k, 6 * k], fill: null }), 'Edge of a zone or a lane']] : []),
    ];
    const box = { w: 44 * k, h: 32 * k };
    const rowH = box.h + 6 * k;
    const FONT = 14 * k;
    const rowsFree = Math.max(1, Math.floor((bottom - y) / rowH) - marks.length);
    // One column while the kinds fit; otherwise two, their names on two lines.
    const columns = kinds.size > rowsFree ? 2 : 1;
    const colW = textW / columns;
    const nameChars = Math.max(8, Math.floor((colW - box.w - 16 * k) / (FONT * 0.56)));
    const entry = (x, top, draw, text, role = 'key-label') => {
      draw(x, top);
      const lines = clipLines(text, nameChars, columns === 2 ? 2 : 1);
      lines.forEach((l, j) => items.push({ kind: 'text', role, x: x + box.w + 10 * k, y: top + box.h / 2 + (j - (lines.length - 1) / 2) * FONT * 1.15, text: l, size: FONT, weight: 400, color: COLORS.text, align: 'left' }));
    };
    const list = [...kinds.values()];
    const shownKinds = Math.min(list.length, rowsFree * columns - (list.length > rowsFree * columns ? 1 : 0));
    const perColumn = Math.ceil(shownKinds / columns);
    list.slice(0, shownKinds).forEach((kind, i) => {
      const sym = kind.symbol;
      const z = Math.min(box.w / sym.width, box.h / sym.height, 1);
      entry(panel.x + inset + Math.floor(i / perColumn) * colW, y + (i % perColumn) * rowH,
        (x, top) => items.push({ kind: 'image', role: 'key-symbol', id: kind.sidc, x: x + (box.w - sym.width * z) / 2, y: top + (box.h - sym.height * z) / 2, w: sym.width * z, h: sym.height * z, svg: sym.svg }),
        `${symbolName(kind.sidc)}${kind.count > 1 ? ` · ${kind.count}` : ''}`);
    });
    y += perColumn * rowH;
    if (shownKinds < list.length) line(`+${list.length - shownKinds} more kinds of unit`, { size: 14, color: COLORS.muted, role: 'key-more', gap: 1.8 });
    for (const [draw, text] of marks) { if (y + rowH > bottom) break; entry(panel.x + inset, y, draw, text, 'key-mark'); y += rowH; }
    y += 4 * k;
  }
  mark('key');
  // Units: label, HVT and weapons in a compact list, as space allows.
  if (template.units.length && y + 60 * k < bottom) {
    y += 6 * k;
    line('UNITS', { size: 15, weight: 700, color: COLORS.muted, role: 'statement-heading', gap: 1.5 });
    for (const u of template.units) {
      const weapons = (u.weapons ?? []).map((w) => `${w.name} ${distanceText(w.maxRange)}`).join(', ');
      const text = `${u.label || u.sidc}${u.hvt ? ' (HVT)' : ''}${weapons ? `: ${weapons}` : ''}`;
      if (!line(text, { size: 16, role: 'unit-line', gap: 1.4 })) break;
    }
  }

  mark('units-list');
  return { width: W, height: H, area, metresPerPixel: fitted ? null : 1 / scale, fitted: fitted !== null, unitScale: fitted ? fitted.grid.scale : 1, items };
}

/** The number on a stack: a small white box with its lower right corner at (right, bottom). */
function countBadge({ right, bottom, count, s, k, role, id }) {
  const text = String(count);
  const h = 20 * k * s; const w = (12 + 9 * text.length) * k * s;
  const tag = id === undefined ? {} : { id };
  return [
    { kind: 'path', role, ...tag, closed: true, color: COLORS.text, width: 1.5 * k * s, dash: null, fill: '#ffffff',
      points: [{ x: right - w, y: bottom - h }, { x: right, y: bottom - h }, { x: right, y: bottom }, { x: right - w, y: bottom }] },
    { kind: 'text', role: `${role}-text`, ...tag, x: right - w / 2, y: bottom - h / 2, text, size: 15 * k * s, weight: 700, color: COLORS.text, align: 'center' },
  ];
}

/**
 * The fitted drawing (D100): the grid sized to its units, and the items for its zones and its units.
 * @returns {{ grid: object, zoneItems: object[], unitItems: object[], stacked: boolean, startOf(unitIndex): { x, y } }}
 */
function fitTemplate({ template, zoneGrid, symbols, area, k, margin, stack, unitLabels }) {
  const stacks = stacksOf(template, { stack });
  const LAYER = 5 * k; // how far each unit behind the first shows
  const GAP = { x: 14 * k, y: 12 * k };
  // What each stack is made of when its symbol is drawn at `s` times its size. Names are never smaller than can be read.
  const makeAt = (s) => {
    const label = { size: Math.max(10, Math.min(15, 13 * s)) * k, chars: 12 };
    label.line = label.size * 1.22;
    return stacks.map((st) => {
      const sym = symbols[st.indexes[0]];
      const count = st.units.length;
      const behind = Math.min(count, 3) - 1;
      const names = [...new Set(st.units.map((u) => u.label).filter(Boolean))];
      const lines = unitLabels && names.length ? clipLines(names.join(', '), label.chars, 3) : [];
      const hvt = st.units[0].hvt ? 26 * k * s : 0;
      const block = { w: (sym.width + behind * LAYER + (count > 1 ? 8 * k : 0)) * s, h: (sym.height + behind * LAYER + (count > 1 ? 4 * k : 0)) * s };
      const w = Math.max(block.w, ...lines.map((l) => textWidth(l, label.size)), hvt ? 50 * k * s : 0);
      return { st, sym, count, behind, lines, label, hvt, block, w, h: block.h + hvt + lines.length * label.line };
    });
  };

  // Room around the grid for its names: the zones' on its left, the lanes' in front.
  const zoneNames = leaves(zoneGrid.zones).map(leafName); const laneNames = leaves(zoneGrid.lanes).map(leafName);
  const NAME = 15 * k; const TWO_LINES = 44 * k;
  const widest = (names) => Math.min(area.w * 0.25, Math.max(...names.map((n) => textWidth(n, NAME))) + 16 * k);
  const t = (zoneGrid.facing * Math.PI) / 180;
  const out = { left: { x: -Math.cos(t), y: -Math.sin(t) }, front: { x: Math.sin(t), y: -Math.cos(t) } };
  const inset = { left: 24 * k, right: 24 * k, top: margin, bottom: margin };
  const sideways = (v) => Math.abs(v.x) > Math.abs(v.y);
  const keep = (v, names) => { const side = sideways(v) ? (v.x < 0 ? 'left' : 'right') : (v.y < 0 ? 'top' : 'bottom'); inset[side] += sideways(v) ? widest(names) : TWO_LINES; };
  keep(out.left, zoneNames); keep(out.front, laneNames);
  const room = { x: area.x + inset.left, y: area.y + inset.top, w: area.w - inset.left - inset.right, h: area.h - inset.top - inset.bottom };
  // A band is at least as long as its name when the name is written along it.
  const along = (v) => (sideways(v) ? () => TWO_LINES : (leaf) => textWidth(leafName(leaf), NAME) + 20 * k);
  const gridAt = (list) => fitGrid({ grid: zoneGrid, boxes: list.map((m) => ({ cell: m.st.cell, w: m.w + GAP.x, h: m.h + GAP.y })), area: room, pad: 8 * k, minLane: along(out.front), minZone: along(out.left) });
  // The largest the symbols can be drawn (from 0.3 to 1.5 times their size) with everything inside the drawing.
  let [low, high] = [MIN_UNIT_SCALE, MAX_UNIT_SCALE];
  if (gridAt(makeAt(high)).fit >= 1) low = high;
  else for (let i = 0; i < 12; i++) { const mid = (low + high) / 2; if (gridAt(makeAt(mid)).fit >= 1) low = mid; else high = mid; }
  const s = low;
  const made = makeAt(s);
  const grid = gridAt(made);

  // ---- the zones ----
  // Each line once (cell by cell, the dashes of neighbours would run together).
  const zoneItems = [
    { kind: 'path', role: 'zone-area', points: grid.outline, closed: true, color: ZONE_COLOR, width: 2 * k, dash: null, fill: withAlpha(ZONE_COLOR, 0.03) },
    ...grid.edges.map((points) => ({ kind: 'path', role: 'zone-line', points, closed: false, color: ZONE_COLOR, width: 1.5 * k, dash: [8 * k, 6 * k], fill: null })),
  ];
  const named = (role, at, v, name, size) => {
    const text = (line, t2, style) => ({ kind: 'text', role, text: t2, color: ZONE_COLOR, halo: 'rgba(255, 255, 255, 0.85)', ...style, ...line });
    const lines = sideways(v)
      ? [{ x: at.x + v.x * 8 * k, y: at.y - 9 * k, align: v.x < 0 ? 'right' : 'left' }, { x: at.x + v.x * 8 * k, y: at.y + 10 * k, align: v.x < 0 ? 'right' : 'left' }]
      : [{ x: at.x, y: at.y + (v.y < 0 ? -30 : 14) * k, align: 'center' }, { x: at.x, y: at.y + (v.y < 0 ? -12 : 32) * k, align: 'center' }];
    zoneItems.push(text(lines[0], name, { size: NAME, weight: 700 }), text(lines[1], distanceText(size), { role: `${role}-size`, size: 13 * k, weight: 400 }));
  };
  for (const z of grid.zones) named('zone-label', z.left, out.left, z.name, z.leaf.size);
  for (const l of grid.lanes) named('zone-label', l.front, out.front, l.name, l.leaf.size);

  // ---- the units ----
  const unitItems = [];
  const centres = new Map(); // unit index → where its stack is drawn
  made.forEach((m, n) => {
    const first = m.st.units[0];
    const home = grid.places[n] ?? grid.toSlide({ x: first.x, y: first.y });
    m.st.indexes.forEach((i) => centres.set(i, home));
    const drawAt = (p, role, alpha) => {
      const from = unitItems.length;
      const [sw, sh] = [m.sym.width * s, m.sym.height * s];
      // The first unit in front, lower left; the others show behind it, up and to the right.
      const x = p.x - m.block.w / 2;
      const y = p.y - m.h / 2 + m.behind * LAYER * s;
      const image = (dx, dy, r) => ({ kind: 'image', role: r, id: first.id, x: x + dx, y: y + dy, w: sw, h: sh, svg: m.sym.svg, ...(alpha === undefined ? {} : { alpha }) });
      for (let j = m.behind; j >= 1; j--) unitItems.push(image(j * LAYER * s, -j * LAYER * s, 'unit-stack'));
      unitItems.push(image(0, 0, role));
      if (m.count > 1) unitItems.push(...countBadge({ right: x + m.block.w, bottom: p.y - m.h / 2 + m.block.h, count: m.count, s: Math.max(s, 0.7), k, role: 'stack-count', id: first.id }));
      let below = p.y - m.h / 2 + m.block.h;
      if (m.hvt) {
        const [bw, bh] = [50 * k * s, 22 * k * s];
        unitItems.push({ kind: 'rect', role: 'hvt-badge', id: first.id, x: p.x - bw / 2, y: below + 3 * k * s, w: bw, h: bh, fill: HVT_COLOR });
        unitItems.push({ kind: 'text', role: 'hvt-text', id: first.id, x: p.x, y: below + 3 * k * s + bh / 2, text: 'HVT', size: 16 * k * s, weight: 700, color: '#ffffff', align: 'center' });
        below += m.hvt;
      }
      m.lines.forEach((text, j) => unitItems.push({ kind: 'text', role: 'unit-label', id: first.id, x: p.x, y: below + (j + 0.5) * m.label.line, text, size: m.label.size, weight: 600, color: COLORS.text, align: 'center', halo: '#ffffff' }));
      for (let j = from; j < unitItems.length; j++) unitItems[j].group = `unit:${first.id}`;
    };
    if (first.end) { drawAt(home, 'unit-start', 0.35); drawAt(grid.toSlide(first.end), 'unit'); } else drawAt(home, 'unit');
  });
  return { grid: { ...grid, scale: s * Math.min(grid.fit, 1) }, zoneItems, unitItems, stacked: made.some((m) => m.st.units.length > 1), startOf: (i) => centres.get(i) };
}

function arrowhead([prev, end], color, k, role, id) {
  const len = Math.hypot(end.x - prev.x, end.y - prev.y) || 1;
  const u = { x: (end.x - prev.x) / len, y: (end.y - prev.y) / len };
  const base = { x: end.x - u.x * 26 * k, y: end.y - u.y * 26 * k };
  const half = 11 * k;
  return [{ kind: 'path', role, ...(id ? { id } : {}), closed: true, color, width: 1, dash: null, fill: color,
    points: [end, { x: base.x - u.y * half, y: base.y + u.x * half }, { x: base.x + u.y * half, y: base.y - u.x * half }] }];
}
