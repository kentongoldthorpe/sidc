// D125: a unit's symbol written in plain words becomes its 20-digit code.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { symbolFromWords, isSymbolWords, SYMBOL_WORDS } from '../../src/domain/symbol-words.js';
import { parseSidc } from '../../src/domain/sidc.js';

const code = (text) => { const r = symbolFromWords(text); assert.ok(r.ok, `${text}: ${r.reason}`); return r.sidc; };

describe('a symbol in words', () => {
  it('reads side, kind and size in any order and case', () => {
    assert.equal(code('hostile armor platoon'), '10061000141205000000');
    assert.equal(code('Platoon, Armor, HOSTILE'), '10061000141205000000');
    assert.equal(code('friendly infantry company'), '10031000151211000000');
    assert.equal(code('enemy mech infantry bn'), '10061000161211020000');
    assert.equal(code('friendly mortar section'), '10031000131308000000');
  });
  it('marks a headquarters, takes a kind of two words before one of them, and a rocket unit by its modifier', () => {
    assert.equal(code('hostile mech infantry battalion hq'), '10061002161211020000');
    assert.equal(code('hostile sp artillery battery'), '10061000151303010000');
    assert.equal(code('hostile rocket artillery battalion'), '10061000161303004100');
    assert.equal(code('hostile air defense battery'), '10061000151301000000');
  });
  it('needs only a side: no kind is a plain frame, no size is none', () => {
    assert.equal(code('hostile'), '10061000000000000000');
    assert.equal(code('friendly brigade hq'), '10031002180000000000');
  });
  it('gives a code the domain accepts for every word on its lists', () => {
    for (const side of SYMBOL_WORDS.sides) for (const kind of SYMBOL_WORDS.kinds) for (const size of SYMBOL_WORDS.sizes) {
      const sidc = code(`${side} ${kind} ${size}`);
      assert.match(sidc, /^\d{20}$/);
      assert.doesNotThrow(() => parseSidc(sidc));
    }
  });
  it('names the word it does not know, a missing side, and two of a thing', () => {
    assert.match(symbolFromWords('hostile tnak platoon').reason, /"tnak" is not a word for a symbol/);
    assert.match(symbolFromWords('armor platoon').reason, /does not say whose it is/);
    assert.match(symbolFromWords('hostile friendly armor').reason, /two sides/);
    assert.match(symbolFromWords('hostile platoon company').reason, /two sizes/);
    assert.match(symbolFromWords('hostile armor mortar').reason, /two kinds/);
  });
  it('tells words from a code', () => {
    assert.equal(isSymbolWords('hostile armor'), true);
    assert.equal(isSymbolWords('10061000141205000000'), false);
    assert.equal(isSymbolWords(''), false);
  });
});
