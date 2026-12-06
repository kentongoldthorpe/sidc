// D104: a slide display list as a PowerPoint slide of separate objects.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slidePptx } from '../../../src/adapters/export/pptx.js';
import { unzip } from '../../../src/adapters/files/shapefile.js';
import { parseXml } from '../../../src/adapters/files/xlsx.js';

const SVG_A = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#f00"/></svg>';
const SVG_B = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#00f"/></svg>';
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const slide = {
  width: 1920, height: 1080, title: 'Order of battle: 21 BDE',
  items: [
    { kind: 'rect', role: 'banner', x: 0, y: 0, w: 1920, h: 40, fill: '#007a33' },
    { kind: 'text', role: 'title', x: 28, y: 70, text: 'Order of battle: 21 BDE & "others" <1>', size: 30, weight: 700, color: '#111111', align: 'left' },
    { kind: 'path', role: 'chart-line', points: [{ x: 960, y: 300 }, { x: 400, y: 200 }], closed: false, color: '#111111', width: 2.5, dash: null, fill: null },
    { kind: 'path', role: 'area', points: [{ x: 10, y: 10 }, { x: 110, y: 10 }, { x: 60, y: 90 }], closed: true, color: '#111111', width: 2, dash: [6, 4], fill: '#ffeeaa' },
    { kind: 'image', role: 'chart-unit', id: 'u1', x: 940, y: 285, w: 40, h: 30, svg: SVG_A },
    { kind: 'image', role: 'chart-unit', id: 'u2', x: 380, y: 400, w: 40, h: 30, svg: SVG_A },
    { kind: 'image', role: 'chart-unit', id: 'u3', x: 700, y: 400, w: 40, h: 30, svg: SVG_B },
    { kind: 'text', role: 'chart-name', id: 'u1', x: 960, y: 330, text: '21 BDE', size: 17, weight: 600, color: '#111111', align: 'center', maxWidth: 180 },
    { kind: 'clip-start', x: 0, y: 0, w: 10, h: 10 }, { kind: 'clip-end' },
  ],
};
const read = async (bytes) => new Map(await Promise.all([...unzip(bytes)].map(async ([name, get]) => [name, await get()])));
const textOf = (files, name) => new TextDecoder().decode(files.get(name));
const count = (s, re) => (s.match(re) ?? []).length;

describe('a slide as PowerPoint', () => {
  it('writes a package PowerPoint opens: every part named in the content types and relationships, all XML well formed', async () => {
    const files = await read(await slidePptx(slide, { pngOf: async () => PNG }));
    for (const part of ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/_rels/presentation.xml.rels', 'ppt/theme/theme1.xml', 'ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/slides/slide1.xml', 'ppt/slides/_rels/slide1.xml.rels']) assert.ok(files.has(part), part);
    for (const [name] of files) if (/\.(xml|rels)$/.test(name)) assert.doesNotThrow(() => parseXml(textOf(files, name)), name);
    assert.match(textOf(files, 'ppt/presentation.xml'), /<p:sldSz cx="12192000" cy="6858000"\/>/);
  });
  it('each symbol is its own picture holding its SVG, with a PNG beside it; the same symbol is stored once', async () => {
    const files = await read(await slidePptx(slide, { pngOf: async () => PNG }));
    const xml = textOf(files, 'ppt/slides/slide1.xml');
    assert.equal(count(xml, /<p:pic>/g), 3);
    assert.equal(count(xml, /asvg:svgBlip/g), 3);
    assert.deepEqual([...files.keys()].filter((n) => n.startsWith('ppt/media/')).sort(), ['ppt/media/image1.png', 'ppt/media/image1.svg', 'ppt/media/image2.png', 'ppt/media/image2.svg']);
    assert.equal(textOf(files, 'ppt/media/image2.svg'), SVG_B);
    const rels = textOf(files, 'ppt/slides/_rels/slide1.xml.rels');
    assert.match(rels, /Id="rIdS1"[^>]*Target="\.\.\/media\/image1\.svg"/);
    assert.match(rels, /Id="rIdP1"[^>]*Target="\.\.\/media\/image1\.png"/);
    assert.match(xml, /<a:off x="5969000" y="1809750"\/><a:ext cx="254000" cy="190500"\/>/, 'placed and sized in EMU (6350 per slide pixel)');
  });
  it('names are text boxes, lines are lines, areas are freeforms; text is escaped', async () => {
    const xml = textOf(await read(await slidePptx(slide, { pngOf: async () => PNG })), 'ppt/slides/slide1.xml');
    assert.equal(count(xml, /txBox="1"/g), 2);
    assert.match(xml, /<a:t>21 BDE<\/a:t>/);
    assert.match(xml, /<a:t>Order of battle: 21 BDE &amp; &quot;others&quot; &lt;1&gt;<\/a:t>/);
    assert.equal(count(xml, /<p:cxnSp>/g), 1);
    assert.match(xml, /<a:xfrm flipH="1" flipV="1">/, 'a line drawn up and to the left');
    assert.equal(count(xml, /<a:custGeom>/g), 1);
    assert.match(xml, /<a:close\/>.*<a:srgbClr val="FFEEAA"\/>.*<a:prstDash val="dash"\/>/s);
    const ids = [...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, 'every object has its own id');
  });
  it('a symbol with no picture is left out', async () => {
    const xml = textOf(await read(await slidePptx(slide, { pngOf: async (svg) => (svg === SVG_B ? null : PNG) })), 'ppt/slides/slide1.xml');
    assert.equal(count(xml, /<p:pic>/g), 2);
  });
});
