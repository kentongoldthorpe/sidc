// A Deselect button on the map (D92): lets go of whatever is selected there, a unit or a line,
// area or point, so its handles and editor go away. The COA or layer being worked on stays chosen.
import { el } from './dom.js';

/**
 * @param {{ L: object, map: object, selections: { get(): any, set(v: null): void, subscribe(fn): () => void }[], position?: string }} options
 * @returns {{ destroy(): void }}
 */
export function mountDeselectControl({ L, map, selections, position = 'topleft' }) {
  let button = null;
  const any = () => selections.some((s) => s.get() !== null);
  const sync = () => { if (button) button.disabled = !any(); };
  const control = L.control({ position });
  control.onAdd = () => {
    button = el('button', { class: 'snap-toggle deselect-toggle', attrs: { type: 'button', title: 'Let go of the selected unit or graphic (Esc)' }, text: 'Deselect' });
    button.addEventListener('click', () => { selections.forEach((s) => s.set(null)); });
    const box = el('div', { class: 'leaflet-bar snap-control deselect-control', dataset: { deselectControl: '' } }, button);
    L.DomEvent.disableClickPropagation(box);
    sync();
    return box;
  };
  control.addTo(map);
  const offs = selections.map((s) => s.subscribe(sync));
  return { destroy() { offs.forEach((off) => off()); control.remove(); } };
}
