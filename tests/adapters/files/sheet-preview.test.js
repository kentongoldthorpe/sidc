// D128: what a row will look like, from its cells, before it is added.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { previewOf, metresOf } from '../../../src/adapters/files/sheet-preview.js';
import { UNIT_COLUMNS, GRAPHIC_COLUMNS, SYSTEM_COLUMNS, TYPE_COLUMNS, GAP_COLUMNS } from '../../../src/adapters/files/workbook.js';

const TYPES = [{ name: 'Types', rows: [TYPE_COLUMNS, ['Tank platoon', 'hostile armor platoon', 'Tank gun x3', '', 't1']] }];

describe('the preview of a row', () => {
  it('a unit: its symbol from words or a code, its name, and the text that goes beside it', () => {
    const p = previewOf('COA_1_units', UNIT_COLUMNS, { label: '1/A', sidc: 'Hostile Armor Platoon', higherFormation: '2-21', task: 'Block AA1', mgrs: '11S NV 4500 2300' });
    assert.deepEqual([p.kind, p.sidc, p.label, p.modifiers], ['symbol', '10061000141205000000', '1/A', { higherFormation: '2-21', staffComments: 'Block AA1' }]);
    assert.deepEqual(p.rows.map((r) => r[0]), ['label', 'sidc', 'higherFormation', 'task', 'mgrs'], 'the filled cells, in the sheet\'s order');
    assert.equal(previewOf('ORBAT_21', UNIT_COLUMNS, { sidc: '10031000001211000000' }).sidc, '10031000001211000000');
  });
  it('a unit of a type takes the type\'s symbol; a type that is not there, or words that cannot be read, are said', () => {
    assert.deepEqual([previewOf('COA_1_units', UNIT_COLUMNS, { label: '1/A', type: 'tank platoon' }, TYPES).sidc, previewOf('COA_1_units', UNIT_COLUMNS, { type: 'Tank platoon' }, TYPES).from], ['10061000141205000000', 'type']);
    assert.match(previewOf('COA_1_units', UNIT_COLUMNS, { type: 'Mortar section' }, TYPES).problem, /"Mortar section" is not in the Types sheet/);
    const bad = previewOf('Types', TYPE_COLUMNS, { name: 'X', sidc: 'hostile tnak' });
    assert.deepEqual([bad.kind, /"tnak"/.test(bad.problem)], ['fields', true]);
  });
  it('a line and an area: their points and how far across; too few points is said', () => {
    const line = previewOf('COA_1_line', GRAPHIC_COLUMNS.line, { label: 'PL RED', kind: 'PL', points: '11S NV 4000 2500; 11S NV 5000 2500' });
    assert.deepEqual([line.kind, line.closed, line.points.length], ['shape', false, 2]);
    assert.ok(Math.abs(line.span - 10000) < 50, String(line.span)); // four-digit grids: 10 km apart
    assert.equal(previewOf('COA_1_polygon', GRAPHIC_COLUMNS.polygon, { points: '11S NV 4400 2800; 11S NV 4600 2800; 11S NV 4500 2900' }).closed, true);
    assert.match(previewOf('COA_1_polygon', GRAPHIC_COLUMNS.polygon, { points: '11S NV 4400 2800; 11S NV 4600 2800' }).problem, /an area needs 3 or more/);
    assert.match(previewOf('COA_1_line', GRAPHIC_COLUMNS.line, { points: 'somewhere; else' }).problem, /^points: /);
  });
  it('a point, a ring, a sector and a system\'s reach', () => {
    assert.equal(previewOf('COA_1_point', GRAPHIC_COLUMNS.point, { label: 'CP 1', mgrs: '11S NV 4500 2400' }).kind, 'place');
    assert.deepEqual((({ kind, radius, minRadius, arc, bearing }) => [kind, radius, minRadius, arc, bearing])(previewOf('COA_1_ring', GRAPHIC_COLUMNS.ring, { center: '11S NV 4500 2300', radius: '4000', minRadius: '400', bearing: '270', arc: '90' })), ['ring', 4000, 400, 90, 270]);
    assert.deepEqual((({ kind, radius, arc }) => [kind, radius, arc])(previewOf('Systems', SYSTEM_COLUMNS, { name: 'Tank gun', role: 'direct', maxRange: '4 km' })), ['ring', 4000, 360]);
    assert.equal(previewOf('Systems', SYSTEM_COLUMNS, { name: 'Tank gun' }).kind, 'fields', 'no range yet: its cells only');
  });
  it('any other sheet: the cells that are filled in; nothing filled in: empty', () => {
    assert.deepEqual(previewOf('Gaps', GAP_COLUMNS, { gap: 'No times', status: 'open' }), { kind: 'fields', rows: [['gap', 'No times'], ['status', 'open']] });
    assert.equal(previewOf('Gaps', GAP_COLUMNS, { gap: '  ' }).kind, 'empty');
  });
  it('reads a range as the Systems sheet does', () => {
    assert.deepEqual([metresOf('4 km'), metresOf('7.2km'), metresOf('400'), metresOf('1,500 m'), metresOf('far'), metresOf('')], [4000, 7200, 400, 1500, null, null]);
  });
});
