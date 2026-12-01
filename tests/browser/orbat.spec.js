// Epic 8: the Orders of battle section: units added one after another are all kept, and a unit
// placed on the selected COA is counted as placed (matched by name).
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, type } from './app-fixture.js';
import { mountOrbatView } from '../../src/adapters/ui/views/orbat-view.js';
import { createActiveCoa } from '../../src/adapters/ui/active-coa.js';
import { createSelection } from '../../src/adapters/ui/selection.js';
import { createPicker } from '../../src/adapters/ui/map-picker.js';

let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });
const button = (scope, label) => [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === label);

describe('orders of battle', () => {
  it('adds units one after another, places one with a map click, and counts it placed', async () => {
    const { client } = createTestApp();
    const coa = (await client.send('coa.create', { name: 'COA 1' })).value;
    const selection = createSelection(coa.id);
    const activeCoa = createActiveCoa({ client, selection });
    const picker = createPicker();
    const host = sandbox();
    const view = mountOrbatView({ client, root: host, activeCoa, picker });
    cleanups.push(() => { view.destroy(); activeCoa.destroy(); host.remove(); });
    await activeCoa.ready; await view.ready;
    type(host.querySelector('[name="orbat-name"]'), '21 APC');
    button(host, 'New ORBAT').click();
    await waitFor(() => host.querySelector('[name="orbat"]').selectedOptions[0]?.textContent === '21 APC (0)');
    for (const name of ['1/21', '2/21', '3/21']) {
      if (!host.querySelector('[data-orbat-editor]')) button(host, 'Add unit').click();
      await waitFor(() => host.querySelector('[data-orbat-editor]'));
      type(host.querySelector('[name="orbat-label"]'), name);
      button(host.querySelector('[data-orbat-editor]'), 'Save').click();
      await waitFor(() => host.querySelector(`[data-orbat-unit="${name}"]`));
    }
    assert.equal(host.querySelectorAll('[data-orbat-unit]').length, 3, 'every unit kept');
    host.querySelector('[data-orbat-unit="2/21"] [data-place-unit]').click();
    assert.ok(picker.isActive());
    picker.resolve({ lat: 38.9, lng: -77 });
    await waitFor(() => /^1 of 3 placed in COA 1; not yet: 1\/21, 3\/21/.test(host.querySelector('[data-orbat-placed]').textContent));
    const placed = (await client.ask('coa.get', { coaId: coa.id })).value.symbols;
    assert.deepEqual(placed.map((s) => [s.label, s.position]), [['2/21', { lat: 38.9, lng: -77 }]]);
  });

  it('lists each unit’s own equipment and its total with the units under it, edited as text (D55)', async () => {
    const { client } = createTestApp();
    const coa = (await client.send('coa.create', { name: 'COA 1' })).value;
    const APC = '10061000001211020000';
    await client.send('orbat.create', { name: '21 BDE', units: [
      { sidc: APC, label: '2-21', details: { equipment: [{ name: 'ZBL-08C ACV', count: 2 }] } },
      { sidc: APC, label: '1/2-21', modifiers: { higherFormation: '2-21' }, details: { equipment: [{ name: 'ZBL-08 IFV', count: 14 }] } },
      { sidc: APC, label: '2/2-21', modifiers: { higherFormation: '2-21' }, details: { equipment: [{ name: 'ZBL-08 IFV', count: 14 }] } },
    ] });
    const selection = createSelection(coa.id);
    const activeCoa = createActiveCoa({ client, selection });
    const host = sandbox();
    const view = mountOrbatView({ client, root: host, activeCoa, picker: createPicker() });
    cleanups.push(() => { view.destroy(); activeCoa.destroy(); host.remove(); });
    await activeCoa.ready; await view.ready;
    const line = (label) => host.querySelector(`[data-orbat-unit="${label}"] [data-orbat-equipment]`)?.textContent;
    await waitFor(() => line('2-21'));
    assert.equal(line('2-21'), 'ZBL-08C ACV x2; ZBL-08 IFV x28 with its 2 units (its own: ZBL-08C ACV x2)');
    assert.equal(line('1/2-21'), 'ZBL-08 IFV x14');
    host.querySelectorAll('[data-orbat-unit="1/2-21"] button')[1].click(); // Edit
    await waitFor(() => host.querySelector('[name="orbat-equipment"]'));
    assert.equal(host.querySelector('[name="orbat-equipment"]').value, 'ZBL-08 IFV x14');
    type(host.querySelector('[name="orbat-equipment"]'), 'ZBL-08 IFV x10; QW-18 x2');
    button(host.querySelector('[data-orbat-editor]'), 'Save').click();
    await waitFor(() => /x24/.test(line('2-21') ?? ''));
    assert.equal(line('2-21'), 'ZBL-08C ACV x2; ZBL-08 IFV x24; QW-18 x2 with its 2 units (its own: ZBL-08C ACV x2)');
  });
});

describe('importing orders of battle (D56)', () => {
  it('reads a CSV, says what it adds or replaces, and imports it on confirm', async () => {
    const { client } = createTestApp();
    const APC = '10061000001211020000';
    await client.send('orbat.create', { name: '9 TK BN', units: [{ sidc: APC, label: 'old' }] });
    const coa = (await client.send('coa.create', { name: 'COA 1' })).value;
    const selection = createSelection(coa.id);
    const activeCoa = createActiveCoa({ client, selection });
    const host = sandbox();
    const view = mountOrbatView({ client, root: host, activeCoa, picker: createPicker() });
    cleanups.push(() => { view.destroy(); activeCoa.destroy(); host.remove(); });
    await activeCoa.ready; await view.ready;
    const input = host.querySelector('input[type="file"]');
    const csv = 'label,sidc,higherFormation,equipment\r\n9 TK BN,' + APC + ',,\r\n1/9,' + APC + ',9 TK BN,T-72 x10\r\n';
    const data = new DataTransfer();
    data.items.add(new File([csv], 'ORBAT_9_TK_BN.csv', { type: 'text/csv' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change'));
    await waitFor(() => host.querySelector('[data-import-row]'));
    assert.equal(host.querySelector('[data-import-row]').textContent, '9 TK BN: 2 units (replaces the 9 TK BN here, 1 unit)');
    button(host.querySelector('[data-orbat-import]'), 'Import it').click();
    await waitFor(() => host.querySelector('[data-orbat-unit="1/9"]'));
    const [o] = (await client.ask('orbat.list')).value;
    assert.deepEqual(o.units.map((u) => [u.label, u.modifiers.higherFormation ?? '', u.details?.equipment?.[0]?.count ?? 0]), [['9 TK BN', '', 0], ['1/9', '9 TK BN', 10]]);
    assert.match(host.querySelector('[data-orbat-status]').textContent, /Imported 9 TK BN from ORBAT_9_TK_BN\.csv/);
  });
});
