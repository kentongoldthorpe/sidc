// The event matrix panel (D69): indicators by NAI in time order, and what does not line up with the map.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, type } from './app-fixture.js';
import { mountEventMatrixView } from '../../src/adapters/ui/views/event-matrix-view.js';

let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });

describe('event matrix', () => {
  it('adds indicators, lists them in time order, and names an NAI that is not drawn and one with no indicator', async () => {
    const { client } = createTestApp();
    const layer = (await client.send('coa.create', { name: 'EVENT TEMP', layer: { slides: true } })).value;
    const tri = [{ mgrs: '18S UJ 2300 0600' }, { mgrs: '18S UJ 2400 0600' }, { mgrs: '18S UJ 2400 0700' }];
    await client.send('graphic.add', { coaId: layer.id, expectedRevision: 1, kind: 'nai', label: '1', points: tri });
    await client.send('graphic.add', { coaId: layer.id, expectedRevision: 2, kind: 'nai', label: '2', points: tri });
    const host = sandbox();
    const view = mountEventMatrixView({ client, root: host });
    cleanups.push(() => { view.destroy(); host.remove(); });
    await view.ready;
    assert.match(host.querySelector('[data-event-check="emptyNais"]').textContent, /1, 2/);
    const add = async (nai, indicator, earliest) => {
      host.querySelector('[data-add-event]').click();
      await waitFor(() => host.querySelector('[name="event-nai"]'));
      type(host.querySelector('[name="event-nai"]'), nai); type(host.querySelector('[name="event-indicator"]'), indicator); type(host.querySelector('[name="event-earliest"]'), earliest);
      const before = host.querySelectorAll('[data-event-row]').length;
      [...host.querySelectorAll('[data-event-editor] button')].find((b) => b.textContent === 'Save').click();
      await waitFor(() => host.querySelectorAll('[data-event-row]').length === before + 1);
    };
    await add('NAI 1', 'Reserve moves forward', 'H+6');
    await add('NAI 9', 'Obstacle belts', 'h-48');
    assert.deepEqual([...host.querySelectorAll('[data-event-row] .unit-label')].map((x) => x.textContent), ['NAI 9', 'NAI 1'], 'in time order');
    await waitFor(() => /NAI 9/.test(host.querySelector('[data-event-check="unknownNais"]')?.textContent ?? ''));
    assert.match(host.querySelector('[data-event-check="emptyNais"]').textContent, /: 2\./);
    assert.equal((await client.ask('event-matrix.get')).value.rows[1].earliest, 'H-48');
  });
});
