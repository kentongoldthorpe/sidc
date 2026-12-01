// The tools panel's width (D61): a handle on its right edge to drag (or arrow keys on it), remembered
// per workspace, so the threat workspace (denser forms) can be wider than the map's.
//
//   const resizer = mountPanelResizer({ main, panel, prefs, workspace: () => name, onResize })
const DEFAULTS = Object.freeze({ map: 340, threat: 440, weather: 380 });
const MIN = 280;
const STEP = 16;

export function mountPanelResizer({ main, panel, prefs, workspace, onResize = () => {} }) {
  const doc = main.ownerDocument;
  const win = doc.defaultView;
  const max = () => Math.max(MIN, Math.round(win.innerWidth * 0.6));
  const clamp = (w) => Math.max(MIN, Math.min(max(), Math.round(w)));
  const handle = doc.createElement('div');
  handle.className = 'panel-resizer';
  handle.dataset.panelResizer = '';
  handle.tabIndex = 0;
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-label', 'Panel width (drag, or the left and right arrow keys)');
  handle.setAttribute('aria-controls', panel.id);
  main.append(handle);

  const key = () => `panelWidth.${workspace()}`;
  let width = 0;
  function apply(w, { save = true } = {}) {
    width = clamp(w);
    main.style.setProperty('--panel-width', `${width}px`);
    handle.setAttribute('aria-valuenow', String(width));
    handle.setAttribute('aria-valuemin', String(MIN));
    handle.setAttribute('aria-valuemax', String(max()));
    if (save) prefs.set(key(), width);
    onResize(width);
  }
  /** After a workspace switch: that workspace's width. */
  const restore = () => apply(prefs.get(key(), DEFAULTS[workspace()] ?? DEFAULTS.map), { save: false });

  let drag = null;
  const onMove = (e) => { if (drag) apply(drag.width + (e.clientX - drag.x), { save: false }); };
  const onUp = () => { if (!drag) return; drag = null; handle.classList.remove('is-dragging'); doc.removeEventListener('pointermove', onMove); doc.removeEventListener('pointerup', onUp); apply(width); };
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    drag = { x: e.clientX, width };
    handle.classList.add('is-dragging');
    doc.addEventListener('pointermove', onMove);
    doc.addEventListener('pointerup', onUp);
  });
  handle.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -STEP, ArrowRight: STEP }[e.key];
    if (by) { e.preventDefault(); apply(width + (e.shiftKey ? by * 4 : by)); } else if (e.key === 'Home') { e.preventDefault(); apply(DEFAULTS[workspace()] ?? DEFAULTS.map); }
  });
  handle.addEventListener('dblclick', () => apply(DEFAULTS[workspace()] ?? DEFAULTS.map));
  restore();
  return { restore, width: () => width, destroy() { onUp(); handle.remove(); main.style.removeProperty('--panel-width'); } };
}
