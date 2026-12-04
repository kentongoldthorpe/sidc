// D100 A slide display list as SVG, whole and in pieces. Pure: text out.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createGrid, assign } from '../../../src/domain/zone-grid.js';
import { layoutTemplateSlide } from '../../../src/adapters/export/template-slide.js';
import { slideToSvg, slidePieces, svgColor, itemBox } from '../../../src/adapters/export/slide-svg.js';

const INF = '10061000151211000000';
const TANK = '10061000151205000000';
const SYMBOL = { svg: '<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny" width="40" height="30" viewBox="20 10 160 120"><path d="M 100,28 L172,100 Z" stroke="black" fill="rgb(255,128,128)" ></path></svg>', width: 40, height: 30, anchor: { x: 20, y: 15 } };
let n = 0;
const grid = createGrid({ zones: ['Frontier', 'Depth'], lanes: 2, zoneSize: 2000, laneSize: 1000 }, (p) => `${p}${++n}`);
const u = (id, sidc, more = {}) => ({ id, sidc, label: id.toUpperCase(), x: 0, y: 0, facing: 0, weapons: [], hvt: false, ...more });
let formation = { grid, units: [u('a1', INF), u('a2', INF), u('t1', TANK, { hvt: true, label: 'Tk & <1>' })], graphics: [{ id: 'g1', kind: 'phaseLine', side: 'hostile', label: 'PL RED', points: [{ x: -1000, y: 0 }, { x: 1000, y: 0 }] }] };
formation = assign(formation, ['a1', 'a2', 't1'], { zone: grid.zones[0].id, lane: grid.lanes[0].id });
const MODEL = { id: 'tm', name: 'MRB defence', description: 'Two zones.', formation, coas: [] };
const symbols = formation.units.map(() => SYMBOL);
const layout = (over = {}) => layoutTemplateSlide({ model: MODEL, play: 'formation', marking: { text: 'SECRET', color: '#c8102e' }, dtg: '041200ZDEC26', symbols, keySymbols: symbols, symbolName: (sidc) => (sidc === INF ? 'Infantry, company' : 'Armor, company'), fit: true, ...over });

/** Every tag opened is closed, in order: enough to say the text is well-formed XML (the browser spec parses it for real). */
function balanced(svg) {
  const open = [];
  for (const m of svg.replace(/<\?xml[^>]*\?>/, '').matchAll(/<(\/?)([A-Za-z][\w:-]*)((?:"[^"]*"|[^>"])*?)(\/?)>/g)) {
    if (m[4] === '/') continue;
    if (m[1] === '/') { if (open.pop() !== m[2]) return false; } else open.push(m[2]);
  }
  return open.length === 0;
}

