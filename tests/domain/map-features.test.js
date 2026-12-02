// Water and roads for the MCOO (D72): classes from the data's codes, lines cut to the area, joined and thinned.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { roadClass, flowClass, waterClass, clipLine, clipRing, clipLineTo, insidePolygon, chainLines, simplifyLine, simplifyOutline, draftFeatures } from '../../src/domain/map-features.js';
import { draftedClass, terrainLegend, DRAFT_CLASSES } from '../../src/domain/terrain.js';

const bbox = { west: 0, south: 0, east: 1, north: 1 };

describe('classes', () => {
  it('roads by the National Map class, water by NHD type and code', () => {
    assert.deepEqual([1, 2, 3, 5, 4, 6, 7, 0].map(roadClass), ['roadMain', 'roadMain', 'roadMain', 'roadMain', 'roadLocal', 'track', null, null]);
    assert.deepEqual([[460, 46006], [460, 46007], [460, 46003], [336, 33600], [558, 55800], [334, 33400]].map(([t, c]) => flowClass(t, c)), ['stream', 'wash', 'wash', 'stream', null, null]);
    assert.deepEqual([[361, 36100], [484, 48400], [390, 39004], [390, 39001], [436, 43600], [466, 46600], [378, 37800]].map(([t, c]) => waterClass(t, c)), ['dryLake', 'dryLake', 'water', 'dryLake', 'water', 'water', null]);
  });
});

describe('lines', () => {
  it('are cut to the area', () => {
    assert.deepEqual(clipLine([[-1, 0.5], [0.2, 0.5], [0.4, 0.5], [2, 0.5], [0.6, 0.5], [0.8, 0.5]], bbox), [[[0.2, 0.5], [0.4, 0.5]], [[0.6, 0.5], [0.8, 0.5]]]);
  });
  it('an outline is cut at the edge of the area; one wholly outside is gone', () => {
    assert.deepEqual(clipRing([[0.5, 0.5], [1.5, 0.5], [1.5, 0.8], [0.5, 0.8], [0.5, 0.5]], bbox), [[0.5, 0.5], [1, 0.5], [1, 0.8], [0.5, 0.8]]);
    assert.deepEqual(clipRing([[2, 2], [3, 2], [3, 3]], bbox), []);
  });
  it('are joined where two meet end to end, whichever way each runs, and not at a junction', () => {
    const a = [[0, 0], [1, 0]]; const b = [[2, 0], [1, 0]]; const c = [[2, 0], [3, 0]];
    assert.deepEqual(chainLines([a, b, c]), [[[0, 0], [1, 0], [2, 0], [3, 0]]]);
    const fork = chainLines([a, [[1, 0], [2, 1]], [[1, 0], [2, -1]]]);
    assert.equal(fork.length, 3, 'three roads meet: none is the continuation of another');
  });
  it('a road runs on through a junction along the straightest pair; the side street stops there', () => {
    const west = [[0, 0], [1, 0]]; const east = [[1, 0], [2, 0.05]]; const side = [[1, 0], [1, 1]];
    const chains = chainLines([west, side, east], { through: true });
    assert.deepEqual(chains.map((c) => c.length).sort(), [2, 3]);
    assert.deepEqual(chains.find((c) => c.length === 3), [[0, 0], [1, 0], [2, 0.05]]);
    // A T-junction with no straight way on: nothing is joined.
    assert.equal(chainLines([[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[1, 0], [1, -1]].reverse()], { through: true, bend: 30 }).length, 2, 'the stem ends; the bar is one road');
  });
  it('are cut to an outline that is not a rectangle', () => {
    const L = [{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }, { lat: 0.4, lng: 1 }, { lat: 0.4, lng: 0.4 }, { lat: 1, lng: 0.4 }, { lat: 1, lng: 0 }]; // an L
    assert.deepEqual([[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]].map((p) => insidePolygon(p, L)), [true, true, false, true]);
    assert.deepEqual(clipLineTo([[0.1, 0.2], [0.3, 0.2], [0.7, 0.7], [0.2, 0.9], [0.3, 0.9]], L), [[[0.1, 0.2], [0.3, 0.2]], [[0.2, 0.9], [0.3, 0.9]]]);
  });
  it('lose the points that add nothing', () => {
    assert.deepEqual(simplifyLine([[0, 0], [1, 0.00001], [2, 0], [3, 1]], 0.001), [[0, 0], [2, 0], [3, 1]]);
    const square = [[0, 0], [0.5, 0], [1, 0], [1, 1], [0.5, 1], [0, 1]];
    assert.deepEqual(simplifyOutline(square, 0.001), [[0, 0], [1, 0], [1, 1], [0, 1]]);
  });
});

