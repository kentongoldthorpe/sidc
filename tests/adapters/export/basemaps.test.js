import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BASEMAPS, tileUrl, tilesFor } from '../../../src/adapters/export/basemaps.js';

describe('background map tiles (D109)', () => {
  it('names a tile the way each service wants it: OSM z/x/y, USGS z/y/x', () => {
    assert.equal(tileUrl(BASEMAPS.osm.template, 6, 10, 24), 'https://tile.openstreetmap.org/6/10/24.png');
    assert.match(tileUrl(BASEMAPS.usgsTopo.template, 6, 10, 24), /USGSTopo\/MapServer\/tile\/6\/24\/10$/);
    assert.match(tileUrl(BASEMAPS.usgsImagery.template, 6, 10, 24), /USGSImageryOnly\/MapServer\/tile\/6\/24\/10$/);
  });

  it('covers the box with whole tiles that share edges, at the zoom nearest their own size', () => {
    const box = { x: 0, y: 100, w: 1920, h: 900 };
    const world = 256 * 2 ** 10 * 1.2; // a little larger than zoom 10
    const tiles = tilesFor({ world, cx: world * 0.2, cy: world * 0.4, box, template: '{z}/{x}/{y}' });
    assert.ok(tiles.every((t) => t.href.startsWith('10/')));
    assert.ok(tiles.every((t) => Number.isInteger(t.x) && Number.isInteger(t.w) && t.w >= 306 && t.w <= 308), 'each about 307 px');
    assert.ok(Math.min(...tiles.map((t) => t.x)) <= box.x && Math.max(...tiles.map((t) => t.x + t.w)) >= box.x + box.w, 'left to right');
    assert.ok(Math.min(...tiles.map((t) => t.y)) <= box.y && Math.max(...tiles.map((t) => t.y + t.h)) >= box.y + box.h, 'top to bottom');
    const row = tiles.filter((t) => t.y === tiles[0].y).sort((a, b) => a.x - b.x);
    row.slice(1).forEach((t, i) => assert.equal(t.x, row[i].x + row[i].w, 'no gap, no overlap'));
    assert.ok(tiles.length < 80);
    assert.equal(new Set(tiles.map((t) => t.href)).size, tiles.length);
  });

  it('stops at the service\'s deepest zoom, and wraps round the world', () => {
    const box = { x: 0, y: 0, w: 1000, h: 500 };
    const deep = 256 * 2 ** 18;
    assert.ok(tilesFor({ world: deep, cx: deep / 2, cy: deep / 2, box, template: '{z}/{x}/{y}', maxZoom: 16 }).every((t) => t.href.startsWith('16/')));
    const small = 256 * 4; // zoom 2: four tiles across the world, the box runs off the left edge
    const xs = tilesFor({ world: small, cx: 100, cy: 512, box, template: '{z}/{x}/{y}' }).map((t) => Number(t.href.split('/')[1]));
    assert.ok(xs.includes(3) && xs.includes(0) && xs.every((x) => x >= 0 && x <= 3));
  });
});
