// Epic 8: the Orders of battle section: units added one after another are all kept, and a unit
// placed on the selected COA is counted as placed (matched by name).
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, type } from './app-fixture.js';
import { mountOrbatView } from '../../src/adapters/ui/views/orbat-view.js';
import { createActiveCoa } from '../../src/adapters/ui/active-coa.js';
import { createSelection } from '../../src/adapters/ui/selection.js';
import { createPicker } from '../../src/adapters/ui/map-picker.js';
import { unzip } from '../../src/adapters/files/shapefile.js';

let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });
const button = (scope, label) => [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === label);

describe('orders of battle', () => {
  it('offers the last unit\u2019s symbol, higher formation, quantity and equipment when the next is added (D102)', async () => {
    const { client } = createTestApp();
    await client.send('orbat.create', { name: '21 BDE' });
    const selection = createSelection(null);
    const activeCoa = createActiveCoa({ client, selection });
    const host = sandbox();
    const view = mountOrbatView({ client, root: host, activeCoa, picker: createPicker() });
    cleanups.push(() => { view.destroy(); activeCoa.destroy(); host.remove(); });
    await activeCoa.ready; await view.ready;
    await waitFor(() => button(host, 'Add unit'));
    button(host, 'Add unit').click();
    await waitFor(() => host.querySelector('[data-orbat-editor]'));
    const f = (name) => host.querySelector(`[data-orbat-editor] [name="${name}"]`);
    const TANK = '10061000141205000000';
    type(f('orbat-sidc'), TANK); type(f('orbat-label'), '1/1/4-21'); type(f('orbat-higher'), '1/4-21');
    type(f('orbat-quantity'), '4'); type(f('orbat-comments'), 'lead platoon'); type(f('orbat-equipment'), 'MBT, Type-96B x4');
    host.querySelector('[data-orbat-editor] [type="checkbox"]').checked = true;
    button(host.querySelector('[data-orbat-editor]'), 'Save').click();
    await waitFor(() => host.querySelector('[data-orbat-unit="1/1/4-21"]') && f('orbat-label')?.value === '');
    assert.deepEqual(['orbat-sidc', 'orbat-higher', 'orbat-quantity', 'orbat-equipment', 'orbat-comments'].map((n) => f(n).value), [TANK, '1/4-21', '4', 'MBT, Type-96B x4', '']);
    assert.equal(host.querySelector('[data-orbat-editor] [type="checkbox"]').checked, false, 'the HVT mark is not carried');
    type(f('orbat-label'), '2/1/4-21');
    button(host.querySelector('[data-orbat-editor]'), 'Save').click();
    await waitFor(() => host.querySelector('[data-orbat-unit="2/1/4-21"]'));
    const saved = (await client.ask('orbat.list')).value[0].units[1];
    assert.deepEqual([saved.sidc, saved.modifiers.higherFormation, saved.modifiers.quantity, saved.details.equipment, saved.hvt === true], [TANK, '1/4-21', '4', [{ name: 'MBT, Type-96B', count: 4 }], false]);
  });

  it('copies a unit with the units under it under new names, and refuses a name already there (D101)', async () => {
    const { client } = createTestApp();
    const INF = '10061000001211000000';
    await client.send('orbat.create', { name: '21 BDE', units: [
      { sidc: INF, label: '2-21 CA BN' }, { sidc: INF, label: '1/2-21', modifiers: { higherFormation: '2-21 CA BN' }, hvt: true },
      { sidc: INF, label: '1/1/2-21', modifiers: { higherFormation: '1/2-21' } }, { sidc: INF, label: '3-21 CA BN' }] });
    const selection = createSelection(null);
    const activeCoa = createActiveCoa({ client, selection });
    const host = sandbox();
    const view = mountOrbatView({ client, root: host, activeCoa, picker: createPicker() });
    cleanups.push(() => { view.destroy(); activeCoa.destroy(); host.remove(); });
    await activeCoa.ready; await view.ready;
    await waitFor(() => host.querySelectorAll('[data-orbat-unit]').length === 4);
    host.querySelector('[data-orbat-unit="2-21 CA BN"] [data-copy-unit]').click();
    const form = host.querySelector('[data-orbat-copy]');
    assert.equal(form.querySelector('[name="copy-find"]').value, '2-21');
    assert.ok(form.querySelector('[name="copy-subordinates"]').checked && form.querySelector('[data-copy-go]').disabled);
    assert.match(form.textContent, /With the 2 units under it/);
    type(form.querySelector('[name="copy-replace"]'), '3-21');
    assert.match(form.querySelector('[data-copy-preview]').textContent, /Already in the order of battle: 3-21 CA BN/);
    assert.ok(form.querySelector('[data-copy-go]').disabled);
    type(form.querySelector('[name="copy-replace"]'), '6-21');
    assert.equal(form.querySelector('[data-copy-preview]').textContent, 'Makes 3 units: 6-21 CA BN, 1/6-21, 1/1/6-21.');
    form.querySelector('[data-copy-go]').click();
    await waitFor(() => host.querySelectorAll('[data-orbat-unit]').length === 7);
    assert.deepEqual([...host.querySelectorAll('[data-orbat-unit]')].map((x) => x.dataset.orbatUnit), ['2-21 CA BN', '1/2-21', '1/1/2-21', '6-21 CA BN', '1/6-21', '1/1/6-21', '3-21 CA BN']);
    assert.equal(host.querySelector('[data-orbat-status]').textContent, 'Copied 2-21 CA BN: 3 units added.');
    assert.equal(host.querySelector('[data-orbat-copy]'), null);
    const saved = (await client.ask('orbat.list')).value[0].units;
    assert.deepEqual(saved.filter((u) => /6-21/.test(u.label)).map((u) => [u.modifiers.higherFormation ?? '', u.hvt === true]), [['', false], ['6-21 CA BN', true], ['1/6-21', false]]);
    assert.equal(new Set(saved.map((u) => u.id)).size, 7, 'each copy has its own id');
  });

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
    await waitFor(() => /^In COA 1: 1 placed, 0 inside a placed unit, 2 missing \(1\/21, 3\/21\)/.test(host.querySelector('[data-orbat-placed]').textContent));
    assert.deepEqual([...host.querySelectorAll('[data-orbat-track]')].map((x) => x.dataset.orbatTrack), ['missing', 'placed', 'missing']);
    const placed = (await client.ask('coa.get', { coaId: coa.id })).value.symbols;
    assert.deepEqual(placed.map((s) => [s.label, s.position]), [['2/21', { lat: 38.9, lng: -77 }]]);
    // Place records which ORBAT unit it is (D62): renamed on the COA, it is still that unit.
    const o = (await client.ask('orbat.list')).value[0];
    assert.equal(placed[0].orbatRef, o.units.find((u) => u.label === '2/21').id);
    await client.send('symbol.update', { coaId: coa.id, expectedRevision: (await client.ask('coa.get', { coaId: coa.id })).value.revision, symbolId: placed[0].id, label: 'TF 2' });
    await waitFor(() => /^In COA 1: 1 placed/.test(host.querySelector('[data-orbat-placed]').textContent), { message: 'still placed after a rename' });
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

describe('strength of an order of battle (D81)', () => {
  it('reduces every unit evenly: counts rounded, never below 1; the units keep their full numbers', async () => {
    const { client } = createTestApp();
    const coa = (await client.send('coa.create', { name: 'COA 1' })).value;
    const APC = '10061000001211020000';
    await client.send('orbat.create', { name: '21 BDE', units: [
      { sidc: APC, label: '4-21', details: { equipment: [{ name: 'MBT', count: 2 }] } },
      { sidc: APC, label: '1/4-21', modifiers: { higherFormation: '4-21' }, details: { equipment: [{ name: 'MBT', count: 14 }, { name: 'MANPAD', count: 3 }] } },
    ] });
    const activeCoa = createActiveCoa({ client, selection: createSelection(coa.id) });
    const host = sandbox();
    const view = mountOrbatView({ client, root: host, activeCoa, picker: createPicker() });
    cleanups.push(() => { view.destroy(); activeCoa.destroy(); host.remove(); });
    await activeCoa.ready; await view.ready;
    const line = (label) => host.querySelector(`[data-orbat-unit="${label}"] [data-orbat-equipment]`)?.textContent;
    await waitFor(() => line('1/4-21'));
    assert.equal(host.querySelector('[data-orbat-strength]').textContent, 'Full strength.');
    const input = host.querySelector('[name="orbat-strength"]');
    type(input, '45');
    input.dispatchEvent(new Event('change'));
    await waitFor(() => line('1/4-21') === 'MBT x6; MANPAD x1');
    assert.equal(line('4-21'), 'MBT x7; MANPAD x1 with its 1 unit (its own: MBT x1)');
    assert.equal(host.querySelector('[data-orbat-strength]').textContent, 'Counts below are at 45%: each rounded, never below 1. 8 of 19 items (42%).');
    host.querySelectorAll('[data-orbat-unit="1/4-21"] button')[1].click(); // Edit: the full numbers
    await waitFor(() => host.querySelector('[name="orbat-equipment"]'));
    assert.equal(host.querySelector('[name="orbat-equipment"]').value, 'MBT x14; MANPAD x3');
    type(input, '140');
    input.dispatchEvent(new Event('change'));
    await waitFor(() => /Strength must be a whole number from 1 to 100/.test(host.textContent));
    assert.equal(input.value, '45');
    type(input, '');
    input.dispatchEvent(new Event('change'));
    await waitFor(() => line('1/4-21') === 'MBT x14; MANPAD x3');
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

describe('the tracker (D60)', () => {
  it('says which units are placed, inside a placed unit, or missing; a battalion with a company placed is (-)', async () => {
    const { client } = createTestApp();
    const APC = '10061000001211020000';
    await client.send('orbat.create', { name: '21 BDE', units: [
      { sidc: APC, label: '2-21' },
      { sidc: APC, label: '1/2-21', modifiers: { higherFormation: '2-21' } },
      { sidc: APC, label: '2/2-21', modifiers: { higherFormation: '2-21' } },
      { sidc: APC, label: '3-21' },
    ] });
    const coa = (await client.send('coa.create', { name: 'COA 1' })).value;
    await client.send('symbol.add', { coaId: coa.id, expectedRevision: 1, sidc: APC, label: '2-21', position: { lat: 1, lng: 1 } });
    await client.send('symbol.add', { coaId: coa.id, expectedRevision: 2, sidc: APC, label: '1/2-21', position: { lat: 1, lng: 2 }, modifiers: { higherFormation: '2-21' } });
    const selection = createSelection(coa.id);
    const activeCoa = createActiveCoa({ client, selection });
    const host = sandbox();
    const view = mountOrbatView({ client, root: host, activeCoa, picker: createPicker() });
    cleanups.push(() => { view.destroy(); activeCoa.destroy(); host.remove(); });
    await activeCoa.ready; await view.ready;
    await waitFor(() => /^In COA 1: 2 placed, 1 inside a placed unit, 1 missing \(3-21\)/.test(host.querySelector('[data-orbat-placed]').textContent));
    const meta = (label) => host.querySelector(`[data-orbat-unit="${label}"] [data-orbat-track]`).textContent;
    assert.match(meta('2-21'), /✓ placed \(-\)/);
    assert.match(meta('2/2-21'), /in 2-21/);
    assert.match(meta('3-21'), /✗ missing/);
    const s = (await client.ask('orbat.strength', { coaId: coa.id })).value;
    assert.deepEqual(s.units.map((u) => [u.label, u.state, u.amplifier]), [['2-21', 'reduced', '(-)'], ['1/2-21', 'whole', '']]);
  });
});

describe('the order of battle as a chart (D94)', () => {
  it('exports a PNG slide of the chosen order of battle, whole or from one unit, at the levels chosen', async () => {
    const { client } = createTestApp();
    const coa = (await client.send('coa.create', { name: 'COA 1' })).value;
    const APC = '10061000151211020000';
    const under = (label, higher) => ({ sidc: APC, label, modifiers: { higherFormation: higher } });
    await client.send('orbat.create', { name: '21 BDE', units: [
      { sidc: APC, label: '21 BDE' }, under('1-21', '21 BDE'), under('2-21', '21 BDE'), under('A/1-21', '1-21'), under('B/1-21', '1-21'),
    ] });
    const activeCoa = createActiveCoa({ client, selection: createSelection(coa.id) });
    const host = sandbox();
    const saved = [];
    const view = mountOrbatView({ client, root: host, activeCoa, picker: createPicker(), now: () => '2026-12-03T12:00:00Z',
      saveFile: async (blob, name) => { saved.push({ name, type: blob.type, size: blob.size, blob }); } });
    cleanups.push(() => { view.destroy(); activeCoa.destroy(); host.remove(); });
    await activeCoa.ready; await view.ready;
    await waitFor(() => host.querySelector('[data-orbat-unit="2-21"]'));
    const start = host.querySelector('[name="chart-start"]');
    assert.deepEqual([...start.options].map((o) => o.textContent), ['Whole order of battle', 'From 21 BDE', 'From 1-21']);
    assert.equal(host.querySelector('[name="chart-levels"]').value, '3');
    host.querySelector('[data-orbat-chart]').click();
    await waitFor(() => saved.length === 1, { message: 'the chart is saved' });
    assert.equal(saved[0].type, 'image/png');
    assert.ok(saved[0].size > 2000, 'a painted slide');
    assert.equal(saved[0].name, '21-bde-order-of-battle_031200ZDEC26.png');
    await waitFor(() => /5 of 5 units\.$/.test(host.querySelector('[data-orbat-chart-status]').textContent));
    start.value = '1-21'; start.dispatchEvent(new Event('change', { bubbles: true }));
    host.querySelector('[name="chart-levels"]').value = '2';
    host.querySelector('[data-orbat-chart]').click();
    await waitFor(() => saved.length === 2);
    assert.match(saved[1].name, /^1-21-21-bde-order-of-battle_/);
    await waitFor(() => /3 of 3 units\.$/.test(host.querySelector('[data-orbat-chart-status]').textContent));
    // D104: the same chart as a PowerPoint slide of separate objects: one picture (SVG) per unit.
    saved.length = 0;
    host.querySelector('[data-orbat-chart-pptx]').click();
    await waitFor(() => saved.length === 1, { message: 'the PowerPoint slide is saved' });
    assert.match(saved[0].name, /^1-21-21-bde-order-of-battle_031200ZDEC26\.pptx$/);
    assert.equal(saved[0].type, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    const files = unzip(new Uint8Array(await saved[0].blob.arrayBuffer()));
    const xml = new TextDecoder().decode(await files.get('ppt/slides/slide1.xml')());
    assert.equal((xml.match(/<p:pic>/g) ?? []).length, 3, 'one picture per unit');
    assert.equal((xml.match(/asvg:svgBlip/g) ?? []).length, 3, 'each holding its SVG');
    assert.match(xml, /<a:t>A\/1-21<\/a:t>/);
    const png = await files.get('ppt/media/image1.png')();
    assert.deepEqual([...png.slice(0, 4)], [137, 80, 78, 71], 'with a PNG beside it');
    assert.match(new TextDecoder().decode(await files.get('ppt/media/image1.svg')()), /^<svg/);
  });
});
