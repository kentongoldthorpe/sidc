// Reading elevation GeoTIFFs (D71). The fixtures are 48 × 40 posts written by libtiff: floats with
// LZW and the floating-point predictor (as the USGS 3DEP DEMs are), with Deflate, and uncompressed.
// The value at (row r, column c) is 500 + 12.5 c + 3.25 r + 7 sin(c / 3); (5, 7) has no data.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readGeoTiff, GeoTiffError, decodeLzw } from '../../../src/adapters/files/geotiff.js';

const fixture = (name) => new Uint8Array(readFileSync(new URL(`../../fixtures/terrain/${name}`, import.meta.url)));
const expected = (r, c) => Math.fround(500 + c * 12.5 + r * 3.25 + Math.sin(c / 3) * 7);

describe('an elevation GeoTIFF', () => {
  for (const name of ['small-lzw-fp.tif', 'small-deflate.tif', 'small-raw.tif']) {
    it(`${name}: every post, where it is, and the post with no data`, async () => {
      const g = await readGeoTiff(fixture(name));
      assert.deepEqual([g.cols, g.rows, g.west, g.north], [48, 40, -116.6, 35.6]);
      assert.ok(Math.abs(g.dx - 1 / 3600) < 1e-12);
      for (const [r, c] of [[0, 0], [0, 47], [39, 47], [17, 23], [5, 6]]) assert.ok(Math.abs(g.data[r * 48 + c] - expected(r, c)) < 0.01, `${name} (${r}, ${c}): ${g.data[r * 48 + c]} for ${expected(r, c)}`);
      assert.ok(Number.isNaN(g.data[5 * 48 + 7]));
    });
  }
  it('reads only the area asked for', async () => {
    const d = 1 / 3600;
    const g = await readGeoTiff(fixture('small-lzw-fp.tif'), { bbox: { west: -116.6 + 10 * d, east: -116.6 + 20 * d, north: 35.6 - 5 * d, south: 35.6 - 12 * d } });
    assert.deepEqual([g.cols, g.rows], [10, 7]);
    assert.ok(Math.abs(g.west - (-116.6 + 10 * d)) < 1e-9 && Math.abs(g.north - (35.6 - 5 * d)) < 1e-9);
    assert.ok(Math.abs(g.data[0] - expected(5, 10)) < 0.01);
  });
  it('says why a file cannot be read', async () => {
    const why = async (bytes, options) => { try { await readGeoTiff(bytes, options); return ''; } catch (e) { assert.ok(e instanceof GeoTiffError); return e.message; } };
    assert.match(await why(new Uint8Array(40)), /not a TIFF/);
    assert.match(await why(fixture('small-raw.tif'), { bbox: { west: 10, east: 11, south: 0, north: 1 } }), /does not cover that area: it covers 35\.59° to 35\.60° N/);
    const big = fixture('small-raw.tif'); big[2] = 43;
    assert.match(await why(big), /BigTIFF/);
  });
  it('LZW: a run that repeats is read back', () => {
    // "ABABABA" then end: codes 65, 66, 258, 260, 257 in 9 bits each, most significant bit first.
    const codes = [256, 65, 66, 258, 260, 257];
    let bits = ''; for (const c of codes) bits += c.toString(2).padStart(9, '0');
    bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
    const packed = Uint8Array.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
    assert.equal(String.fromCharCode(...decodeLzw(packed, 7)), 'ABABABA');
  });
});
