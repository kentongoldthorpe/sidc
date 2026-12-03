import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { layerParts, partOf } from '../../src/domain/layer-parts.js';
import { DRAFT_CLASSES } from '../../src/domain/terrain.js';

const water = DRAFT_CLASSES.find((c) => c.id === 'water');
const road = DRAFT_CLASSES.find((c) => c.id === 'roadMain');
const G = [
  { id: 'a', kind: 'nai', label: 'NAI 1' },
  { id: 'b', kind: 'mobilityCorridor', label: 'MC 1' },
  { id: 'c', kind: water.kind, color: water.color, label: '' },
  { id: 'd', kind: road.kind, color: road.color, label: '' },
  { id: 'e', kind: 'route', color: road.color, label: 'RTE IRON' },
  { id: 'f', kind: 'nai', label: 'NAI 2' },
  { id: 'g', kind: 'area', label: 'Z1', link: { key: 'grid:zone:1' } },
];

describe('the parts of a layer (D95)', () => {
  it('groups what the terrain draft made by its class, the rest by kind, the zone grid as one', () => {
    assert.equal(partOf(G[2]), 'draft:water');
    assert.equal(partOf(G[3]), 'draft:roadMain');
    assert.equal(partOf(G[4]), 'kind:route', 'a road you named is your route, not the draft');
    assert.equal(partOf(G[6]), 'grid');
  });
  it('lists them once each with a count: draft classes first, then kinds in the app\'s order, the grid last', () => {
    assert.deepEqual(layerParts(G).map((p) => [p.id, p.count]), [
      ['draft:water', 1], ['draft:roadMain', 1], ['kind:route', 1], ['kind:mobilityCorridor', 1], ['kind:nai', 2], ['grid', 1]]);
    assert.deepEqual(layerParts([]), []);
    assert.deepEqual(layerParts(G)[4], { id: 'kind:nai', count: 2, kind: 'nai', draft: null });
  });
});
