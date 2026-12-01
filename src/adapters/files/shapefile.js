// Reading the USGS topo map vector data (D72): one zip of shapefiles per 7.5-minute map sheet
// ("VECTOR_Fort_Irwin_CA_7_5_Min_Shape.zip", about 1 MB), holding the sheet's streams, water bodies
// and roads in latitude and longitude. Only what is used is read: lines and areas (.shp) with their
// attributes (.dbf), from the layers named below.
//
//   readTopoZip(bytes) → Promise<{ sheet, cells, roads, flowlines, waterbodies, waterAreas }>
//     cells: the sheet and its neighbours [{ name, state, west, south, east, north }]; sheet: the one this zip is of
//     roads: [{ points: [[lng, lat], …], frc }]          flowlines: [{ points, ftype, fcode }]
//     waterbodies, waterAreas: [{ rings: [[[lng, lat], …], …], ftype, fcode, km2 }]
//   Throws ShapefileError with a message to show.

export class ShapefileError extends Error {}
const MAX_PART = 64 * 1024 * 1024;

async function inflateRaw(bytes) {
  if (typeof DecompressionStream !== 'function') throw new ShapefileError('cannot be unpacked by this browser');
  const out = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  if (out.length > MAX_PART) throw new ShapefileError('holds a file too large to read here');
  return out;
}

/** A zip's entries by name: Map<name, () => Promise<Uint8Array>>. */
export function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i -= 1) if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new ShapefileError('is not a zip file');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries = new Map();
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n += 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new ShapefileError('is a damaged zip file');
    const method = view.getUint16(at + 10, true); const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true); const extra = view.getUint16(at + 30, true); const comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extra + comment;
    entries.set(name, async () => {
      if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw new ShapefileError(`is damaged (${name})`);
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const body = bytes.subarray(start, start + size);
      if (method === 0) return body;
      if (method !== 8) throw new ShapefileError(`uses a compression that is not read (${name})`);
      return inflateRaw(body);
    });
  }
  return entries;
}

/** The lines or areas of a .shp: [{ parts: [[[x, y], …], …], bbox: [west, south, east, north] } | null], one per record. */
export function readShp(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 100 || view.getInt32(0, false) !== 9994) throw new ShapefileError('holds a shapefile that is not one');
  const out = [];
  let at = 100;
  while (at + 12 <= bytes.length) {
    const length = view.getInt32(at + 4, false) * 2;
    const type = view.getInt32(at + 8, true) % 10; // 3 line, 5 area (13/15 with heights, 23/25 with measures)
    const body = at + 8;
    at = body + length;
    if (at > bytes.length) break;
    if (type !== 3 && type !== 5) { out.push(null); continue; }
    const bbox = [view.getFloat64(body + 4, true), view.getFloat64(body + 12, true), view.getFloat64(body + 20, true), view.getFloat64(body + 28, true)];
    const nParts = view.getInt32(body + 36, true); const nPoints = view.getInt32(body + 40, true);
    const starts = []; for (let i = 0; i < nParts; i += 1) starts.push(view.getInt32(body + 44 + i * 4, true));
    const pts = body + 44 + nParts * 4;
    if (pts + nPoints * 16 > bytes.length) throw new ShapefileError('holds a shapefile that is cut short');
    const parts = starts.map((s, i) => {
      const stop = i + 1 < nParts ? starts[i + 1] : nPoints;
      const part = [];
      for (let p = s; p < stop; p += 1) part.push([view.getFloat64(pts + p * 16, true), view.getFloat64(pts + p * 16 + 8, true)]);
      return part;
    });
    out.push({ parts, bbox });
  }
  return out;
}

