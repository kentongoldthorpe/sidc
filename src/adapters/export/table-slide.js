// A sheet's rows as slides (D142): a titled table under the same banners and title strip as every other
// slide. A display list (slide-layout.js), so it is painted as a PNG or written as PowerPoint objects.
//
//   layoutTableSlides({ title, header, rows, aspect, marking, dtg }) → slide[]   (one or more: rows that do not fit go on)
import { SLIDE_SIZES, COLORS, bands, slideChrome } from './slide-layout.js';

const text = (v) => (v === null || v === undefined ? '' : String(v));
const HIDDEN = new Set(['id', 'unit_id']);

/** The columns worth showing: not the ids, not a column with nothing in it. → indexes */
export function tableColumns(header, rows) {
  return header.map((h, i) => i).filter((i) => text(header[i]) && !HIDDEN.has(text(header[i]).toLowerCase()) && rows.some((r) => text(r[i]).trim()));
}

export function layoutTableSlides({ title, header = [], rows = [], aspect = '16:9', marking, dtg }) {
  const [W, H] = SLIDE_SIZES[aspect] ?? SLIDE_SIZES['16:9'];
  const { k, bannerH, headerH } = bands(H);
  const pad = 24 * k;
  const top = bannerH + headerH + pad / 2;
  const bottom = H - bannerH - pad / 2;
  const rowH = 44 * k;
  const perSlide = Math.max(1, Math.floor((bottom - top) / rowH) - 1);
  const columns = tableColumns(header, rows);
  // Widths by the longest text in each column, between a floor and a share of the slide.
  const lengths = columns.map((i) => Math.min(40, Math.max(6, text(header[i]).length, ...rows.map((r) => text(r[i]).length))));
  const total = lengths.reduce((a, b) => a + b, 0) || 1;
  const widths = lengths.map((n) => ((W - 2 * pad) * n) / total);
  const pages = [];
  for (let at = 0; at < Math.max(1, rows.length); at += perSlide) pages.push(rows.slice(at, at + perSlide));
  return pages.map((page, n) => {
    const items = slideChrome({ W, H, marking, title: pages.length > 1 ? `${title} (${n + 1} of ${pages.length})` : title, dtg });
    if (!columns.length) {
      items.push({ kind: 'text', role: 'table-empty', x: W / 2, y: (top + bottom) / 2, text: 'No rows yet.', size: 28 * k, weight: 400, color: COLORS.muted, align: 'center' });
      return { width: W, height: H, title, items };
    }
    items.push({ kind: 'rect', role: 'table-head', x: pad, y: top, w: W - 2 * pad, h: rowH, fill: COLORS.map });
    let x = pad;
    columns.forEach((c, j) => {
      items.push({ kind: 'text', role: 'table-heading', x: x + 10 * k, y: top + rowH / 2, text: text(header[c]), size: 22 * k, weight: 700, color: COLORS.text, align: 'left', maxWidth: widths[j] - 20 * k });
      page.forEach((r, i) => {
        if (text(r[c]).trim()) items.push({ kind: 'text', role: 'table-cell', x: x + 10 * k, y: top + rowH * (i + 1.5), text: text(r[c]), size: 22 * k, weight: 400, color: COLORS.text, align: 'left', maxWidth: widths[j] - 20 * k });
      });
      x += widths[j];
    });
    for (let i = 0; i <= page.length + 1; i += 1) items.push({ kind: 'line', role: 'table-rule', x1: pad, y1: top + rowH * i, x2: W - pad, y2: top + rowH * i, color: COLORS.border, width: Math.max(1, k) });
    return { width: W, height: H, title, items };
  });
}