describe('slideToSvg', () => {
  const slide = layout();
  const svg = slideToSvg(slide, { title: 'MRB defence · Formation' });

  it('is one well-formed SVG document the shape of the slide, as large as a PowerPoint slide', () => {
    assert.ok(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg"'));
    assert.match(svg, /width="13\.33in" height="7\.5in" viewBox="0 0 1920 1080"/);
    assert.ok(balanced(svg));
    assert.ok(svg.includes('<title>MRB defence · Formation</title>'));
    assert.match(slideToSvg(layout({ aspect: '4:3' })), /width="10in" height="7\.5in" viewBox="0 0 1600 1200"/);
  });

  it('puts each part in a group of its own: the frame, the zones, each unit, the key', () => {
    for (const id of ['frame', 'zones', 'lines', 'unit-a1', 'unit-t1', 'statement', 'key']) assert.ok(svg.includes(`<g id="${id}">`), id);
    assert.equal(svg.match(/<g id="unit-a1">/g).length, 1);
  });

  it('draws each symbol in place as shapes, not as a picture', () => {
    assert.ok(!/<image\b/.test(svg) && !svg.includes('data:'));
    const unit = /<g id="unit-t1">\n<g transform="translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+) ([\d.]+)\)">/.exec(svg);
    const item = slide.items.find((i) => i.role === 'unit' && i.id === 't1');
    assert.ok(unit, 'the symbol\'s own shapes, moved and sized');
    assert.ok(Math.abs(Number(unit[3]) - item.w / 160) < 0.001, 'scaled from its viewBox to its size on the slide');
    assert.ok(Math.abs(Number(unit[1]) - (item.x - 20 * (item.w / 160))) < 0.02, 'its viewBox corner lands on its place');
    assert.ok(svg.includes('<path d="M 100,28 L172,100 Z" stroke="black" fill="rgb(255,128,128)" ></path>'));
  });

  it('writes colours a plain reader understands, escapes text, and clips the drawing', () => {
    assert.ok(!/rgba\(/.test(svg), 'no rgba()');
    assert.match(svg, /fill="#2f5d1e" fill-opacity="0\.03"/);
    assert.ok(svg.includes('>Tk &amp; &lt;1&gt;</text>'));
    assert.match(svg, /<clipPath id="clip-1"><rect [^>]*\/><\/clipPath><g clip-path="url\(#clip-1\)">/);
    assert.match(svg, /stroke-dasharray="8 6"/);
    assert.match(svg, /<text x="960" y="[\d.]+" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="22" font-weight="700" text-anchor="middle" fill="#ffffff">SECRET<\/text>/);
  });

  it('refuses an item it cannot draw', () => {
    assert.throws(() => slideToSvg({ width: 10, height: 10, items: [{ kind: 'sparkle' }] }), /unknown item kind/);
  });
});

describe('svgColor and itemBox', () => {
  it('reads rgba(), #rrggbbaa and plain colours', () => {
    assert.deepEqual(svgColor('rgba(255, 255, 255, 0.85)'), { color: '#ffffff', opacity: 0.85 });
    assert.deepEqual(svgColor('#2f5d1e99'), { color: '#2f5d1e', opacity: 0.6 });
    assert.deepEqual(svgColor('#c8102e'), { color: '#c8102e', opacity: 1 });
  });

  it('measures what an item takes up', () => {
    assert.deepEqual(itemBox({ kind: 'rect', x: 1, y: 2, w: 3, h: 4 }), { x: 1, y: 2, w: 3, h: 4 });
    assert.deepEqual(itemBox({ kind: 'path', points: [{ x: 0, y: 0 }, { x: 10, y: 20 }], width: 2 }), { x: -1, y: -1, w: 12, h: 22 });
    const text = itemBox({ kind: 'text', x: 100, y: 50, text: 'abcd', size: 10, align: 'center' });
    assert.ok(text.x < 100 && text.x + text.w > 100 && text.y < 50 && text.y + text.h > 50);
    assert.equal(itemBox({ kind: 'clip-end' }), null);
  });
});

describe('slidePieces', () => {
  const slide = layout();
  const pieces = slidePieces(slide, { title: 'T', unitName: (id) => ({ a1: '1/2-21', t1: 'Tk Coy' })[id] ?? id, symbolName: (sidc) => (sidc === INF ? 'Infantry, company' : 'Armor, company') });
  const named = (name) => pieces.find((p) => p.name === name)?.svg;

  it('gives the whole slide, the zones, the lines, the key, each unit as drawn and each symbol alone', () => {
    assert.deepEqual(pieces.map((p) => p.name), ['slide.svg', 'zones.svg', 'lines.svg', 'key.svg', 'units/01-1-2-21.svg', 'units/02-tk-coy.svg', 'symbols/infantry-company.svg', 'symbols/armor-company.svg']);
    for (const p of pieces) assert.ok(balanced(p.svg) && p.svg.includes('<svg xmlns="http://www.w3.org/2000/svg"'), p.name);
    assert.equal(named('slide.svg'), slideToSvg(slide, { title: 'T' }));
  });

  it('cuts each piece to what it shows, at the size it has on the slide', () => {
    const [, w, h, vx, vy, vw, vh] = /width="([\d.]+)in" height="([\d.]+)in" viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(named('zones.svg')).map(Number);
    const outline = slide.items.find((i) => i.role === 'zone-area').points;
    assert.ok(vx < outline[0].x && vy < outline[0].y && vx + vw > outline[2].x && vy + vh > outline[2].y, 'the whole grid is in it');
    assert.ok(vw < slide.width * 0.75, 'and not the whole slide');
    assert.ok(Math.abs(w - (vw * 7.5) / 1080) < 0.01 && Math.abs(h - (vh * 7.5) / 1080) < 0.01, 'inches as on a 7.5 inch high slide');
    assert.ok(named('zones.svg').includes('>Frontier</text>') && !named('zones.svg').includes('SECRET'));
  });

  it('a unit\'s piece has its symbol, its number and its name; a symbol\'s piece is the renderer\'s own SVG', () => {
    const unit = named('units/01-1-2-21.svg');
    assert.ok(unit.includes('<path d="M 100,28 L172,100 Z"') && unit.includes('>2</text>') && unit.includes('>A1, A2</text>'));
    assert.ok(!unit.includes('clip-path'));
    assert.ok(named('units/02-tk-coy.svg').includes('>HVT</text>'));
    assert.equal(named('symbols/armor-company.svg'), `<?xml version="1.0" encoding="UTF-8"?>\n${SYMBOL.svg}`);
  });

  it('leaves out what the slide does not have, and keeps file names apart', () => {
    const bare = slidePieces(layout({ keySymbols: null, model: { ...MODEL, formation: { ...formation, graphics: [] } } }), { unitName: () => 'Same' });
    assert.deepEqual(bare.map((p) => p.name), ['slide.svg', 'zones.svg', 'units/01-same.svg', 'units/02-same-2.svg']);
  });
});
