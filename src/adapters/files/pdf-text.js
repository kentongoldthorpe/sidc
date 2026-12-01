// The text of a PDF's pages, with positions (D64), by PDF.js (vendor/pdfjs, Apache-2.0). Loaded only
// when a PDF is read, by script tags (the app opened from a file cannot load modules or workers), and
// run on the page's own thread (its "fake worker": workers are refused from file://).
//
//   readPdfPages(bytes, { doc, base, onPage }) → [{ number, items: [{ s, x, y, size }] }]
const loaded = new WeakMap(); // document → Promise

function script(doc, src) {
  return new Promise((resolve, reject) => {
    const el = doc.createElement('script');
    el.src = src;
    el.onload = resolve;
    el.onerror = () => reject(new Error(`Could not load ${src}`));
    doc.head.append(el);
  });
}

/** PDF.js on this page (once). @param {string} base where vendor/ is, relative to the page */
export function loadPdfJs(doc, base = '') {
  const win = doc.defaultView;
  if (win.pdfjsLib && win.pdfjsWorker) return Promise.resolve(win.pdfjsLib);
  if (!loaded.has(doc)) loaded.set(doc, script(doc, `${base}vendor/pdfjs/pdf.min.js`).then(() => script(doc, `${base}vendor/pdfjs/pdf.worker.min.js`)).then(() => win.pdfjsLib));
  return loaded.get(doc);
}

export async function readPdfPages(bytes, { doc, base = '', onPage = () => {} }) {
  const pdfjs = await loadPdfJs(doc, base);
  const pdf = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true }).promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const content = await (await pdf.getPage(n)).getTextContent();
    pages.push({ number: n, items: content.items.filter((i) => i.str.trim()).map((i) => ({ s: i.str.trim(), x: Math.round(i.transform[4]), y: Math.round(i.transform[5]), size: Math.round(Math.abs(i.transform[3]) * 10) / 10 })) });
    onPage(n, pdf.numPages);
  }
  await pdf.destroy();
  return pages;
}
