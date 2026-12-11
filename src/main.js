// Composition root: the only module that reads browser and vendor globals and picks concrete
// adapters. Everything else receives what it needs from here.
//
// The app is an engine; the workbook file holds the work (D51). Each workbook runs in a fresh engine
// over memory. On start, the last workbook comes back from this browser's recovery copy; work saved
// in this browser (or by serve.ps1) before workbooks is offered for bringing in, and left as it was.
import { loadTutorial } from './adapters/ui/tutorial-loader.js';
import { createApplication } from './application/create-application.js';
import { pickStorage } from './adapters/persistence/pick-storage.js';
import { InMemoryDocumentRepository } from './adapters/persistence/in-memory-document-repository.js';
import { MilsymbolRenderer } from './adapters/rendering/milsymbol-renderer.js';
import { SystemClock } from './adapters/system/system-clock.js';
import { CryptoIdGenerator } from './adapters/system/crypto-id-generator.js';
import { createAppClient } from './adapters/ui/app-client.js';
import { mountUi } from './adapters/ui/mount-ui.js';
import { installSelectSearch } from './adapters/ui/select-search.js';
import { createPrefs } from './adapters/ui/prefs.js';
import { createRecoveryStore } from './adapters/ui/recovery-store.js';
import { createFileAccess } from './adapters/ui/file-access.js';
import { createWorkbookSession, BLANK_PROJECT } from './adapters/ui/workbook-session.js';
import { downloadBlob } from './adapters/export/paint-slide.js';
import { formatDtg } from './adapters/export/slide-layout.js';

const { L, ms, crypto, document } = globalThis;
const clock = new SystemClock();
const ids = new CryptoIdGenerator(crypto);
const symbolRenderer = new MilsymbolRenderer(ms);
const prefs = createPrefs(globalThis.localStorage);
const getStorage = () => globalThis.localStorage; // a function: reading localStorage itself can throw

const appOver = (documentRepository, projectId) => createApplication({
  clock, ids, symbolRenderer, documentRepository, ...(projectId ? { projectId } : {}),
  onError: (error, event) => console.error(`COA Builder: a subscriber failed on ${event.type}`, error),
});

/** A fresh engine holding one project: memory only, nothing kept by the app itself. */
async function startEngine(project) {
  const documentRepository = new InMemoryDocumentRepository();
  const loader = createAppClient(appOver(documentRepository), { clock, ids, source: 'workbook' });
  const imported = await loader.send('project.import', { document: project });
  loader.close();
  if (!imported.ok) return imported;
  const app = appOver(documentRepository, imported.value.id);
  return { ok: true, app, client: createAppClient(app, { clock, ids, source: 'ui' }), projectId: imported.value.id };
}

/** Work kept by the app before workbooks (browser storage, or serve.ps1's data folder), if any. */
async function findLegacy() {
  const served = /^https?:$/.test(globalThis.location?.protocol ?? '');
  const storage = await pickStorage({ fetch: served ? globalThis.fetch : undefined, getStorage });
  if (storage.kind === 'memory') return null;
  const projectsIn = async () => {
    const client = createAppClient(appOver(storage.documentRepository), { clock, ids, source: 'legacy' });
    const listed = await client.ask('project.list');
    client.close();
    if (!listed.ok) return [];
    const out = [];
    for (const p of listed.value) {
      const c = createAppClient(appOver(storage.documentRepository, p.id), { clock, ids, source: 'legacy' });
      const coas = await c.ask('coa.list');
      c.close();
      if (coas.ok && coas.value.length) out.push({ id: p.id, name: p.name, coas: coas.value.length });
    }
    return out;
  };
  const found = await projectsIn().catch(() => []);
  if (!found.length) return null;
  return {
    label: storage.kind === 'files' ? 'The data folder of serve.ps1' : 'This browser',
    list: projectsIn,
    async exportProject(projectId) {
      const c = createAppClient(appOver(storage.documentRepository, projectId), { clock, ids, source: 'legacy' });
      const r = await c.ask('project.export');
      c.close();
      if (!r.ok) throw new Error(r.error.message);
      return r.value;
    },
  };
}

installSelectSearch(document); // search in every dropdown (D57)
const root = document.getElementById('app');
let ui = null;
let client = null;
let welcome = false; // the start screen, once, when there is nothing to carry on with

const recovery = createRecoveryStore(getStorage);
const session = createWorkbookSession({
  startEngine,
  recovery,
  files: createFileAccess({ win: globalThis, download: downloadBlob, dtg: () => formatDtg(clock.now()) }),
  restart: show,
  newId: (prefix) => ids.next(prefix),
  now: () => clock.now(),
  prefs,
  legacy: await findLegacy().catch(() => null),
});

const found = await loadTutorial(document); // the tutorial folder beside the app, if it is there (D130)

/** Start (or restart) the app with a workbook. */
async function show(spec) {
  const started = await session.begin(spec);
  if (!started.ok) {
    console.error('COA Builder: could not open', started.error);
    if (spec.resumed) { recovery.setAside(); await show({ project: BLANK_PROJECT, fileName: null }); return; }
    if (!ui) { await show({ project: BLANK_PROJECT, fileName: null }); return; }
    return;
  }
  ui?.destroy();
  client?.close();
  client = started.client;
  ui = mountUi({ client, L, root, prefs, session, welcome, tutorial: found.tutorial, tutorialProblem: found.problem });
  welcome = false;
  globalThis.coaBuilder = Object.freeze({ client, session });
}

// The last workbook, from the recovery copy; otherwise a new one, and the start screen (D123).
const recovered = recovery.read();
welcome = !recovered || (!recovered.fileName && !recovered.dirty); // nothing yet, or only the untouched blank it was opened with
await show(recovered
  ? { project: recovered.project, fileName: recovered.fileName, dirty: recovered.dirty, savedAt: recovered.savedAt, changedAt: recovered.changedAt, resumed: true }
  : { project: BLANK_PROJECT, fileName: null });
