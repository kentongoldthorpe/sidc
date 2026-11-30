// The project's layers (Epic 8, D52): its own graphics (an event template, obstacles, boundaries),
// kept as COA documents marked `layer` and drawn under every COA. This store holds them whole, for
// the map, slides and printed overlays, and follows every change made to them.
import { coalesce } from './views/coalesce.js';

/**
 * @param {{ client: object, prefs?: { get(key, fallback): any, set(key, value): void } }} options
 *   prefs: which layers this browser hides on the map (a view preference, not part of the work)
 */
export function createLayersStore({ client, prefs = null }) {
  let layers = [];
  let destroyed = false;
  const listeners = new Set();
  const hidden = new Set(prefs?.get('hiddenLayers', []) ?? []);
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
