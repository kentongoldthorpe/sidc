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
});
