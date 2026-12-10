// D129: vim keys for the Sheets grid, as a pure reading of keys.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { vimKey, findCell, VIM_KEYS } from '../../../src/adapters/files/sheet-vim.js';

const keys = (text) => { let pending = ''; let action = null; for (const k of text) ({ pending, action } = vimKey(pending, k)); return action; };

describe('vim keys in the sheet', () => {
  it('moves with h j k l, w and b, and a number first repeats', () => {
    assert.deepEqual(keys('h'), { do: 'move', by: [0, -1] });
    assert.deepEqual(keys('j'), { do: 'move', by: [1, 0] });
    assert.deepEqual(keys('k'), { do: 'move', by: [-1, 0] });
    assert.deepEqual(keys('l'), { do: 'move', by: [0, 1] });
    assert.deepEqual(keys('w'), { do: 'move', by: [0, 1] });
    assert.deepEqual(keys('b'), { do: 'move', by: [0, -1] });
    assert.deepEqual(keys('12j'), { do: 'move', by: [12, 0] });
    assert.deepEqual(keys('10l'), { do: 'move', by: [0, 10] }, 'a 0 after a digit is part of the number');
  });

  it('goes to the ends: 0 and $ in the row, gg and G in the sheet, 12G to a row', () => {
    assert.deepEqual(keys('0'), { do: 'rowStart' });
    assert.deepEqual(keys('$'), { do: 'rowEnd' });
    assert.deepEqual(keys('gg'), { do: 'row', row: 1 });
    assert.deepEqual(keys('G'), { do: 'row', row: 'last' });
    assert.deepEqual(keys('12G'), { do: 'row', row: 12 });
    assert.deepEqual(keys('3gg'), { do: 'row', row: 3 });
  });

  it('edits: i a c s x dd o O u, and waits for the second key of a pair', () => {
    assert.deepEqual(keys('i'), { do: 'edit' });
    assert.deepEqual(keys('a'), { do: 'edit' });
    assert.deepEqual(keys('c'), { do: 'edit', empty: true });
    assert.deepEqual(keys('x'), { do: 'clear' });
    assert.deepEqual(vimKey('', 'd'), { pending: 'd', action: null, ours: true });
    assert.deepEqual(keys('dd'), { do: 'deleteRow' });
    assert.equal(keys('dj'), null, 'a pair that is not one does nothing');
    assert.deepEqual(keys('o'), { do: 'addRow', by: 1 });
    assert.deepEqual(keys('O'), { do: 'addRow', by: 0 });
    assert.deepEqual(keys('u'), { do: 'undo' });
  });

  it('search and the command line; a letter that is no command is taken and does nothing', () => {
    assert.deepEqual(keys('/'), { do: 'search' });
    assert.deepEqual(keys('n'), { do: 'next', back: false });
    assert.deepEqual(keys('N'), { do: 'next', back: true });
    assert.deepEqual(keys(':'), { do: 'command' });
    assert.deepEqual(vimKey('', 'q'), { pending: '', action: null, ours: true });
    assert.deepEqual(vimKey('', 'ArrowDown'), { pending: '', action: null, ours: false }, 'arrows and Enter stay as they were');
    assert.deepEqual(vimKey('5', 'Escape'), { pending: '', action: null, ours: true }, 'Escape drops what was begun');
    assert.ok(VIM_KEYS.length > 10);
  });

  it('finds the next cell holding the text, going round, in either direction', () => {
    const rows = [['label', 'type'], ['1/A', 'Tank platoon'], ['2/A', 'Tank platoon'], ['HQ/A', 'Company HQ']];
    assert.deepEqual(findCell(rows, { r: 1, c: 0 }, 'tank'), { r: 1, c: 1 });
    assert.deepEqual(findCell(rows, { r: 1, c: 1 }, 'tank'), { r: 2, c: 1 });
    assert.deepEqual(findCell(rows, { r: 2, c: 1 }, 'tank'), { r: 1, c: 1 }, 'round to the top');
    assert.deepEqual(findCell(rows, { r: 1, c: 1 }, 'tank', true), { r: 2, c: 1 }, 'backwards, round to the bottom');
    assert.deepEqual(findCell(rows, { r: 1, c: 0 }, 'hq'), { r: 3, c: 0 });
    assert.equal(findCell(rows, { r: 1, c: 0 }, 'label'), null, 'the header is not searched');
    assert.equal(findCell(rows, { r: 1, c: 0 }, 'mortar'), null);
    assert.equal(findCell(rows, { r: 1, c: 0 }, ' '), null);
  });
});
