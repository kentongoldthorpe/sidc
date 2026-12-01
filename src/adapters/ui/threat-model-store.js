// The selected threat model and the project's unit templates, loaded once per change and shared by the
// Threat models workspace (canvas, template editor, models panel). Like the active-COA store.
//   get()            the selected ThreatModel or null       templates() → UnitTemplate[] (by name)
//   play()           'formation' or the id of the threat COA whose play is shown (playSelection)
//   template()       the template being shown: the formation, that COA's play, or (a COA by phase, D70) the phase shown
//   phased()         { coa, phase, index } when the COA shown is laid out by phase (phaseSelection picks the phase)
//   subscribe(fn(model, { switched, error }))              ready, refresh(), destroy()
//   saveTemplate(change)  change(template copy) → new template; sends threat-model.set-template for the play shown
import { coalesce } from './views/coalesce.js';
import { createSelection } from './selection.js';
import { playTemplate, phaseIndex } from '../../domain/threat-model.js';

const copy = (value) => JSON.parse(JSON.stringify(value));

/** @param {{ client: object, modelSelection: object, playSelection?: object }} options */
export function createThreatModelStore({ client, modelSelection, playSelection = createSelection('formation'), phaseSelection = createSelection(null) }) {
  let model = null;
  let templates = [];
  let seq = 0;
  let destroyed = false;
  const listeners = new Set();

  async function load(switched) {
    const mine = ++seq;
    const modelId = modelSelection.get();
    const [got, listed] = await Promise.all([
      modelId === null ? Promise.resolve({ ok: true, value: null }) : client.ask('threat-model.get', { modelId }),
      client.ask('unit-template.list', {}),
    ]);
    if (destroyed || mine !== seq) return;
    model = got.ok ? got.value : null;
    if (listed.ok) templates = listed.value;
    if (playSelection.get() !== 'formation' && !model?.coas.some((c) => c.id === playSelection.get())) {
      playSelection.set('formation'); // the COA shown is gone: show the formation (that load notifies)
      return;
    }
    const error = !got.ok && got.error.code !== 'NOT_FOUND' ? got.error : (!listed.ok ? listed.error : null);
    [...listeners].forEach((fn) => fn(model, { switched, error }));
  }

  const reload = coalesce(() => { if (!destroyed) load(false); });
  const unsubscribes = [
    client.subscribe('threat-model.*', (e) => { const id = e.payload?.modelId ?? e.payload?.model?.id; if (id === modelSelection.get()) reload(); }),
    client.subscribe('unit-template.*', () => reload()),
    modelSelection.subscribe(() => { if (playSelection.get() !== 'formation') playSelection.set('formation'); else load(true); }),
    playSelection.subscribe(() => { phaseSelection.set(null); load(true); }),
    phaseSelection.subscribe(() => { [...listeners].forEach((fn) => fn(model, { switched: true, error: null })); }),
  ];
  const ready = load(true);

  return {
    get: () => model,
    templates: () => templates,
    play: () => playSelection.get(),
    playSelection,
    phaseSelection,
    /** The COA shown when it is laid out by phase (D70), with the phase shown: { coa, phase, index } or null. */
    phased() {
      const coa = model?.coas.find((c) => c.id === playSelection.get());
      if (!coa?.phases?.length) return null;
      const index = phaseIndex(coa, phaseSelection.get());
      return { coa, phase: coa.phases[index], index };
    },
    template: () => (model ? playTemplate(model, playSelection.get(), phaseSelection.get()) : null) ?? null,
    /** The model with the COA shown as it is at the phase shown (for the slide: its play is that phase). */
    shownModel() {
      const p = this.phased();
      return p ? { ...model, coas: model.coas.map((c) => (c.id === p.coa.id ? { ...c, name: `${c.name}, ${p.phase.name}${p.phase.time ? ` (${p.phase.time})` : ''}`, template: this.template() } : c)) } : model;
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    ready,
    refresh: () => load(false),
    /** Replace the template shown (formation or a COA's play) with `change(copy of it)`. @returns {Promise<Result>} */
    async saveTemplate(change) {
      const current = this.template();
      if (!model || !current) return { ok: false, error: { code: 'NOT_FOUND', message: 'No threat model is selected', details: {} } };
      if (this.phased()) return { ok: false, error: { code: 'VALIDATION_FAILED', message: 'This COA is laid out by phase: change the formation, or its rows in the workbook\'s Phases sheet', details: {} } };
      const template = change(copy(current));
      const result = await client.send('threat-model.set-template', { modelId: model.id, expectedRevision: model.revision, target: playSelection.get(), template });
      if (result.ok && !destroyed && result.value.id === modelSelection.get()) {
        model = result.value; // show it now; the event reload follows
        [...listeners].forEach((fn) => fn(model, { switched: false, error: null }));
      }
      return result;
    },
    destroy() { destroyed = true; listeners.clear(); unsubscribes.forEach((off) => off()); },
  };
}
