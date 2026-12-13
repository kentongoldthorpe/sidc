import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slideSvg } from '../../../src/adapters/export/svg-slide.js';
import { siteFiles, pageSlug } from '../../../src/adapters/export/site.js';
import { layoutTableSlides } from '../../../src/adapters/export/table-slide.js';

const marking = { text: 'UNCLASSIFIED', color: '#007a33' };

describe('a slide as SVG (D143)', () => {
  it('draws every kind of item, escaped, in the slide’s own coordinates', () => {
    const svg = slideSvg({ width: 200, height: 100, title: 'T & <x>', items: [
      { kind: 'rect', x: 0, y: 0, w: 200, h: 100, fill: '#fff', stroke: '#000' },
      { kind: 'line', x1: 0, y1: 0, x2: 10, y2: 10, color: '#111', width: 2 },
      { kind: 'text', x: 5, y: 5, text: 'A < B & "C"', size: 12, weight: 700, color: '#222', align: 'right', halo: '#fff' },
      { kind: 'clip-start', x: 0, y: 0, w: 50, h: 50 },
      { kind: 'path', points: [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }], closed: true, fill: '#abc', color: '#333', width: 1, dash: [4, 2] },
      { kind: 'image', x: 1, y: 2, w: 3, h: 4, svg: '<svg xmlns="http://www.w3.org/2000/svg"/>', alpha: 0.5 },
      { kind: 'clip-end' },
    ] });
    assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 200 100"/);
    assert.match(svg, /aria-label="T &amp; &lt;x&gt;"/);
    assert.match(svg, />A &lt; B &amp; &quot;C&quot;<\/text>/);
    assert.match(svg, /text-anchor="end"/);
    assert.match(svg, /<clipPath id="clip1">.*<g clip-path="url\(#clip1\)">.*<\/g>/);
    assert.match(svg, /d="M0 0 L5 5 L0 5 Z"[^>]*stroke-dasharray="4 2"/);
    assert.match(svg, /href="data:image\/svg\+xml;charset=utf-8,%3Csvg/);
    assert.throws(() => slideSvg({ width: 1, height: 1, items: [{ kind: 'nope' }] }), /unknown item kind/);
  });
});

describe('the work as a website (D143)', () => {
  it('an index that links each page, and a page per thing with its slides and the marking', () => {
    const slides = layoutTableSlides({ title: 'Gaps', header: ['gap'], rows: [['No H-hour']], marking, dtg: '131200ZDEC26' }).map(slideSvg);
    const files = siteFiles({ title: 'OP <IRON>', marking, dtg: '131200ZDEC26', pages: [{ title: 'Gaps', slides }, { title: 'Gaps', slides }, { title: 'COA 1', slides }] });
    assert.deepEqual(files.map((f) => f.name), ['index.html', 'gaps.html', 'gaps-2.html', 'coa-1.html']);
    assert.match(files[0].text, /<a href="gaps.html">Gaps<\/a>.*<a href="coa-1.html">COA 1<\/a>/s);
    assert.match(files[0].text, /OP &lt;IRON&gt;/);
    assert.ok(files.every((f) => (f.text.match(/UNCLASSIFIED/g) ?? []).length >= 2 && f.text.startsWith('<!doctype html>')));
    assert.match(files[1].text, /<a href="index.html">Index<\/a>.*<div class="slide"><svg /s);
    assert.match(files[1].text, /No H-hour/);
    assert.equal(pageSlug(' COA 1: Attack! '), 'coa-1-attack');
  });
});
