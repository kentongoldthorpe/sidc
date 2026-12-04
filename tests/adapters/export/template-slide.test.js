// T-7 Template slide: the formation or a threat COA's play as a slide. Pure layout → display list.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createGrid, assign } from '../../../src/domain/zone-grid.js';
import { layoutTemplateSlide, wrapText } from '../../../src/adapters/export/template-slide.js';

const MARKING = { text: 'SECRET', color: '#c8102e' };
const SYMBOL = { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"></svg>', width: 40, height: 30, anchor: { x: 20, y: 15 } };
const INF = '10061000001211000000';
const MODEL = {
  id: 'tm-1', name: 'MRB in the attack', description: 'Doctrine: forward detachment leads by 5 km.',
  formation: { units: [{ id: 'a', sidc: INF, label: '1 MRC', x: -900, y: 0, facing: 0, weapons: [], hvt: false }], graphics: [] },
  coas: [{
    id: 'tc-1', name: 'COA 1 Penetration', rank: 'mostLikely', endState: 'Crossings held',
    statement: { who: 'MRB(-)', what: 'attacks', when: 'at dawn', where: 'north along the valley', why: 'to seize the river crossings', how: 'MRCs abreast fix; the TK Coy passes through' },
    template: {
      units: [
        { id: 'a', sidc: INF, label: '1 MRC', x: -900, y: 0, facing: 0, weapons: [{ name: 'Gun', role: 'direct', maxRange: 2500, arc: 60 }], hvt: false, end: { x: -900, y: 4000 } },
        { id: 'b', sidc: INF, label: 'AD Bty', x: 0, y: -4000, facing: 0, weapons: [{ name: 'SA-15', role: 'airDefence', maxRange: 6000, arc: 360 }], hvt: true },
      ],
      graphics: [{ id: 'g1', kind: 'axisOfAdvance', side: 'hostile', label: 'AXIS', points: [{ x: 0, y: -2000 }, { x: 0, y: 7000 }] }],
    },
  }],
};
const slide = (play = 'tc-1', over = {}) => layoutTemplateSlide({ model: MODEL, play, marking: MARKING, dtg: '241200ZNOV26', symbols: [SYMBOL, SYMBOL], ...over });
const byRole = (s, role) => s.items.filter((i) => i.role === role);
const texts = (s, role) => byRole(s, role).map((i) => i.text);

describe('layoutTemplateSlide', () => {
  it('has the banners, the model and COA as title with its rank, and the DTG', () => {
    const s = slide();
    assert.deepEqual([s.width, s.height], [1920, 1080]);
    assert.deepEqual(texts(s, 'banner-text'), ['SECRET', 'SECRET']);
    assert.deepEqual(texts(s, 'title'), ['MRB in the attack · COA 1 Penetration (MLCOA)']);
    assert.deepEqual(texts(s, 'dtg'), ['DTG 241200ZNOV26']);
  });

  it('draws the play to scale: the same metres are the same pixels across and along', () => {
    const s = slide();
    const [start] = byRole(s, 'unit-start');
    const ends = byRole(s, 'unit');
    const along = (ends[0].y - start.y) * -s.metresPerPixel; // up the slide is the direction of attack
    assert.ok(Math.abs(along - 4000) < 1, `${along}`);
    const across = (ends[1].x - ends[0].x) * s.metresPerPixel;
    assert.ok(Math.abs(across - 900) < 1, `${across}`);
  });

  it('fits everything inside the drawing area: units, both weapon ranges and the axis', () => {
    const s = slide();
    for (const item of [...byRole(s, 'unit'), ...byRole(s, 'unit-start')]) {
      assert.ok(item.x >= s.area.x && item.x + item.w <= s.area.x + s.area.w && item.y >= s.area.y && item.y + item.h <= s.area.y + s.area.h, item.id);
    }
    const coverage = byRole(s, 'unit-coverage');
    assert.deepEqual(coverage.map((c) => c.color), ['#d9730d', '#1f5fbf']);
    for (const p of coverage.flatMap((c) => c.points)) assert.ok(p.x >= s.area.x - 1 && p.x <= s.area.x + s.area.w + 1 && p.y >= s.area.y - 1 && p.y <= s.area.y + s.area.h + 1);
  });

  it('shows the start faded, a move arrow, the end, and badges HVTs', () => {
    const s = slide();
    assert.equal(byRole(s, 'unit-start')[0].alpha, 0.35);
    assert.equal(byRole(s, 'move').length, 1);
    assert.equal(byRole(s, 'move-arrow').length, 1);
    assert.deepEqual(byRole(s, 'hvt-badge').map((b) => b.id), ['b']);
  });

  it('labels weapons and lines, and has the direction of attack, a scale bar and the extent', () => {
    const s = slide();
    assert.deepEqual(texts(s, 'graphic-label').sort(), ['AXIS']);
    assert.deepEqual(texts(s, 'range-label').map((t) => t.split(' · ').slice(-2).join(' ')).sort(), ['Gun 2.5 km', 'SA-15 6 km']);
    assert.deepEqual(texts(s, 'attack'), ['↑ Direction of attack']);
    assert.match(texts(s, 'scale-text')[0], /^\d+(\.\d)? k?m$/);
    assert.deepEqual(texts(s, 'extent'), ['Frontage 900 m · Depth 4 km']);
  });

  it('writes the COA statement and end state beside the drawing, then the units', () => {
    const s = slide();
    assert.deepEqual(texts(s, 'statement-title'), ['Most likely COA (MLCOA)']);
    assert.deepEqual(texts(s, 'statement-heading'), ['WHO', 'WHAT', 'WHEN', 'WHERE', 'WHY', 'HOW', 'END STATE', 'UNITS']);
    assert.ok(texts(s, 'statement-text').includes('Crossings held'));
    assert.deepEqual(texts(s, 'unit-line'), ['1 MRC: Gun 2.5 km', 'AD Bty (HVT): SA-15 6 km']);
    for (const t of byRole(s, 'statement-text')) assert.ok(t.x >= s.area.w, 'in the panel');
  });

  it('shows the formation with the model\'s description', () => {
    const s = slide('formation', { symbols: [SYMBOL] });
    assert.deepEqual(texts(s, 'title'), ['MRB in the attack · Formation']);
    assert.deepEqual(texts(s, 'statement-title'), ['Doctrinal template (formation)']);
    assert.ok(texts(s, 'statement-text').join(' ').includes('forward detachment'));
  });

  it('is null for a play that does not exist, and takes the other slide shapes', () => {
    assert.equal(slide('tc-404'), null);
    assert.deepEqual([slide('tc-1', { aspect: '4:3' }).width, slide('tc-1', { aspect: '4:3' }).height], [1600, 1200]);
  });
});

describe('wrapText', () => {
  it('breaks at spaces, keeps paragraphs, and cuts a word longer than a line', () => {
    assert.deepEqual(wrapText('the quick brown fox jumps', 10), ['the quick', 'brown fox', 'jumps']);
    assert.deepEqual(wrapText('a\nb', 10), ['a', 'b']);
    assert.deepEqual(wrapText('abcdefghijkl', 5), ['abcde', 'fghij', 'kl']);
  });
});

describe('layoutTemplateSlide: nothing written over anything else', () => {
  const box = (t) => { const w = t.text.length * t.size * 0.56; const x = t.align === 'center' ? t.x - w / 2 : t.align === 'right' ? t.x - w : t.x; return { x, y: t.y - t.size * 0.6, w, h: t.size * 1.2 }; };
  const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  it('leaves out grid labels under the direction-of-attack box', () => {
    const s = slide();
    const attack = byRole(s, 'attack-box')[0];
    for (const t of byRole(s, 'grid-label')) assert.ok(!overlaps(box(t), attack), t.text);
  });

  it('writes a template line\'s annotation above its name (B-1)', () => {
    const coa = { ...MODEL.coas[0], template: { ...MODEL.coas[0].template, graphics: [{ ...MODEL.coas[0].template.graphics[0], annotation: 'H+4' }] } };
    const s = layoutTemplateSlide({ model: { ...MODEL, coas: [coa] }, play: 'tc-1', marking: MARKING, dtg: 'x', symbols: [SYMBOL, SYMBOL] });
    const [note] = byRole(s, 'graphic-annotation');
    const name = byRole(s, 'graphic-label').find((l) => l.text === 'AXIS');
    assert.equal(note.text, 'H+4');
    assert.ok(note.y < name.y - 15);
  });

  it('draws its grid at the spacing chosen on the canvas (B-2), labelling wider multiples when lines would crowd', () => {
    const metres = (t) => { const m = /^[+−]?([\d.]+) (k?m)$/.exec(t.text); return Number(m[1]) * (m[2] === 'km' ? 1000 : 1); };
    const auto = slide();
    const fine = slide('tc-1', { gridStep: 250 });
    assert.ok(byRole(fine, 'grid').length > byRole(auto, 'grid').length, 'more lines at 250 m');
    const values = byRole(fine, 'grid-label').map(metres);
    assert.ok(values.length > 0 && values.every((v) => v % 250 === 0), values.join());
    assert.deepEqual(byRole(slide('tc-1', { gridStep: 'auto' }), 'grid').length, byRole(auto, 'grid').length);
  });

  it('never writes weapon names over each other where several units carry the same weapon side by side', () => {
    const units = [-100, 0, 100].map((x, i) => ({ id: `u${i}`, sidc: INF, label: `${i}`, x, y: 0, facing: 0, weapons: [{ name: 'T-72 gun', role: 'direct', maxRange: 2500, arc: 60 }], hvt: false }));
    const model = { ...MODEL, coas: [{ ...MODEL.coas[0], template: { units, graphics: [] } }] };
    const s = layoutTemplateSlide({ model, play: 'tc-1', marking: MARKING, dtg: 'x', symbols: [SYMBOL, SYMBOL, SYMBOL] });
    const labels = byRole(s, 'range-label');
    assert.ok(labels.length >= 1);
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) assert.ok(!overlaps(box(labels[i]), box(labels[j])));
  });

  it('draws only the weapon ranges the canvas shows, and fits to what is drawn', () => {
    const all = slide();
    const noAir = slide('tc-1', { rangeShown: (role) => role !== 'airDefence' });
    assert.equal(byRole(all, 'unit-coverage').length, 2);
    assert.equal(byRole(noAir, 'unit-coverage').length, 1);
    assert.ok(noAir.metresPerPixel < all.metresPerPixel, 'without the 6 km ring the play is drawn larger');
  });

  it('draws the zone grid: every cell, zone names left of it and lane names along the front', () => {
    let n = 0;
    const grid = createGrid({ zones: ['Frontier', 'Depth'], lanes: 3, zoneSize: 2000, laneSize: 1000 }, (p) => `${p}${++n}`);
    const model = { ...MODEL, formation: { ...MODEL.formation, grid } };
    const s = layoutTemplateSlide({ model, play: 'formation', marking: MARKING, dtg: 'x', symbols: [SYMBOL] });
    const cells = byRole(s, 'zone-cell');
    assert.equal(cells.length, 6);
    assert.deepEqual(texts(s, 'zone-label'), ['Frontier', 'Depth', 'Lane 1', 'Lane 2', 'Lane 3']);
    const left = Math.min(...cells.flatMap((c) => c.points.map((p) => p.x)));
    const top = Math.min(...cells.flatMap((c) => c.points.map((p) => p.y)));
    const [frontier, , lane1] = byRole(s, 'zone-label');
    assert.ok(frontier.align === 'right' && frontier.x < left && frontier.x - frontier.text.length * frontier.size * 0.56 >= s.area.x, 'zone names fit left of the grid');
    assert.ok(lane1.y < top, 'lane names sit in front of the grid');
    assert.ok(cells.every((c) => c.points.every((p) => p.x >= s.area.x && p.x <= s.area.x + s.area.w && p.y >= s.area.y && p.y <= s.area.y + s.area.h)), 'the grid is inside the drawing');
    assert.equal(byRole(slide(), 'zone-cell').length, 0, 'no grid, no cells');
  });
});