describe('the draft', () => {
  const road = (frc, ...points) => ({ frc, points });
  const data = {
    roads: [road(1, [0.1, 0.5], [0.3, 0.5]), road(1, [0.3, 0.5], [0.6, 0.5]), road(1, [0.1, 0.5], [0.3, 0.5]) /* again, from the next sheet */, road(4, [0.5, 0.1], [0.5, 0.4]), road(6, [0.2, 0.2], [0.2, 0.2001])],
    flowlines: [{ ftype: 460, fcode: 46006, points: [[0.1, 0.9], [0.9, 0.9]] }, { ftype: 460, fcode: 46007, points: [[0.1, 0.8], [0.9, 0.8]] }, { ftype: 460, fcode: 46007, points: [[0.1, 0.7], [0.11, 0.7]] }],
    waterbodies: [{ ftype: 361, fcode: 36100, km2: 5, rings: [[[0.4, 0.4], [0.5, 0.4], [0.5, 0.5], [0.4, 0.5], [0.4, 0.4]]] }, { ftype: 390, fcode: 39004, km2: 0, rings: [[[0.7, 0.7], [0.7001, 0.7], [0.7001, 0.7001], [0.7, 0.7]]] }],
  };
  it('by default: main roads (one line for a road in segments), perennial water, lakes and dry lakes; the rest counted, not drafted', () => {
    const d = draftFeatures(data, { bbox });
    assert.deepEqual(d.items.map((i) => [i.id, i.kind, i.points.length]), [['dryLake', 'area', 4], ['stream', 'line', 2], ['roadMain', 'route', 2]]);
    assert.deepEqual(d.items[2].points, [{ lat: 0.5, lng: 0.1 }, { lat: 0.5, lng: 0.6 }]);
    assert.deepEqual([d.counts.roadLocal, d.counts.wash, d.counts.water], [{ found: 1, drafted: 0 }, { found: 2, drafted: 0 }, { found: 1, drafted: 0 }], 'the pond is too small');
  });
  it('washes when asked: only the long ones; and no more than a layer can carry', () => {
    const d = draftFeatures(data, { bbox, classes: ['wash', 'roadLocal', 'track'] });
    assert.deepEqual(d.items.map((i) => i.id), ['wash', 'roadLocal'], 'the 1 km wash and the 20 m track are left out');
    const many = { roads: Array.from({ length: 50 }, (_, i) => road(4, [0.01 * i, 0.1], [0.01 * i, 0.2 + 0.001 * i])) };
    const capped = draftFeatures(many, { bbox, classes: ['roadLocal'], maxItems: 20 });
    assert.deepEqual([capped.items.length, capped.dropped, capped.counts.roadLocal.drafted], [20, 30, 20]);
    assert.equal(capped.items[0].points[1].lat, 0.249, 'the longest are kept');
  });
  it('local roads: the long road across stays, the streets of a town go; and only what is inside the outline', () => {
    const town = Array.from({ length: 6 }, (_, i) => road(4, [0.5 + i * 0.001, 0.5], [0.5 + i * 0.001, 0.503])); // 300 m streets
    const long = [road(4, [0.1, 0.3], [0.3, 0.3]), road(4, [0.3, 0.3], [0.5, 0.31]), road(4, [0.3, 0.3], [0.3, 0.303])]; // 45 km through a junction, and a stub
    const d = draftFeatures({ roads: [...town, ...long] }, { bbox, classes: ['roadLocal'] });
    assert.deepEqual(d.items.map((i) => i.points.length), [3], 'one road, through its junction');
    assert.equal(draftFeatures({ roads: [...town, ...long] }, { bbox, classes: ['roadLocal'], localKm: 0 }).items.length, 1, 'still nothing under 500 m');
    const west = [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.2 }, { lat: 1, lng: 0.2 }, { lat: 1, lng: 0 }];
    const cut = draftFeatures({ roads: long, waterbodies: data.waterbodies }, { bbox, classes: ['roadLocal', 'dryLake'], within: west, localKm: 0 });
    assert.deepEqual(cut.items.map((i) => [i.id, i.points.map((q) => q.lng)]), [], 'the road has one point inside, the dry lake none');
    const wide = [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.45 }, { lat: 1, lng: 0.45 }, { lat: 1, lng: 0 }];
    assert.deepEqual(draftFeatures({ roads: long, waterbodies: data.waterbodies }, { bbox, classes: ['roadLocal', 'dryLake'], within: wide, localKm: 0 }).items.map((i) => [i.id, i.points.length]), [['dryLake', 4], ['roadLocal', 3]], 'the lake is kept whole when part of it is inside; the road is cut (and runs on into its stub)');
  });
  it('what is drafted is known again by its colour, and asks for its line in the legend', () => {
    const d = draftFeatures(data, { bbox });
    const graphics = d.items.map((i) => ({ kind: i.kind, color: i.color, label: '', points: i.points }));
    assert.deepEqual(graphics.map((g) => draftedClass(g)?.id), ['dryLake', 'stream', 'roadMain']);
    assert.deepEqual(terrainLegend(graphics).map((t) => [t.text, t.line]), [['Dry lake or wash (seasonal)', false], ['Stream or canal (perennial)', true], ['Highway or connecting road', true]]);
    assert.equal(draftedClass({ kind: 'route', color: '#212121', label: 'MSR GOLD' }), null, 'a route you named is yours');
    assert.equal(new Set(DRAFT_CLASSES.map((c) => `${c.shape}|${c.color}`)).size, DRAFT_CLASSES.length, 'no two classes share a colour');
  });
});
