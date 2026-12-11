// D130: the tutorial folder that ships beside the app: its lessons are well formed, every command in
// them is one the terminal reads, and every fact typed is in the practice order.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { readTutorial } from '../src/adapters/files/tutorial.js';
import { parseCommand } from '../src/adapters/files/sheet-command.js';
import { UNIT_COLUMNS, GRAPHIC_COLUMNS, SYSTEM_COLUMNS } from '../src/adapters/files/workbook.js';

const file = (name) => readFileSync(new URL(`../tutorial/${name}`, import.meta.url), 'utf8');
const window = {};
vm.runInNewContext(file('tutorial.js'), { window });
const data = JSON.parse(JSON.stringify(window.COA_BUILDER_TUTORIAL));
const order = file('practice-order.html');

const COLUMNS = {
  Systems: SYSTEM_COLUMNS, Types: ['name', 'sidc', 'equipment', 'hvt'], COAs: ['name', 'type', 'description'],
  COA_1_units: UNIT_COLUMNS, COA_1_line: GRAPHIC_COLUMNS.line, COA_1_polygon: GRAPHIC_COLUMNS.polygon, COA_1_point: GRAPHIC_COLUMNS.point,
};
const sheets = Object.keys(COLUMNS);

describe('the tutorial folder', () => {
  it('holds lessons the app can read', () => {
    const r = readTutorial(data);
    assert.equal(r.ok, true, r.reason);
    assert.ok(r.tutorial.lessons.length >= 5);
    assert.equal(r.tutorial.order, 'tutorial/practice-order.html');
  });

  it('types only commands the terminal reads, in the sheet the lesson has gone to', () => {
    let shown = 'COAs';
    for (const [i, lesson] of readTutorial(data).tutorial.lessons.entries()) for (const [j, step] of lesson.steps.entries()) {
      if (!step.type) continue;
      const c = parseCommand(step.type, { sheets, columns: COLUMNS[shown].filter((x) => x !== 'id') });
      assert.equal(c.error, undefined, `lesson ${i + 1}, step ${j + 1}: ${step.type}: ${c.error}`);
      if (c.verb === 'go') shown = c.sheet;
      if (step.done?.shown) assert.equal(step.done.shown, shown, `lesson ${i + 1}, step ${j + 1} waits for the sheet it goes to`);
    }
  });

  it('types only facts that are in the practice order', () => {
    const said = order.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    for (const lesson of readTutorial(data).tutorial.lessons) for (const step of lesson.steps) {
      if (!/^add /.test(step.type ?? '') || /label=X /.test(step.type)) continue;
      const c = parseCommand(step.type, { sheets, columns: [...new Set(Object.values(COLUMNS).flat())] });
      for (const [column, text] of Object.entries(c.values)) {
        if (['label', 'task', 'purpose', 'mgrs', 'points', 'higherFormation'].includes(column)) assert.ok(said.includes(text.toLowerCase()), `${column}=${text} is not in the practice order`);
      }
    }
    assert.match(order, /PRACTICE ONLY\. EVERYTHING HERE IS INVENTED\./);
  });
});
