// Reading a battle book (D64): organisation charts and equipment tables from the text of its pages
// (fixtures: the PDF.js text items of pages of the Olvana battle book), and an order of battle from them.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseOrgChart, parseToePage, pageTitle, readBook, buildOrbat, unitKey } from '../../src/domain/battle-book.js';
import { dictionaryFor } from '../../src/domain/battle-book-symbols.js';

const page = (n) => JSON.parse(readFileSync(new URL(`../fixtures/battle-book/p${n}.json`, import.meta.url), 'utf8'));
const book = readBook([52, 64, 74, 80, 82, 83, 86, 101, 105].map((number) => ({ number, items: page(number) })));

describe('reading the pages', () => {
  it('finds an organisation chart by its two-line labels with echelon marks', () => {
    const c = parseOrgChart(page(52));
    assert.equal(c.title, 'Combined Arms Brigade (Medium)');
    assert.deepEqual([c.top.name, c.top.parent, c.top.echelon], ['Medium', 'CA-Bde', 'bde']);
    assert.equal(c.units.length, 67);
    const rec = c.units.find((u) => unitKey(u) === 'REC|CA-Bn');
    assert.equal(rec.echelon, 'plt', 'the ••• above it');
  });
  it('reads an equipment table (names, counts, personnel) and its title', () => {
    const t = parseToePage(page(74));
    assert.equal(t.title, 'Rifle Company (Medium)');
    assert.deepEqual(t.equipment[0], { name: 'IFV, ZBL-08', count: 14 });
    assert.equal(t.personnel, 181);
    assert.equal(pageTitle(page(83)), 'Anti-armor, Wheeled (FA Bde)');
    assert.equal(parseToePage(page(52)), null, 'a chart is not a table');
  });
  it('reads a book: charts, and equipment pages by title (a repeated title numbered)', () => {
    assert.deepEqual(book.charts.map((c) => [c.page, c.type]), [[52, 'Medium CA-Bde'], [64, 'CA-Bn CA-Bde']]);
    assert.ok('Anti-armor, Wheeled (FA Bde)' in book.toes && 'Anti-armor, Wheeled (FA Bde) (2)' in book.toes);
    assert.equal(book.toes['Anti-armor, Wheeled (FA Bde) (2)'].equipment[0].name, 'AG, ZTL-11 (105mm)');
  });
});

describe('an order of battle from the brigade chart', () => {
  const chart = book.charts[0].chart;
  const { units, types, unknown } = buildOrbat(chart, { name: '21 MECH APC BDE', number: '21', dictionary: dictionaryFor('Medium CA-Bde'), toes: book.toes });
  const byLabel = Object.fromEntries(units.map((u) => [u.label, u]));
  it('names battalions left to right and their units after them; the HQ under the brigade', () => {
    assert.equal(units.length, 67);
    assert.deepEqual(unknown, []);
    assert.deepEqual(units.filter((u) => u.modifiers.higherFormation === '21 MECH APC BDE').map((u) => u.label),
      ['1-21 SSB', '2-21 CA BN', '3-21 CA BN', '4-21 CA BN', '5-21 CA BN', '6-21 REC BN', '7-21 FA BN', '8-21 AD BN', '9-21 OSB', 'HQ/21 MECH APC BDE']);
    assert.equal(byLabel['4/2-21'].modifiers.higherFormation, '2-21 CA BN');
    assert.equal(byLabel['TAP/7-21'].modifiers.higherFormation, '7-21 FA BN');
  });
  it('takes each unit’s symbol from the dictionary, its echelon from the chart, its equipment from its page', () => {
    assert.equal(byLabel['1/2-21'].sidc, '10061000151211005851');
    assert.equal(byLabel['REC/2-21'].sidc.slice(8, 10), '14', 'a platoon');
    assert.equal(byLabel['2-21 CA BN'].sidc.slice(8, 10), '16');
    // Each equipment page is a unit type (D66): its units name it and carry no equipment of their own.
    const typeOf = (label) => types.find((t) => t.name === byLabel[label].template);
    assert.equal(byLabel['1/2-21'].details, undefined);
    assert.deepEqual(typeOf('1/2-21').details.equipment[0], { name: 'IFV, ZBL-08', count: 14 });
    assert.equal(typeOf('1/2-21').details.strength, '181 pers');
    assert.equal(typeOf('5/7-21').details.equipment[0].name, 'AG, ZTL-11 (105mm)');
    assert.equal(byLabel['1/2-21'].template, byLabel['2/2-21'].template, 'the companies of a battalion are of one type');
    assert.equal(byLabel['1/2-21'].template, byLabel['1/3-21'].template, 'and of the next battalion');
    assert.equal(new Set(types.map((t) => t.name)).size, types.length);
    assert.ok(types.length < units.length / 2, `${types.length} types for ${units.length} units`);
  });
  it('lists the labels it has no symbol for', () => {
    const r = buildOrbat(chart, { name: 'X', number: '9', dictionary: {}, toes: {} });
    assert.equal(r.unknown.length, 43);
    assert.equal(r.units[0].sidc, null);
  });
});
