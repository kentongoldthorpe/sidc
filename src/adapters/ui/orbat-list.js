// The project's orders of battle and its systems catalogue, kept for the views that draw COAs as
// shown (task organisation D60, rings from equipment D63): loaded once and again when one changes.
//
//   const lists = createOrbatList(client)   lists.get() → Orbat[]   lists.systems() → System[]   lists.subscribe(fn) → off
export function createOrbatList(client) {
  let list = [];
  let systems = [];
  let destroyed = false;
  const listeners = new Set();
  async function load() {
    const [r, s] = await Promise.all([client.ask('orbat.list', { resolved: true }), client.ask('system.list')]);
    if (destroyed) return;
    if (r.ok) list = r.value;
    if (s.ok) systems = s.value;
    [...listeners].forEach((fn) => fn(list));
  }
  const offs = [client.subscribe('orbat.*', () => load()), client.subscribe('system.*', () => load()), client.subscribe('unit-template.*', () => load())];
  const off = () => offs.forEach((f) => f());
  return {
    get: () => list,
    systems: () => systems,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    ready: load(),
    destroy() { destroyed = true; listeners.clear(); off(); },
  };
}
