import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { orbatChartPlan, orbatChartSlide, chartRoots } from '../../../src/adapters/export/orbat-chart.js';

const SIDC = '10061000151211000000';
const u = (label, higher = '') => ({ id: `u-${label}`, sidc: SIDC, label, modifiers: higher ? { higherFormation: higher } : {} });
// A brigade, two battalions of two companies, the first company with two platoons; a battalion with none.
const UNITS = [
  u('21 BDE'), u('1 BN', '21 BDE'), u('2 BN', '21 BDE'), u('3 BN', '21 BDE'),
  u('A/1', '1 BN'), u('B/1', '1 BN'), u('A/2', '2 BN'), u('B/2', '2 BN'),
  u('1/A/1', 'A/1'), u('2/A/1', 'A/1'),
];
const ORBAT = { name: '21 BDE', units: UNITS };
const at = (plan, label) => plan.nodes.find((n) => n.label === label);
const sym = { svg: '<svg/>', width: 60, height: 50, anchor: { x: 30, y: 25 } };
const slideOf = (plan) => orbatChartSlide(plan, { marking: { text: 'UNCLASSIFIED', color: '#007a33' }, dtg: '031200ZDEC26', symbols: plan.nodes.map(() => sym) });

describe('the order of battle as a chart (D94)', () => {
  it('puts subordinates in a row under their unit, the unit centred over them', () => {
    const plan = orbatChartPlan({ orbat: ORBAT, levels: 2 });
    assert.deepEqual(plan.nodes.map((n) => n.label), ['21 BDE', '1 BN', '2 BN', '3 BN']);
    const [bde, b1, b2, b3] = plan.nodes;
    assert.ok(b1.x < b2.x && b2.x < b3.x && b1.y === b2.y && b2.y === b3.y, 'the battalions in a row, in the order of the order of battle');
    assert.ok(bde.y < b1.y && Math.abs(bde.x - b2.x) < 0.01, 'the brigade above the middle one');
    assert.equal(plan.shown, 4);
    assert.equal(plan.total, 10);
    assert.equal(plan.title, 'Order of battle: 21 BDE');
  });

  it('stacks the lowest level shown under its unit as a ladder, so it takes one column', () => {
    const plan = orbatChartPlan({ orbat: ORBAT, levels: 3 });
    assert.equal(plan.shown, 8, 'no platoons at three levels');
    const [a, b] = [at(plan, 'A/1'), at(plan, 'B/1')];
    assert.ok(Math.abs(a.x - b.x) < 0.01 && a.y < b.y, 'the companies one under the other');
    assert.ok(a.x > at(plan, '1 BN').x, 'set to the right of their battalion');
    assert.ok(at(plan, '3 BN').y === at(plan, '1 BN').y, 'a battalion with nothing under it stays in the row');
  });

  it('shows every level at 0, a row where a subordinate has its own, a ladder where none has', () => {
    const plan = orbatChartPlan({ orbat: ORBAT, levels: 0 });
    assert.equal(plan.shown, 10);
    assert.ok(at(plan, 'A/1').y === at(plan, 'B/1').y && at(plan, 'A/1').x < at(plan, 'B/1').x, '1 BN: A has platoons, so its companies are in a row');
    assert.ok(Math.abs(at(plan, '1/A/1').x - at(plan, '2/A/1').x) < 0.01, 'the platoons a ladder');
    assert.ok(Math.abs(at(plan, 'A/2').x - at(plan, 'B/2').x) < 0.01, '2 BN: a ladder');
  });

  it('starts at one unit when asked, and names it', () => {
    const plan = orbatChartPlan({ orbat: ORBAT, start: '1 bn', levels: 0 });
    assert.deepEqual(plan.nodes.map((n) => n.label), ['1 BN', 'A/1', '1/A/1', '2/A/1', 'B/1']);
    const two = orbatChartPlan({ orbat: ORBAT, start: '2 BN', levels: 0 });
    assert.ok(at(two, 'A/2').y === at(two, 'B/2').y && at(two, 'A/2').x < at(two, 'B/2').x, 'the unit a chart starts at gets a row, not a ladder');
    assert.equal(plan.title, 'Order of battle: 1 BN (21 BDE)');
    assert.deepEqual([plan.shown, plan.total], [5, 5], 'counted against the units under it');
    assert.deepEqual([orbatChartPlan({ orbat: ORBAT, start: '1 BN', levels: 2 }).shown, 5], [3, 5]);
    assert.deepEqual(chartRoots(UNITS).map((x) => x.label), ['21 BDE', '1 BN', '2 BN', 'A/1']);
  });

  it('stands units with no higher formation side by side, and shrinks a wide chart to fit', () => {
    const many = { name: 'BIG', units: Array.from({ length: 30 }, (_, i) => u(`U${i}`)) };
    const plan = orbatChartPlan({ orbat: many });
    assert.ok(plan.scale < 1 && plan.symbolSize < 38);
    const huge = orbatChartPlan({ orbat: { name: 'HUGE', units: Array.from({ length: 120 }, (_, i) => u(`U${i}`)) } });
    assert.equal(huge.symbolSize, 10, 'never below what the renderer draws');
    assert.ok(huge.symbolScale < 1, 'the slide draws them smaller instead');
    const unit = slideOf(huge).items.find((i) => i.role === 'chart-unit');
    assert.ok(Math.abs(unit.w - 60 * huge.symbolScale) < 1e-9);
    assert.ok(plan.nodes.every((n) => n.x > 0 && n.x < 1920), 'all on the slide');
    assert.equal(plan.lines.length, 0);
    assert.equal(orbatChartPlan({ orbat: ORBAT }).scale, 1);
  });

  it('becomes a slide: banners and title, a line chart, each symbol on a plate with its name', () => {
    const plan = orbatChartPlan({ orbat: ORBAT, levels: 2 });
    const slide = slideOf(plan);
    const by = (role) => slide.items.filter((i) => i.role === role);
    assert.deepEqual([slide.width, slide.height], [1920, 1080]);
    assert.equal(by('title')[0].text, 'Order of battle: 21 BDE');
    assert.equal(by('chart-unit').length, 4);
    assert.deepEqual(by('chart-name').map((t) => t.text), ['21 BDE', '1 BN', '2 BN', '3 BN']);
    assert.equal(by('chart-line').length, 5, 'a stem, a bar and three drops');
    assert.ok(slide.items.findIndex((i) => i.role === 'chart-line') < slide.items.findIndex((i) => i.role === 'chart-plate'), 'lines under the plates');
    assert.equal(by('chart-note')[0].text, '4 of 10 units shown');
    assert.equal(slideOf(orbatChartPlan({ orbat: ORBAT, levels: 0 })).items.filter((i) => i.role === 'chart-note').length, 0);
    const empty = slideOf(orbatChartPlan({ orbat: { name: 'NEW', units: [] } }));
    assert.equal(empty.items.filter((i) => i.role === 'empty').length, 1);
  });
});
