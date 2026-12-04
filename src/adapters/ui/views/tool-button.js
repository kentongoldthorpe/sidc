// The map's tool buttons (D99): one size, an icon each, and the tool's full name shown beside the
// button on hover or keyboard focus. The name stays the button's text, so it reads the same to a
// screen reader and to anything that looks the button up by its name.
import { el } from './dom.js';

const PATHS = Object.freeze({
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  snap: '<path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4z"/><path d="M6 8h4M14 8h4"/>',
  measure: '<path d="M3 17 17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
  deselect: '<path d="M5 5h14v14H5z" stroke-dasharray="3 2.5"/><path d="M9.5 9.5l5 5M14.5 9.5l-5 5"/>',
  delete: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
});
export const TOOL_ICONS = Object.freeze(Object.keys(PATHS));

/** Give a button its icon and name. Call again when the name changes ("Snap" → "Snap on"). */
export function toolFace(button, icon, name) {
  if (!(icon in PATHS)) throw new TypeError(`toolFace: no icon "${icon}"`);
  button.classList.add('tool-button');
  button.setAttribute('aria-label', name);
  button.removeAttribute('title'); // the name pops up beside the button; a second, native tip would cover it
  const art = el('span', { class: 'tool-icon', attrs: { 'aria-hidden': 'true' } });
  art.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PATHS[icon]}</svg>`;
  button.replaceChildren(art, el('span', { class: 'tool-name', text: name }));
  return button;
}