/** The rows of a .dbf as text: [{ FIELD: 'value' }] (only the fields asked for, when given). */
export function readDbf(bytes, wanted = null) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 33) throw new ShapefileError('holds an attribute table that is cut short');
  const count = view.getUint32(4, true); const headerLength = view.getUint16(8, true); const recordLength = view.getUint16(10, true);
  const fields = [];
  let offset = 1;
  for (let at = 32; at + 32 <= headerLength && bytes[at] !== 0x0d; at += 32) {
    let name = ''; for (let i = 0; i < 11 && bytes[at + i]; i += 1) name += String.fromCharCode(bytes[at + i]);
    const length = bytes[at + 16];
    fields.push({ name, offset, length });
    offset += length;
  }
  const use = wanted ? fields.filter((f) => wanted.some((w) => w.toLowerCase() === f.name.toLowerCase())) : fields;
  const decoder = new TextDecoder('latin1');
  const rows = [];
  for (let r = 0; r < count; r += 1) {
    const at = headerLength + r * recordLength;
    if (at + recordLength > bytes.length) break;
    const row = {};
    for (const f of use) row[f.name.toUpperCase()] = decoder.decode(bytes.subarray(at + f.offset, at + f.offset + f.length)).trim();
    rows.push(row);
  }
  return rows;
}

const LAYERS = Object.freeze({ cells: 'CellGrid_7_5Minute', roads: 'Trans_RoadSegment', flowlines: 'NHDFlowline', waterbodies: 'NHDWaterbody', waterAreas: 'NHDArea' });

/** One map sheet's zip. */
export async function readTopoZip(bytes) {
  const entries = unzip(bytes);
  const find = (layer, ext) => [...entries.keys()].find((n) => n.toLowerCase().endsWith(`/${layer.toLowerCase()}.${ext}`) || n.toLowerCase() === `${layer.toLowerCase()}.${ext}`);
  if (!find(LAYERS.roads, 'shp') && !find(LAYERS.flowlines, 'shp')) throw new ShapefileError('is not a USGS topo map vector zip (it has no Trans_RoadSegment or NHDFlowline shapefile): pick "US Topo Map Vector, Shapefile" for the 7.5-minute sheets');
  const layer = async (name, fields) => {
    const shp = find(name, 'shp'); const dbf = find(name, 'dbf');
    if (!shp || !dbf) return [];
    const shapes = readShp(await entries.get(shp)());
    const rows = readDbf(await entries.get(dbf)(), fields);
    return shapes.map((s, i) => (s ? { ...s, row: rows[i] ?? {} } : null)).filter(Boolean);
  };
  const cells = (await layer(LAYERS.cells, ['CELL_NAME', 'STATE_ALPH'])).map((c) => ({ name: c.row.CELL_NAME, state: c.row.STATE_ALPH, west: c.bbox[0], south: c.bbox[1], east: c.bbox[2], north: c.bbox[3] }));
  const roads = (await layer(LAYERS.roads, ['tnmfrc'])).flatMap((r) => r.parts.map((points) => ({ points, frc: Number(r.row.TNMFRC) || 0 })));
  const flowlines = (await layer(LAYERS.flowlines, ['FType', 'FCode'])).flatMap((r) => r.parts.map((points) => ({ points, ftype: Number(r.row.FTYPE) || 0, fcode: Number(r.row.FCODE) || 0 })));
  const areas = async (name) => (await layer(name, ['FType', 'FCode', 'AreaSqKm'])).map((r) => ({ rings: r.parts, ftype: Number(r.row.FTYPE) || 0, fcode: Number(r.row.FCODE) || 0, km2: Number(r.row.AREASQKM) || 0 }));
  // The sheet itself is the cell in the middle of those listed (it comes with its eight neighbours).
  const cx = (Math.min(...cells.map((c) => c.west)) + Math.max(...cells.map((c) => c.east))) / 2; const cy = (Math.min(...cells.map((c) => c.south)) + Math.max(...cells.map((c) => c.north))) / 2;
  const sheet = cells.find((c) => c.west <= cx && c.east >= cx && c.south <= cy && c.north >= cy) ?? cells[0] ?? null;
  return { sheet, cells, roads, flowlines, waterbodies: await areas(LAYERS.waterbodies), waterAreas: await areas(LAYERS.waterAreas) };
}

/** A sheet's zip, as the National Map names it, and where it is downloaded from. */
export const sheetFile = (cell) => `VECTOR_${cell.name.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}_${cell.state}_7_5_Min_Shape.zip`;
export const sheetUrl = (cell) => `https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/${cell.state}/Shape/${sheetFile(cell)}`;
