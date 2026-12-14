// COA-6a.2: the slide layout. Pure function → display list (rects, text, lines, images in slide pixels).
// The display list is the boundary between layout and painting (PNG now; SVG/.pptx later).
import { coaFingerprint } from '../../../src/domain/coa-changes.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { layoutSlide, SLIDE_SIZES, formatDtg, slideFileName, mapAreaRatio, legendRowTexts } from '../../../src/adapters/export/slide-layout.js';

const MARKING = { text: 'UNCLASSIFIED', color: '#007a33' };
const FRAME = { aspect: '16:9', center: { lat: 34.1, lng: -117.3 }, width: 0.4 };
const unit = (id, lat, lng, label = id) => ({ id, sidc: '10031000001211000000', position: { lat, lng }, label, modifiers: {} });
const COA = { id: 'coa-1', name: 'COA 1 – Envelopment', symbols: [unit('A', 34.1, -117.3), unit('B', 34.15, -117.2), unit('far', 10, 10)], graphics: [] };
const SYMBOL = { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"></svg>', width: 40, height: 30, anchor: { x: 20, y: 15 } };
const symbolsFor = (coa) => coa.symbols.map(() => SYMBOL);
const DTG = '230215ZNOV26';

const slide = (overrides = {}) => {
  const coa = overrides.coa ?? COA;
  return layoutSlide({ coa, frame: FRAME, marking: MARKING, dtg: DTG, symbols: symbolsFor(coa), ...overrides });
};
const byRole = (s, role) => s.items.filter((i) => i.role === role);
const one = (s, role) => { const found = byRole(s, role); assert.equal(found.length, 1, `${role}: ${found.length}`); return found[0]; };
const inside = (item, box) => item.x >= box.x && item.y >= box.y && item.x + (item.w ?? 0) <= box.x + box.w && item.y + (item.h ?? 0) <= box.y + box.h;

describe('slide size', () => {
  for (const [aspect, size] of Object.entries({ '16:9': [1920, 1080], '2:1': [1920, 960], '4:3': [1600, 1200], '5:4': [1500, 1200] })) {
    it(`is ${size.join('×')} for ${aspect}`, () => {
      assert.deepEqual(SLIDE_SIZES[aspect], size);
      const s = slide({ frame: { ...FRAME, aspect } });
      assert.deepEqual([s.width, s.height], size);
    });
  }
});

describe('classification banners', () => {
  it('runs full width at the top and the bottom, in the marking colour', () => {
    const s = slide();
    const top = one(s, 'banner-top');
    const bottom = one(s, 'banner-bottom');
    assert.deepEqual([top.x, top.y, top.w, top.fill], [0, 0, 1920, '#007a33']);
    assert.deepEqual([bottom.x, bottom.y + bottom.h, bottom.w, bottom.fill], [0, 1080, 1920, '#007a33']);
    assert.ok(top.h >= 30, 'readable height');
  });

  it('carries the marking text, centred, in a readable colour', () => {
    const texts = byRole(slide(), 'banner-text');
    assert.equal(texts.length, 2);
    for (const t of texts) assert.deepEqual([t.text, t.align, t.x, t.color], ['UNCLASSIFIED', 'center', 960, '#ffffff']);
    const orange = byRole(slide({ marking: { text: 'TOP SECRET', color: '#ff8c00' } }), 'banner-text');
    assert.equal(orange[0].color, '#000000');
  });

  it('on a 2:1 slide is a small marking top left and bottom right, with the DTG top right (D144)', () => {
    const s = slide({ frame: { ...FRAME, aspect: '2:1' } });
    const top = one(s, 'banner-top');
    const bottom = one(s, 'banner-bottom');
    assert.ok(top.w < 400 && top.x < 60 && top.y < 20, 'top left');
    assert.ok(bottom.w < 400 && bottom.x + bottom.w > 1860 && bottom.y + bottom.h > 940, 'bottom right');
    assert.deepEqual(byRole(s, 'banner-text').map((x) => x.text), ['UNCLASSIFIED', 'UNCLASSIFIED']);
    const dtg = one(s, 'dtg');
    assert.ok(dtg.align === 'right' && dtg.x > 1860 && dtg.y < top.y + top.h, 'DTG top right');
    assert.ok(one(s, 'map-area').y + one(s, 'map-area').h <= bottom.y, 'the map stops above the bottom marking');
  });
});

describe('title block', () => {
  it('puts the COA name (left) and DTG (right) in a strip on top, between the banner and the map', () => {
    const s = slide();
    const title = one(s, 'title');
    const dtg = one(s, 'dtg');
    assert.equal(title.text, 'COA 1 – Envelopment');
    assert.equal(title.align, 'left');
    assert.match(dtg.text, /^DTG 230215ZNOV26 · Version [0-9A-Z]{4}-[0-9A-Z]{4}$/, 'the version a printed slide shows (E6-3)');
    assert.equal(dtg.align, 'right');
    assert.ok(title.y > one(s, 'banner-top').h && title.y < one(s, 'map-area').y);
  });

  it('shows the COA\'s version fingerprint, which changes when the COA does', () => {
    const v = (s) => one(s, 'dtg').text.split('Version ')[1];
    const base = slide();
    assert.equal(v(base), coaFingerprint(base.coa ?? COA));
    assert.notEqual(v(slide({ coa: { ...COA, name: 'Another name' } })), v(base));
  });

  it('formats a DTG as DDHHMMZMONYY in UTC, whatever the computer\'s time zone', () => {
    const zone = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles'; // UTC-8: local date and hour differ from UTC here
    try {
      assert.equal(formatDtg('2026-11-23T02:15:59.000Z'), '230215ZNOV26');
      assert.equal(formatDtg('2027-01-05T23:07:00.000Z'), '052307ZJAN27');
    } finally {
      if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
    }
  });
});

describe('map area', () => {
  it('covers the whole slide width between the metadata strip and the bottom banner (no white space)', () => {
    const s = slide();
    const map = one(s, 'map-area');
    assert.deepEqual([map.x, map.w], [0, 1920]);
    assert.ok(map.y >= one(s, 'title').y, 'below the metadata');
    assert.equal(map.y + map.h, one(s, 'banner-bottom').y);
    assert.ok(map.h > s.height * 0.8, 'most of the height too');
  });

  it('is exactly filled by the frame, centred on the frame centre', () => {
    const s = slide();
    const map = one(s, 'map-area');
    const [a] = byRole(s, 'unit'); // unit A is at the frame centre
    assert.ok(Math.abs(a.x + SYMBOL.anchor.x - (map.x + map.w / 2)) < 0.5 && Math.abs(a.y + SYMBOL.anchor.y - (map.y + map.h / 2)) < 0.5);
    for (const key of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(s.frameBox[key] - map[key]) < 0.5, `frameBox.${key}`);
  });

  for (const aspect of ['16:9', '2:1', '4:3', '5:4']) {
    it(`gives the map area's shape for ${aspect}, so the on-screen frame can match it exactly`, () => {
      const map = one(slide({ frame: { ...FRAME, aspect } }), 'map-area');
      assert.ok(Math.abs(mapAreaRatio(aspect) - map.w / map.h) < 1e-9);
    });
  }

  it('places units by Web Mercator: east is right, north is up', () => {
    const [a, b] = byRole(slide(), 'unit');
    assert.ok(b.x > a.x && b.y < a.y);
  });

  it('leaves out units that fall outside the map area', () => {
    assert.deepEqual(byRole(slide(), 'unit').map((u) => u.id), ['A', 'B']);
  });

  it('draws the units with their renderer SVG, pinned at the anchor', () => {
    const [a] = byRole(slide(), 'unit');
    assert.deepEqual([a.svg, a.w, a.h], [SYMBOL.svg, 40, 30]);
  });

  it('draws grid lines inside the map area, labelled at the edges', () => {
    const s = slide();
    const map = one(s, 'map-area');
    const lines = byRole(s, 'grid');
    assert.ok(lines.length >= 4);
    for (const l of lines) assert.ok(Math.min(l.x1, l.x2) >= map.x - 0.5 && Math.max(l.x1, l.x2) <= map.x + map.w + 0.5 && Math.min(l.y1, l.y2) >= map.y - 0.5 && Math.max(l.y1, l.y2) <= map.y + map.h + 0.5);
    const labels = byRole(s, 'grid-label').map((t) => t.text);
    assert.ok(labels.some((t) => /°N$/.test(t)) && labels.some((t) => /°W$/.test(t)), labels.join(' '));
    for (const t of byRole(s, 'grid-label')) {
      const estimatedWidth = t.text.length * t.size * 0.62;
      assert.ok(t.x + estimatedWidth <= map.x + map.w && t.y - t.size / 2 >= map.y, `label ${t.text} would be cut off`);
    }
  });
});

describe('obstacles on a slide (D112)', () => {
  it('draws a wire obstacle solid and green with its crosses, a minefield with rows of filled mines, even for the hostile side', () => {
    const wire = { id: 'w', kind: 'wireObstacle', side: 'hostile', label: '', points: [{ lat: 34.1, lng: -117.4 }, { lat: 34.1, lng: -117.2 }] };
    const field = { id: 'm', kind: 'minefield', side: 'hostile', label: 'MF 1', points: [{ lat: 34.05, lng: -117.35 }, { lat: 34.05, lng: -117.25 }, { lat: 34.08, lng: -117.25 }, { lat: 34.08, lng: -117.35 }] };
    const s = slide({ coa: { ...COA, graphics: [wire, field] } });
    const line = byRole(s, 'graphic').find((i) => i.id === 'w');
    assert.equal(line.dash, null);
    assert.equal(line.color, '#00882e');
    const marks = byRole(s, 'graphic-obstacle');
    assert.equal(marks.filter((i) => i.id === 'w').length, 16);
    assert.ok(marks.filter((i) => i.id === 'w').every((i) => i.fill === null && i.dash === null));
    const mines = marks.filter((i) => i.id === 'm');
    assert.ok(mines.length >= 6, `${mines.length} mines`);
    assert.ok(mines.every((i) => i.closed && i.fill === '#00882e'));
  });
});

describe('a turned frame and the north arrow (D110)', () => {
  const east = { ...COA, symbols: [unit('C', 34.1, -117.3), unit('E', 34.1, -117.25)] }; // E is due east of the centre
  const at = (s, id) => { const u = byRole(s, 'unit').find((i) => i.id === id); return { x: u.x + SYMBOL.anchor.x, y: u.y + SYMBOL.anchor.y }; };

  it('puts the frame\'s bearing at the top: with 90 up, a unit to the east is straight above the centre, as far as it was to the right', () => {
    const flat = slide({ coa: east });
    const turned = slide({ coa: east, frame: { ...FRAME, rotation: 90 } });
    const right = at(flat, 'E').x - at(flat, 'C').x;
    assert.ok(right > 100);
    assert.ok(Math.abs(at(turned, 'E').x - at(turned, 'C').x) < 0.001);
    assert.ok(Math.abs((at(turned, 'C').y - at(turned, 'E').y) - right) < 0.001);
    assert.deepEqual(at(turned, 'C'), at(flat, 'C'), 'it turns about the centre');
  });

  it('has a north arrow in the top-left corner pointing up, or along north on a turned map; it can be left off', () => {
    const tip = (s) => one(s, 'north-arrow').points[0];
    const centre = (s) => { const pts = one(s, 'north-arrow-area').points; return { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length }; };
    const flat = slide();
    const map = one(flat, 'map-area');
    assert.ok(centre(flat).x < map.x + map.w / 4 && centre(flat).y < map.y + map.h / 4);
    assert.ok(Math.abs(tip(flat).x - centre(flat).x) < 0.001 && tip(flat).y < centre(flat).y, 'up');
    assert.equal(one(flat, 'north-label').text, 'N');
    const turned = slide({ frame: { ...FRAME, rotation: 90 } }); // east is up, so north is to the left
    assert.ok(Math.abs(tip(turned).y - centre(turned).y) < 0.001 && tip(turned).x < centre(turned).x, 'left');
    assert.equal(byRole(slide({ northArrow: false }), 'north-arrow').length, 0);
    assert.equal(byRole(slide({ legend: false }), 'north-arrow').length, 1);
  });

  it('moves to the top-right corner when the legend takes the top-left', () => {
    const crowd = { ...COA, symbols: [unit('A', 34.1, -117.3), unit('R', 34.19, -117.12)] }; // a unit under the top-right corner
    const s = slide({ coa: crowd });
    const legend = one(s, 'legend-area');
    const map = one(s, 'map-area');
    if (legend.x < map.x + map.w / 2 && legend.y < map.y + map.h / 2) assert.ok(one(s, 'north-arrow-area').points[0].x > map.x + map.w / 2);
    else assert.ok(one(s, 'north-arrow-area').points[0].x < map.x + map.w / 2);
  });

  it('turns the grid lines and drops their edge labels; background tiles turn about the centre and cover the corners', () => {
    const turned = slide({ frame: { ...FRAME, rotation: 30 } });
    assert.ok(byRole(turned, 'grid').length > 0 && byRole(turned, 'grid').every((l) => l.x1 !== l.x2 && l.y1 !== l.y2), 'slanted');
    assert.equal(byRole(turned, 'grid-label').length, 0);
    const map = one(turned, 'map-area');
    const tiles = byRole(slide({ frame: { ...FRAME, rotation: 30 }, basemap: { template: 't/{z}/{x}/{y}', maxZoom: 19, credit: '' } }), 'basemap');
    assert.ok(tiles.every((t) => Math.abs(t.rotate + Math.PI / 6) < 1e-9 && t.about.x === map.x + map.w / 2 && t.about.y === map.y + map.h / 2));
    const reach = Math.hypot(map.w, map.h) / 2;
    assert.ok(Math.min(...tiles.map((t) => t.x)) <= map.x + map.w / 2 - reach && Math.max(...tiles.map((t) => t.y + t.h)) >= map.y + map.h / 2 + reach);
  });
});

describe('background map (D109)', () => {
  it('draws the map\'s tiles under everything else on the map, without grid lines, and credits the source', () => {
    const plain = slide();
    const s = slide({ basemap: { template: 'https://tiles.example/{z}/{x}/{y}.png', maxZoom: 19, credit: 'Example maps' } });
    const map = one(s, 'map-area');
    const tiles = byRole(s, 'basemap');
    assert.ok(tiles.length > 0 && tiles.every((t) => t.kind === 'image' && /^https:\/\/tiles\.example\/\d+\/\d+\/\d+\.png$/.test(t.href)));
    assert.ok(Math.min(...tiles.map((t) => t.x)) <= map.x && Math.max(...tiles.map((t) => t.x + t.w)) >= map.x + map.w);
    const index = (role) => s.items.findIndex((i) => i.role === role);
    assert.ok(index('basemap') > index('map-area') && s.items.findLastIndex((i) => i.role === 'basemap') < index('unit'));
    assert.equal(byRole(s, 'grid').length, 0);
    assert.equal(byRole(s, 'grid-label').length, byRole(plain, 'grid-label').length, 'the edge labels stay');
    assert.equal(one(s, 'basemap-credit').text, 'Example maps');
    assert.equal(byRole(plain, 'basemap').length, 0);
  });
});

describe('a customised legend (D113)', () => {
  const labels = (s) => byRole(s, 'legend-label').map((t) => t.text);

  it('leaves out the rows named, whichever COA they are on, and the box shrinks', () => {
    const s = slide({ legendOptions: { hidden: ['B', 'not on this COA'], added: [] } });
    assert.deepEqual(labels(s), ['A', 'far']);
    assert.equal(byRole(s, 'legend-symbol').length, 2);
    assert.ok(one(s, 'legend-area').h < one(slide(), 'legend-area').h);
    assert.ok(byRole(s, 'unit').some((u) => u.id === 'B'), 'the unit itself is still on the map');
  });

  it('adds rows of your own after the units: a line, a dashed line, an area and a point in their colours', () => {
    const added = [{ text: 'Obstacle belt', color: '#00882e', mark: 'dashed' }, { text: 'Route', color: '#111111', mark: 'line' }, { text: 'Kill zone', color: '#d0021b', mark: 'area' }, { text: 'OP', color: '#1f4fbf', mark: 'point' }];
    const s = slide({ legendOptions: { hidden: [], added } });
    assert.deepEqual(labels(s), ['A', 'B', 'far', 'Obstacle belt', 'Route', 'Kill zone', 'OP']);
    const marks = byRole(s, 'legend-added');
    assert.deepEqual(marks.map((m) => m.kind), ['path', 'path', 'rect', 'path']);
    assert.ok(marks[0].dash && !marks[1].dash);
    assert.deepEqual([marks[0].color, marks[2].stroke, marks[3].closed], ['#00882e', '#d0021b', true]);
    const area = one(s, 'legend-area');
    assert.ok(marks.every((m) => (m.y ?? m.points[0].y) > area.y && (m.y ?? m.points[0].y) < area.y + area.h), 'inside the box');
  });

  it('has no box when every row is taken out; rows of your own alone make a legend', () => {
    const none = slide({ legendOptions: { hidden: ['A', 'B', 'far'], added: [] } });
    assert.equal(byRole(none, 'legend-area').length, 0);
    assert.equal(byRole(none, 'north-arrow').length, 1);
    const own = slide({ legendOptions: { hidden: ['A', 'B', 'far'], added: [{ text: 'Mine', color: '#00882e', mark: 'point' }] } });
    assert.deepEqual(labels(own), ['Mine']);
  });

  it('lists a COA\'s legend rows by their text, each name once', () => {
    assert.deepEqual(legendRowTexts({ symbols: [...COA.symbols, unit('A2', 1, 1, 'A')], graphics: [] }), ['A', 'B', 'far']);
  });
});

describe('legend', () => {
  it('is left off when the export says so; the rest of the slide is the same (D108)', () => {
    const withIt = slide();
    const without = slide({ legend: false });
    assert.equal(without.items.filter((i) => String(i.role).startsWith('legend')).length, 0);
    assert.deepEqual(without.items, withIt.items.filter((i) => !String(i.role).startsWith('legend')));
    assert.deepEqual(without.frameBox, withIt.frameBox);
  });

  it('is a box over the top-right corner of the map, listing every unit in COA order', () => {
    const s = slide();
    const map = one(s, 'map-area');
    const area = one(s, 'legend-area');
    assert.ok(area.x + area.w <= map.x + map.w && area.x > map.x + map.w / 2 && area.y >= map.y && area.y < map.y + map.h / 2, 'top-right, inside the map');
    assert.ok(area.y + area.h <= map.y + map.h);
    assert.match(area.fill, /^rgba\(/, 'see-through, so the map is not hidden by a solid block');
    assert.equal(one(s, 'legend-title').text, 'Legend');
    assert.deepEqual(byRole(s, 'legend-label').map((t) => t.text), ['A', 'B', 'far']);
    for (const item of [...byRole(s, 'legend-symbol'), ...byRole(s, 'legend-label')]) {
      assert.ok(item.x >= area.x && item.x <= area.x + area.w && item.y >= area.y && item.y <= area.y + area.h);
    }
    const index = (role) => s.items.findIndex((i) => i.role === role);
    assert.ok(index('legend-area') > s.items.findLastIndex((i) => i.role === 'unit'), 'drawn above the units');
  });

  it('has a row for each class of drafted terrain on the slide, and none without it (D71)', () => {
    const tri = [{ lat: 34.1, lng: -117.3 }, { lat: 34.12, lng: -117.3 }, { lat: 34.12, lng: -117.28 }];
    const plain = slide();
    assert.equal(byRole(plain, 'legend-terrain').length, 0);
    const s = slide({ coa: { ...COA, graphics: [...COA.graphics, { id: 'm1', kind: 'area', side: 'neutral', label: '', color: '#2e7d32', points: tri }, { id: 'm2', kind: 'area', side: 'neutral', label: '', color: '#8a4b08', points: tri }] } });
    assert.deepEqual(byRole(s, 'legend-terrain').map((i) => i.stroke), ['#2e7d32', '#8a4b08']);
    assert.deepEqual(byRole(s, 'legend-label').slice(-2).map((i) => i.text), ['Restricted terrain', 'Severely restricted terrain']);
    const area = one(s, 'legend-area');
    for (const i of byRole(s, 'legend-terrain')) assert.ok(i.y >= area.y && i.y + i.h <= area.y + area.h, 'inside the legend');
    assert.ok(area.h > one(plain, 'legend-area').h);
  });

  it('moves to the corner that hides the fewest units (top-right when it is free)', () => {
    const legendOf = (coa) => one(slide({ coa }), 'legend-area');
    const mapOf = (coa) => one(slide({ coa }), 'map-area');
    const centre = { ...COA, symbols: [unit('A', 34.1, -117.3)] };
    const free = legendOf(centre);
    const map = mapOf(centre);
    assert.ok(free.x > map.x + map.w / 2 && free.y < map.y + map.h / 2, 'top-right by default');
    // Fill the top-right corner with units: the legend must go elsewhere and cover none of them.
    const topRight = { ...COA, symbols: [0, 1, 2].map((i) => unit(`TR${i}`, 34.1 + 0.05 + i * 0.008, -117.3 + 0.14 + i * 0.015)) };
    const s = slide({ coa: topRight });
    assert.equal(byRole(s, 'unit').length, 3, 'test setup: all three units are on the map');
    const moved = one(s, 'legend-area');
    assert.ok(!(moved.x > map.x + map.w / 2 && moved.y < map.y + map.h / 2), 'not top-right');
    for (const u of byRole(s, 'unit')) {
      const overlaps = u.x < moved.x + moved.w && u.x + u.w > moved.x && u.y < moved.y + moved.h && u.y + u.h > moved.y;
      assert.ok(!overlaps, `${u.id} hidden by the legend`);
    }
  });

  it('draws the plain symbol (no label or modifier text) in the legend, when one is given', () => {
    const plain = { svg: '<svg plain/>', width: 30, height: 20, anchor: { x: 15, y: 10 } };
    const s = slide({ legendSymbols: COA.symbols.map(() => plain) });
    assert.ok(byRole(s, 'legend-symbol').every((i) => i.svg === '<svg plain/>'));
    assert.ok(byRole(s, 'unit').every((i) => i.svg === SYMBOL.svg), 'the map keeps the labelled symbols');
  });

  it('labels a unit without a label by its SIDC', () => {
    const s = slide({ coa: { ...COA, symbols: [unit('X', 34.1, -117.3, '')] } });
    assert.deepEqual(byRole(s, 'legend-label').map((t) => t.text), ['10031000001211000000']);
  });

  it('says how many more there are when the units do not fit', () => {
    const many = { ...COA, symbols: Array.from({ length: 60 }, (_, i) => unit(`U${i}`, 34.1, -117.3)) };
    const s = slide({ coa: many });
    const shown = byRole(s, 'legend-label').length;
    assert.ok(shown < 60);
    assert.equal(one(s, 'legend-more').text, `+${60 - shown} more`);
  });
});

describe('file name', () => {
  it('is the COA name made safe, plus the DTG', () => {
    assert.equal(slideFileName('COA 1 – Envelopment / Phase "A"', DTG), 'coa-1-envelopment-phase-a_230215ZNOV26.png');
    assert.equal(slideFileName('***', DTG), 'coa_230215ZNOV26.png');
  });
});

describe('lines, areas and range rings on the slide (COA-8.3)', () => {
  const LINE = { id: 'g1', kind: 'phaseLine', side: 'friendly', label: 'PL GOLD', points: [{ lat: 34.1, lng: -117.4 }, { lat: 34.1, lng: -117.2 }] };
  const AREA = { id: 'g2', kind: 'objective', side: 'hostile', label: 'OBJ IRON', points: [{ lat: 34.05, lng: -117.35 }, { lat: 34.12, lng: -117.35 }, { lat: 34.12, lng: -117.25 }] };
  const AXIS = { id: 'g3', kind: 'axisOfAdvance', side: 'friendly', label: '', color: '#000000', points: [{ lat: 34.0, lng: -117.45 }, { lat: 34.15, lng: -117.3 }] };
  const RING = { id: 'g4', kind: 'rangeRing', side: 'neutral', label: '155', center: { lat: 34.1, lng: -117.3 }, radius: 5000 };
  const withGraphics = (graphics) => slide({ coa: { ...COA, symbols: [unit('A', 34.1, -117.4)], graphics } });
  const graphic = (s, id) => s.items.find((i) => i.role === 'graphic' && i.id === id);

  it('draws an avenue of approach as a hollow arrow, not as its path (D87)', () => {
    const s = withGraphics([{ id: 'aa', kind: 'avenueOfApproach', side: 'friendly', label: 'AA 1', points: [{ lat: 34.05, lng: -117.4 }, { lat: 34.1, lng: -117.3 }, { lat: 34.15, lng: -117.3 }] }]);
    assert.equal(graphic(s, 'aa'), undefined, 'the path itself is not drawn');
    const arrow = one(s, 'graphic-avenue');
    assert.equal(arrow.closed, false);
    assert.ok(arrow.points.length >= 7);
    assert.equal(arrow.fill, null, 'an outline, no infill');
    assert.equal(byRole(s, 'graphic-label')[0].text, 'AA 1');
  });

  it('draws a mobility corridor as its symbol over the dotted width, and says the width (D87)', () => {
    const width = [{ lat: 34.1, lng: -117.33 }, { lat: 34.1, lng: -117.3 }]; // about 2.76 km: a battalion
    const s = withGraphics([{ id: 'mc', kind: 'mobilityCorridor', side: 'neutral', label: '', points: width }]);
    assert.deepEqual(graphic(s, 'mc').dash.length, 2, 'the measured width is dotted');
    assert.equal(byRole(s, 'graphic-corridor').length, 6, 'two shafts, two chevrons, two strokes');
    assert.equal(byRole(s, 'graphic-label')[0].text, '2.76 km');
    const typed = withGraphics([{ id: 'mc', kind: 'mobilityCorridor', side: 'neutral', label: 'MC 1', annotation: 'X', points: width }]);
    assert.equal(byRole(typed, 'graphic-corridor').length, 6, 'a brigade typed by hand: one cross');
    assert.equal(byRole(typed, 'graphic-annotation').length, 0, 'the size typed is drawn, not written');
    assert.equal(byRole(typed, 'graphic-label')[0].text, 'MC 1 · 2.76 km');
  });

  it('draws a tactical task as its symbol, its letter and name on it (D88)', () => {
    const points = [{ lat: 34.05, lng: -117.4 }, { lat: 34.1, lng: -117.4 }];
    const s = withGraphics([{ id: 'b', kind: 'block', side: 'hostile', label: '3-21', points }, { id: 'c', kind: 'counterattack', side: 'hostile', label: '', points }]);
    assert.equal(graphic(s, 'b'), undefined, 'the line itself is not drawn');
    const parts = byRole(s, 'graphic-task');
    assert.equal(parts.filter((x) => x.id === 'b').length, 2, 'a stem and a bar');
    assert.equal(parts.find((x) => x.id === 'b').dash, null);
    const catk = parts.find((x) => x.id === 'c');
    assert.equal(catk.dash.length, 2, 'a counterattack is dashed');
    assert.match(catk.fill, /^rgba\(255, 255, 255/);
    assert.deepEqual(byRole(s, 'graphic-label').map((l) => l.text).sort(), ['B 3-21', 'CATK']);
    const more = withGraphics([{ id: 'bp', kind: 'battlePosition', side: 'hostile', label: 'BP 1', annotation: 'II', points }, { id: 's', kind: 'screen', side: 'hostile', label: '9-21', points }]);
    assert.equal(byRole(more, 'graphic-task').filter((x) => x.id === 'bp').length, 3, 'the oval and a battalion\'s two strokes');
    assert.equal(byRole(more, 'graphic-annotation').length, 0, 'the size typed is drawn, not written');
    assert.deepEqual(byRole(more, 'graphic-label').map((l) => l.text).sort(), ['BP 1', 'S', 'S 9-21']);
  });

  it('draws a line through its points, placed like the units (Web Mercator)', () => {
    const s = withGraphics([LINE]);
    const path = graphic(s, 'g1');
    const u = one(s, 'unit');
    assert.equal(path.kind, 'path');
    assert.equal(path.closed, false);
    assert.equal(path.fill, null);
    assert.ok(Math.abs(path.points[0].x - (u.x + SYMBOL.anchor.x)) < 1e-6 && Math.abs(path.points[0].y - (u.y + SYMBOL.anchor.y)) < 1e-6);
    assert.ok(path.points[1].x > path.points[0].x, 'east is right');
    assert.equal(path.color, '#1f4fbf');
    assert.equal(path.dash, null);
  });

  it('closes and lightly fills areas; hostile graphics are red and dashed; an own colour wins', () => {
    const s = withGraphics([AREA, AXIS]);
    const area = graphic(s, 'g2');
    assert.equal(area.closed, true);
    assert.equal(area.color, '#d0021b');
    assert.match(area.fill, /^rgba\(208, 2, 27, 0\.1\d*\)$/);
    assert.ok(Array.isArray(area.dash) && area.dash.length === 2);
    assert.equal(graphic(s, 'g3').color, '#000000');
  });

  it('puts an arrowhead at the end of an axis of advance, pointing along the last segment', () => {
    const s = withGraphics([AXIS]);
    const head = s.items.find((i) => i.role === 'graphic-arrow');
    const end = graphic(s, 'g3').points.at(-1);
    assert.equal(head.closed, true);
    assert.equal(head.fill, '#000000');
    assert.ok(head.points.some((p) => Math.abs(p.x - end.x) < 1 && Math.abs(p.y - end.y) < 1), 'the tip is the last point');
    assert.ok(head.points.every((p) => p.x <= end.x + 1 && p.y >= end.y - 1), 'the head trails back along a line going up-right');
  });

  it('draws a range ring as a round, closed path of the right size', () => {
    const s = withGraphics([RING]);
    const ring = graphic(s, 'g4');
    const centre = { x: ring.points.reduce((a, p) => a + p.x, 0) / ring.points.length, y: ring.points.reduce((a, p) => a + p.y, 0) / ring.points.length };
    const radii = ring.points.map((p) => Math.hypot(p.x - centre.x, p.y - centre.y));
    assert.equal(ring.closed, true);
    assert.ok(ring.points.length >= 64);
    assert.ok(Math.max(...radii) / Math.min(...radii) < 1.02, 'round');
    const pxPerDegLng = (1920 / FRAME.width);
    const expected = (5000 / (111195 * Math.cos((34.1 * Math.PI) / 180))) * pxPerDegLng;
    assert.ok(Math.abs(radii[0] - expected) / expected < 0.02, `${radii[0]} vs ${expected}`);
  });

  it('draws a sector of fire as a filled wedge pointing along its bearing (east is right)', () => {
    const SECTOR = { id: 'g5', kind: 'sector', side: 'hostile', label: 'Gun', center: { lat: 34.1, lng: -117.3 }, radius: 5000, bearing: 90, arc: 60 };
    const s = withGraphics([SECTOR]);
    const path = graphic(s, 'g5');
    assert.equal(path.closed, true);
    assert.match(path.fill, /^rgba\(208, 2, 27, 0\.1\)$/);
    const [centre, ...rim] = path.points;
    assert.ok(rim.every((p) => p.x > centre.x), 'all of the rim is east of the centre');
    const label = byRole(s, 'graphic-label').find((l) => l.text === 'Gun');
    assert.ok(label.x > centre.x, 'the label is out along the bearing');
  });

  it('labels graphics that have a label (with a halo so it reads on any background)', () => {
    const s = withGraphics([LINE, AREA, AXIS, RING]);
    const labels = byRole(s, 'graphic-label');
    assert.deepEqual(labels.map((l) => l.text).sort(), ['155', 'OBJ IRON', 'PL GOLD']);
    assert.ok(labels.every((l) => l.kind === 'text' && l.halo === '#ffffff'));
    const ringLabel = labels.find((l) => l.text === '155');
    const top = Math.min(...graphic(s, 'g4').points.map((p) => p.y));
    assert.ok(Math.abs(ringLabel.y - top) < 2, 'a ring is labelled at its top edge, clear of a unit at its centre');
  });

  it('writes a line\'s annotation above its name (B-1), or where the name would be', () => {
    const s = withGraphics([{ ...LINE, annotation: 'H+2' }, { ...AXIS, annotation: '250600Z' }, { ...AREA, annotation: 'ignored' }]);
    const notes = byRole(s, 'graphic-annotation');
    assert.deepEqual(notes.map((n) => n.text), ['H+2', '250600Z']);
    const name = byRole(s, 'graphic-label').find((l) => l.text === 'PL GOLD');
    assert.ok(notes[0].y < name.y - 15, 'above the name');
    assert.equal(notes[0].x, name.x);
    assert.ok(notes.every((n) => n.halo === '#ffffff'));
  });

  it('draws graphics inside the map clip, over the grid and under the units', () => {
    const s = withGraphics([LINE]);
    const at = (pred) => s.items.findIndex(pred);
    const lastGrid = s.items.map((i) => i.role).lastIndexOf('grid');
    assert.ok(at((i) => i.kind === 'clip-start') < at((i) => i.role === 'graphic'));
    assert.ok(lastGrid < at((i) => i.role === 'graphic'));
    assert.ok(at((i) => i.role === 'graphic-label') < at((i) => i.role === 'unit'));
    assert.ok(at((i) => i.role === 'unit') < at((i) => i.kind === 'clip-end'));
  });

  it('leaves the legend to units', () => {
    assert.equal(byRole(withGraphics([LINE]), 'legend-label').length, 1);
  });
});

describe('unit extras on the slide (D28)', () => {
  const rich = { ...unit('A', 34.1, -117.3, 'AD Bty'), hvt: true, facing: 90, weapons: [{ name: 'SA-15', role: 'airDefence', maxRange: 5000, arc: 360 }, { name: 'Gun', role: 'direct', maxRange: 2500, arc: 60 }] };
  const s = () => slide({ coa: { ...COA, symbols: [rich] } });

  it('follows the map\'s choices when given them: ranges by type, names off, the version unchanged (D93)', () => {
    const line = { id: 'g1', kind: 'phaseLine', side: 'friendly', label: 'PL GOLD', points: [{ lat: 34.1, lng: -117.4 }, { lat: 34.1, lng: -117.2 }] };
    const coa = { ...COA, symbols: [rich], graphics: [line, { ...line, id: 'g2', label: 'PL HIDDEN', noLabel: true }] };
    const all = slide({ coa });
    const cut = slide({ coa, view: { unitLabels: false, rangeShown: (role) => role !== 'direct' }, versionOf: { ...COA, symbols: [rich], graphics: [line] } });
    assert.deepEqual(byRole(cut, 'unit-coverage').map((i) => i.id), ['A:weapon:0'], 'direct fires off');
    assert.equal(byRole(cut, 'range-label').length, 0, 'names off: no captions');
    assert.deepEqual(byRole(cut, 'graphic-label').map((l) => l.text), ['PL GOLD'], 'a graphic marked noLabel is drawn without its name');
    assert.equal(byRole(cut, 'graphic').length, 2);
    assert.deepEqual(byRole(all, 'graphic-label').map((l) => l.text), ['PL GOLD']);
    const same = slide({ coa, view: { unitLabels: false }, versionOf: coa });
    assert.equal(one(same, 'dtg').text, one(all, 'dtg').text, 'the version printed is that of the COA asked for');
    assert.notEqual(one(cut, 'dtg').text, one(all, 'dtg').text);
  });

  it('draws each weapon range from the unit, under the drawn graphics, saying what it is from and its reach (D83)', () => {
    assert.deepEqual(byRole(s(), 'unit-coverage').map((i) => i.id), ['A:weapon:0', 'A:weapon:1']);
    const labels = byRole(s(), 'range-label');
    assert.deepEqual(labels.map((i) => i.text), ['AD Bty · SA-15 · 5 km', 'AD Bty · Gun · 2.5 km']);
    assert.ok(labels[1].size < labels[0].size && labels[1].weight < labels[0].weight, 'direct fires fainter than air defence');
    assert.deepEqual(byRole(s(), 'unit-coverage').map((i) => i.color), ['#1f5fbf', '#d9730d']);
  });

  it('badges an HVT under its symbol and says so in the legend', () => {
    const badge = one(s(), 'hvt-badge');
    const symbol = byRole(s(), 'unit').find((i) => i.id === 'A');
    assert.ok(badge.y >= symbol.y + symbol.h && Math.abs(badge.x + badge.w / 2 - (symbol.x + symbol.w / 2)) < 1);
    assert.equal(one(s(), 'hvt-text').text, 'HVT');
    assert.equal(byRole(s(), 'legend-label')[0].text, 'AD Bty (HVT)');
  });
});

describe('shaded relief under a see-through map background (D117)', () => {
  it('draws the relief tiles first, then the map over them at its opacity', () => {
    const s = slide({ basemap: { template: 'https://tiles.example/{z}/{x}/{y}.png', maxZoom: 19, credit: 'x', opacity: 0.6, under: { template: 'https://relief.example/{z}/{x}/{y}', maxZoom: 16 } } });
    const relief = byRole(s, 'basemap-relief');
    const tiles = byRole(s, 'basemap');
    assert.ok(relief.length > 0 && tiles.length > 0);
    assert.ok(relief.every((t) => t.href.startsWith('https://relief.example/') && t.alpha === undefined));
    assert.ok(tiles.every((t) => t.alpha === 0.6));
    assert.ok(s.items.findLastIndex((i) => i.role === 'basemap-relief') < s.items.findIndex((i) => i.role === 'basemap'));
    const solid = slide({ basemap: { template: 'https://tiles.example/{z}/{x}/{y}.png', maxZoom: 19, credit: 'x' } });
    assert.equal(byRole(solid, 'basemap-relief').length, 0);
    assert.ok(byRole(solid, 'basemap').every((t) => t.alpha === undefined));
  });
});

describe('the grid on a map slide (D116)', () => {
  it('is latitude and longitude unless asked otherwise', () => {
    const s = slide();
    assert.ok(byRole(s, 'grid').length > 2);
    assert.equal(byRole(s, 'grid-mgrs').length, 0);
    assert.deepEqual(slide({ grid: 'latlng' }).items, s.items);
  });

  it('draws the MGRS grid: 1 km lines here, numbered along the bottom and left edges, the square named', () => {
    const s = slide({ grid: 'mgrs' });
    assert.equal(byRole(s, 'grid').length, 0, 'not both grids');
    const lines = byRole(s, 'grid-mgrs');
    assert.ok(lines.length > 30 && lines.length < 120, String(lines.length)); // about 37 km by 20 km at 1 km
    assert.ok(lines.every((l) => l.kind === 'path' && l.points.length >= 2 && l.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))));
    const labels = byRole(s, 'grid-label');
    assert.ok(labels.length > 10);
    assert.ok(labels.every((l) => /^\d\d$/.test(l.text)), 'kilometres within the square');
    const mapArea = one(s, 'map-area');
    assert.ok(labels.every((l) => l.x >= mapArea.x && l.x <= mapArea.x + mapArea.w && l.y >= mapArea.y && l.y <= mapArea.y + mapArea.h));
    assert.ok(labels.some((l) => l.y > mapArea.y + mapArea.h - 30) && labels.some((l) => l.x < mapArea.x + 40), 'along the bottom and the left');
    assert.ok(byRole(s, 'grid-square').some((l) => /^11S [A-Z]{2}$/.test(l.text)));
    const wide = slide({ grid: 'mgrs', frame: { ...FRAME, width: 8 } });
    assert.ok(byRole(wide, 'grid-mgrs').length > 0 && byRole(wide, 'grid-mgrs').length < 80, 'further out: a coarser grid, not a smear');
  });

  it('draws it turned with the frame, and over a map background', () => {
    const turned = slide({ grid: 'mgrs', frame: { ...FRAME, rotation: 40 }, basemap: { template: 'https://example.test/{z}/{x}/{y}.png', maxZoom: 16, credit: 'x' } });
    assert.ok(byRole(turned, 'grid-mgrs').length > 30);
    assert.ok(byRole(turned, 'grid-label').length > 5);
  });

  it('can be left off: no lines, no edge labels', () => {
    const s = slide({ grid: 'none' });
    assert.equal(byRole(s, 'grid').length + byRole(s, 'grid-mgrs').length + byRole(s, 'grid-label').length, 0);
  });
});
