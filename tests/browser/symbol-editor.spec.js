// COA-1.21: the symbol (unit) editor, driven through the DOM against a real application.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, type, texts } from './app-fixture.js';
import { mountSymbolEditorView } from '../../src/adapters/ui/views/symbol-editor-view.js';
import { createSelection } from '../../src/adapters/ui/selection.js';
import { createPicker } from '../../src/adapters/ui/map-picker.js';

const INFANTRY = '10031000001211000000';
const UNKNOWN = '10031000009999990000';
let host; let view;
afterEach(() => { view?.destroy(); host?.remove(); view = null; host = null; });

async function mountEditor({ units = [], select = true } = {}) {
  const fixture = createTestApp();
  const coa = (await fixture.client.send('coa.create', { name: 'COA 1' })).value;
  const symbols = [];
  for (const u of units) symbols.push((await fixture.client.send('symbol.add', { coaId: coa.id, position: { lat: 1, lng: 2 }, ...u })).value.symbol);
  const selection = createSelection(select ? coa.id : null);
  const symbolSelection = createSelection();
  const picker = createPicker();
  host = sandbox();
  view = mountSymbolEditorView({ client: fixture.client, root: host, selection, symbolSelection, picker });
  await view.ready;
  const get = async () => (await fixture.client.ask('coa.get', { coaId: coa.id })).value;
  return { ...fixture, coa, symbols, selection, symbolSelection, picker, root: host, get };
}

const field = (root, name) => root.querySelector(`[data-unit-form] [name="${name}"]`);
const errorFor = (root, name) => root.querySelector(`[data-error-for="${name}"]`).textContent;
const button = (scope, label) => [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const unitLabels = (root) => texts(root, '[data-unit-label]');
const choose = (select, value) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); };
const check = (box, on) => { box.checked = on; box.dispatchEvent(new Event('change', { bubbles: true })); };
const save = (root) => button(root.querySelector('[data-unit-form]'), 'Save').click();

