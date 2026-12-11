// The Process panel (D75): what is next, the steps read from the project, and the gaps.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, type } from './app-fixture.js';
import { mountProcessView } from '../../src/adapters/ui/views/process-view.js';

let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });

describe('process', () => {
  it('names what is next with a way to go there, and ticks an item when its data exists', async () => {
    const { client } = createTestApp();
    const host = sandbox();
    const went = [];
    const view = mountProcessView({ client, root: host, onGo: (i) => went.push(i.sheet ?? `${i.mode}/${i.section}`) });
    cleanups.push(() => { view.destroy(); host.remove(); });
    await view.ready;
    assert.match(host.querySelector('[data-process-next]').textContent, /step 1.*Area of operations drawn/);
    host.querySelector('[data-go-next]').click();
    assert.deepEqual(went, ['AO']);
    assert.equal(host.querySelector('[data-go-next]').textContent, 'Open: AO sheet', 'the button says where: a sheet');
    assert.equal(host.querySelector('[data-process-step="1"]').open, true, 'the step with the next item is open');
    assert.equal(host.querySelector('[data-process-step="3"]').open, false);
    assert.equal(host.querySelector('[data-process-item="nais"]').dataset.done, 'false');
    const layer = (await client.send('coa.create', { name: 'EVENT TEMP', layer: { slides: true } })).value;
    await client.send('graphic.add', { coaId: layer.id, expectedRevision: 1, kind: 'nai', label: '1', points: [{ mgrs: '18S UJ 2300 0600' }, { mgrs: '18S UJ 2400 0600' }, { mgrs: '18S UJ 2400 0700' }] });
    await waitFor(() => host.querySelector('[data-process-item="nais"]').dataset.done === 'true');
    host.querySelector('[data-process-item="nais"] [data-go]').click();
    assert.deepEqual(went, ['AO', 'map/layers']);
  });

  it('keeps the gaps: open ones first, closed ones struck through, counted in step 1', async () => {
    const { client } = createTestApp();
    const host = sandbox();
    const view = mountProcessView({ client, root: host });
    cleanups.push(() => { view.destroy(); host.remove(); });
    await view.ready;
    const add = async (gap, status) => {
      host.querySelector('[data-add-gap]').click();
      await waitFor(() => host.querySelector('[name="gap-gap"]'));
      type(host.querySelector('[name="gap-gap"]'), gap); type(host.querySelector('[name="gap-status"]'), status);
      const before = host.querySelectorAll('[data-gap-row]').length;
      [...host.querySelectorAll('[data-gap-editor] button')].find((b) => b.textContent === 'Save').click();
      await waitFor(() => host.querySelectorAll('[data-gap-row]').length === before + 1);
    };
    await add('NAI grids are in the wrong square', 'decided: NU/NV');
    await add('No times in the order', 'RFI');
    assert.deepEqual([...host.querySelectorAll('[data-gap-row]')].map((r) => r.dataset.open), ['true', 'false']);
    await waitFor(() => /1 open of 2/.test(host.querySelector('[data-process-item="gaps"]').textContent));
    assert.equal((await client.ask('gaps.get')).value.counts.open, 1);
  });
});
