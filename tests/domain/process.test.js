// The process (D75): the IPOE steps read from the project; an item is done when its data exists.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ipoeProcess } from '../../src/domain/process.js';
import { DRAFT_CLASSES } from '../../src/domain/terrain.js';

const keys = (p, done) => p.steps.flatMap((s) => s.items).filter((i) => i.done === done).map((i) => i.key);
const tri = [{ lat: 35, lng: -116 }, { lat: 35.1, lng: -116 }, { lat: 35.1, lng: -116.1 }];
const statement = { who: 'a', what: 'b', when: '', where: 'c', why: 'd', how: 'e' };

describe('the IPOE process', () => {
  it('starts with nothing done and the area of operations next', () => {
    const p = ipoeProcess({});
    assert.deepEqual([p.done, p.total, p.steps.length], [0, 16, 4]);
    assert.deepEqual([p.next.step, p.next.key, p.next.sheet], [1, 'ao', 'AO']);
  });
  it('says where each item is done, once: a sheet, or a mode and its tools (D133)', () => {
    const items = ipoeProcess({}).steps.flatMap((s) => s.items);
    assert.ok(items.every((i) => i.sheet || (i.mode && i.section)), 'every item has a place');
    const at = (key) => { const i = items.find((x) => x.key === key); return i.sheet ?? `${i.mode}/${i.section}`; };
    assert.deepEqual(['ao', 'gaps', 'systems', 'coas', 'phases', 'events'].map(at), ['AO', 'Gaps', 'Systems', 'Threat COAs', 'Phases', 'Events']);
    assert.deepEqual(['aoi', 'terrain', 'nais'].map(at), ['mcoo/layers', 'mcoo/terrain', 'map/layers']);
    const sheets = items.filter((i) => i.sheet).length;
    assert.ok(sheets >= 12, `most of the work is in sheets (${sheets} of ${items.length})`);
  });
  it('ticks an item when the data that makes it exists', () => {
    const restricted = DRAFT_CLASSES.find((c) => c.id === 'restricted');
    const p = ipoeProcess({
      settings: { ao: { name: 'AO SAVAGE', points: tri } },
      gaps: [{ id: 'g1', gap: 'No times', status: 'RFI' }, { id: 'g2', gap: 'Grids', status: 'decided' }],
      coas: [
        { id: 'l1', name: 'MCOO', layer: { slides: true }, graphics: [{ id: 'a', kind: restricted.kind, color: restricted.color, points: tri }, { id: 'n', kind: 'nai', label: '1', points: tri }] },
        { id: 'c1', name: 'ECOA 1', graphics: [], source: { threatModelId: 'm1', play: 'tc1' } },
      ],
      systems: [{ id: 's', name: 'IFV' }],
      orbats: [{ id: 'o', name: '21 BDE', units: [{ id: 'u', label: '1 BN', hvt: true }] }],
      threatModels: [{ id: 'm1', name: '21 BDE', formation: { units: [{ id: 'u', label: '1 BN', cell: { zone: 'z', lane: 'l' } }, { id: 'v', label: '2 BN' }] }, coas: [
        { id: 'tc1', name: 'Defend', rank: 'mostLikely', statement, phases: [{ id: 'p1', name: 'Phase 1', units: [] }] },
        { id: 'tc2', name: 'Counterattack', rank: 'mostDangerous', statement: { ...statement, how: '' } },
      ] }],
      eventMatrix: [{ id: 'e', nai: 'NAI 1', indicator: 'Tanks move', coa: 'Counterattack' }],
    });
    assert.deepEqual(keys(p, true), ['ao', 'gaps', 'terrain', 'systems', 'orbat', 'model', 'hvt', 'coas', 'nais', 'events']);
    assert.deepEqual(keys(p, false), ['aoi', 'weather', 'statements', 'phases', 'sittemps', 'tells']);
    const detail = (key) => p.steps.flatMap((s) => s.items).find((i) => i.key === key).detail;
    assert.equal(detail('gaps'), '1 open of 2');
    assert.equal(detail('model'), '1 of 2 units in a zone');
    assert.match(detail('statements'), /Counterattack/);
    assert.match(detail('phases'), /No phases: Counterattack/);
    assert.match(detail('sittemps'), /Not placed on the map: Counterattack/);
    assert.match(detail('tells'), /No indicator points to: Defend/);
    assert.deepEqual([p.next.step, p.next.key], [1, 'aoi']);
  });
  it('phases that only have names are not a layout: a unit has to move or change task in one', () => {
    const coa = (phases) => ipoeProcess({ threatModels: [{ id: 'm', name: 'M', formation: { units: [] }, coas: [{ id: 'c', name: 'Defend', rank: 'mostLikely', statement, phases }] }] }).steps[3].items.find((i) => i.key === 'phases');
    assert.equal(coa([{ id: 'p1', name: 'Disruption', units: [] }]).done, false);
    assert.match(coa([{ id: 'p1', name: 'Disruption', units: [] }]).detail, /no unit moves or changes task/);
    assert.equal(coa([{ id: 'p1', name: 'Disruption', units: [{ unit: 'u', task: 'Disrupt' }] }]).done, true);
  });
});
