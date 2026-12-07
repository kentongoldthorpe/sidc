// The workbook session (D51): the app is an engine; the workbook file is the state. This keeps track
// of which file is open, whether there are changes not saved to it, and the recovery copy in this
// browser; and opens, saves and starts workbooks. Each workbook runs in a fresh engine (an app over
// memory, from main.js): opening another one restarts the app with it.
import { readWorkbookFile, previewPlan, applyPlan, workbookBytes } from '../files/workbook-apply.js';
import { readSheetFiles, folderFiles, folderZip } from '../files/sheet-folder.js';
import { logFile, LOG_FILE } from '../files/desk-log.js';
import { lookFrom } from '../files/config-sheet.js';
import { workbookSheets, planWorkbook } from '../files/workbook.js';

export const BLANK_PROJECT = Object.freeze({ format: 'coa-builder/project', version: 1, name: 'Untitled workbook', coas: [] });
const RECOVERY_DELAY_MS = 600;

/**
 * @param {{ startEngine: (project: object) => Promise<{ ok: true, app: object, client: object } | { ok: false, error: object }>,
 *           recovery: ReturnType<import('./recovery-store.js').createRecoveryStore>,
 *           files: ReturnType<import('./file-access.js').createFileAccess>,
 *           restart: (spec: object) => Promise<void>, newId: (prefix: string) => string, now: () => string,
 *           legacy?: { label: string, list: () => Promise<object[]>, exportProject: (projectId: string) => Promise<object> } | null }} deps
 */
