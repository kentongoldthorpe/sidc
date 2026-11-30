// Runs the browser specs (tests/browser/) headless and prints the results.
//   npm run test:browser
// Serves the repository itself (no other server needed) and drives Chromium with Playwright when it
// is installed. Playwright is not a project dependency: without it this prints how to run the specs
// in any browser instead (open tests/browser/ on the dev server) and exits with code 2.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const TIMEOUT_MS = 120_000;

function loadPlaywright() {
  for (const from of [import.meta.url, `file://${process.cwd()}/`]) {
    try { return createRequire(from)('playwright'); } catch { /* try the next place */ }
  }
  return null;
}

const playwright = loadPlaywright();
if (!playwright) {
  console.log('Playwright is not installed, so the browser specs cannot run headless here.');
  console.log('Run them in any browser instead: start the dev server (npm run serve, or serve.ps1)');
  console.log('and open http://localhost:<port>/tests/browser/');
  process.exit(2);
}

const server = createServer(async (req, res) => {
  const path = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  const file = path.endsWith(sep) ? join(path, 'index.html') : path;
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': `${TYPES[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-store' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/tests/browser/`;

const browser = await playwright.chromium.launch();
let failed = 1;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__testResults, null, { timeout: TIMEOUT_MS });
  const { results, passed, failed: count } = await page.evaluate(() => window.__testResults);
  for (const t of results) {
    console.log(`${t.ok ? 'ok    ' : 'FAIL  '} ${t.name}${t.error ? `\n        ${t.error.split('\n')[0]}` : ''}`);
  }
  console.log(`# browser pass ${passed}\n# browser fail ${count}`);
  if (errors.length) console.log('page errors:', errors);
  failed = count;

  // The app opened from a file (coa-builder.html, no server): it starts; a change is kept by the
  // recovery copy across a reload (the page asks first, as there are unsaved changes); Save writes a workbook.
  const fileContext = await browser.newContext({ acceptDownloads: true });
  const filePage = await fileContext.newPage();
  const fileErrors = [];
  filePage.on('pageerror', (e) => fileErrors.push(e.message));
  let asked = false;
  filePage.on('dialog', (d) => { asked = d.type() === 'beforeunload'; d.accept(); });
  await filePage.goto(pathToFileURL(join(ROOT, 'coa-builder.html')).href);
  await filePage.waitForFunction(() => globalThis.coaBuilder?.client, null, { timeout: 20_000 });
  const made = await filePage.evaluate(async () => (await coaBuilder.client.send('coa.create', { name: 'Opened from a file' })).ok);
  await filePage.waitForTimeout(1500); // the recovery copy follows a change within a second
  await filePage.click('body'); // a page must have been used before it may ask on leaving
  await filePage.reload();
  await filePage.waitForFunction(() => globalThis.coaBuilder?.client, null, { timeout: 20_000 });
  const kept = await filePage.evaluate(async () => (await coaBuilder.client.ask('coa.list')).value.some((c) => c.name === 'Opened from a file'));
  const resumed = /recovery copy/.test(await filePage.textContent('[data-workbook-recovery]'));
  // Chromium lets the page write the file chosen in its save dialog; headless, that dialog is stood in for.
  await filePage.evaluate(() => {
    globalThis.showSaveFilePicker = async ({ suggestedName }) => ({ name: suggestedName, createWritable: async () => ({ write: async (blob) => { globalThis.__savedWorkbook = { name: suggestedName, size: blob.size }; }, close: async () => {} }) });
  });
  await filePage.click('[data-save-workbook]');
  const saved = await filePage.waitForFunction(() => globalThis.__savedWorkbook?.size > 1000 && /\.xlsx$/.test(globalThis.__savedWorkbook.name), null, { timeout: 10_000 }).then(() => true, () => false);
  const fileOk = made && kept && resumed && saved && fileErrors.length === 0;
  console.log(`${fileOk ? 'ok    ' : 'FAIL  '} coa-builder.html opens from a file; a change survives a reload (recovery copy${asked ? ', asked first' : ''}); Save writes a workbook${fileOk ? '' : `\n        made ${made}, kept ${kept}, resumed ${resumed}, saved ${saved} ${fileErrors[0] ?? ''}`}`);
  await fileContext.close();
  if (!fileOk) failed += 1;
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
