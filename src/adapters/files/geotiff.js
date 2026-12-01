// Reading an elevation GeoTIFF (D71): the USGS 3DEP DEMs (1 arc-second: one 1° × 1° cell, 3612 × 3612
// posts, 32-bit floats, LZW with the floating-point predictor, in 512-pixel tiles) and files like
// them. Only what such files use: classic TIFF (not BigTIFF), one band, strips or tiles; no
// compression, LZW or Deflate; 16-bit integers or 32-bit floats; latitude and longitude (not a
// projected grid). Only the tiles the area asked for are decoded.
//
//   readGeoTiff(bytes, { bbox? }) → Promise<{ west, north, dx, dy, cols, rows, data: Float32Array, nodata }>
//     bbox { west, south, east, north } in degrees; data is row by row from the north-west post,
//     NaN where the file has no data. Throws GeoTiffError with a message to show.

export class GeoTiffError extends Error {}
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

function readIfd(view, little) {
  const offset = view.getUint32(4, little);
  const count = view.getUint16(offset, little);
  const tags = new Map();
  for (let i = 0; i < count; i += 1) {
    const at = offset + 2 + i * 12;
    const tag = view.getUint16(at, little); const type = view.getUint16(at + 2, little); const n = view.getUint32(at + 4, little);
    const size = (SIZE[type] ?? 1) * n;
    const where = size > 4 ? view.getUint32(at + 8, little) : at + 8;
    if (where + size > view.byteLength) throw new GeoTiffError('is cut short (a tag points past the end of the file)');
    tags.set(tag, { type, n, where });
  }
  const values = (tag) => {
    const t = tags.get(tag);
    if (!t) return null;
    const out = [];
    for (let i = 0; i < t.n; i += 1) {
      const p = t.where + i * (SIZE[t.type] ?? 1);
      out.push(t.type === 3 ? view.getUint16(p, little) : t.type === 4 ? view.getUint32(p, little) : t.type === 12 ? view.getFloat64(p, little) : t.type === 11 ? view.getFloat32(p, little) : view.getUint8(p));
    }
    return out;
  };
  const text = (tag) => { const v = values(tag); return v ? String.fromCharCode(...v).replace(/\0+$/, '') : null; };
  return { values, text, one: (tag, fallback) => values(tag)?.[0] ?? fallback };
}

/** TIFF's LZW: codes of 9 to 12 bits, most significant bit first, widening one code early. */
export function decodeLzw(input, expected) {
  const out = new Uint8Array(expected);
  let outAt = 0;
  // The table as chains: each code is a previous code plus one byte.
  const prefix = new Int32Array(4096); const suffix = new Uint8Array(4096); const length = new Uint16Array(4096);
  for (let i = 0; i < 256; i += 1) { prefix[i] = -1; suffix[i] = i; length[i] = 1; }
  let next = 258; let bits = 9; let buffer = 0; let have = 0; let at = 0; let old = -1;
  const firstByte = (code) => { let c = code; while (prefix[c] !== -1) c = prefix[c]; return suffix[c]; };
  const write = (code) => {
    const n = length[code];
    if (outAt + n > expected) { // more than asked for: keep what fits
      let c = code; let skip = outAt + n - expected;
      while (skip > 0) { c = prefix[c]; skip -= 1; }
      let p = expected - 1; while (c !== -1) { out[p] = suffix[c]; p -= 1; c = prefix[c]; }
      outAt = expected; return;
    }
    let c = code; let p = outAt + n - 1;
    while (c !== -1) { out[p] = suffix[c]; p -= 1; c = prefix[c]; }
    outAt += n;
  };
  while (outAt < expected) {
    while (have < bits) { if (at >= input.length) return out; buffer = (buffer << 8) | input[at]; at += 1; have += 8; }
    const code = (buffer >> (have - bits)) & ((1 << bits) - 1);
    have -= bits; buffer &= (1 << have) - 1;
    if (code === 257) break; // end of information
    if (code === 256) { next = 258; bits = 9; old = -1; continue; }
    if (old === -1) { write(code); old = code; continue; }
    if (code < next) {
      write(code);
      prefix[next] = old; suffix[next] = firstByte(code); length[next] = length[old] + 1;
    } else {
      prefix[next] = old; suffix[next] = firstByte(old); length[next] = length[old] + 1;
      write(next);
    }
    next += 1; old = code;
    if (next === 511) bits = 10; else if (next === 1023) bits = 11; else if (next === 2047) bits = 12;
  }
  return out;
}

