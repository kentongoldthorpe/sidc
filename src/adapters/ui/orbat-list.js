// The project's orders of battle, kept for the views that draw COAs as task-organised (D60): loaded
// once and again whenever one changes (orbat.*).
//
//   const orbats = createOrbatList(client)   orbats.get() → Orbat[]   orbats.subscribe(fn) → off
export function createOrbatList(client) {
  let list = [];
  let destroyed = false;
  const listeners = new Set();
  async function load() {
    const r = await client.ask('orbat.list');
    if (destroyed || !r.ok) return;
    list = r.value;
    [...listeners].forEach((fn) => fn(list));
  }
  const off = client.subscribe('orbat.*', () => load());
  return {
    get: () => list,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    ready: load(),
    destroy() { destroyed = true; listeners.clear(); off(); },
  };
}
