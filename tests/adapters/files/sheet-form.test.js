// D127: the entry form of the Sheets workspace: what each column is called, an example, what it takes.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formFields, formRow } from '../../../src/adapters/files/sheet-form.js';
import { UNIT_COLUMNS, GRAPHIC_COLUMNS, SYSTEM_COLUMNS, COA_COLUMNS, TYPE_COLUMNS, ORBAT_COLUMNS, GAP_COLUMNS, EVENT_COLUMNS, AO_COLUMNS, planWorkbook } from '../../../src/adapters/files/workbook.js';

const by = (fields) => Object.fromEntries(fields.map((x) => [x.column, x]));

describe('the entry form of a sheet', () => {
  it('has a field for every column a person fills in, in the sheet\'s order, each with an example and what it takes', () => {
    for (const [name, columns] of [['COA_1_units', UNIT_COLUMNS], ['COA_1_line', GRAPHIC_COLUMNS.line], ['COA_1_polygon', GRAPHIC_COLUMNS.polygon], ['COA_1_point', GRAPHIC_COLUMNS.point], ['COA_1_ring', GRAPHIC_COLUMNS.ring],
      ['Systems', SYSTEM_COLUMNS], ['Types', TYPE_COLUMNS], ['ORBAT_21_BDE', ORBAT_COLUMNS], ['Gaps', GAP_COLUMNS], ['Events', EVENT_COLUMNS], ['AO', AO_COLUMNS]]) {
      const fields = formFields(name, columns);
      assert.deepEqual(fields.map((x) => x.column), columns.filter((c) => c !== 'id'), name);
      for (const x of fields) assert.ok(x.title && x.example && x.what && x.takes, `${name} ${x.column}`);
    }
  });
  it('leaves out what the app fills in, and says what is needed', () => {
    assert.deepEqual(formFields('COAs', COA_COLUMNS).map((x) => x.column).slice(0, 4), ['name', 'type', 'slides', 'description']);
    assert.deepEqual(formFields('COA_1_units', UNIT_COLUMNS).filter((x) => x.needed).map((x) => x.column), ['mgrs']);
    assert.deepEqual(formFields('Systems', SYSTEM_COLUMNS).filter((x) => x.needed).map((x) => x.column), ['name', 'role', 'maxRange']);
    assert.equal(by(formFields('ORBAT_21_BDE', ORBAT_COLUMNS)).label.needed, true);
  });
  it('a sheet it has no words for still gets a plain field per column', () => {
    assert.deepEqual(formFields('Light', ['forecast', 'date', 'sunrise']).map((x) => [x.column, x.title, x.takes]), [['forecast', 'forecast', 'Text'], ['date', 'date', 'Text'], ['sunrise', 'sunrise', 'Text']]);
  });
  it('every example is one the sheet reads: a row of examples has no problems', () => {
    const newId = (p) => `${p}-x`;
    const row = (name, columns, skip = []) => formRow(columns, Object.fromEntries(formFields(name, columns).filter((x) => !skip.includes(x.column)).map((x) => [x.column, x.example])));
    const sheets = [
      { name: 'Systems', rows: [SYSTEM_COLUMNS, row('Systems', SYSTEM_COLUMNS), ['ATGM', 'direct', 5000]] },
      { name: 'Types', rows: [TYPE_COLUMNS, row('Types', TYPE_COLUMNS)] },
      { name: 'COA_1_units', rows: [UNIT_COLUMNS, row('COA_1_units', UNIT_COLUMNS, ['lat', 'lng'])] },
      { name: 'COA_1_line', rows: [GRAPHIC_COLUMNS.line, row('COA_1_line', GRAPHIC_COLUMNS.line)] },
      { name: 'COA_1_polygon', rows: [GRAPHIC_COLUMNS.polygon, row('COA_1_polygon', GRAPHIC_COLUMNS.polygon)] },
      { name: 'COA_1_point', rows: [GRAPHIC_COLUMNS.point, row('COA_1_point', GRAPHIC_COLUMNS.point, ['lat', 'lng'])] },
      { name: 'COA_1_ring', rows: [GRAPHIC_COLUMNS.ring, row('COA_1_ring', GRAPHIC_COLUMNS.ring, ['minRadius', 'bearing', 'arc']), formRow(GRAPHIC_COLUMNS.ring, { ...Object.fromEntries(formFields('COA_1_ring', GRAPHIC_COLUMNS.ring).map((x) => [x.column, x.example])), kind: 'SECT' })] },
      { name: 'Gaps', rows: [GAP_COLUMNS, row('Gaps', GAP_COLUMNS)] },
      { name: 'Events', rows: [EVENT_COLUMNS, row('Events', EVENT_COLUMNS)] },
    ];
    assert.deepEqual(planWorkbook(sheets, { newId, fileName: 'x.xlsx' }).problems, []);
  });
  it('makes a row with each value under its column', () => {
    assert.deepEqual(formRow(['name', 'role', 'maxRange', 'id'], { maxRange: ' 4 km ', name: 'Tank gun' }), ['Tank gun', '', '4 km', '']);
    assert.deepEqual(formRow(['facing', 'sidc'], { facing: '270', sidc: '10061000141205000000' }), [270, '10061000141205000000']);
  });
});
