// The real renderer against the vendored milsymbol bundle (asSVG needs no DOM).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { MilsymbolRenderer } from '../../../src/adapters/rendering/milsymbol-renderer.js';
import { describeSymbolRendererContract } from '../../contracts/symbol-renderer.contract.js';

const ms = createRequire(import.meta.url)('../../../vendor/milsymbol/milsymbol.js');
const make = () => new MilsymbolRenderer(ms);

describeSymbolRendererContract('MilsymbolRenderer', make, {
  validSidc: '10031000001211000000',   // friendly infantry
  invalidSidc: '10031000009999990000', // unknown entity
});

describe('MilsymbolRenderer specifics', () => {
  for (const [name, sidc] of [
    ['hostile armour (2525D)', '10061000001205000000'],
    ['friendly infantry (2525E, 30 digits)', '130310000016110000000000000000'],
    ['friendly infantry (2525C)', 'SFGPUCI----D---'],
    ['2525C with * placeholders', 'SHGPUCAA--*****'],
  ]) {
    it(`recognises ${name}`, () => assert.equal(make().render(sidc, {}).valid, true));
  }

  it('gives the label a white edge only when asked (labelMask), and draws no box that could cover a neighbour', () => {
    const plain = make().render('10061000001211000000', { label: '1/2-21', modifiers: { higherFormation: '2-21' } });
    const masked = make().render('10061000001211000000', { label: '1/2-21', modifiers: { higherFormation: '2-21' }, labelMask: true });
    assert.equal(plain.svg.includes('#ffffff'), false);
    const texts = masked.svg.match(/<text\b[^>]*>/g);
    assert.equal(texts.length, 2);
    for (const t of texts) assert.match(t, /fill="black"[^>]* stroke="#ffffff" stroke-width="11" stroke-linejoin="round" paint-order="stroke">$/);
    assert.equal(/<(path|rect)[^>]*#ffffff/.test(masked.svg), false, 'no white shape');
    assert.deepEqual([masked.width, masked.height, masked.anchor], [plain.width, plain.height, plain.anchor]);
    assert.equal(make().render('10061000001211000000', { labelMask: true }).svg.includes('#ffffff'), false, 'no label, nothing white');
  });

  it('treats an unknown symbol set as invalid even though milsymbol alone accepts it', () => {
    const r = make().render('10039900000000000000', {});
    assert.equal(r.valid, false);
    assert.ok(r.warnings.some((w) => /symbol set/i.test(w)));
  });

  it('explains each part milsymbol could not recognise', () => {
    const { warnings } = make().render('99999999999999999999', {});
    assert.ok(warnings.some((w) => /icon/i.test(w)) && warnings.some((w) => /affiliation/i.test(w)));
  });

  it('draws the direction-of-movement arrow when direction is set', () => {
    const plain = make().render('10031000001211000000', {}).svg;
    assert.notEqual(make().render('10031000001211000000', { modifiers: { direction: 90 } }).svg, plain);
  });

  it('requires the milsymbol library to be injected', () => {
    assert.throws(() => new MilsymbolRenderer(undefined), TypeError);
  });
});

describe('MilsymbolRenderer: the app extension (D54)', () => {
  const FA = '10061000151303000000';
  it('draws custom modifiers, combined icons and text, each differently from the plain code', () => {
    const r = make();
    const plain = r.render(FA, {}).svg;
    const drawn = [`${FA}+M1:120400`, `${FA}+M2:130100`, `${FA}+C:120400+C:130100`, '10061000151100000000+T:SS', `${FA}+M1:120400+M2:130100`].map((s) => {
      const out = r.render(s, {});
      assert.equal(out.valid, true, s);
      assert.notEqual(out.svg, plain, s);
      return out.svg;
    });
    assert.equal(new Set(drawn).size, drawn.length, 'each one is its own drawing');
    assert.match(r.render('10061000151100000000+T:SS', {}).svg, />SS</);
  });
  it('draws the same extension the same way every time, for any symbol set and identity', () => {
    const r = make();
    assert.equal(r.render(`${FA}+C:120400`, {}).svg, r.render(`${FA}+C:120400`, {}).svg);
    for (const s of ['10031000151303000000+M1:120400', '10061500001101000000+C:130100', '10011000151211000000+T:OS']) assert.equal(r.render(s, {}).valid, true, s);
  });
  it('says which extra is not a land unit icon, and judges the rest by the standard code', () => {
    const bad = make().render(`${FA}+M1:999999+C:888888`, {});
    assert.equal(bad.valid, false);
    assert.deepEqual(bad.warnings, ['Custom modifier 1 999999 is not a land unit icon', 'Combined icon 888888 is not a land unit icon']);
    assert.equal(make().render('10039900000000000000+C:120400', {}).valid, false);
  });
  it('keeps the text modifiers and the anchor with an extension', () => {
    const r = make().render(`${FA}+C:120400`, { label: 'A/1', modifiers: { higherFormation: '2-21' } });
    assert.match(r.svg, /A\/1/);
    assert.match(r.svg, /2-21/);
  });
});
