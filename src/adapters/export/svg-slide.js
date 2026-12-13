// A slide display list (slide-layout.js) as SVG text (D143): the third painter, beside the canvas (PNG)
// and PowerPoint. For pages: it scales to any width, its text is text. Pure: no DOM.
//
//   slideSvg(slide) → string   (<svg viewBox="0 0 W H"> … </svg>)
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const n = (v) => (Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '0');
const ANCHOR = Object.freeze({ left: 'start', center: 'middle', right: 'end' });
const FONT = 'system-ui, -apple-system, &quot;Segoe UI&quot;, Roboto, Arial, sans-serif';
const svgHref = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export function slideSvg(slide) {
  const out = [];
  const defs = [];
  let clips = 0;
  for (const item of slide.items) {
    switch (item.kind) {
      case 'rect':
        out.push(`<rect x="${n(item.x)}" y="${n(item.y)}" width="${n(item.w)}" height="${n(item.h)}" fill="${esc(item.fill)}"${item.stroke ? ` stroke="${esc(item.stroke)}" stroke-width="1"` : ''}/>`);
        break;
      case 'line':
        out.push(`<line x1="${n(item.x1)}" y1="${n(item.y1)}" x2="${n(item.x2)}" y2="${n(item.y2)}" stroke="${esc(item.color)}" stroke-width="${n(item.width)}"/>`);
        break;
      case 'text': {
        const halo = item.halo ? ` stroke="${esc(item.halo)}" stroke-width="${n(Math.max(2, item.size * 0.3))}" stroke-linejoin="round" paint-order="stroke"` : '';
        out.push(`<text x="${n(item.x)}" y="${n(item.y)}" font-family="${FONT}" font-size="${n(item.size)}" font-weight="${esc(item.weight)}" fill="${esc(item.color)}" text-anchor="${ANCHOR[item.align] ?? 'start'}" dominant-baseline="central"${halo}>${esc(item.text)}</text>`);
        break;
      }
      case 'path': {
        const d = `${item.points.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join(' ')}${item.closed ? ' Z' : ''}`;
        out.push(`<path d="${d}" fill="${item.fill ? esc(item.fill) : 'none'}" stroke="${esc(item.color)}" stroke-width="${n(item.width)}" stroke-linejoin="round" stroke-linecap="${item.dash ? 'butt' : 'round'}"${item.dash?.length ? ` stroke-dasharray="${item.dash.map(n).join(' ')}"` : ''}/>`);
        break;
      }
      case 'image': {
        const turn = item.rotate ? ` transform="rotate(${n((item.rotate * 180) / Math.PI)} ${n(item.about.x)} ${n(item.about.y)})"` : '';
        out.push(`<image x="${n(item.x)}" y="${n(item.y)}" width="${n(item.w)}" height="${n(item.h)}" href="${esc(item.href ?? svgHref(item.svg))}"${item.alpha !== undefined && item.alpha !== 1 ? ` opacity="${n(item.alpha)}"` : ''}${turn}${item.href ? ' preserveAspectRatio="none"' : ''}/>`);
        break;
      }
      case 'clip-start':
        clips += 1;
        defs.push(`<clipPath id="clip${clips}"><rect x="${n(item.x)}" y="${n(item.y)}" width="${n(item.w)}" height="${n(item.h)}"/></clipPath>`);
        out.push(`<g clip-path="url(#clip${clips})">`);
        break;
      case 'clip-end':
        out.push('</g>');
        break;
      default:
        throw new TypeError(`slideSvg: unknown item kind "${item.kind}"`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(slide.width)} ${n(slide.height)}" role="img" aria-label="${esc(slide.title ?? 'Slide')}">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${out.join('')}</svg>`;
}