describe('layoutTemplateSlide, fitted (D100): zones sized to their units, like units stacked, a key', () => {
  const TANK = '10061000151205000000';
  let n = 0;
  const grid = createGrid({ zones: ['Frontier', 'Depth'], lanes: 2, zoneSize: 2000, laneSize: 1000 }, (p) => `${p}${++n}`);
  const u = (id, sidc, more = {}) => ({ id, sidc, label: id.toUpperCase(), x: 0, y: 0, facing: 0, weapons: [{ name: 'Gun', role: 'direct', maxRange: 2500, arc: 60 }], hvt: false, ...more });
  let formation = { grid, units: [u('a1', INF), u('a2', INF), u('a3', INF), u('t1', TANK), u('h1', TANK, { hvt: true }), u('r1', INF)], graphics: [{ id: 'g1', kind: 'phaseLine', side: 'hostile', label: 'PL RED', points: [{ x: -1000, y: 0 }, { x: 1000, y: 0 }] }] };
  formation = assign(formation, ['a1', 'a2', 'a3', 't1', 'h1'], { zone: grid.zones[0].id, lane: grid.lanes[0].id });
  formation = assign(formation, ['r1'], { zone: grid.zones[1].id, lane: grid.lanes[1].id });
  const model = { ...MODEL, formation };
  const symbols = formation.units.map(() => SYMBOL);
  const fitted = (over = {}) => layoutTemplateSlide({ model, play: 'formation', marking: MARKING, dtg: 'x', symbols, keySymbols: symbols, symbolName: (sidc) => (sidc === INF ? 'Infantry' : 'Armor'), fit: true, ...over });
  const boxOf = (s, id) => {
    const items = s.items.filter((i) => i.group === `unit:${id}`);
    const boxes = items.map((i) => (i.kind === 'text' ? { x: i.x - (i.text.length * i.size * 0.56) / 2, y: i.y - i.size / 2, w: i.text.length * i.size * 0.56, h: i.size } : i.kind === 'path' ? { x: Math.min(...i.points.map((p) => p.x)), y: Math.min(...i.points.map((p) => p.y)), w: 0, h: 0 } : i));
    const x = Math.min(...boxes.map((b) => b.x)); const y = Math.min(...boxes.map((b) => b.y));
    return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
  };

  it('is not to scale and says so: no metric grid, no ranges, no scale bar', () => {
    const s = fitted();
    assert.equal(s.fitted, true);
    assert.equal(s.metresPerPixel, null);
    for (const role of ['grid', 'grid-label', 'unit-coverage', 'range-label', 'scale-bar', 'extent']) assert.equal(byRole(s, role).length, 0, role);
    assert.deepEqual(texts(s, 'not-to-scale'), ['Not to scale: zones sized to fit their units']);
    const toScale = fitted({ fit: false });
    assert.ok(toScale.fitted === false && toScale.metresPerPixel > 0 && byRole(toScale, 'unit-coverage').length > 0, 'unticked, the slide is to scale as before');
    assert.equal(slide('tc-1', { fit: true }).fitted, false, 'a template without a zone grid is always to scale');
  });

  it('keeps every zone and lane, with its name and its real size', () => {
    const s = fitted();
    assert.deepEqual(texts(s, 'zone-label'), ['Frontier', 'Depth', 'Lane 1', 'Lane 2']);
    assert.deepEqual(texts(s, 'zone-label-size'), ['2 km', '2 km', '1 km', '1 km']);
    assert.equal(byRole(s, 'zone-area').length, 1);
    assert.equal(byRole(s, 'zone-line').length, 2, 'one line between the zones, one between the lanes');
    const [frontier, depth] = byRole(s, 'zone-label');
    assert.ok(frontier.y < depth.y && frontier.align === 'right');
  });

  it('draws the like units of a cell as one stack with their number, and names every unit', () => {
    const s = fitted();
    assert.deepEqual(byRole(s, 'unit').map((i) => i.id).sort(), ['a1', 'h1', 'r1', 't1']);
    assert.equal(byRole(s, 'unit-stack').length, 2, 'two more show behind the first of three');
    assert.deepEqual(texts(s, 'stack-count-text'), ['3']);
    assert.deepEqual(byRole(s, 'stack-count-text').map((i) => i.id), ['a1']);
    assert.deepEqual(texts(s, 'unit-label').sort(), ['A1, A2, A3', 'H1', 'R1', 'T1']);
    assert.deepEqual(byRole(s, 'hvt-badge').map((i) => i.id), ['h1']);
    const [count] = byRole(s, 'stack-count');
    const [front] = byRole(s, 'unit');
    assert.ok(Math.max(...count.points.map((p) => p.x)) > front.x + front.w / 2 && Math.max(...count.points.map((p) => p.y)) > front.y + front.h / 2, 'the number is at the lower right');
  });

  it('draws every unit when stacking is off, and no names when labels are off', () => {
    const apart = fitted({ stack: false });
    assert.equal(byRole(apart, 'unit').length, 6);
    assert.equal(byRole(apart, 'stack-count').length, 0);
    assert.equal(byRole(fitted({ labels: false }), 'unit-label').length, 0);
  });

  it('puts each unit inside its zone, none over another, all inside the drawing', () => {
    for (const s of [fitted(), fitted({ stack: false }), fitted({ aspect: '4:3' })]) {
      const outline = byRole(s, 'zone-area')[0].points;
      const mid = byRole(s, 'zone-line')[0].points[0].y; // the line between Frontier and Depth
      const ids = byRole(s, 'unit').map((i) => i.id);
      const boxes = ids.map((id) => boxOf(s, id));
      boxes.forEach((b, i) => {
        assert.ok(b.x >= outline[0].x && b.x + b.w <= outline[1].x && b.y >= outline[0].y && b.y + b.h <= outline[2].y, `${ids[i]} is inside the grid`);
        assert.ok(ids[i] === 'r1' ? b.y >= mid : b.y + b.h <= mid, `${ids[i]} is in its zone`);
        for (let j = i + 1; j < boxes.length; j++) assert.ok(b.x + b.w <= boxes[j].x || boxes[j].x + boxes[j].w <= b.x || b.y + b.h <= boxes[j].y || boxes[j].y + boxes[j].h <= b.y, `${ids[i]} and ${ids[j]}`);
      });
      for (const p of outline) assert.ok(p.x >= s.area.x && p.x <= s.area.x + s.area.w && p.y >= s.area.y && p.y <= s.area.y + s.area.h);
    }
  });

  it('draws few units larger and many smaller, and says how much', () => {
    assert.equal(fitted().unitScale, 1.5);
    const many = { ...formation, units: Array.from({ length: 400 }, (_, i) => ({ ...formation.units[0], id: `m${i}`, label: `M${i}`, sidc: i % 2 ? INF : TANK, cell: { ...formation.units[0].cell, slot: i } })) };
    const crowded = layoutTemplateSlide({ model: { ...MODEL, formation: many }, play: 'formation', marking: MARKING, dtg: 'x', symbols: many.units.map(() => SYMBOL), fit: true, stack: false });
    assert.ok(crowded.unitScale < 1, `${crowded.unitScale}`);
    assert.equal(slide().unitScale, 1);
  });

  it('draws the template\'s lines where they are among the zones', () => {
    const s = fitted();
    const [line] = byRole(s, 'graphic');
    const mid = byRole(s, 'zone-line')[0].points[0].y;
    assert.ok(line.points.every((p) => Math.abs(p.y - mid) < 0.01), 'a phase line on the edge between the zones is drawn on that edge');
    assert.deepEqual(texts(s, 'graphic-label'), ['PL RED']);
  });

  it('has a key: each kind of symbol once with what it is and how many, then the marks used', () => {
    const s = fitted();
    assert.ok(texts(s, 'statement-heading').includes('KEY'));
    assert.deepEqual(byRole(s, 'key-symbol').map((i) => i.id), [INF, TANK]);
    assert.deepEqual(texts(s, 'key-label'), ['Infantry · 4', 'Armor · 2']);
    assert.deepEqual(texts(s, 'key-mark'), ['Like units of a cell drawn as one, with their number', 'High-value target', 'Edge of a zone or a lane']);
    for (const i of s.items.filter((x) => x.group === 'key')) assert.ok((i.x ?? i.points[0].x) >= s.area.w, 'in the panel');
    assert.deepEqual(texts(fitted({ fit: false }), 'key-mark'), ['High-value target', 'Edge of a zone or a lane'], 'to scale, nothing is stacked');
    assert.equal(byRole(fitted({ keySymbols: null }), 'key-symbol').length, 0, 'no key without its symbols');
  });

  it('lists more kinds than fit in two columns, and counts the rest', () => {
    const kinds = Array.from({ length: 70 }, (_, i) => ({ ...formation.units[0], id: `k${i}`, sidc: `1006100015${String(110000 + i).padStart(6, '0')}0000`, cell: { ...formation.units[0].cell, slot: i } }));
    const s = layoutTemplateSlide({ model: { ...MODEL, formation: { ...formation, units: kinds } }, play: 'formation', marking: MARKING, dtg: 'x', symbols: kinds.map(() => SYMBOL), keySymbols: kinds.map(() => SYMBOL), fit: true });
    const shown = byRole(s, 'key-symbol');
    assert.ok(new Set(shown.map((i) => i.x)).size === 2, 'two columns');
    assert.deepEqual(texts(s, 'key-more'), [`+${70 - shown.length} more kinds of unit`]);
    const bottom = s.height - 36;
    for (const i of s.items.filter((x) => x.group === 'key' && x.kind === 'text')) assert.ok(i.y < bottom, 'inside the slide');
  });

  it('a unit that moves starts faded in its cell and ends where it goes', () => {
    const play = { ...MODEL.coas[0], template: { ...formation, units: formation.units.map((x) => (x.id === 'r1' ? { ...x, end: { x: -500, y: 1000 } } : x)) } };
    const s = layoutTemplateSlide({ model: { ...MODEL, coas: [play] }, play: 'tc-1', marking: MARKING, dtg: 'x', symbols, fit: true });
    const [start] = byRole(s, 'unit-start');
    const end = byRole(s, 'unit').find((i) => i.id === 'r1');
    assert.equal(start.alpha, 0.35);
    assert.ok(end.y < start.y && end.x < start.x, 'forward and to the left');
    assert.equal(byRole(s, 'move').length, 1);
  });

  it('gives every item a group, a unit\'s parts its own', () => {
    for (const s of [fitted(), slide()]) {
      assert.ok(s.items.every((i) => typeof i.group === 'string'), 'every item');
      for (const g of ['frame', 'statement']) assert.ok(s.items.some((i) => i.group === g), g);
    }
    const s = fitted();
    assert.deepEqual([...new Set(s.items.filter((i) => i.group === 'unit:a1').map((i) => i.role))], ['unit-stack', 'unit', 'stack-count', 'stack-count-text', 'unit-label']);
    assert.ok(byRole(s, 'zone-area')[0].group === 'zones' && byRole(s, 'key-symbol')[0].group === 'key');
    assert.equal(byRole(slide(), 'unit').map((i) => i.group).join(), 'unit:a,unit:b');
  });
});
