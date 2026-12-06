import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { asShownOnMap } from '../../../src/adapters/ui/layers-store.js';

const g = (id, extra = {}) => ({ id, kind: 'phaseLine', side: 'friendly', label: id, points: [{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }], ...extra });
const LAYERS = [
  { id: 'L1', name: 'EVENT TEMP', layer: { slides: true }, graphics: [g('a')] },
  { id: 'L2', name: 'MCOO', layer: { slides: true }, graphics: [g('b')] },
  { id: 'L3', name: 'NOTES', layer: { slides: false }, graphics: [g('c')] },
];
const COA = { id: 'C', name: 'SITTEMP', symbols: [], graphics: [g('own'), g('zone', { link: { key: 'grid:zone:z1' } }), g('lane', { link: { key: 'grid:lane:l2' } })] };
const store = (over = {}) => ({
  get: () => LAYERS, isShown: () => true, labelsShown: () => true, labelsFor: () => true, zoneGrid: () => true, rangeShown: () => true, partShown: () => true, ...over,
});

describe('a COA as the map shows it (D93)', () => {
  it('with everything on: the layers that go on slides underneath, all named', () => {
    const { coa, view } = asShownOnMap(COA, store());
    assert.deepEqual(coa.graphics.map((x) => x.id), ['L1:a', 'L2:b', 'own', 'zone', 'lane']);
    assert.ok(coa.graphics.every((x) => !x.noLabel));
    assert.equal(view.unitLabels, true);
    assert.equal(view.rangeShown('direct'), true);
  });

  it('leaves out a layer hidden on the map, and the zone grid when it is off', () => {
    const { coa } = asShownOnMap(COA, store({ isShown: (id) => id !== 'L2', zoneGrid: () => false }));
    assert.deepEqual(coa.graphics.map((x) => x.id), ['L1:a', 'own']);
  });

  it('marks graphics whose names are off, layer by layer and for the COA itself; units and ranges follow', () => {
    const { coa, view } = asShownOnMap(COA, store({ labelsShown: (id) => id !== 'L1', labelsFor: () => false, rangeShown: (role) => role !== 'indirect' }));
    assert.deepEqual(coa.graphics.filter((x) => x.noLabel).map((x) => x.id), ['L1:a', 'own', 'zone', 'lane']);
    assert.equal(view.unitLabels, false);
    assert.equal(view.rangeShown('indirect'), false);
    assert.equal(COA.graphics[0].noLabel, undefined, 'the COA itself is not changed');
  });

  it('a layer being exported gets the others, not itself', () => {
    const { coa } = asShownOnMap(LAYERS[0], store());
    assert.deepEqual(coa.graphics.map((x) => x.id), ['L2:b', 'a']);
  });

  it('leaves out the parts switched off, in a layer and in the COA (D95)', () => {
    const { coa } = asShownOnMap(COA, store({ partShown: (doc, part) => !(doc === 'L1' && part === 'kind:phaseLine') }));
    assert.deepEqual(coa.graphics.map((x) => x.id), ['L2:b', 'own', 'zone', 'lane']);
    assert.deepEqual(asShownOnMap({ ...COA, symbols: [{ id: 's' }] }, store({ coaUnits: () => false })).coa.symbols, [], 'units off');
    const none = asShownOnMap(COA, store({ partShown: (doc) => doc !== 'C' }));
    assert.deepEqual(none.coa.graphics.map((x) => x.id), ['L1:a', 'L2:b', 'zone', 'lane'], 'the zone grid has its own switch');
  });

  it('marks tactical tasks when their letters are off (D115)', () => {
    const coa = { ...COA, graphics: [g('own'), g('t', { kind: 'turn' }), g('bp', { kind: 'battlePosition' })] };
    const off = asShownOnMap(coa, store({ labelOn: (x) => x.kind !== 'turn' }));
    assert.deepEqual(off.coa.graphics.filter((x) => x.noLabel).map((x) => x.id), ['t']);
    const named = asShownOnMap(coa, store({ labelOn: () => true, asLabelled: (x) => (x.kind === 'turn' ? { ...x, label: '' } : x) }));
    assert.deepEqual(named.coa.graphics.filter((x) => ['own', 't', 'bp'].includes(x.id)).map((x) => x.label), ['own', '', 'bp'], 'a task without its name: the letter alone goes on the slide');
    assert.equal(coa.graphics[1].label, 't');
  });
});