describe('symbol editor', () => {
  it('asks for a COA when none is selected', async () => {
    const { root } = await mountEditor({ select: false });
    assert.match(root.textContent, /Select a COA/);
    assert.equal(root.querySelector('[data-unit-form]'), null);
  });

  it('lists the selected COA\'s units with a symbol thumbnail, label or SIDC', async () => {
    const { root } = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A/1-5' }, { sidc: '10061000001205000000' }] });
    await waitFor(() => root.querySelectorAll('[data-units] [data-thumb] svg').length === 2);
    assert.deepEqual(unitLabels(root), ['A/1-5', '10061000001205000000']);
  });

  it('builds a SIDC from the picker: identity, entity, echelon, HQ and modifiers 1 and 2, with a live preview', async () => {
    const { root } = await mountEditor();
    button(root, 'Add unit').click();
    choose(field(root, 'unit-symbol-identity'), '6');
    choose(field(root, 'unit-symbol-entity'), '120500');
    choose(field(root, 'unit-symbol-amplifier'), '15');
    choose(field(root, 'unit-symbol-hq'), '2');
    choose(field(root, 'unit-symbol-modifier1'), '03');
    choose(field(root, 'unit-symbol-modifier2'), '01');
    assert.equal(field(root, 'sidc').value, '10061002151205000301');
    await waitFor(() => root.querySelector('[data-preview] svg') && /valid/i.test(root.querySelector('[data-preview-status]').textContent));
  });

  it('lists modifiers by category, finds entities by name, and changes lists with the symbol set', async () => {
    const { root } = await mountEditor();
    button(root, 'Add unit').click();
    const groups = [...field(root, 'unit-symbol-modifier1').querySelectorAll('optgroup')].map((g) => g.label);
    assert.ok(groups.includes('Capability'), groups.join());
    type(field(root, 'unit-symbol-search'), 'air defense');
    assert.ok([...field(root, 'unit-symbol-entity').options].some((o) => o.value === '130100'));
    assert.ok(![...field(root, 'unit-symbol-entity').options].some((o) => o.value === '120500'), 'armor is filtered out');
    assert.equal(field(root, 'unit-symbol-entity').selectedOptions[0].textContent, '· Infantry', 'the chosen entity stays, by name');
    choose(field(root, 'unit-symbol-set'), '15'); // land equipment: mobility instead of echelon
    assert.equal(field(root, 'sidc').value.slice(4, 6), '15');
    assert.equal(field(root, 'sidc').value.slice(10, 16), '000000');
    assert.equal(field(root, 'unit-symbol-amplifier').closest('label').firstChild.textContent, 'Mobility');
  });

  it('offers any unit icon as a custom modifier 1 or 2, combined icons and text, written as the extension (D54)', async () => {
    const { root } = await mountEditor();
    button(root, 'Add unit').click();
    choose(field(root, 'unit-symbol-identity'), '6');
    choose(field(root, 'unit-symbol-entity'), '130300');
    assert.ok([...field(root, 'unit-symbol-modifier1').querySelectorAll('optgroup')].some((g) => /^Custom/.test(g.label)));
    choose(field(root, 'unit-symbol-modifier1'), 'x120400');
    choose(field(root, 'unit-symbol-modifier2'), 'x130100');
    assert.equal(field(root, 'sidc').value, '10061000001303000000+M1:120400+M2:130100');
    assert.match(root.querySelector('[data-picker-custom]').textContent, /Not in the standard: modifier 1 Antitank\/Antiarmor, modifier 2 Air Defense/);
    choose(field(root, 'unit-symbol-modifier1'), '00');
    choose(field(root, 'unit-symbol-modifier2'), '00');
    choose(field(root, 'unit-symbol-combine1'), '120400');
    choose(field(root, 'unit-symbol-combine2'), '130100');
    assert.equal(field(root, 'sidc').value, '10061000001303000000+C:120400+C:130100');
    type(field(root, 'unit-symbol-text'), 'fs');
    assert.equal(field(root, 'sidc').value, '10061000001303000000+C:120400+C:130100+T:FS');
    await waitFor(() => /valid/i.test(root.querySelector('[data-preview-status]').textContent) && root.querySelector('[data-preview] svg'));
    type(field(root, 'sidc'), '10031000151211000000+M2:121100');
    assert.deepEqual([field(root, 'unit-symbol-identity').value, field(root, 'unit-symbol-modifier2').value, field(root, 'unit-symbol-combine1').value], ['3', 'x121100', '']);
  });

  it('reflects a typed SIDC in the picker, and leaves a code it cannot express alone', async () => {
    const { root } = await mountEditor();
    button(root, 'Add unit').click();
    type(field(root, 'sidc'), '10031002161211000102');
    assert.deepEqual(['identity', 'entity', 'amplifier', 'hq', 'modifier1', 'modifier2'].map((k) => field(root, `unit-symbol-${k}`).value), ['3', '121100', '16', '2', '01', '02']);
    type(field(root, 'sidc'), 'SFGPUCI----D---');
    assert.match(root.querySelector('[data-picker-note]').textContent, /Not a 20-digit SIDC/);
    assert.equal(field(root, 'sidc').value, 'SFGPUCI----D---', 'the picker must not overwrite a SIDC it cannot express');
    await waitFor(() => root.querySelector('[data-preview] svg'));
  });

  it('previews an unrecognised SIDC as not valid, with the reason', async () => {
    const { root } = await mountEditor();
    button(root, 'Add unit').click();
    type(field(root, 'sidc'), UNKNOWN);
    await waitFor(() => /not a recognised/i.test(root.querySelector('[data-preview-status]').textContent));
    assert.match(root.querySelector('[data-preview-status]').textContent, /icon/i);
  });

  it('adds a unit with label, position and modifiers, then selects it', async () => {
    const { root, get, symbolSelection } = await mountEditor();
    button(root, 'Add unit').click();
    type(field(root, 'sidc'), INFANTRY);
    type(field(root, 'label'), 'A/1-5');
    type(field(root, 'lat'), '34.05');
    type(field(root, 'lng'), '-117.6');
    type(field(root, 'higherFormation'), '1-5 INF');
    type(field(root, 'direction'), '45');
    save(root);
    await waitFor(() => unitLabels(root).includes('A/1-5'));
    const [symbol] = (await get()).symbols;
    assert.deepEqual({ ...symbol, id: undefined }, {
      id: undefined, sidc: INFANTRY, label: 'A/1-5', position: { lat: 34.05, lng: -117.6 }, modifiers: { higherFormation: '1-5 INF', direction: 45 },
    });
    assert.equal(symbolSelection.get(), symbol.id);
  });

  for (const [what, setup, fieldName, pattern] of [
    ['a malformed SIDC', (root) => type(field(root, 'sidc'), 'abc'), 'sidc', /20 or 30 digits/],
    ['an unrecognised SIDC', (root) => type(field(root, 'sidc'), UNKNOWN), 'sidc', /not a recognised symbol/i],
    ['a latitude out of range', (root) => { type(field(root, 'sidc'), INFANTRY); type(field(root, 'lat'), '95'); }, 'lat', /-90 to 90/],
    ['a missing longitude', (root) => { type(field(root, 'sidc'), INFANTRY); type(field(root, 'lng'), ''); }, 'lng', /number/],
    ['a label over 30 characters', (root) => { type(field(root, 'sidc'), INFANTRY); type(field(root, 'label'), 'x'.repeat(31)); }, 'label', /30/],
    ['a direction of 360', (root) => { type(field(root, 'sidc'), INFANTRY); type(field(root, 'direction'), '360'); }, 'direction', /360/],
  ]) {
    it(`shows the reason next to the field for ${what}, and adds nothing`, async () => {
      const { root, get } = await mountEditor();
      button(root, 'Add unit').click();
      type(field(root, 'lat'), '1'); type(field(root, 'lng'), '2');
      setup(root);
      save(root);
      await waitFor(() => pattern.test(errorFor(root, fieldName)), { message: `${fieldName} error: "${errorFor(root, fieldName)}"` });
      assert.equal(field(root, fieldName).getAttribute('aria-invalid'), 'true');
      assert.deepEqual((await get()).symbols, []);
    });
  }

  it('opens a unit for editing when it is chosen in the list', async () => {
    const { root, symbols, symbolSelection } = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A/1-5', modifiers: { staffComments: 'Hold' } }] });
    await waitFor(() => unitLabels(root).length === 1);
    root.querySelector('[data-select-unit]').click();
    assert.equal(symbolSelection.get(), symbols[0].id);
    assert.deepEqual([field(root, 'sidc').value, field(root, 'label').value, field(root, 'staffComments').value, field(root, 'lat').value, field(root, 'lng').value],
      [INFANTRY, 'A/1-5', 'Hold', '1', '2']);
    assert.ok(root.querySelector('[data-select-unit][aria-current="true"]'));
  });

  it('opens a unit chosen elsewhere (e.g. clicked on the map)', async () => {
    const { root, symbols, symbolSelection } = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A/1-5' }] });
    symbolSelection.set(symbols[0].id);
    await waitFor(() => field(root, 'label')?.value === 'A/1-5');
  });

  it('saves an edit: new label, SIDC and position', async () => {
    const { root, symbols, symbolSelection, get } = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A/1-5' }] });
    symbolSelection.set(symbols[0].id);
    await waitFor(() => field(root, 'label')?.value === 'A/1-5');
    type(field(root, 'label'), 'A/2-5');
    choose(field(root, 'unit-symbol-entity'), '120500');
    type(field(root, 'lat'), '10');
    save(root);
    await waitFor(() => unitLabels(root).includes('A/2-5'));
    const [symbol] = (await get()).symbols;
    assert.deepEqual([symbol.label, symbol.sidc, symbol.position], ['A/2-5', '10031000001205000000', { lat: 10, lng: 2 }]);
  });

  it('saving an unchanged unit changes nothing', async () => {
    const { root, symbols, symbolSelection, get } = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A/1-5' }] });
    const before = (await get()).revision;
    symbolSelection.set(symbols[0].id);
    await waitFor(() => field(root, 'label')?.value === 'A/1-5');
    save(root);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal((await get()).revision, before);
  });

  it('cancels without saving', async () => {
    const { root, symbols, symbolSelection, get } = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A/1-5' }] });
    symbolSelection.set(symbols[0].id);
    await waitFor(() => field(root, 'label')?.value === 'A/1-5');
    type(field(root, 'label'), 'Changed');
    button(root, 'Cancel').click();
    assert.equal(root.querySelector('[data-unit-form]'), null);
    assert.equal(symbolSelection.get(), null);
    assert.equal((await get()).symbols[0].label, 'A/1-5');
  });

  it('fills the position from the map with "Pick on map"', async () => {
    const { root, picker } = await mountEditor();
    button(root, 'Add unit').click();
    button(root, 'Pick on map').click();
    assert.ok(picker.isActive());
    picker.resolve({ lat: 34.1234567891, lng: -117.7654321 });
    assert.deepEqual([field(root, 'lat').value, field(root, 'lng').value], ['34.123457', '-117.765432']);
    assert.ok(!picker.isActive());
  });

  it('deletes a unit after confirmation', async () => {
    const { root, symbols, symbolSelection, get } = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A/1-5' }, { sidc: INFANTRY, label: 'B/1-5' }] });
    symbolSelection.set(symbols[0].id);
    await waitFor(() => field(root, 'label')?.value === 'A/1-5');
    button(root, 'Delete unit').click();
    const dialog = root.querySelector('dialog');
    assert.ok(dialog.open);
    assert.match(dialog.textContent, /Delete “A\/1-5”\?/);
    button(dialog, 'Delete').click();
    await waitFor(() => unitLabels(root).join() === 'B/1-5');
    assert.equal(symbolSelection.get(), null);
    assert.deepEqual((await get()).symbols.map((s) => s.label), ['B/1-5']);
  });

  it('follows changes made elsewhere, and closes the form if its unit is removed', async () => {
    const { root, coa, other, symbols, symbolSelection } = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A/1-5' }] });
    symbolSelection.set(symbols[0].id);
    await waitFor(() => field(root, 'label')?.value === 'A/1-5');
    await other.send('symbol.add', { coaId: coa.id, sidc: INFANTRY, position: { lat: 0, lng: 0 }, label: 'New' });
    await waitFor(() => unitLabels(root).includes('New'));
    await other.send('symbol.remove', { coaId: coa.id, symbolId: symbols[0].id });
    await waitFor(() => root.querySelector('[data-unit-form]') === null);
    assert.equal(symbolSelection.get(), null);
  });

  it('closes the form and clears the unit when another COA is selected', async () => {
    const { root, client, symbols, selection, symbolSelection } = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A/1-5' }] });
    symbolSelection.set(symbols[0].id);
    await waitFor(() => field(root, 'label')?.value === 'A/1-5');
    const other = (await client.send('coa.create', { name: 'COA 2' })).value;
    selection.set(other.id);
    assert.equal(root.querySelector('[data-unit-form]'), null, 'closed at once: no moment where the old COA\'s unit can still be edited');
    await waitFor(() => unitLabels(root).length === 0);
    assert.equal(symbolSelection.get(), null);
  });

  it('shows labels as plain text', async () => {
    const { root } = await mountEditor({ units: [{ sidc: INFANTRY, label: '<b>bold</b>' }] });
    await waitFor(() => unitLabels(root).length === 1);
    assert.equal(unitLabels(root)[0], '<b>bold</b>');
    assert.equal(root.querySelector('[data-unit-label] b'), null);
  });
});