async function inflate(bytes) {
  if (typeof DecompressionStream !== 'function') throw new GeoTiffError('is Deflate-compressed, which this browser cannot read');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** One tile or strip as float values, row by row. */
function samples(raw, { width, height, bytes, float, predictor, little, signed }) {
  const out = new Float32Array(width * height);
  if (predictor === 3) { // floating point: byte differences along the row, bytes grouped by significance
    const row = new Uint8Array(4);
    const view = new DataView(row.buffer);
    for (let y = 0; y < height; y += 1) {
      const start = y * width * bytes;
      for (let i = 1; i < width * bytes; i += 1) raw[start + i] = (raw[start + i] + raw[start + i - 1]) & 255;
      for (let x = 0; x < width; x += 1) {
        for (let b = 0; b < bytes; b += 1) row[b] = raw[start + b * width + x]; // most significant byte first
        out[y * width + x] = view.getFloat32(0, false);
      }
    }
    return out;
  }
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  for (let y = 0; y < height; y += 1) {
    let before = 0;
    for (let x = 0; x < width; x += 1) {
      const p = (y * width + x) * bytes;
      let v = float ? view.getFloat32(p, little) : signed ? view.getInt16(p, little) : view.getUint16(p, little);
      if (predictor === 2) { v = (v + before) & 0xffff; if (signed && v > 32767) v -= 65536; before = v; }
      out[y * width + x] = v;
    }
  }
  return out;
}

/** @returns {Promise<{ west: number, north: number, dx: number, dy: number, cols: number, rows: number, data: Float32Array, nodata: number|null }>} */
export async function readGeoTiff(bytes, { bbox = null } = {}) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 16) throw new GeoTiffError('is not a TIFF file');
  const mark = String.fromCharCode(bytes[0], bytes[1]);
  if (mark !== 'II' && mark !== 'MM') throw new GeoTiffError('is not a TIFF file');
  const little = mark === 'II';
  const magic = view.getUint16(2, little);
  if (magic === 43) throw new GeoTiffError('is a BigTIFF, which is not read: use the 1 arc-second DEM (a file under 4 GB)');
  if (magic !== 42) throw new GeoTiffError('is not a TIFF file');
  const ifd = readIfd(view, little);
  const width = ifd.one(256); const height = ifd.one(257);
  const bits = ifd.one(258, 8); const compression = ifd.one(259, 1); const perPixel = ifd.one(277, 1);
  const predictor = ifd.one(317, 1); const format = ifd.one(339, 1);
  if (!width || !height) throw new GeoTiffError('has no image size');
  if (perPixel !== 1) throw new GeoTiffError(`has ${perPixel} bands: an elevation file has one`);
  const float = format === 3 && bits === 32;
  if (!float && !(bits === 16 && (format === 1 || format === 2))) throw new GeoTiffError(`holds ${bits}-bit values of a kind that is not read (32-bit floats or 16-bit integers are)`);
  if (![1, 5, 8, 32946].includes(compression)) throw new GeoTiffError(`uses compression ${compression}, which is not read (none, LZW and Deflate are)`);
  if (![1, 2, 3].includes(predictor) || (predictor === 3 && !float) || (predictor === 2 && float)) throw new GeoTiffError(`uses predictor ${predictor}, which is not read for these values`);
  // Where it is: a scale and a tie point, in degrees.
  const scale = ifd.values(33550); const tie = ifd.values(33922); const keys = ifd.values(34735) ?? [];
  if (!scale || !tie) throw new GeoTiffError('does not say where it is (no georeference)');
  let modelType = null;
  for (let i = 4; i + 3 < keys.length; i += 4) if (keys[i] === 1024) modelType = keys[i + 3];
  if (modelType !== null && modelType !== 2) throw new GeoTiffError('is on a projected grid (metres): a file in latitude and longitude is needed, as the USGS 1 arc-second DEM is');
  const dx = scale[0]; const dy = scale[1];
  const west0 = tie[3] - tie[0] * dx; const north0 = tie[4] + tie[1] * dy;
  if (!(dx > 0 && dy > 0 && dx < 1 && Math.abs(north0) <= 90.01 && Math.abs(west0) <= 360)) throw new GeoTiffError('is not in latitude and longitude');
  const nodataText = ifd.text(42113);
  const nodata = nodataText !== null && nodataText.trim() !== '' && Number.isFinite(Number(nodataText)) ? Number(nodataText) : null;

  // The window asked for, in pixels (pixel (c, r) covers west0 + c·dx … and north0 − r·dy …).
  let c0 = 0; let r0 = 0; let c1 = width; let r1 = height;
  if (bbox) {
    const E = 1e-6; // an edge typed on a post line is that line, whatever the arithmetic makes of it
    c0 = Math.max(0, Math.floor((bbox.west - west0) / dx + E)); c1 = Math.min(width, Math.ceil((bbox.east - west0) / dx - E));
    r0 = Math.max(0, Math.floor((north0 - bbox.north) / dy + E)); r1 = Math.min(height, Math.ceil((north0 - bbox.south) / dy - E));
    if (c1 <= c0 || r1 <= r0) throw new GeoTiffError(`does not cover that area: it covers ${(north0 - height * dy).toFixed(2)}° to ${north0.toFixed(2)}° N, ${west0.toFixed(2)}° to ${(west0 + width * dx).toFixed(2)}° E`);
  }
  const cols = c1 - c0; const rows = r1 - r0;
  if (cols * rows > 40_000_000) throw new GeoTiffError(`is ${cols} × ${rows} posts for that area: too many to work on here; choose a smaller area`);
  const data = new Float32Array(cols * rows).fill(NaN);

  const tiled = ifd.values(324) !== null;
  const tw = tiled ? ifd.one(322) : width; const th = tiled ? ifd.one(323) : ifd.one(278, height);
  const offsets = ifd.values(tiled ? 324 : 273); const counts = ifd.values(tiled ? 325 : 279);
  if (!offsets || !counts) throw new GeoTiffError('has no image data');
  const across = Math.ceil(width / tw);
  const bytesPer = bits / 8;
  for (let i = 0; i < offsets.length; i += 1) {
    const tx = (i % across) * tw; const ty = Math.floor(i / across) * th;
    if (tx >= c1 || tx + tw <= c0 || ty >= r1 || ty + th <= r0) continue;
    const h = tiled ? th : Math.min(th, height - ty);
    if (offsets[i] + counts[i] > bytes.length) throw new GeoTiffError('is cut short (its data runs past the end of the file)');
    const packed = bytes.subarray(offsets[i], offsets[i] + counts[i]);
    const expected = tw * h * bytesPer;
    let raw = compression === 1 ? new Uint8Array(packed) : compression === 5 ? decodeLzw(packed, expected) : await inflate(packed);
    if (raw.length < expected) { const full = new Uint8Array(expected); full.set(raw); raw = full; }
    const values = samples(raw, { width: tw, height: h, bytes: bytesPer, float, predictor, little, signed: format === 2 });
    const x0 = Math.max(tx, c0); const x1 = Math.min(tx + tw, c1); const y0 = Math.max(ty, r0); const y1 = Math.min(ty + h, r1);
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
      const v = values[(y - ty) * tw + (x - tx)];
      data[(y - r0) * cols + (x - c0)] = nodata !== null && v === nodata ? NaN : v;
    }
  }
  return { west: west0 + c0 * dx, north: north0 - r0 * dy, dx, dy, cols, rows, data, nodata };
}
