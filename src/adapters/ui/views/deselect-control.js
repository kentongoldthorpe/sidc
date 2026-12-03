// A Deselect button on the map (D92): lets go of whatever is selected there, a unit or a line,
// area or point, so its handles and editor go away. The COA or layer being worked on stays chosen.
// With `onDelete`, a Delete button beside it (D96) removes what is selected: the same as the Delete key.
import { el } from './dom.js';

/**
 * @param {{ L: object, map: object, selections: { get(): any, set(v: null): void, subscribe(fn): () => void }[], position?: string, onDelete?: () => void }} options
 * @returns {{ destroy(): void }}
 */
export function mountDeselectControl({ L, map, selections, position = 'topleft', onDelete = null }) {
  let button = null;
  let del = null;
  const any = () => selections.some((s) => s.get() !== null);
  const sync = () => { if (button) button.disabled = !any(); if (del) del.disabled = !any(); };
  const control = L.control({ position });
  control.onAdd = () => {
    button = el('button', { class: 'snap-toggle deselect-toggle', attrs: { type: 'button', title: 'Let go of the selected unit or graphic (Esc)' }, text: 'Deselect' });
    button.addEventListener('click', () => { selections.forEach((s) => s.set(null)); });
    if (onDelete) {
      del = el('button', { class: 'snap-toggle deselect-toggle delete-toggle', attrs: { type: 'button', title: 'Delete the selected unit or graphic (Delete key). Ctrl+Z brings it back.' }, dataset: { deleteSelected: '' }, text: 'Delete' });
      del.addEventListener('click', () => onDelete());
    }
    const box = el('div', { class: 'leaflet-bar snap-control deselect-control', dataset: { deselectControl: '' } }, button, del);
    L.DomEvent.disableClickPropagation(box);
    sync();
    return box;
  };
  control.addTo(map);
  const offs = selections.map((s) => s.subscribe(sync));
  return { destroy() { offs.forEach((off) => off()); control.remove(); } };
}
