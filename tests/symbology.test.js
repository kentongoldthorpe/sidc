// The symbol picker's lists (D53): generated from the vendored MIL-STD-2525D tables, and drawable.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSymbology, OUT } from '../tools/build-symbology.mjs';
import { SYMBOL_SETS } from '../src/adapters/ui/symbology-2525d.js';
import { splitSidc, joinSidc, describeSidc, AMPLIFIERS, DEFAULT_SIDC } from '../src/adapters/ui/views/symbol-picker.js';

const ms = createRequire(import.meta.url)('../vendor/milsymbol/milsymbol.js');
const set = (code) => SYMBOL_SETS.find((s) => s.code === code);

describe('symbology tables', () => {
  it('the generated module is what the build makes from the tables (run npm run build:symbology)', () => {
    assert.equal(readFileSync(new URL(`../${OUT}`, import.meta.url), 'utf8'), buildSymbology());
  });
  it('has the land unit entities and both sector modifier lists, with categories', () => {
    const land = set('10');
    assert.equal(land.name, 'Land unit');
    assert.deepEqual(land.entities.find((e) => e[0] === '121100').slice(0, 3), ['121100', 'Infantry', 1]);
    assert.ok(land.entities.find((e) => e[0] === '120500')[1].match(/Armor/i));
    assert.ok(land.modifier1.length > 50 && land.modifier2.length > 50);
    assert.ok(land.modifier1.every(([code, name, cat]) => /^\d\d$/.test(code) && name && cat !== undefined));
  });
  it('leaves control measures out (they are drawn as graphics)', () => assert.equal(set('25'), undefined));
  it('every set has entities with unique codes', () => {
    for (const s of SYMBOL_SETS) {
      assert.ok(s.entities.length > 0, s.name);
      assert.equal(new Set(s.entities.map((e) => e[0])).size, s.entities.length, s.name);
    }
  });
});

describe('SIDC parts', () => {
  it('splits and joins the 20 digits', () => {
    const p = splitSidc('10061002161211000102');
    assert.deepEqual(p, { version: '10', context: '0', identity: '6', set: '10', status: '0', hq: '2', amplifier: '16', entity: '121100', modifier1: '01', modifier2: '02', extras: { modifier1: '', modifier2: '', combine: [], text: '' } });
    assert.equal(joinSidc(p), '10061002161211000102');
    const x = splitSidc('10061000151303000000+c:120400+T:fs');
    assert.deepEqual(x.extras, { modifier1: '', modifier2: '', combine: ['120400'], text: 'FS' });
    assert.equal(joinSidc(x), '10061000151303000000+C:120400+T:FS');
    assert.equal(splitSidc('10061000151303000000+Q:1'), null);
    assert.equal(splitSidc('1006'), null);
  });
  it('names a code from the tables', () => {
    const d = describeSidc(DEFAULT_SIDC);
    assert.equal(d.set, 'Land unit');
    assert.equal(d.entity, 'Infantry');
    assert.equal(d.modifier1, null);
  });
  it('milsymbol draws every land unit modifier 1 and 2 and every amplifier offered', () => {
    const base = splitSidc(DEFAULT_SIDC);
    const draws = (parts) => new ms.Symbol(joinSidc({ ...base, ...parts })).isValid();
    for (const [m] of set('10').modifier1) assert.ok(draws({ modifier1: m }), `modifier 1 ${m}`);
    for (const [m] of set('10').modifier2) assert.ok(draws({ modifier2: m }), `modifier 2 ${m}`);
    for (const [code, amps] of Object.entries(AMPLIFIERS)) {
      const entity = set(code).entities.find((e) => e[0] !== '000000')[0];
      for (const [a] of amps) assert.ok(draws({ set: code, entity, amplifier: a }), `set ${code} amplifier ${a}`);
    }
  });
});

describe('codes restored from 2525D (D58)', () => {
  it('lists Supply (163400): 2525D’s, reserved in Change 1, drawn by milsymbol as the plain bar', () => {
    const land = set('10');
    const i = land.entities.findIndex((e) => e[0] === '163400');
    assert.deepEqual(land.entities[i], ['163400', 'Supply (2525D; reserved in Change 1)', 1, 'Sustainment']);
    assert.ok(land.entities[i - 1][0] < '163400' && land.entities[i + 1][0] > '163400', 'in code order');
    assert.ok(new ms.Symbol('10061000151634000000').isValid());
  });
});
