// The project's layers (Epic 8, D52): its own graphics (an event template, obstacles, boundaries),
// kept as COA documents marked `layer` and drawn under every COA. This store holds them whole, for
// the map, slides and printed overlays, and follows every change made to them.
import { hasTaskLabel } from '../../domain/tactical-task.js';
import { coalesce } from './views/coalesce.js';
import { isGridGraphic } from '../../domain/zone-grid.js';
import { partOf } from '../../domain/layer-parts.js';

/** The types of fires a range ring can be switched by (D84); a sensor's range goes with `other`. */
export const RANGE_GROUPS = Object.freeze(['airDefence', 'indirect', 'direct', 'other']);
const rangeGroup = (role) => (RANGE_GROUPS.includes(role) ? role : 'other');

/**
 * @param {{ client: object, prefs?: { get(key, fallback): any, set(key, value): void } }} options
 *   prefs: which layers this browser hides on the map (a view preference, not part of the work)
 */
/** The sizes unit symbols can be drawn at, in percent of the usual size (D107). */
export const SYMBOL_SCALES = Object.freeze([75, 100, 125, 150, 200, 250]);

export function createLayersStore({ client, prefs = null }) {
  let layers = [];
  let destroyed = false;
  const listeners = new Set();
  const hidden = new Set(prefs?.get('hiddenLayers', []) ?? []);
  // Labels (D82): per layer, and for the selected COA's own units and graphics. A way of looking, kept per browser.
  const unlabelled = new Set(prefs?.get('unlabelledLayers', []) ?? []);
  let coaLabels = prefs?.get('mapLabels', true) !== false;
  let coaUnits = prefs?.get('coaUnits', true) !== false; // D95: the selected COA's units drawn
  // D98: on the threat model canvas and its slide, unit labels drawn, and the white box behind them.
  let templateLabels = prefs?.get('templateLabels', true) !== false;
  let templateMasks = prefs?.get('templateMasks', true) !== false;
  let symbolScale = SYMBOL_SCALES.includes(prefs?.get('symbolScale', 100)) ? prefs.get('symbolScale', 100) : 100; // D107
  let aoLabel = prefs?.get('aoLabel', true) !== false;
  // D115: the letter and name on tactical tasks (B, F, T…), on every COA and layer.
  let taskLetters = prefs?.get('taskLetters', true) !== false;
  let taskNames = prefs?.get('taskNames', true) !== false;
  let zoneGrid = prefs?.get('zoneGrid', true) !== false; // D89: the selected COA's zones and lane lines drawn
  const hiddenRanges = new Set(prefs?.get('hiddenRanges', []) ?? []); // D84: types of fires whose ranges are not drawn
  const hiddenParts = new Set(prefs?.get('hiddenParts', []) ?? []); // D95: `<layer or COA id>|<part id>` not drawn
  let focus = null; // D141: the layers the sheet shown draws (a Set of ids); null: the chosen ones
  const notify = () => listeners.forEach((fn) => fn(layers));

  const refresh = coalesce(async () => {
    const listed = await client.ask('coa.list', {});
    if (destroyed || !listed.ok) return;
    const ids = listed.value.filter((s) => s.layer).map((s) => s.id);
    const loaded = await Promise.all(ids.map((coaId) => client.ask('coa.get', { coaId })));
    if (destroyed) return;
    layers = loaded.filter((r) => r.ok).map((r) => r.value).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    notify();
  });
  const offs = ['coa.*', 'graphic.*', 'symbol.*', 'project.*'].map((pattern) => client.subscribe(pattern, () => { refresh(); }));

  return {
    ready: refresh(),
    get: () => layers,
    /** Shown on this map (a per-browser choice). */
    isShown: (id) => (focus ? focus.has(id) : !hidden.has(id)),
    /** Whether the layer is switched on in the layers column, whatever the sheet shown narrows the map to. */
    isChosen: (id) => !hidden.has(id),
    /** Narrow the map to these layers (the sheet shown), or null for the chosen ones. Not kept. */
    setFocus(ids) { const next = ids ? new Set(ids) : null; if (JSON.stringify(next && [...next]) === JSON.stringify(focus && [...focus])) return; focus = next; notify(); },
    setShown(id, shown) {
      if (shown) hidden.delete(id); else hidden.add(id);
      prefs?.set('hiddenLayers', [...hidden]);
      notify();
    },
    /** Names drawn for this layer on the map. */
    labelsShown: (id) => !unlabelled.has(id),
    setLabels(id, shown) {
      if (shown) unlabelled.delete(id); else unlabelled.add(id);
      prefs?.set('unlabelledLayers', [...unlabelled]);
      notify();
    },
    /** Names drawn for the selected COA's own units and graphics. */
    coaLabels: () => coaLabels,
    setCoaLabels(shown) { coaLabels = shown; prefs?.set('mapLabels', shown); notify(); },
    /** The selected COA's units drawn, with their range rings (D95). Off: a picture of the ground and graphics alone. */
    coaUnits: () => coaUnits,
    setCoaUnits(shown) { coaUnits = shown; prefs?.set('coaUnits', shown); notify(); },
    /** Threat model canvas and slide (D98): unit labels drawn, and the white box behind each label. */
    templateLabels: () => templateLabels,
    setTemplateLabels(shown) { templateLabels = shown; prefs?.set('templateLabels', shown); notify(); },
    /** How large unit symbols are drawn, as a percentage of the usual size (D107): the map, the threat model canvas and their slides. */
    symbolScale: () => symbolScale,
    setSymbolScale(percent) { if (!SYMBOL_SCALES.includes(percent) || percent === symbolScale) return; symbolScale = percent; prefs?.set('symbolScale', percent); notify(); },
    templateMasks: () => templateMasks,
    setTemplateMasks(shown) { templateMasks = shown; prefs?.set('templateMasks', shown); notify(); },
    /** The area of operations' name drawn on its outline. */
    /** Tactical tasks carry their letter and name (D115). */
    taskLetters: () => taskLetters,
    setTaskLetters(shown) { taskLetters = shown; prefs?.set('taskLetters', shown); notify(); },
    taskNames: () => taskNames,
    setTaskNames(shown) { taskNames = shown; prefs?.set('taskNames', shown); notify(); },
    /** Is anything written on this graphic, where its layer's labels are on? */
    labelOn: (graphic) => taskLetters || taskNames || !hasTaskLabel(graphic.kind),
    /** A graphic as it is to be labelled: a task without its name, or without its letter, when those are off. */
    asLabelled(graphic) {
      if (!hasTaskLabel(graphic.kind) || (taskLetters && taskNames)) return graphic;
      return { ...graphic, ...(taskNames ? {} : { label: '', annotation: undefined }), ...(taskLetters ? {} : { noLetter: true }) };
    },
    aoLabel: () => aoLabel,
    setAoLabel(shown) { aoLabel = shown; prefs?.set('aoLabel', shown); notify(); },
    /** The selected COA's zone grid drawn: its zones and the lines between its lanes (D89). */
    zoneGrid: () => zoneGrid,
    setZoneGrid(shown) { zoneGrid = shown; prefs?.set('zoneGrid', shown); notify(); },
    /** Weapon ranges of this role drawn (D84), on the map and the threat-model canvas. */
    rangeShown: (role) => !hiddenRanges.has(rangeGroup(role)),
    setRangeShown(group, shown) {
      if (shown) hiddenRanges.delete(rangeGroup(group)); else hiddenRanges.add(rangeGroup(group));
      prefs?.set('hiddenRanges', [...hiddenRanges]);
      notify();
    },
    /** A part of a layer or COA drawn (D95): its graphics of one class or kind. */
    partShown: (docId, partId) => !hiddenParts.has(`${docId}|${partId}`),
    setPartShown(docId, partId, shown) {
      if (shown) hiddenParts.delete(`${docId}|${partId}`); else hiddenParts.add(`${docId}|${partId}`);
      prefs?.set('hiddenParts', [...hiddenParts]);
      notify();
    },
    /** The graphics of a layer or COA that are drawn: its parts that are on, its zone grid if that is on. */
    visibleGraphics(doc) { return visibleGraphics(doc, this); },
    /** Names drawn for what is being edited: a layer by its own choice, a COA by the COA's. */
    labelsFor: (coa) => (coa?.layer ? !unlabelled.has(coa.id) : coaLabels),
    refresh,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    destroy() { destroyed = true; offs.forEach((off) => off()); listeners.clear(); },
  };
}

