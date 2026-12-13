import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sheetGroups, groupOf } from '../../../src/adapters/files/sheet-groups.js';

describe('sheet groups (D141)', () => {
  const names = ['COAs', 'AO', 'ORBAT_21', 'Threats', 'TM_MECH_zones', 'TM_MECH_units', 'COA_1_units', 'COA_1_line', 'COA_1_polygon', 'COA_1_point', 'MCOO_line', 'MCOO_polygon', 'MCOO_point', 'Gaps', 'Forecast', 'Light', 'Critical values', 'Config'];
  it('one group per COA, layer and threat model, and one for the weather; the rest stand alone', () => {
    assert.deepEqual(sheetGroups(names).map((g) => [g.label, g.sheets.map((s) => s.label).join(',')]), [
      ['COAs', 'COAs'], ['AO', 'AO'], ['ORBAT_21', 'ORBAT_21'], ['Threats', 'Threats'], ['TM_MECH', 'Zones,Units'],
      ['COA_1', 'Units,Lines,Areas,Points'], ['MCOO', 'Lines,Areas,Points'], ['Gaps', 'Gaps'], ['Weather', 'Forecast,Light,Critical values'], ['Config', 'Config']]);
  });
  it('finds the group of a sheet', () => {
    assert.deepEqual(groupOf(names, 'MCOO_polygon').sheets.map((s) => s.name), ['MCOO_line', 'MCOO_polygon', 'MCOO_point']);
    assert.equal(groupOf(names, 'nope'), null);
  });
});
