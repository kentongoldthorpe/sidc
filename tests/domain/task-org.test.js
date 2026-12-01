// Task organisation on a COA (D60): whole, reduced (-), headquarters, reinforced (+), worked out
// from what is placed; every order-of-battle unit accounted for (placed, inside, missing).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { taskOrganisation, coaAsShown, asHeadquarters, templateAsShown } from '../../src/domain/task-org.js';

const S = '10061000161211005851';
const u = (label, higher, extra = {}) => ({ label, sidc: S, modifiers: higher ? { higherFormation: higher } : {}, ...extra });
const ORBAT = { name: '21 BDE', units: [
  u('21 BDE'), u('2-21', '21 BDE'), u('1/2-21', '2-21'), u('2/2-21', '2-21'), u('3/2-21', '2-21'),
  u('3-21', '21 BDE'), u('1/3-21', '3-21'), u('1/1/3-21', '1/3-21'),
] };
const placed = (...list) => list.map(([label, higher], i) => ({ id: `s${i}`, ...u(label, higher) }));
const stateOf = (r, id) => { const t = r.units.get(id); return t && [t.state, t.amplifier]; };

describe('task organisation', () => {
  it('a battalion alone is whole; with a company placed it is (-); with all of them, its HQ', () => {
    let r = taskOrganisation(placed(['2-21', '21 BDE']), [ORBAT]);
    assert.deepEqual(stateOf(r, 's0'), ['whole', '']);
    r = taskOrganisation(placed(['2-21', '21 BDE'], ['1/2-21', '2-21']), [ORBAT]);
    assert.deepEqual(stateOf(r, 's0'), ['reduced', '(-)']);
    assert.deepEqual(r.units.get('s0').detached, ['1/2-21']);
    r = taskOrganisation(placed(['2-21', '21 BDE'], ['1/2-21', '2-21'], ['2/2-21', '2-21'], ['3/2-21', '2-21']), [ORBAT]);
    assert.deepEqual(stateOf(r, 's0'), ['hq', '']);
  });
  it('a unit placed under another higher formation is attached: (+) there, (-) at home, (±) for both', () => {
    const r = taskOrganisation(placed(['2-21', '21 BDE'], ['3-21', '21 BDE'], ['1/2-21', '3-21'], ['1/3-21', '2-21']), [ORBAT]);
    assert.deepEqual(stateOf(r, 's0'), ['reduced', '(±)'], '2-21 gave 1/2-21 and got 1/3-21');
    assert.deepEqual(r.units.get('s0').attached, ['1/3-21']);
    assert.deepEqual(stateOf(r, 's1'), ['hq', '(+)'], '3-21 has only 1/3-21 under it, attached away: its HQ, reinforced by 1/2-21');
    assert.equal(r.units.get('s2').parent, '3-21');
  });
  it('a platoon placed reduces its company and the battalion above it', () => {
    const r = taskOrganisation(placed(['3-21', '21 BDE'], ['1/1/3-21', '1/3-21']), [ORBAT]);
    assert.deepEqual(stateOf(r, 's0'), ['reduced', '(-)']);
    assert.deepEqual(r.units.get('s0').detached, ['1/1/3-21']);
  });
  it('accounts for every order-of-battle unit: placed, inside a placed unit, or missing', () => {
    const r = taskOrganisation(placed(['2-21', '21 BDE'], ['1/3-21', '3-21']), [ORBAT]);
    const rows = Object.fromEntries(r.accounting[0].rows.map((x) => [x.label, x.inside ? `${x.status} ${x.inside}` : x.status]));
    assert.deepEqual(rows, {
      '21 BDE': 'missing', '2-21': 'placed', '1/2-21': 'inside 2-21', '2/2-21': 'inside 2-21', '3/2-21': 'inside 2-21',
      '3-21': 'missing', '1/3-21': 'placed', '1/1/3-21': 'inside 1/3-21',
    });
  });
  it('leaves units no order of battle names alone', () => {
    assert.equal(taskOrganisation(placed(['OTHER', '']), [ORBAT]).units.size, 0);
  });
});

describe('the COA as shown', () => {
  it('draws the amplifier, the headquarters when all is placed, and (asked) the equipment totals', () => {
    const coa = { symbols: placed(['2-21', '21 BDE'], ['1/2-21', '2-21']) };
    const shown = coaAsShown(coa, [ORBAT]);
    assert.equal(shown.symbols[0].modifiers.reinforcedReduced, '(-)');
    assert.equal(shown.symbols[0].sidc, S);
    const all = coaAsShown({ symbols: placed(['2-21', '21 BDE'], ['1/2-21', '2-21'], ['2/2-21', '2-21'], ['3/2-21', '2-21']) }, [ORBAT]);
    assert.equal(all.symbols[0].sidc, '10061002161211005851', 'HQ');
    assert.equal(all.symbols[0].modifiers.reinforcedReduced, undefined);
    assert.equal(coa.symbols[0].modifiers.reinforcedReduced, undefined, 'the COA itself is not changed');
  });
  it('makes a headquarters keeping task force, dummy and the app extension', () => {
    assert.equal(asHeadquarters('10061000161211005851'), '10061002161211005851');
    assert.equal(asHeadquarters('10061004161211005851'), '10061006161211005851');
    assert.equal(asHeadquarters('10061000161211005851+T:SS'), '10061002161211005851+T:SS');
    assert.equal(asHeadquarters('SHGPUCI----D---'), 'SHGPUCI----D---');
  });
  it('works on a threat template’s units too', () => {
    const t = { units: [{ id: 'a', ...u('2-21', '21 BDE'), x: 0, y: 0 }, { id: 'b', ...u('1/2-21', '2-21'), x: 0, y: 0 }], graphics: [] };
    assert.equal(templateAsShown(t, [ORBAT]).units[0].modifiers.reinforcedReduced, '(-)');
  });
});
