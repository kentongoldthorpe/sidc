// D92: the Deselect button on the map.
import { describe, it, afterEach, assert } from './runner.js';
import { sandbox } from './app-fixture.js';
import { mountDeselectControl } from '../../src/adapters/ui/views/deselect-control.js';
import { createSelection } from '../../src/adapters/ui/selection.js';

let cleanups = [];
afterEach(() => { cleanups.reverse().forEach((f) => f()); cleanups = []; });

describe('deselect on the map (D92)', () => {
  it('lets go of the selected unit and graphic, and is greyed out when nothing is selected', () => {
    const host = sandbox();
    const container = document.createElement('div');
    container.style.cssText = 'width: 400px; height: 300px;';
    host.append(container);
    const map = window.L.map(container, { center: [0, 0], zoom: 5 });
    const symbolSelection = createSelection();
    const graphicSelection = createSelection();
    const control = mountDeselectControl({ L: window.L, map, selections: [symbolSelection, graphicSelection] });
    cleanups.push(() => host.remove(), () => map.remove(), () => control.destroy());
    const button = container.querySelector('[data-deselect-control] button');
    assert.equal(button.textContent, 'Deselect');
    // D99: an icon button, 30 by 30, its name beside it on hover.
    assert.ok(button.querySelector('.tool-icon svg') && button.getAttribute('aria-label') === 'Deselect' && !button.hasAttribute('title'));
    assert.deepEqual([button.offsetWidth, button.offsetHeight], [30, 30]);
    assert.equal(getComputedStyle(button.querySelector('.tool-name')).visibility, 'hidden');
    assert.equal(button.disabled, true);
    graphicSelection.set('gfx-1');
    assert.equal(button.disabled, false);
    symbolSelection.set('sym-1');
    button.click();
    assert.equal(graphicSelection.get(), null);
    assert.equal(symbolSelection.get(), null);
    assert.equal(button.disabled, true);
    control.destroy();
    assert.equal(container.querySelector('[data-deselect-control]'), null);
  });

  it('has a Delete button beside it when given one: greyed out with nothing selected, it deletes what is selected (D96)', () => {
    const host = sandbox();
    const container = document.createElement('div');
    container.style.cssText = 'width: 400px; height: 300px;';
    host.append(container);
    const map = window.L.map(container, { center: [0, 0], zoom: 5 });
    const graphicSelection = createSelection();
    let deleted = 0;
    const control = mountDeselectControl({ L: window.L, map, selections: [graphicSelection], onDelete: () => { deleted += 1; graphicSelection.set(null); } });
    cleanups.push(() => host.remove(), () => map.remove(), () => control.destroy());
    const del = container.querySelector('[data-deselect-control] [data-delete-selected]');
    assert.equal(del.textContent, 'Delete');
    assert.equal(del.disabled, true);
    graphicSelection.set('gfx-1');
    assert.equal(del.disabled, false);
    del.click();
    assert.equal(deleted, 1);
    assert.equal(del.disabled, true);
  });
});
