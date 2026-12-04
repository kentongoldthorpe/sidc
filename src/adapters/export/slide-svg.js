// A slide display list (slide-layout.js, template-slide.js) written as SVG (D100), whole or in
// pieces, for PowerPoint and other drawing programs. Pure: text in, text out.
//
//   slideToSvg(slide)   the whole slide; each group of items (`item.group`) is a <g id="…">, and each
//                       unit symbol is drawn in place as shapes (not an embedded picture), so
//                       "Convert to shape" in PowerPoint gives separate, editable parts
//   slidePieces(slide)  the same slide cut up: the zone grid, the key, each unit as drawn, each
//                       symbol on its own
//
// Written for the readers that understand least: colours as #rrggbb with a separate opacity, text
// placed by its baseline, no CSS, no <use>, no filters.

const FONT = 'Segoe UI, Arial, Helvetica, sans-serif';
/** Every default PowerPoint slide is 7.5 inches high: pieces are sized so they come in as large as they are on the slide. */
const SLIDE_INCHES = 7.5;

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v) => String(Math.round(v * 100) / 100);
const textWidth = (item) => item.text.length * item.size * 0.56;

/** A CSS colour as { color: '#rrggbb', opacity } (rgba(), #rrggbbaa and #rgb are understood). */
export function svgColor(value) {
  const text = String(value).trim();
  const rgba = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/.exec(text);
  const hex = (v) => Math.max(0, Math.min(255, Math.round(Number(v)))).toString(16).padStart(2, '0');
  if (rgba) return { color: `#${hex(rgba[1])}${hex(rgba[2])}${hex(rgba[3])}`, opacity: rgba[4] === undefined ? 1 : Number(rgba[4]) };
  if (/^#[0-9a-f]{8}$/i.test(text)) return { color: text.slice(0, 7), opacity: Math.round((parseInt(text.slice(7), 16) / 255) * 100) / 100 };
  return { color: text, opacity: 1 };
}
const paint = (name, value) => {
  if (!value) return ` ${name}="none"`;
  const { color, opacity } = svgColor(value);
  return ` ${name}="${color}"${opacity < 1 ? ` ${name}-opacity="${n(opacity)}"` : ''}`;
};

/** A symbol's own SVG as shapes in place: its contents in a <g> moved and sized to the item's box. */
function inlineSymbol(item) {
  const m = /^\s*<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(item.svg);
  if (!m) return '';
  const attr = (name) => new RegExp(`\\b${name}="([^"]*)"`).exec(m[1])?.[1];
  const box = (attr('viewBox') ?? `0 0 ${attr('width') ?? item.w} ${attr('height') ?? item.h}`).split(/[\s,]+/).map(Number);
  const [sx, sy] = [item.w / box[2], item.h / box[3]];
  const alpha = item.alpha !== undefined && item.alpha < 1 ? ` opacity="${n(item.alpha)}"` : '';
  return `<g transform="translate(${n(item.x - box[0] * sx)} ${n(item.y - box[1] * sy)}) scale(${n(sx * 1000) / 1000} ${n(sy * 1000) / 1000})"${alpha}>${m[2]}</g>`;
}

function itemSvg(item) {
  switch (item.kind) {
    case 'rect':
      return `<rect x="${n(item.x)}" y="${n(item.y)}" width="${n(item.w)}" height="${n(item.h)}"${paint('fill', item.fill)}${item.stroke ? `${paint('stroke', item.stroke)} stroke-width="1"` : ''}/>`;
    case 'line':
      return `<line x1="${n(item.x1)}" y1="${n(item.y1)}" x2="${n(item.x2)}" y2="${n(item.y2)}"${paint('stroke', item.color)} stroke-width="${n(item.width)}"/>`;
    case 'path': {
      const d = `${item.points.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join(' ')}${item.closed ? ' Z' : ''}`;
      const dash = item.dash ? ` stroke-dasharray="${item.dash.map(n).join(' ')}"` : ' stroke-linecap="round"';
      return `<path d="${d}"${paint('fill', item.fill)}${paint('stroke', item.color)} stroke-width="${n(item.width)}" stroke-linejoin="round"${dash}/>`;
    }
    case 'text': {
      const anchor = { left: 'start', center: 'middle', right: 'end' }[item.align] ?? 'start';
      // The canvas squeezes text wider than maxWidth; here it is told how long to be.
      const squeeze = item.maxWidth && textWidth(item) > item.maxWidth ? ` textLength="${n(item.maxWidth)}" lengthAdjust="spacingAndGlyphs"` : '';
      const at = `x="${n(item.x)}" y="${n(item.y + item.size * 0.35)}" font-family="${FONT}" font-size="${n(item.size)}" font-weight="${item.weight}" text-anchor="${anchor}"${squeeze}`;
      const halo = item.halo ? `<text ${at}${paint('fill', item.halo)}${paint('stroke', item.halo)} stroke-width="${n(Math.max(2, item.size * 0.3))}" stroke-linejoin="round">${escape(item.text)}</text>` : '';
      return `${halo}<text ${at}${paint('fill', item.color)}>${escape(item.text)}</text>`;
    }
    case 'image':
      return inlineSymbol(item);
    default:
      throw new TypeError(`slideToSvg: unknown item kind "${item.kind}"`);
  }
}

const groupId = (group) => String(group).replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'group';

/** Items as SVG: runs of one group in a <g id>, and what lies between clip-start and clip-end clipped to its box. */
function body(items, prefix = '') {
  const out = [];
  const used = new Map();
  let open = null;
  let clips = 0;
  const close = () => { if (open !== null) { out.push('</g>'); open = null; } };
  for (const item of items) {
    if (item.kind === 'clip-start') {
      close();
      const id = `${prefix}clip-${++clips}`;
      out.push(`<clipPath id="${id}"><rect x="${n(item.x)}" y="${n(item.y)}" width="${n(item.w)}" height="${n(item.h)}"/></clipPath><g clip-path="url(#${id})">`);
      continue;
    }
    if (item.kind === 'clip-end') { close(); out.push('</g>'); continue; }
    const group = item.group ?? null;
    if (group !== open) {
      close();
      if (group !== null) {
        const base = groupId(group); const count = (used.get(base) ?? 0) + 1;
        used.set(base, count);
        out.push(`<g id="${prefix}${base}${count > 1 ? `-${count}` : ''}">`);
        open = group;
      }
    }
    out.push(itemSvg(item));
  }
  close();
  return out.join('\n');
}

const document_ = ({ x, y, w, h, inches, title, content }) => [
  '<?xml version="1.0" encoding="UTF-8"?>',
  `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${n(w * inches)}in" height="${n(h * inches)}in" viewBox="${n(x)} ${n(y)} ${n(w)} ${n(h)}">`,
  title ? `<title>${escape(title)}</title>` : '',
  content,
  '</svg>',
].filter(Boolean).join('\n');

/**
 * The whole slide as one SVG document.
 * @param {{ width: number, height: number, items: object[] }} slide
 * @param {{ title?: string }} [options]
 */
export function slideToSvg(slide, { title = '' } = {}) {
  return document_({ x: 0, y: 0, w: slide.width, h: slide.height, inches: SLIDE_INCHES / slide.height, title, content: body(slide.items) });
}

/** The box an item takes up, or null (a clip has none). Text is measured by the layout's own estimate. */
export function itemBox(item) {
  switch (item.kind) {
    case 'rect': case 'image': return { x: item.x, y: item.y, w: item.w, h: item.h };
    case 'line': return { x: Math.min(item.x1, item.x2) - item.width / 2, y: Math.min(item.y1, item.y2) - item.width / 2, w: Math.abs(item.x2 - item.x1) + item.width, h: Math.abs(item.y2 - item.y1) + item.width };
    case 'path': {
      const xs = item.points.map((p) => p.x); const ys = item.points.map((p) => p.y);
      const half = item.width / 2;
      return { x: Math.min(...xs) - half, y: Math.min(...ys) - half, w: Math.max(...xs) - Math.min(...xs) + item.width, h: Math.max(...ys) - Math.min(...ys) + item.width };
    }
    case 'text': {
      const w = Math.min(textWidth(item) * 1.12, item.maxWidth ?? Infinity) + (item.halo ? item.size * 0.3 : 0); // a little spare: the estimate is for an average letter
      const x = item.align === 'center' ? item.x - w / 2 : item.align === 'right' ? item.x - w : item.x;
      return { x, y: item.y - item.size * 0.75, w, h: item.size * 1.5 };
    }
    default: return null;
  }
}

/** Some of a slide's items as their own SVG document, cut to what they take up. Null when there is nothing. */
function piece(slide, items, { title, pad = 2 }) {
  const boxes = items.map(itemBox).filter(Boolean);
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x)) - pad; const y = Math.min(...boxes.map((b) => b.y)) - pad;
  const w = Math.max(...boxes.map((b) => b.x + b.w)) + pad - x; const h = Math.max(...boxes.map((b) => b.y + b.h)) + pad - y;
  return document_({ x, y, w, h, inches: SLIDE_INCHES / slide.height, title, content: body(items.filter((i) => i.kind !== 'clip-start' && i.kind !== 'clip-end').map(({ group: _g, ...rest }) => rest)) });
}