describe('copying and deleting units in groups', () => {
  const checkUnit = (root, label) => {
    const row = [...root.querySelectorAll('[data-units] li')].find((li) => li.querySelector('[data-unit-label]').textContent === label);
    check(row.querySelector('[data-check-unit]'), true);
  };
  const bulk = (root) => root.querySelector('[data-bulk]');
  const units3 = [{ sidc: INFANTRY, label: 'A' }, { sidc: INFANTRY, label: 'B' }, { sidc: INFANTRY, label: 'C' }];

  it('shows the group actions only while units are ticked, with the count', async () => {
    const { root } = await mountEditor({ units: units3 });
    await waitFor(() => unitLabels(root).length === 3);
    assert.ok(bulk(root).hidden);
    checkUnit(root, 'A'); checkUnit(root, 'C');
    assert.ok(!bulk(root).hidden);
    assert.match(bulk(root).textContent, /2 selected/);
    button(bulk(root), 'Clear').click();
    assert.ok(bulk(root).hidden);
    assert.equal(root.querySelectorAll('[data-check-unit]:checked').length, 0);
  });

  it('copies ticked units within this COA, nudged so they do not sit on the originals', async () => {
    const { root, get } = await mountEditor({ units: units3 });
    await waitFor(() => unitLabels(root).length === 3);
    checkUnit(root, 'A'); checkUnit(root, 'B');
    button(bulk(root), 'Copy').click();
    await waitFor(() => unitLabels(root).length === 5);
    const symbols = (await get()).symbols;
    assert.deepEqual(symbols.map((s) => s.label), ['A', 'B', 'C', 'A', 'B']);
    assert.notDeepEqual(symbols[3].position, symbols[0].position);
    assert.ok(bulk(root).hidden, 'ticks cleared after copying');
  });

  it('copies ticked units to another COA and says where they went', async () => {
    const { root, client, get } = await mountEditor({ units: units3 });
    const other = (await client.send('coa.create', { name: 'COA 2' })).value;
    await waitFor(() => unitLabels(root).length === 3);
    checkUnit(root, 'B'); checkUnit(root, 'C');
    await waitFor(() => [...bulk(root).querySelectorAll('option')].some((o) => o.value === other.id));
    choose(bulk(root).querySelector('select'), other.id);
    button(bulk(root), 'Copy').click();
    await waitFor(() => /Copied 2 units to “COA 2”/.test(root.querySelector('[data-bulk-status]').textContent));
    assert.deepEqual((await client.ask('coa.get', { coaId: other.id })).value.symbols.map((s) => s.label), ['B', 'C']);
    assert.equal((await get()).symbols.length, 3, 'this COA unchanged');
  });

  it('deletes ticked units after confirmation', async () => {
    const { root, get } = await mountEditor({ units: units3 });
    await waitFor(() => unitLabels(root).length === 3);
    checkUnit(root, 'A'); checkUnit(root, 'C');
    button(bulk(root), 'Delete').click();
    const dialog = root.querySelector('dialog[open]');
    assert.match(dialog.textContent, /Delete 2 units\?/);
    button(dialog, 'Delete').click();
    await waitFor(() => unitLabels(root).join() === 'B');
    assert.deepEqual((await get()).symbols.map((s) => s.label), ['B']);
  });

  it('copies the unit being edited with "Copy unit" and opens the copy', async () => {
    const { root, symbols, symbolSelection, get } = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A' }] });
    symbolSelection.set(symbols[0].id);
    await waitFor(() => field(root, 'label')?.value === 'A');
    button(root, 'Copy unit').click();
    await waitFor(() => unitLabels(root).length === 2);
    const copy = (await get()).symbols[1];
    assert.equal(symbolSelection.get(), copy.id);
    await waitFor(() => field(root, 'lat')?.value === String(copy.position.lat));
    assert.notEqual(copy.position.lat, symbols[0].position.lat);
  });

  it('clears the ticks when another COA is selected, and drops ticks of units removed elsewhere', async () => {
    const { root, client, coa, other, symbols, selection } = await mountEditor({ units: units3 });
    await waitFor(() => unitLabels(root).length === 3);
    checkUnit(root, 'A'); checkUnit(root, 'B');
    await other.send('symbol.remove', { coaId: coa.id, symbolId: symbols[0].id });
    await waitFor(() => /1 selected/.test(bulk(root).textContent));
    const second = (await client.send('coa.create', { name: 'COA 2' })).value;
    selection.set(second.id);
    await waitFor(() => bulk(root).hidden);
    selection.set(coa.id);
    await waitFor(() => unitLabels(root).length === 2);
    assert.ok(bulk(root).hidden, 'ticks do not come back when returning to the COA');
    assert.equal(root.querySelectorAll('[data-check-unit]:checked').length, 0);
  });
});