/** The graphics of a layer or COA that are drawn: its parts that are on (D95), its zone grid if that is on (D89). */
export function visibleGraphics(doc, store) {
  return (doc?.graphics ?? []).filter((g) => (isGridGraphic(g) ? store.zoneGrid() : store.partShown(doc.id, partOf(g))));
}

/**
 * A COA with the graphics of the layers that go on slides and overlays underneath its own (their ids
 * prefixed, so they never clash). A layer itself gets the others, not itself.
 */
export function withLayers(coa, layers) {
  if (!coa) return coa;
  const under = layers.filter((l) => l.layer?.slides !== false && l.id !== coa.id)
    .flatMap((l) => l.graphics.map((g) => ({ ...g, id: `${l.id}:${g.id}` })));
  return under.length ? { ...coa, graphics: [...under, ...coa.graphics] } : coa;
}

/**
 * A COA as the map shows it now (D93), for a slide: under it the layers that go on slides and are
 * shown on the map, each with only its parts that are on (D95); its zone grid only if that is on; graphics whose names are off marked `noLabel`.
 * @param {object} coa
 * @param {object} store the layers store
 * @returns {{ coa: object, view: { unitLabels: boolean, rangeShown: (role: string) => boolean } }}
 *   view: whether units carry their text, and which weapon ranges are drawn
 */
export function asShownOnMap(coa, store) {
  if (!coa) return { coa, view: { unitLabels: true, rangeShown: () => true } };
  const quiet = (g) => ({ ...g, noLabel: true });
  const tasksQuiet = (g) => (store.labelOn?.(g) === false ? quiet(g) : store.asLabelled?.(g) ?? g); // D115
  const under = store.get().filter((l) => l.layer?.slides !== false && l.id !== coa.id && store.isShown(l.id))
    .flatMap((l) => visibleGraphics(l, store).map((g) => ({ ...g, id: `${l.id}:${g.id}` })).map(store.labelsShown(l.id) ? tasksQuiet : quiet));
  const labels = store.labelsFor(coa);
  const own = visibleGraphics(coa, store).map(labels ? tasksQuiet : quiet);
  const units = store.coaUnits?.() === false ? { symbols: [] } : {}; // D95: units off, and so their range rings
  return { coa: { ...coa, ...units, graphics: [...under, ...own] }, view: { unitLabels: labels, rangeShown: (role) => store.rangeShown(role) } };
}
