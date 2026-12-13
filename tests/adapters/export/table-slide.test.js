import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { layoutTableSlides, tableColumns } from '../../../src/adapters/export/table-slide.js';
import { SLIDE_SIZES } from '../../../src/adapters/export/slide-layout.js';

const marking = { text: 'UNCLASSIFIED', color: '#007a33' };

describe('a sheet as table slides (D142)', () => {
  const header = ['gap', 'why', 'assumption', 'status', 'id'];
  const rows = [['No H-hour', 'Event matrix', '', 'open', 'g1'], ['No fuel state', '', '', 'open', 'g2']];
  it('shows the columns that hold something, not the ids', () => {
    assert.deepEqual(tableColumns(header, rows).map((i) => header[i]), ['gap', 'why', 'status']);
  });
  it('one slide in the shape asked for, with the banners, the title and every cell', () => {
    const [slide, ...more] = layoutTableSlides({ title: 'Gaps', header, rows, aspect: '2:1', marking, dtg: '131200ZDEC26' });
    assert.equal(more.length, 0);
    assert.deepEqual([slide.width, slide.height], SLIDE_SIZES['2:1']);
    assert.deepEqual([slide.width / slide.height], [2]);
    const texts = slide.items.filter((i) => i.kind === 'text').map((i) => i.text);
    for (const t of ['UNCLASSIFIED', 'Gaps', 'gap', 'No H-hour', 'No fuel state', 'open']) assert.ok(texts.includes(t), t);
    assert.ok(!texts.includes('g1'));
    assert.ok(slide.items.every((i) => i.kind !== 'text' || (i.y > 0 && i.y < slide.height)));
  });
  it('rows that do not fit go on to the next slide; no rows says so', () => {
    const many = Array.from({ length: 60 }, (_, i) => [`gap ${i}`, '', '', 'open', `g${i}`]);
    const slides = layoutTableSlides({ title: 'Gaps', header, rows: many, marking, dtg: 'x' });
    assert.ok(slides.length > 1);
    assert.equal(slides.flatMap((s) => s.items.filter((i) => i.role === 'table-cell' && /^gap /.test(i.text))).length, 60);
    assert.match(slides[0].items.find((i) => i.role === 'title').text, /1 of/);
    assert.ok(layoutTableSlides({ title: 'Gaps', header, rows: [], marking, dtg: 'x' })[0].items.some((i) => i.role === 'table-empty'));
  });
});
