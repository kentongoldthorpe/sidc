// Shapefile parts for tests (D72): a .shp of lines or areas, and a .dbf of text fields.

/** A .shp of one kind (3 lines, 5 areas): each shape is its parts, each part its points. */
export function shp(type, shapes) {
  const records = shapes.map((parts) => {
    const points = parts.flat();
    const b = new Uint8Array(44 + parts.length * 4 + points.length * 16); const v = new DataView(b.buffer);
    v.setInt32(0, type, true);
    const xs = points.map((p) => p[0]); const ys = points.map((p) => p[1]);
    [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].forEach((x, i) => v.setFloat64(4 + i * 8, x, true));
    v.setInt32(36, parts.length, true); v.setInt32(40, points.length, true);
    let start = 0; parts.forEach((part, i) => { v.setInt32(44 + i * 4, start, true); start += part.length; });
    points.forEach((p, i) => { v.setFloat64(44 + parts.length * 4 + i * 16, p[0], true); v.setFloat64(44 + parts.length * 4 + i * 16 + 8, p[1], true); });
    return b;
  });
  const out = new Uint8Array(100 + records.reduce((n, r) => n + 8 + r.length, 0)); const v = new DataView(out.buffer);
  v.setInt32(0, 9994, false); v.setInt32(28, 1000, true); v.setInt32(32, type, true);
  let at = 100;
  records.forEach((r, i) => { v.setInt32(at, i + 1, false); v.setInt32(at + 4, r.length / 2, false); out.set(r, at + 8); at += 8 + r.length; });
  return out;
}
/** A .dbf of text fields. */
export function dbf(fields, rows) {
  const width = 24; const headerLength = 32 + fields.length * 32 + 1; const recordLength = 1 + fields.length * width;
  const out = new Uint8Array(headerLength + rows.length * recordLength).fill(32); const v = new DataView(out.buffer);
  out.fill(0, 0, headerLength); out[0] = 3; v.setUint32(4, rows.length, true); v.setUint16(8, headerLength, true); v.setUint16(10, recordLength, true);
  fields.forEach((f, i) => { [...f].forEach((ch, j) => { out[32 + i * 32 + j] = ch.charCodeAt(0); }); out[32 + i * 32 + 11] = 67; out[32 + i * 32 + 16] = width; });
  out[headerLength - 1] = 0x0d;
  rows.forEach((row, r) => row.forEach((value, i) => [...String(value)].forEach((ch, j) => { out[headerLength + r * recordLength + 1 + i * width + j] = ch.charCodeAt(0); })));
  return out;
}

