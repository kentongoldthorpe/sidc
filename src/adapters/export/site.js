// The work as a small website (D143): an index and one page per thing that has a slide, each page its
// slides as SVG. Plain files that link to each other by name, so the folder opens from a disk or is
// served as it is; a page added to the folder by hand (an annex) only needs a line in the index.
// Pure: text in, files out.
//
//   siteFiles({ title, marking, dtg, pages: { title, slides: string[] }[] }) → { name, text }[]   (index.html first)
//   pageSlug(title) → file name without extension
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const pageSlug = (title) => String(title ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'page';

const CSS = 'body{margin:0;font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1c1f1a;background:#f3f4f1}'
  + '.marking{text-align:center;font-weight:700;padding:4px 8px}'
  + 'header,main{max-width:1280px;margin:0 auto;padding:12px 16px}'
  + 'nav a{margin-right:12px}h1{font-size:1.4rem;margin:8px 0}'
  + '.slide{background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.3);margin:0 0 24px}.slide svg{display:block;width:100%;height:auto}'
  + 'ul.pages{list-style:none;padding:0}ul.pages li{background:#fff;margin:0 0 8px;padding:10px 14px;border-left:4px solid #3f5a2a}'
  + '.meta{color:#5b6157;font-size:.875rem}'
  + '@media print{body{background:#fff}.slide{box-shadow:none;break-after:page}nav{display:none}}';

const light = (hex) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? ''); return !m || (parseInt(m[1], 16) * 299 + parseInt(m[2], 16) * 587 + parseInt(m[3], 16) * 114) / 1000 > 150; };

function page({ title, site, marking, dtg, body, home = false }) {
  const bar = `<div class="marking" style="background:${esc(marking.color)};color:${light(marking.color) ? '#000' : '#fff'}">${esc(marking.text)}</div>`;
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(home ? site : `${title} · ${site}`)}</title><style>${CSS}</style></head>`
    + `<body>${bar}<header>${home ? '' : '<nav><a href="index.html">Index</a></nav>'}<h1>${esc(title)}</h1><p class="meta">${esc(site)} · DTG ${esc(dtg)}</p></header><main>${body}</main>${bar}</body></html>\n`;
}

export function siteFiles({ title, marking, dtg, pages }) {
  const taken = new Set(['index']);
  const named = pages.map((p) => {
    let slug = pageSlug(p.title);
    for (let i = 2; taken.has(slug); i += 1) slug = `${pageSlug(p.title)}-${i}`;
    taken.add(slug);
    return { ...p, file: `${slug}.html` };
  });
  const index = page({ title, site: title, marking, dtg, home: true,
    body: named.length ? `<ul class="pages">${named.map((p) => `<li><a href="${esc(p.file)}">${esc(p.title)}</a> <span class="meta">${p.slides.length} slide${p.slides.length === 1 ? '' : 's'}</span></li>`).join('')}</ul>` : '<p>No pages yet.</p>' });
  return [{ name: 'index.html', text: index }, ...named.map((p) => ({ name: p.file, text: page({ title: p.title, site: title, marking, dtg, body: p.slides.map((svg) => `<div class="slide">${svg}</div>`).join('') }) }))];
}
