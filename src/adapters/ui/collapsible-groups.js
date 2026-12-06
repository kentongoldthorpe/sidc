// Groups inside a panel section that fold away (D114): every fieldset with a legend. Click the
// legend (or Enter / Space on it) to fold or unfold; the choice is remembered in this browser by
// section and legend text. A few rarely used groups start folded. The views know nothing of this:
// it watches the panel, so a group a view draws later is folded as it was left.

/** Groups that start folded until opened: used once in a while, not every session. */
export const GROUPS_FOLDED_AT_START = Object.freeze([
  'Classification marking', 'Legend', 'Data file', 'Overlay at map scale (print)', 'Worksheets (print)', 'Photo underlay (trace)',
  'As a folder of files (CSV)', 'Project file (JSON)', 'Area of interest',
]);

/**
 * @param {{ root: HTMLElement, prefs: { get(key, fallback), set(key, value) } }} options
 * @returns {{ destroy(): void }}
 */
export function mountCollapsibleGroups({ root, prefs }) {
  const saved = { ...(prefs.get('foldedGroups', null) ?? {}) }; // key → folded?
  const legendOf = (fieldset) => [...fieldset.children].find((c) => c.tagName === 'LEGEND') ?? null;
  const keyOf = (fieldset, legend) => `${fieldset.closest('[data-section]')?.dataset.section ?? ''}:${legend.textContent.trim()}`;
  const folded = (fieldset, legend) => saved[keyOf(fieldset, legend)] ?? GROUPS_FOLDED_AT_START.includes(legend.textContent.trim());

  const apply = (fieldset) => {
    const legend = legendOf(fieldset);
    if (!legend) return;
    const isFolded = folded(fieldset, legend);
    if (fieldset.dataset.folded !== String(isFolded)) fieldset.dataset.folded = String(isFolded);
    if (legend.getAttribute('role') !== 'button') { legend.setAttribute('role', 'button'); legend.tabIndex = 0; legend.classList.add('group-toggle'); }
    if (legend.getAttribute('aria-expanded') !== String(!isFolded)) legend.setAttribute('aria-expanded', String(!isFolded));
  };
  const applyAll = () => root.querySelectorAll('fieldset').forEach(apply);

  const toggle = (legend) => {
    const fieldset = legend.parentElement;
    if (fieldset?.tagName !== 'FIELDSET' || legendOf(fieldset) !== legend) return false;
    saved[keyOf(fieldset, legend)] = !folded(fieldset, legend);
    prefs.set('foldedGroups', { ...saved });
    apply(fieldset);
    return true;
  };
  const onClick = (event) => { const legend = event.target.closest?.('legend'); if (legend && root.contains(legend)) toggle(legend); };
  const onKey = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (event.target.tagName === 'LEGEND' && root.contains(event.target) && toggle(event.target)) event.preventDefault();
  };
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  // Views redraw their groups: fold the new ones as the old were. Only attributes are written here, and
  // attributes are not watched, so this cannot loop.
  const observer = new MutationObserver(applyAll);
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  applyAll();

  return {
    destroy() {
      observer.disconnect();
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKey);
    },
  };
}