export function createWorkbookSession({ startEngine, recovery, files, restart, newId, now, legacy = null, prefs = null, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let state = { fileName: null, projectName: BLANK_PROJECT.name, handle: null, dirty: false, savedAt: null, changedAt: null, resumed: false, recoveryNote: '', lastSave: null, openProblems: [] };
  let engine = null;
  let folder = null; // { name, handle } when the workbook is a folder of files (D76): Save writes them there
  let offEvents = () => {};
  let timer = null;
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn(get()));
  const get = () => ({ ...state, inPlace: files.inPlace, folders: Boolean(files.folders), folderName: folder?.name ?? null, hasLegacy: Boolean(legacy) });
  const set = (changes) => { state = { ...state, ...changes }; notify(); };

  /** D121: the look this browser has, for the Config sheet; and a Config sheet's look taken up before the app restarts with its workbook. */
  const look = () => (prefs ? lookFrom(prefs) : {});
  const takeLook = (plan) => { if (prefs && plan?.look) for (const [key, value] of Object.entries(plan.look)) prefs.set(key, value); };

  async function keepRecovery() {
    timer = null;
    if (!engine) return;
    const project = await engine.client.ask('project.export');
    if (!project.ok) return;
    const w = recovery.write({ fileName: state.fileName, projectName: project.value.name, savedAt: state.savedAt, changedAt: state.changedAt, dirty: state.dirty, project: project.value });
    set({ projectName: project.value.name, recoveryNote: w.ok ? '' : w.reason });
  }
  const scheduleRecovery = () => { if (timer) clearTimer(timer); timer = setTimer(keepRecovery, RECOVERY_DELAY_MS); };

  return {
    get,
    files,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    /**
     * Start an engine with a workbook (main.js calls this; views call open/start, which restart).
     * spec: { project, fileName?, handle?, dirty?, savedAt?, resumed?, plan?, applyEdits? }
     * @returns {Promise<{ ok: true, client: object, applied?: object } | { ok: false, error: object }>}
     */
    async begin(spec) {
      const e = await startEngine(spec.project);
      if (!e.ok) return e; // the open workbook carries on
      offEvents();
      if (timer) { clearTimer(timer); timer = null; }
      engine = e;
      let applied = null;
      if (spec.plan && spec.applyEdits) applied = await applyPlan(e.client, spec.plan, { fileName: spec.fileName ?? 'workbook.xlsx' });
      const dirty = Boolean(spec.dirty || applied?.applied.length);
      state = { fileName: spec.fileName ?? null, projectName: spec.project.name, handle: spec.handle ?? null, dirty, savedAt: spec.savedAt ?? null, changedAt: dirty ? spec.changedAt ?? now() : spec.changedAt ?? null, resumed: Boolean(spec.resumed), recoveryNote: '', lastSave: null,
        // Edits from the workbook's tabs that could not be applied (each COA and forecast stands alone).
        openProblems: applied?.problems ?? [] };
      // Every change made in the app: not saved to the file yet; the recovery copy follows.
      offEvents = e.app.subscribe('*', (event) => {
        if (/^project\.(imported|created)$/.test(event.type)) return;
        state = { ...state, dirty: true, changedAt: now(), resumed: false };
        notify();
        scheduleRecovery();
      });
      await keepRecovery();
      notify();
      return { ok: true, client: e.client, applied };
    },

    /** Read a workbook file: { plan, preview } or { problems }. */
    async read(bytes, fileName) {
      const r = await readWorkbookFile(bytes, { fileName, newId });
      return r.problems ? r : { plan: r.plan, preview: previewPlan(r.plan) };
    },
    /** Read a folder's files (CSV: one sheet each; .xlsx: its sheets), or several picked files, as one workbook (D76). */
    async readFiles(list, name) {
      const r = await readSheetFiles(list, { newId, fileName: name });
      return r.problems ? r : { plan: r.plan, preview: previewPlan(r.plan) };
    },
    /** Open a read workbook (restarts the app with it). `folder` { name, handle? }: it came from a folder, and Save writes there. */
    open({ plan, fileName, handle = null, applyEdits = true, folder: from = null }) {
      folder = from;
      takeLook(plan);
      return restart({ project: plan.project, plan, applyEdits, fileName, handle, savedAt: null });
    },
    /** A new, empty workbook (restarts the app). */
    start() { folder = null; return restart({ project: BLANK_PROJECT, fileName: null }); },
    /** A project file (JSON), opened as a workbook not saved yet. */
    openProjectFile(project) { folder = null; return restart({ project, fileName: `${project.name}.xlsx`, dirty: true }); },

    /** Save to the workbook file: over the opened one where the browser allows, else a downloaded copy. */
    async save({ as = false } = {}) {
      if (!engine) return { ok: false, reason: 'nothing is open' };
      if (folder && !as) return this.saveFolder();
      if (as) folder = null; // saved as a workbook file from here on
      const project = await engine.client.ask('project.export');
      const savedAt = now();
      const bytes = await workbookBytes(engine.client, { savedAt, look: look() });
      const r = await files.save(bytes, { fileName: (/ \(folder\)$/.test(state.fileName ?? '') ? null : state.fileName) ?? `${project.ok ? project.value.name : 'workbook'}.xlsx`, handle: state.handle, as });
      if (!r) return { ok: false, cancelled: true };
      set({ fileName: r.how === 'written' ? r.fileName : (state.fileName ?? r.fileName), handle: r.handle, dirty: false, savedAt, resumed: false, lastSave: { name: r.fileName, how: r.how, bytes: bytes.length } });
      await keepRecovery();
      return { ok: true, ...r, bytes: bytes.length };
    },
    /**
     * Save as a folder: one CSV per sheet (D76). Into the folder it was opened from; `as`: one that is
     * picked; where the browser cannot write a folder, one zip of the files is downloaded.
     */
    async saveFolder({ as = false } = {}) {
      if (!engine) return { ok: false, reason: 'nothing is open' };
      const project = await engine.client.ask('project.export');
      if (!project.ok) return { ok: false, reason: project.error.message };
      const savedAt = now();
      const sheetFiles = folderFiles(workbookSheets(project.value, { savedAt, look: look() }));
      const r = await files.saveFolder(sheetFiles, { name: folder?.name ?? project.value.name, handle: as ? null : folder?.handle ?? null, zip: folderZip,
        log: async (changes, textOf) => logFile(await textOf(LOG_FILE), changes, new Date(savedAt).toISOString().replace(/\.\d+Z$/, 'Z')) }); // D119
      if (!r) return { ok: false, cancelled: true };
      folder = { name: r.folder, handle: r.handle };
      set({ fileName: r.how === 'written' ? `${r.folder} (folder)` : state.fileName, handle: null, dirty: false, savedAt, resumed: false, lastSave: { name: r.fileName, how: r.how, files: r.count } });
      await keepRecovery();
      return { ok: true, ...r, asFolder: true };
    },
    /**
     * The open workbook's sheets, as Save would write them now (the Sheets workspace edits these, D103).
     * @returns {Promise<{ ok: true, sheets: object[] } | { ok: false, reason: string }>}
     */
    async sheets() {
      if (!engine) return { ok: false, reason: 'nothing is open' };
      const project = await engine.client.ask('project.export');
      return project.ok ? { ok: true, sheets: workbookSheets(project.value, { savedAt: state.savedAt ?? now(), look: look() }) } : { ok: false, reason: project.error.message };
    },
    /** Read sheets edited in the app, as a workbook's are read: { plan, preview } or { problems }. */
    planSheets(sheets) {
      const plan = planWorkbook(sheets, { newId, fileName: state.fileName ?? 'Sheets' });
      return plan.problems.length ? { problems: plan.problems } : { plan, preview: previewPlan(plan) };
    },
    /** Apply such a plan to the open workbook (no restart: the project it was read from is the one open). */
    applySheets(plan) {
      takeLook(plan); // takes effect in the views when the workbook is next opened
      return applyPlan(engine.client, plan, { fileName: 'Sheets (edited in the app)' });
    },
    /** The open project as a project file (JSON). */
    exportProject: () => engine.client.ask('project.export'),

    /** Work saved in this browser (or by serve.ps1) before workbooks: list it, and bring a project in. */
    legacy: legacy && {
      label: legacy.label,
      list: () => legacy.list(),
      async bringIn(projectId) {
        const project = await legacy.exportProject(projectId);
        return restart({ project, fileName: `${project.name}.xlsx`, dirty: true });
      },
    },

    destroy() { offEvents(); if (timer) clearTimer(timer); listeners.clear(); },
  };
}
