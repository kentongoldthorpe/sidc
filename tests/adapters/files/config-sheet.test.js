import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { configRows, readConfigRows, configChoices, lookFrom, CONFIG_COLUMNS, LOOK_SETTINGS } from '../../../src/adapters/files/config-sheet.js';
import { columnChoices } from '../../../src/adapters/files/sheet-choices.js';
import { createMemoryPrefs } from '../../../src/adapters/ui/prefs.js';

const asRead = (rows) => rows.slice(1).map((r, i) => ({ line: i + 2, cells: Object.fromEntries(rows[0].map((h, c) => [h, String(r[c] ?? '')])) }));
const SETTINGS = { marking: { text: 'SECRET', color: '#c8102e' } };

describe('the Config sheet (D121)', () => {
  it('writes the marking and the look, one setting per row, each saying what it does and takes', () => {
    const rows = configRows(SETTINGS, { symbolScale: 150, taskNames: false, baseLayer: 'usgsImagery' });
    assert.deepEqual(rows[0], CONFIG_COLUMNS);
    const value = (name) => rows.find((r) => r[0] === name)[1];
    assert.equal(value('classification'), 'SECRET');
    assert.equal(value('classification colour'), '#c8102e');
    assert.equal(value('symbol size'), '150');
    assert.equal(value('task names'), 'no');
    assert.equal(value('task letters'), 'yes', 'not given: the usual');
    assert.equal(value('base map'), 'usgsImagery');
    assert.equal(rows.length, 3 + LOOK_SETTINGS.length);
    assert.ok(rows.slice(1).every((r) => r[2].length > 10));
    assert.equal(value('base map opacity'), '100');
    assert.equal(configRows(SETTINGS, { baseOpacity: 55 }).find((r) => r[0] === 'base map opacity')[1], '100', 'a value it does not take: the usual');
  });

  it('reads back what it wrote, as the browser keeps it', () => {
    const look = { symbolScale: 150, mapLabels: false, taskLetters: true, taskNames: false, baseLayer: 'osm', reliefUnder: true, baseOpacity: 60, mgrsGrid: true, slidesGrid: 'mgrs', slidesBackground: 'map', slidesLegend: false, slidesNorthArrow: true, slidesAsOnMap: false };
    const read = readConfigRows(asRead(configRows(SETTINGS, look)));
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.look, look);
    assert.deepEqual(read.marking, { text: 'SECRET', color: '#c8102e' });
  });

  it('reads yes and no loosely, leaves an empty value alone, and names what it cannot read', () => {
    const read = readConfigRows(asRead([CONFIG_COLUMNS, ['Task Letters', 'N'], ['slide grid', 'MGRS'], ['symbol size', ''], ['symbol size', '100'], ['base map', 'bing'], ['font', 'big']]));
    assert.deepEqual(read.look, { taskLetters: false, slidesGrid: 'mgrs' });
    assert.deepEqual(read.problems.map((p) => [p.row, p.column]), [[5, 'setting'], [6, 'value'], [7, 'setting']]);
  });

  it('reads the look from the browser, and says what a setting takes', () => {
    const prefs = createMemoryPrefs();
    prefs.set('symbolScale', 200);
    const look = lookFrom(prefs);
    assert.equal(look.symbolScale, 200);
    assert.equal(look.baseLayer, 'grid');
    assert.deepEqual(configChoices('slide grid'), ['latlng', 'mgrs', 'none']);
    assert.deepEqual(configChoices('Task names'), ['yes', 'no']);
    assert.equal(configChoices('classification'), null);
    const sheets = [{ name: 'Config', rows: configRows(SETTINGS) }];
    assert.deepEqual(columnChoices('Config', 'value', sheets, sheets[0].rows.find((r) => r[0] === 'slide grid')), ['latlng', 'mgrs', 'none']);
    assert.equal(columnChoices('Config', 'value', sheets, sheets[0].rows[1]), null);
  });
});
