// Which weapon ranges are drawn (D84): a checkbox for each type of fires, the same choice on the
// map and the threat-model canvas, kept per browser in the layers store. Nothing is removed.
import { el } from './dom.js';
import { WEAPON_ROLE_COLORS } from '../../../domain/weapon.js';
import { RANGE_GROUPS } from '../layers-store.js';

const NAMES = { airDefence: 'Air defence', indirect: 'Indirect fires', direct: 'Direct fires', other: 'Sensors, other' };

/** @returns {{ element: HTMLElement, destroy(): void }} checkboxes `range-<group>`, following the store */
export function rangeToggles({ layers }) {
  const boxes = RANGE_GROUPS.map((group) => {
    const box = el('input', { attrs: { type: 'checkbox', name: `range-${group}`, 'aria-label': `Show ${NAMES[group].toLowerCase()} ranges` }, on: { change: () => layers.setRangeShown(group, box.checked) } });
    return [group, box];
  });
  const element = el('div', { class: 'range-toggles', dataset: { rangeToggles: '' }, attrs: { role: 'group', 'aria-label': 'Range rings shown' } },
    ...boxes.map(([group, box]) => {
      const swatch = el('span', { class: 'range-swatch' });
      swatch.style.background = WEAPON_ROLE_COLORS[group];
      return el('label', { class: 'check' }, box, swatch, el('span', { text: NAMES[group] }));
    }));
  const sync = () => boxes.forEach(([group, box]) => { box.checked = layers.rangeShown(group); });
  sync();
  const off = layers.subscribe(sync);
  return { element, destroy: off };
}