describe('an open unit form and changes made elsewhere (e.g. dragging on the map)', () => {
  async function editing() {
    const fixture = await mountEditor({ units: [{ sidc: INFANTRY, label: 'A/1-5', position: { lat: 1, lng: 2 } }] });
    fixture.symbolSelection.set(fixture.symbols[0].id);
    await waitFor(() => field(fixture.root, 'label')?.value === 'A/1-5');
    return fixture;
  }

  it('shows the new position when the unit is moved elsewhere, and Save keeps it there', async () => {
    const { root, coa, other, symbols, get } = await editing();
    await other.send('symbol.move', { coaId: coa.id, symbolId: symbols[0].id, position: { lat: 5, lng: 6 } });
    await waitFor(() => field(root, 'lat').value === '5' && field(root, 'lng').value === '6', { message: `form shows ${field(root, 'lat').value}, ${field(root, 'lng').value}` });
    save(root);
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual((await get()).symbols[0].position, { lat: 5, lng: 6 });
  });

  it('keeps what the user typed when the same field changes elsewhere, and saves the user\'s value', async () => {
    const { root, coa, other, symbols, get } = await editing();
    type(field(root, 'lat'), '9');
    await other.send('symbol.move', { coaId: coa.id, symbolId: symbols[0].id, position: { lat: 5, lng: 6 } });
    await waitFor(() => field(root, 'lng').value === '6');
    assert.equal(field(root, 'lat').value, '9', 'typed value kept');
    save(root);
    await waitFor(async () => false, { timeout: 1 }).catch(() => {});
    let position;
    for (let i = 0; i < 50 && position?.lat !== 9; i++) { position = (await get()).symbols[0].position; await new Promise((r) => setTimeout(r, 20)); }
    assert.deepEqual(position, { lat: 9, lng: 6 });
  });

  it('pressing Save right after a change elsewhere (before the form catches up) does not undo it', async () => {
    const { root, coa, other, symbols, get } = await editing();
    type(field(root, 'label'), 'A/2-5');
    await other.send('symbol.move', { coaId: coa.id, symbolId: symbols[0].id, position: { lat: 5, lng: 6 } });
    await other.send('symbol.update', { coaId: coa.id, symbolId: symbols[0].id, sidc: '10031000001205000000' });
    save(root); // the form still shows the old position and SIDC at this instant
    let symbol;
    for (let i = 0; i < 50 && symbol?.label !== 'A/2-5'; i++) { symbol = (await get()).symbols[0]; await new Promise((r) => setTimeout(r, 20)); }
    assert.deepEqual([symbol.label, symbol.position, symbol.sidc], ['A/2-5', { lat: 5, lng: 6 }, '10031000001205000000']);
  });

  it('only saves the fields the user changed, so other changes made meanwhile are not undone', async () => {
    const { root, coa, other, symbols, get } = await editing();
    type(field(root, 'label'), 'A/2-5');
    await other.send('symbol.update', { coaId: coa.id, symbolId: symbols[0].id, sidc: '10031000001205000000' });
    await waitFor(() => field(root, 'sidc').value === '10031000001205000000');
    save(root);
    let symbol;
    for (let i = 0; i < 50 && symbol?.label !== 'A/2-5'; i++) { symbol = (await get()).symbols[0]; await new Promise((r) => setTimeout(r, 20)); }
    assert.deepEqual([symbol.label, symbol.sidc], ['A/2-5', '10031000001205000000']);
  });

  it('takes a grid (MGRS): fills in lat/long, saves the square\'s centre, shows it back as typed, and lists units by grid (E6-1)', async () => {
    const { root, get } = await mountEditor();
    button(root, 'Add unit').click();
    await waitFor(() => field(root, 'mgrs'));
    type(field(root, 'mgrs'), '18s uj 2348 0648');
    assert.match(field(root, 'lat').value, /^38\.88\d+$/);
    assert.match(field(root, 'lng').value, /^-77\.03\d+$/);
    type(field(root, 'label'), 'A');
    root.querySelector('[data-unit-form]').requestSubmit();
    await waitFor(async () => (await get()).symbols.length === 1);
    const [u] = (await get()).symbols;
    assert.ok(Math.abs(u.position.lat - 38.8894) < 0.001, JSON.stringify(u.position));
    await waitFor(() => root.querySelector('[data-unit-grid]')?.textContent === '18S UJ 2348 0648');
    root.querySelector('[data-select-unit]').click();
    await waitFor(() => field(root, 'mgrs')?.value === '18S UJ 2348 0648');
    type(field(root, 'lat'), '38.9');
    assert.match(field(root, 'mgrs').value, /^18S UJ \d{5} \d{5}$/, 'typing lat/long updates the grid');
  });

  it('shows what is wrong with a grid under the field, and saves nothing', async () => {
    const { root, get } = await mountEditor();
    button(root, 'Add unit').click();
    await waitFor(() => field(root, 'mgrs'));
    type(field(root, 'mgrs'), '18S UJ 2348 064');
    root.querySelector('[data-unit-form]').requestSubmit();
    await waitFor(() => /same number of digits/.test(errorFor(root, 'mgrs')));
    assert.equal(field(root, 'mgrs').getAttribute('aria-invalid'), 'true');
    assert.equal((await get()).symbols.length, 0);
  });
});
