// The app's symbol extension (D54): custom modifiers, combined icons and text after a 2525D code.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseSidc, standardSidc, sidcExtras, joinSidcExtras, hasExtras } from '../../src/domain/sidc.js';
import { sideOfSidc } from '../../src/domain/weapon.js';

const FA = '10061000151303000000';

describe('SIDC extension', () => {
  it('accepts custom modifiers, combined icons and text, in canonical order and upper case', () => {
    assert.deepEqual(parseSidc(`${FA}+t:ss+c:120400+M2:130100+M1:120500`), { value: `${FA}+M1:120500+M2:130100+C:120400+T:SS` });
    assert.deepEqual(parseSidc(` ${FA}+C:120400+C:130100 `), { value: `${FA}+C:120400+C:130100` });
  });
  it('reads the parts and the standard code', () => {
    const sidc = `${FA}+M1:120400+C:130100+T:OS`;
    assert.equal(standardSidc(sidc), FA);
    assert.deepEqual(sidcExtras(sidc), { modifier1: '120400', modifier2: '', combine: ['130100'], text: 'OS' });
    assert.deepEqual(sidcExtras(FA), { modifier1: '', modifier2: '', combine: [], text: '' });
    assert.equal(hasExtras(sidc), true);
    assert.equal(joinSidcExtras(FA, { modifier2: '121100', text: 'X' }), `${FA}+M2:121100+T:X`);
  });
  it('refuses a malformed extension, with the reason', () => {
    for (const bad of [`${FA}+M1:1204`, `${FA}+M3:120400`, `${FA}+M1:120400+M1:120500`, `${FA}+C:1+`, `${FA}+C:120400+C:130100+C:121100`, `${FA}+T:TOOLONG`, `${FA}+T:A+T:B`, `${FA}+T:A B`]) {
      assert.match(parseSidc(bad).problems?.[0]?.reason ?? 'accepted', /extension/, bad);
    }
  });
  it('refuses an extension after a 2525C code, and a modifier set twice', () => {
    assert.match(parseSidc('SHGPUCI----D---+C:120400').problems[0].reason, /only after a 20- or 30-digit code/);
    assert.match(parseSidc('10061000151303000100+M1:120400').problems[0].reason, /modifier 1 twice/);
    assert.match(parseSidc('10061000151303000051+M2:120400').problems[0].reason, /modifier 2 twice/);
  });
  it('the side of a symbol is read from its standard code', () => {
    assert.equal(sideOfSidc(`${FA}+C:120400`), 'hostile');
    assert.equal(sideOfSidc('10031000151303000000+T:SS'), 'friendly');
  });
});

describe('other systems get the standard code (D54)', async () => {
  const { coaFeatures } = await import('../../src/adapters/exchange/features.js');
  const { cotEvents } = await import('../../src/adapters/exchange/cot.js');
  const { writeNvg } = await import('../../src/adapters/exchange/nvg.js');
  const { writeKml } = await import('../../src/adapters/exchange/kml.js');
  const coa = { id: 'c1', name: 'COA 1', graphics: [], symbols: [{ id: 's1', sidc: `${FA}+C:120400+C:130100`, label: '5/2-21', position: { lat: 10, lng: 20 }, modifiers: {} }] };
  const header = { classification: 'UNCLASSIFIED', exportedAt: '2026-12-01T00:00:00Z' };
  it('GeoJSON: sidc is standard, sidc_app keeps the extension', () => {
    const [f] = coaFeatures([coa]);
    assert.equal(f.properties.sidc, FA);
    assert.equal(f.properties.sidc_app, `${FA}+C:120400+C:130100`);
  });
  it('CoT and NVG carry only the standard code', () => {
    const [e] = cotEvents([coa], { header });
    assert.match(e.xml, new RegExp(`__milsym id="${FA}"`));
    assert.match(e.xml, /type="a-h-G-U"/);
    const nvg = writeNvg(coaFeatures([coa]), { header });
    assert.match(nvg, new RegExp(`2525d:${FA}"`));
    assert.doesNotMatch(nvg, /symbol="[^"]*\+/, 'the symbol attribute is standard (the full code is only extra data)');
  });
  it('KML asks for the icon the app draws', () => {
    const asked = [];
    writeKml(coaFeatures([coa]), { header, iconFor: (s) => { asked.push(s); return null; } });
    assert.ok(asked.includes(`${FA}+C:120400+C:130100`));
  });
});