const slug = (text) => String(text).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/**
 * A template slide in pieces, each an SVG document the size it is on the slide.
 * @param {{ width, height, items: object[] }} slide  from layoutTemplateSlide (its items carry `group`)
 * @param {{ title?: string, unitName?: (id: string) => string, symbolName?: (sidc: string) => string }} [options]
 * @returns {{ name: string, svg: string }[]} slide.svg, zones.svg, key.svg, lines.svg, units/NN-<name>.svg, symbols/<name>.svg
 */
export function slidePieces(slide, { title = '', unitName = (id) => id, symbolName = (sidc) => sidc } = {}) {
  const out = [{ name: 'slide.svg', svg: slideToSvg(slide, { title }) }];
  const of = (group) => slide.items.filter((i) => i.group === group);
  const add = (name, items, what) => { const svg = piece(slide, items, { title: what }); if (svg) out.push({ name, svg }); };
  add('zones.svg', of('zones'), 'Zones and lanes');
  add('lines.svg', [...of('lines'), ...of('moves')], 'Lines, areas and moves');
  add('key.svg', of('key'), 'Key');
  const names = new Set();
  const unique = (folder, text, fallback) => {
    const base = slug(text) || fallback;
    let name = base;
    for (let i = 2; names.has(`${folder}/${name}`); i++) name = `${base}-${i}`;
    names.add(`${folder}/${name}`);
    return name;
  };
  const units = [...new Set(slide.items.map((i) => i.group).filter((g) => typeof g === 'string' && g.startsWith('unit:')))];
  units.forEach((group, i) => {
    const id = group.slice('unit:'.length);
    add(`units/${String(i + 1).padStart(2, '0')}-${unique('units', unitName(id), 'unit')}.svg`, of(group), unitName(id));
  });
  // Each symbol on its own, exactly as the renderer drew it.
  for (const item of slide.items.filter((i) => i.role === 'key-symbol')) {
    out.push({ name: `symbols/${unique('symbols', symbolName(item.id), 'symbol')}.svg`, svg: `<?xml version="1.0" encoding="UTF-8"?>\n${item.svg}` });
  }
  return out;
}
