// Epic 7 S-4: Make sync package, and Apply sync package… with its merge preview and conflict choices.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, type, texts } from './app-fixture.js';
import { mountCoaSyncView } from '../../src/adapters/ui/views/coa-sync-view.js';
import { createActiveCoa } from '../../src/adapters/ui/active-coa.js';
import { createSelection } from '../../src/adapters/ui/selection.js';
import { readSyncFile } from '../../src/adapters/files/sync-file.js';

const INF = '10031000001211000000';
let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });
const button = (scope, label) => [...scope.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(label));

/** One copy: an app, the view, and the files it saved. */
async function copy(coaId = null) {
  const fixture = createTestApp();
  const selection = createSelection(coaId);
  const activeCoa = createActiveCoa({ client: fixture.client, selection });
  const host = sandbox();
  const saved = [];
  const view = mountCoaSyncView({ client: fixture.client, root: host, activeCoa, saveFile: async (blob, name) => { saved.push({ name, bytes: new Uint8Array(await blob.arrayBuffer()) }); } });
  cleanups.push(() => { view.destroy(); activeCoa.destroy(); host.remove(); });
  await activeCoa.ready;
  const choose = (bytes, name) => {
    const input = host.querySelector('input[type="file"]');
    const files = new DataTransfer();
    files.items.add(new File([bytes], name));
    input.files = files.files;
    input.dispatchEvent(new Event('change'));
  };
  return { ...fixture, host, selection, activeCoa, saved, choose };
}
/** waitFor, saying what the panels and the dialog show when it times out. */
async function until(what, condition) {
  try { await waitFor(condition, { timeout: 3000 }); } catch {
    const shown = [...document.querySelectorAll('[data-sync-status], [data-sync-result], dialog[open] [data-sync-note], dialog[open] [data-sync-counts]')].map((e) => e.textContent).join(' | ');
    throw new Error(`${what}: ${shown}`);
  }
}
const dialogOf = () => [...document.querySelectorAll('dialog.update-dialog')].find((d) => d.open && d.getAttribute('aria-label') === 'Apply sync package');

describe('Sync with other copies', () => {
  it('a full package adds the COA to another copy; then only changes travel, and a clash is chosen', async () => {
    const a = await copy();
    const coa = (await a.client.send('coa.create', { name: 'COA 1' })).value;
    const u1 = (await a.client.send('symbol.add', { coaId: coa.id, expectedRevision: 1, sidc: INF, position: { lat: 34, lng: -77 }, label: '1 MRC' })).value;
    const u2 = (await a.client.send('symbol.add', { coaId: coa.id, expectedRevision: 2, sidc: INF, position: { lat: 34.1, lng: -77.1 }, label: '2 MRC' })).value;
    a.selection.set(coa.id);
    await until('step 1', () => /Not shared yet/.test(a.host.querySelector('[data-sync-status]').textContent));
    button(a.host, 'Make sync package').click();
    await until('step 2', () => a.saved.length === 1 && /The whole COA: [\d,]+ bytes/.test(a.host.querySelector('[data-sync-result]').textContent));
    assert.match(a.saved[0].name, /\.coasync$/);
    assert.equal((await readSyncFile(a.saved[0].bytes)).value.base, null);

    // B has no such COA: applying adds it, with the same id.
    const b = await copy();
    b.choose(a.saved[0].bytes, a.saved[0].name);
    await until('step 3', () => dialogOf()?.querySelector('[data-sync-note]').textContent.includes('does not have this COA'));
    button(dialogOf(), 'Apply').click();
    await until('step 4', async () => (await b.client.ask('coa.get', { coaId: coa.id })).ok);
    b.selection.set(coa.id);
    await until('step 5', () => /Last received in a package/.test(b.host.querySelector('[data-sync-status]').textContent));

    // A moves 1 MRC and renames 2 MRC; B renames 2 MRC too.
    await a.client.send('symbol.move', { coaId: coa.id, symbolId: u1.symbol.id, expectedRevision: 3, position: { lat: 34.05, lng: -77.05 } });
    const id2 = u2.symbol.id;
    await a.client.send('symbol.update', { coaId: coa.id, symbolId: id2, expectedRevision: 4, label: '2 MRC (A)' });
    await b.client.send('symbol.update', { coaId: coa.id, symbolId: id2, expectedRevision: 1, label: '2 MRC (B)' });
    a.host.querySelector('[name="sync-form"]').value = 'text';
    button(a.host, 'Make sync package').click();
    await until('step 6', () => a.saved.length === 2 && /2 changes since/.test(a.host.querySelector('[data-sync-result]').textContent));
    const text = new TextDecoder().decode(a.saved[1].bytes);
    assert.match(text, /^COASYNC1:/);

    button(b.host, 'Paste sync text').click();
    const paste = document.querySelector('dialog[aria-label="Paste sync text"][open]');
    type(paste.querySelector('textarea'), text);
    button(paste, 'Preview').click();
    await until('step 7', () => dialogOf()?.querySelectorAll('[data-conflict]').length === 1);
    const d = dialogOf();
    assert.match(d.querySelector('[data-sync-note]').textContent, /which this copy knows/);
    assert.deepEqual(texts(d, '[data-sync-changes] tbody td:nth-child(2)'), ['Unit 1 MRC']);
    assert.deepEqual(texts(d, '[data-conflict] td:nth-child(3), [data-conflict] td:nth-child(4)'), ['2 MRC (B)', '2 MRC (A)']);
    d.querySelector('[data-conflict] input[value="theirs"]').click();
    await until('step 8', () => d.querySelector('[data-conflict] input[value="theirs"]').checked);
    type(d.querySelector('[name="sync-entered-by"]'), 'SGT B');
    button(d, 'Apply').click();
    await until('step 9', async () => (await b.client.ask('coa.get', { coaId: coa.id })).value.revision === 3);
    const got = (await b.client.ask('coa.get', { coaId: coa.id })).value;
    assert.deepEqual(got.symbols.map((s) => [s.label, s.position.lat]).sort(), [['1 MRC', 34.05], ['2 MRC (A)', 34.1]]);
    assert.deepEqual([got.transfers.at(-1).kind, got.transfers.at(-1).enteredBy, got.transfers.at(-1).conflicts], ['sync', 'SGT B', 1]);
    await until('step 10', () => /Synced COA 1 from the pasted text: 0 added, 2 changed, 0 removed, 1 chosen/.test(b.host.querySelector('[data-sync-result]').textContent));
  });

  it('says why a file cannot be read', async () => {
    const b = await copy();
    b.choose(new TextEncoder().encode('lat,lng\n1,2\n'), 'units.csv');
    await until('step 11', () => /units.csv cannot be read: it is not a sync package/.test(b.host.querySelector('[data-sync-result]').textContent));
  });
});
