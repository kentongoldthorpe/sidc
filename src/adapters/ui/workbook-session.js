// The workbook session (D51): the app is an engine; the workbook file is the state. This keeps track
// of which file is open, whether there are changes not saved to it, and the recovery copy in this
// browser; and opens, saves and starts workbooks. Each workbook runs in a fresh engine (an app over
// memory, from main.js): opening another one restarts the app with it.
import { readWorkbookFile, previewPlan, applyPlan, workbookBytes } from '../files/workbook-apply.js';

export const BLANK_PROJECT = Object.freeze({ format: 'coa-builder/project', version: 1, name: 'Untitled workbook', coas: [] });
const RECOVERY_DELAY_MS = 600;

/**
 * @param {{ startEngine: (project: object) => Promise<{ ok: true, app: object, client: object } | { ok: false, error: object }>,
 *           recovery: ReturnType<import('./recovery-store.js').createRecoveryStore>,
 *           files: ReturnType<import('./file-access.js').createFileAccess>,
 *           restart: (spec: object) => Promise<void>, newId: (prefix: string) => string, now: () => string,
 *           legacy?: { label: string, list: () => Promise<object[]>, exportProject: (projectId: string) => Promise<object> } | null }} deps
 */
export function createWorkbookSession({ startEngine, recovery, files, restart, newId, now, legacy = null, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let state = { fileName: null, projectName: BLANK_PROJECT.name, handle: null, dirty: false, savedAt: null, changedAt: null, resumed: false, recoveryNote: '', lastSave: null, openProblems: [] };
  let engine = null;
  let offEvents = () => {};
  let timer = null;
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn(get()));
  const get = () => ({ ...state, inPlace: files.inPlace, hasLegacy: Boolean(legacy) });
  const set = (changes) => { state = { ...state, ...changes }; notify(); };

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
    /** Open a read workbook (restarts the app with it). */
    open({ plan, fileName, handle = null, applyEdits = true }) {
      return restart({ project: plan.project, plan, applyEdits, fileName, handle, savedAt: null });
    },
    /** A new, empty workbook (restarts the app). */
    start() { return restart({ project: BLANK_PROJECT, fileName: null }); },
    /** A project file (JSON), opened as a workbook not saved yet. */
    openProjectFile(project) { return restart({ project, fileName: `${project.name}.xlsx`, dirty: true }); },

    /** Save to the workbook file: over the opened one where the browser allows, else a downloaded copy. */
    async save({ as = false } = {}) {
      if (!engine) return { ok: false, reason: 'nothing is open' };
      const project = await engine.client.ask('project.export');
      const savedAt = now();
      const bytes = await workbookBytes(engine.client, { savedAt });
      const r = await files.save(bytes, { fileName: state.fileName ?? `${project.ok ? project.value.name : 'workbook'}.xlsx`, handle: state.handle, as });
      if (!r) return { ok: false, cancelled: true };
      set({ fileName: r.how === 'written' ? r.fileName : (state.fileName ?? r.fileName), handle: r.handle, dirty: false, savedAt, resumed: false, lastSave: { name: r.fileName, how: r.how, bytes: bytes.length } });
      await keepRecovery();
      return { ok: true, ...r, bytes: bytes.length };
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
