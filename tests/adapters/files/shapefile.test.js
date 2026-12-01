// Reading the USGS topo map vector zips (D72): shapefile lines and areas with their attributes.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { writeZip } from '../../../src/adapters/exchange/zip.js';
import { readTopoZip, readShp, readDbf, ShapefileError, sheetUrl } from '../../../src/adapters/files/shapefile.js';
import { shp, dbf } from '../../support/shapefile-fixture.js';

const sheet = () => writeZip([
  { name: 'Shape/CellGrid_7_5Minute.shp', data: shp(5, [[[[-116.75, 35.25], [-116.625, 35.25], [-116.625, 35.375], [-116.75, 35.375], [-116.75, 35.25]]]]) },
  { name: 'Shape/CellGrid_7_5Minute.dbf', data: dbf(['CELL_NAME', 'STATE_ALPH'], [['Fort Irwin', 'CA']]) },
  { name: 'Shape/Trans_RoadSegment.shp', data: shp(3, [[[[-116.7, 35.3], [-116.69, 35.31]]], [[[-116.69, 35.31], [-116.68, 35.31]], [[-116.6, 35.3], [-116.59, 35.3]]]]) },
  { name: 'Shape/Trans_RoadSegment.dbf', data: dbf(['name', 'tnmfrc'], [['Fort Irwin Rd', 2], ['Cottontail Ln', 4]]) },
  { name: 'Shape/NHDFlowline.shp', data: shp(3, [[[[-116.7, 35.35], [-116.65, 35.36]]]]) },
  { name: 'Shape/NHDFlowline.dbf', data: dbf(['FType', 'FCode'], [[460, 46007]]) },
  { name: 'Shape/NHDWaterbody.shp', data: shp(5, [[[[-116.66, 35.27], [-116.64, 35.27], [-116.64, 35.29], [-116.66, 35.27]]]]) },
  { name: 'Shape/NHDWaterbody.dbf', data: dbf(['FType', 'FCode', 'AreaSqKm'], [[361, 36100, '1.25']]) },
]);

describe('a topo map vector zip', () => {
  it('gives the sheet, its roads with their class, its streams and water bodies with their codes', async () => {
    const t = await readTopoZip(sheet());
    assert.deepEqual(t.cells, [{ name: 'Fort Irwin', state: 'CA', west: -116.75, south: 35.25, east: -116.625, north: 35.375 }]);
    assert.deepEqual(t.roads.map((r) => [r.frc, r.points.length]), [[2, 2], [4, 2], [4, 2]], 'a road in two parts is two lines');
    assert.deepEqual(t.roads[0].points, [[-116.7, 35.3], [-116.69, 35.31]]);
    assert.deepEqual(t.flowlines.map((f) => [f.ftype, f.fcode]), [[460, 46007]]);
    assert.deepEqual(t.waterbodies.map((w) => [w.ftype, w.km2, w.rings[0].length]), [[361, 1.25, 4]]);
    assert.deepEqual(t.waterAreas, []);
    assert.equal(t.sheet.name, 'Fort Irwin');
    assert.equal(sheetUrl({ name: 'West of Red Pass Lake', state: 'CA' }), 'https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_West_of_Red_Pass_Lake_CA_7_5_Min_Shape.zip');
  });
  it('says what is wrong with a file that is not one', async () => {
    const why = async (bytes) => { try { await readTopoZip(bytes); return ''; } catch (e) { assert.ok(e instanceof ShapefileError); return e.message; } };
    assert.match(await why(new Uint8Array(100)), /not a zip/);
    assert.match(await why(writeZip([{ name: 'readme.txt', data: 'hello' }])), /not a USGS topo map vector zip/);
    assert.throws(() => readShp(new Uint8Array(200)), ShapefileError);
    assert.deepEqual(readDbf(dbf(['A', 'B'], [['x', 'y']]), ['b']), [{ B: 'y' }]);
  });
});
