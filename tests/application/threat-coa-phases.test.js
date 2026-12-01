// A threat COA by phase (D70): the formation with exceptions, phase by phase; placed, and moved from phase to phase.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness, okValue } from '../support/app-harness.js';
import { phaseTemplate } from '../../src/domain/threat-model.js';

const APC = '10061000151211005851';
const ANCHOR = { lat: 38.9, lng: -77.0 };
async function model() {
  const h = createHarness();
  const m = okValue(await h.dispatch('threat-model.create', { name: 'Olvana' }));
  const grid = { facing: 0, zones: [{ id: 'z1', name: 'Disruption zone', size: 4000 }, { id: 'z2', name: 'Battle zone', size: 6000 }, { id: 'z3', name: 'Support zone', size: 4000 }], lanes: [{ id: 'l1', name: 'North', size: 3000 }, { id: 'l2', name: 'South', size: 3000 }] };
  const unit = (id, label, zone, lane, extra = {}) => ({ id, sidc: APC, label, x: 0, y: 0, cell: { zone, lane, slot: 0 }, ...extra });
  let r = okValue(await h.dispatch('threat-model.set-template', { modelId: m.id, expectedRevision: 1, target: 'formation', template: { grid, graphics: [],
    units: [unit('u1', '1/2-21', 'z2', 'l1', { task: 'Block' }), unit('u2', '2/2-21', 'z2', 'l2'), unit('u3', 'RES', 'z3', 'l1', { task: 'Reserve' })] } }));
  r = okValue(await h.dispatch('threat-coa.add', { modelId: m.id, expectedRevision: r.revision, name: 'Mobile defense' }));
  const coaId = r.coas[0].id;
  r = okValue(await h.dispatch('threat-coa.set-phases', { modelId: m.id, expectedRevision: r.revision, coaId, phases: [
    { name: 'Disrupt', time: 'h - 6', units: [{ unit: 'u2', cell: { zone: 'z1', lane: 'l2' }, task: 'Screen' }] },
    { name: 'Counterattack', time: 'H+4', units: [{ unit: 'u3', cell: { zone: 'z2', lane: 'l2' }, task: 'Counterattack', purpose: 'Destroy the penetration' }, { unit: 'u2', out: true }] },
  ] }));
  return { h, m: r, coaId };
}

describe('a threat COA by phase', () => {
  it('each phase is the one before with its exceptions; times are written one way; units keep their ids', async () => {
    const { m, coaId } = await model();
    const coa = m.coas.find((c) => c.id === coaId);
    assert.deepEqual(coa.phases.map((p) => [p.name, p.time, p.units.length]), [['Disrupt', 'H-6', 1], ['Counterattack', 'H+4', 2]]);
    const at = (i) => Object.fromEntries(phaseTemplate(m, coa, coa.phases[i].id).units.map((u) => [u.id, [u.cell.zone, u.cell.lane, u.task ?? '']]));
    assert.deepEqual(at(0), { u1: ['z2', 'l1', 'Block'], u2: ['z1', 'l2', 'Screen'], u3: ['z3', 'l1', 'Reserve'] });
    assert.deepEqual(at(1), { u1: ['z2', 'l1', 'Block'], u3: ['z2', 'l2', 'Counterattack'] }, 'the screen is gone, the reserve committed');
    assert.deepEqual(m.formation.units.map((u) => u.cell.zone), ['z2', 'z2', 'z3'], 'the formation is not changed');
  });

  it('refuses a unit or a zone that is not in the formation, and two phases of one name', async () => {
    const { h, m, coaId } = await model();
    const bad = await h.dispatch('threat-coa.set-phases', { modelId: m.id, expectedRevision: m.revision, coaId, phases: [{ name: 'A', units: [{ unit: 'nobody' }, { unit: 'u1', cell: { zone: 'z9', lane: 'l1' } }] }, { name: 'a', time: 'soon', units: [] }] });
    assert.deepEqual(bad.payload.error.details.problems.map((p) => p.field), ['phases[0].units[0].unit', 'phases[0].units[1].cell', 'phases[1].name', 'phases[1].time']);
  });

  it('a situation template is placed at a phase and moved to the next: the same units, with arrows from where they were', async () => {
    const { h, m, coaId } = await model();
    const coa = m.coas.find((c) => c.id === coaId);
    const placed = okValue(await h.dispatch('threat-coa.place', { modelId: m.id, play: coaId, anchor: ANCHOR, bearing: 0, positions: 'start' }));
    assert.equal(placed.name, 'Mobile defense (SITTEMP)');
    assert.equal(placed.source.phase, coa.phases[0].id);
    assert.equal(placed.symbols.find((s) => s.label === '2/2-21').modifiers.staffComments, 'Screen');
    const res0 = placed.symbols.find((s) => s.label === 'RES');
    const next = okValue(await h.dispatch('coa.re-place', { coaId: placed.id, expectedRevision: placed.revision, phase: coa.phases[1].id, positions: 'endWithMoves' }));
    assert.equal(next.source.phase, coa.phases[1].id);
    assert.deepEqual(next.symbols.map((s) => s.label).sort(), ['1/2-21', 'RES']);
    const res1 = next.symbols.find((s) => s.label === 'RES');
    assert.equal(res1.id, res0.id, 'the same unit on the map');
    assert.ok(res1.position.lat > res0.position.lat, 'moved forward');
    assert.equal(res1.modifiers.staffComments, 'Counterattack');
    assert.equal(next.graphics.filter((g) => g.kind === 'axisOfAdvance').length, 1, 'an arrow for the unit that moved');
  });

  it('a formation changed underneath is followed; an exception for a unit that is gone is skipped', async () => {
    const { h, m, coaId } = await model();
    const f = m.formation;
    const r = okValue(await h.dispatch('threat-model.set-template', { modelId: m.id, expectedRevision: m.revision, target: 'formation', template: { ...f, units: f.units.filter((u) => u.id !== 'u2').map((u) => (u.id === 'u1' ? { ...u, task: 'Defend' } : u)) } }));
    const coa = r.coas.find((c) => c.id === coaId);
    const t = phaseTemplate(r, coa, coa.phases[1].id);
    assert.deepEqual(t.units.map((u) => [u.id, u.task]), [['u1', 'Defend'], ['u3', 'Counterattack']]);
  });
});
