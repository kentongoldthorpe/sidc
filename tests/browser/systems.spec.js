// Systems, the equipment catalogue (D63): imported from CSV, listed, and the equipment of the
// orders of battle it does not cover named.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox } from './app-fixture.js';
import { mountSystemsView } from '../../src/adapters/ui/views/systems-view.js';

let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });

describe('systems (equipment catalogue)', () => {
  it('imports a CSV (km or metres), updates known names, and names the equipment it does not cover', async () => {
    const { client } = createTestApp();
    await client.send('orbat.create', { name: '21', units: [{ sidc: '10061000151301000000', label: '4/8-21', details: { equipment: [{ name: 'SHORAD, HQ-17A', count: 6 }, { name: 'EW, DZ-9300', count: 2 }] } }] });
    await client.send('system.create', { name: 'SHORAD, HQ-17A', role: 'airDefence', maxRange: 10000, arc: 360 });
    const host = sandbox();
    const view = mountSystemsView({ client, root: host });
    cleanups.push(() => { view.destroy(); host.remove(); });
    await view.ready;
    await waitFor(() => /Equipment with no system \(no rings\): EW, DZ-9300\./.test(host.querySelector('[data-system-gaps]').textContent));
    const csv = 'name,role,maxRange,minRange,arc\r\n"SHORAD, HQ-17A",airDefence,12 km,,360\r\n"SPG, PLL-09 (122mm)",indirect,18000,,\r\n';
    const input = host.querySelector('input[type="file"]');
    const data = new DataTransfer();
    data.items.add(new File([csv], 'systems.csv', { type: 'text/csv' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change'));
    await waitFor(() => /1 added, 1 updated/.test(host.querySelector('[data-systems-status]').textContent));
    const listed = (await client.ask('system.list')).value.map((s) => [s.name, s.maxRange]);
    assert.deepEqual(listed.sort(), [['SHORAD, HQ-17A', 12000], ['SPG, PLL-09 (122mm)', 18000]].sort());
    await waitFor(() => host.querySelectorAll('[data-system-id]').length === 2);
  });
});
