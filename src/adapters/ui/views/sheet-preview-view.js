// The preview pane of the Sheets workspace (D128): the row being typed, drawn. A unit as its symbol,
// a line or an area as its shape, a ring as its reach; under it the cells that are filled in.
// What to draw is worked out in files/sheet-preview.js (pure); this only draws it.
import { el } from './dom.js';
import { weatherStrips, WEATHER_STRIP_LEGEND } from './weather-strip.js';

const W = 220;
const H = 150;
const PAD = 16;
const n = (x) => Number(x.toFixed(1));
const km = (m) => (m >= 1000 ? `${Number((m / 1000).toFixed(m >= 10000 ? 0 : 1))} km` : `${Math.round(m)} m`);
const svg = (inner) => `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-hidden="true" focusable="false">${inner}</svg>`;

/** The points on the drawing: north up, east right, to scale both ways, fitted to the box. */
function fit(points) {
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xy = points.map((p) => ({ x: p.lng * k, y: -p.lat }));
  const [minX, maxX, minY, maxY] = [Math.min(...xy.map((p) => p.x)), Math.max(...xy.map((p) => p.x)), Math.min(...xy.map((p) => p.y)), Math.max(...xy.map((p) => p.y))];
  const scale = Math.min((W - 2 * PAD) / (maxX - minX || 1e-9), (H - 2 * PAD) / (maxY - minY || 1e-9));
  const [offX, offY] = [(W - (maxX - minX) * scale) / 2, (H - (maxY - minY) * scale) / 2];
  return xy.map((p) => ({ x: n(offX + (p.x - minX) * scale), y: n(offY + (p.y - minY) * scale) }));
}
function shapeSvg({ points, closed }) {
  const at = fit(points);
  const path = at.map((p) => `${p.x},${p.y}`).join(' ');
  return svg(`<${closed ? 'polygon' : 'polyline'} class="sheet-preview-line${closed ? ' is-area' : ''}" points="${path}"/>${at.map((p, i) => `<circle class="sheet-preview-dot${i === 0 ? ' is-first' : ''}" cx="${p.x}" cy="${p.y}" r="${i === 0 ? 4 : 3}"/>`).join('')}`);
}
function ringSvg({ radius, minRadius, arc, bearing }) {
  const [cx, cy, R] = [W / 2, H / 2, H / 2 - PAD];
  const r = n((minRadius / radius) * R);
  const dot = `<circle class="sheet-preview-dot is-first" cx="${cx}" cy="${cy}" r="3"/>`;
  if (arc >= 360) return svg(`<circle class="sheet-preview-line is-area" cx="${cx}" cy="${cy}" r="${R}"/>${r ? `<circle class="sheet-preview-hole" cx="${cx}" cy="${cy}" r="${r}"/>` : ''}${dot}`);
  const end = (deg, rad) => { const a = ((deg - 90) * Math.PI) / 180; return `${n(cx + rad * Math.cos(a))},${n(cy + rad * Math.sin(a))}`; };
  const [from, to, large] = [bearing - arc / 2, bearing + arc / 2, arc > 180 ? 1 : 0];
  const d = r
    ? `M${end(from, r)} L${end(from, R)} A${R},${R} 0 ${large} 1 ${end(to, R)} L${end(to, r)} A${r},${r} 0 ${large} 0 ${end(from, r)} Z`
    : `M${cx},${cy} L${end(from, R)} A${R},${R} 0 ${large} 1 ${end(to, R)} Z`;
  return svg(`<path class="sheet-preview-line is-area" d="${d}"/>${dot}`);
}
const placeSvg = () => svg(`<line class="sheet-preview-cross" x1="${W / 2 - 14}" y1="${H / 2}" x2="${W / 2 + 14}" y2="${H / 2}"/><line class="sheet-preview-cross" x1="${W / 2}" y1="${H / 2 - 14}" x2="${W / 2}" y2="${H / 2 + 14}"/><circle class="sheet-preview-dot is-first" cx="${W / 2}" cy="${H / 2}" r="4"/>`);

/**
 * @param {HTMLElement} host
 * @param {{ client: object }} deps
 * @returns {{ show(preview: object, title: string): void, weather(days: object[], title: string, current: string|null): void }}
 */
export function mountSheetPreview(host, { client }) {
  const title = el('p', { class: 'sheet-preview-title', dataset: { previewTitle: '' } });
  const picture = el('div', { class: 'sheet-preview-picture', dataset: { previewPicture: '' } });
  const caption = el('p', { class: 'hint', dataset: { previewCaption: '' } });
  const problem = el('p', { class: 'alert', dataset: { previewProblem: '' } });
  const cells = el('dl', { class: 'sheet-preview-cells', dataset: { previewCells: '' } });
  host.replaceChildren(title, picture, caption, problem, cells);
  let turn = 0;
  return {
    /** A forecast, a strip per day (D135): the Forecast and Light sheets. */
    weather(days, from, current) {
      turn += 1;
      title.textContent = from;
      problem.textContent = '';
      cells.replaceChildren();
      picture.dataset.kind = 'weather';
      picture.replaceChildren(weatherStrips(days, { current }));
      caption.textContent = WEATHER_STRIP_LEGEND;
      picture.querySelector('.is-current')?.scrollIntoView?.({ block: 'nearest' });
    },
    show(preview, from) {
      const mine = ++turn;
      title.textContent = preview.kind === 'empty' ? 'Nothing to show yet' : from;
      problem.textContent = preview.problem ?? '';
      cells.replaceChildren(...preview.rows.flatMap(([column, text]) => [el('dt', { text: column }), el('dd', { text })]));
      picture.dataset.kind = preview.kind;
      if (preview.kind === 'symbol') {
        caption.textContent = preview.from === 'type' ? 'The symbol of its type.' : '';
        client.ask('symbol.preview', { sidc: preview.sidc, label: preview.label, modifiers: preview.modifiers, size: 44 }).then((r) => {
          if (mine !== turn) return;
          picture.innerHTML = r.ok ? r.value.svg : ''; // the renderer's own drawing
          if (r.ok && !r.value.valid) problem.textContent = r.value.warnings[0] ?? 'This is not a symbol code the standard has.';
        });
        return;
      }
      if (preview.kind === 'shape') {
        picture.innerHTML = shapeSvg(preview);
        caption.textContent = `${preview.points.length} points, ${km(preview.span)} across. North is up; the larger dot is the first point.`;
      } else if (preview.kind === 'ring') {
        picture.innerHTML = ringSvg(preview);
        caption.textContent = `${preview.minRadius ? `From ${km(preview.minRadius)} out to ` : 'Out to '}${km(preview.radius)}${preview.arc >= 360 ? ', all round.' : `, ${preview.arc}° wide, pointing ${preview.bearing}°.`}`;
      } else if (preview.kind === 'place') {
        picture.innerHTML = placeSvg();
        caption.textContent = `${preview.point.lat.toFixed(5)}, ${preview.point.lng.toFixed(5)}`;
      } else {
        picture.replaceChildren();
        caption.textContent = preview.kind === 'empty' ? 'Fill in the form, or click a row of the sheet.' : '';
      }
    },
  };
}
