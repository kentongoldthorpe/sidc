// The project's layers (Epic 8, D52): its own graphics (an event template, obstacles, boundaries),
// kept as COA documents marked `layer` and drawn under every COA. This store holds them whole, for
// the map, slides and printed overlays, and follows every change made to them.
import { coalesce } from './views/coalesce.js';
import { isGridGraphic } from '../../domain/zone-grid.js';

/** The types of fires a range ring can be switched by (D84); a sensor's range goes with `other`. */
export const RANGE_GROUPS = Object.freeze(['airDefence', 'indirect', 'direct', 'other']);
const rangeGroup = (role) => (RANGE_GROUPS.includes(role) ? role : 'other');

/**
 * @param {{ client: object, prefs?: { get(key, fallback): any, set(key, value): void } }} options
 *   prefs: which layers this browser hides on the map (a view preference, not part of the work)
 */
export function createLayersStore({ client, prefs = null }) {
  let layers = [];
  let destroyed = false;
  const listeners = new Set();
  const hidden = new Set(prefs?.get('hiddenLayers', []) ?? []);
  // Labels (D82): per layer, and for the selected COA's own units and graphics. A way of looking, kept per browser.
  const unlabelled = new Set(prefs?.get('unlabelledLayers', []) ?? []);
  let coaLabels = prefs?.get('mapLabels', true) !== false;
  let aoLabel = prefs?.get('aoLabel', true) !== false;
  let zoneGrid = prefs?.get('zoneGrid', true) !== false; // D89: the selected COA's zones and lane lines drawn
  const hiddenRanges = new Set(prefs?.get('hiddenRanges', []) ?? []); // D84: types of fires whose ranges are not drawn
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
    isShown: (id) => !hidden.has(id),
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
    /** The area of operations' name drawn on its outline. */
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
    /** Names drawn for what is being edited: a layer by its own choice, a COA by the COA's. */
    labelsFor: (coa) => (coa?.layer ? !unlabelled.has(coa.id) : coaLabels),
    refresh,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    destroy() { destroyed = true; offs.forEach((off) => off()); listeners.clear(); },
  };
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
 * shown on the map; its zone grid only if that is on; graphics whose names are off marked `noLabel`.
 * @param {object} coa
 * @param {object} store the layers store
 * @returns {{ coa: object, view: { unitLabels: boolean, rangeShown: (role: string) => boolean } }}
 *   view: whether units carry their text, and which weapon ranges are drawn
 */
export function asShownOnMap(coa, store) {
  if (!coa) return { coa, view: { unitLabels: true, rangeShown: () => true } };
  const quiet = (g) => ({ ...g, noLabel: true });
  const under = store.get().filter((l) => l.layer?.slides !== false && l.id !== coa.id && store.isShown(l.id))
    .flatMap((l) => l.graphics.map((g) => ({ ...g, id: `${l.id}:${g.id}` })).map(store.labelsShown(l.id) ? (g) => g : quiet));
  const labels = store.labelsFor(coa);
  const own = coa.graphics.filter((g) => store.zoneGrid() || !isGridGraphic(g)).map(labels ? (g) => g : quiet);
  return { coa: { ...coa, graphics: [...under, ...own] }, view: { unitLabels: labels, rangeShown: (role) => store.rangeShown(role) } };
}
