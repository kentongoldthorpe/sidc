// D128: the command line of the Sheets workspace: a row on one line, and words that move about.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, commandFor, completeCommand, findSheet, COMMANDS } from '../../../src/adapters/files/sheet-command.js';

const sheets = ['COAs', 'Types', 'Systems', 'COA_1_units', 'COA_1_line', 'COA_2_units', 'Gaps', 'Threat COAs'];
const columns = ['label', 'sidc', 'higherFormation', 'type', 'task', 'purpose', 'mgrs'];
const ctx = { sheets, columns };

describe('a command typed in the Sheets workspace', () => {
  it('goes to a sheet by name, the start of it, or a part only one has', () => {
    assert.deepEqual(parseCommand('go Systems', ctx), { verb: 'go', sheet: 'Systems' });
    assert.deepEqual(parseCommand('go sys', ctx), { verb: 'go', sheet: 'Systems' });
    assert.deepEqual(parseCommand('gaps', ctx), { verb: 'go', sheet: 'Gaps' });
    assert.deepEqual(parseCommand('go coa_1_l', ctx), { verb: 'go', sheet: 'COA_1_line' });
    assert.deepEqual(parseCommand('go 2_units', ctx), { verb: 'go', sheet: 'COA_2_units' });
    assert.deepEqual(parseCommand('go threat coas', ctx), { verb: 'go', sheet: 'Threat COAs' });
    assert.match(parseCommand('go coa_', ctx).error, /could be COA_1_units, COA_1_line, COA_2_units/);
    assert.match(parseCommand('go weather', ctx).error, /there is no sheet "weather"/);
    assert.deepEqual(findSheet('COAs', sheets), { sheet: 'COAs' }, 'an exact name before the ones it starts');
  });
  it('reads a row: each column= takes the text up to the next one, spaces and all', () => {
    assert.deepEqual(parseCommand('add label=1/A sidc=hostile armor platoon mgrs=11S NV 4500 2300 task=Block AA1', ctx),
      { verb: 'add', values: { label: '1/A', sidc: 'hostile armor platoon', mgrs: '11S NV 4500 2300', task: 'Block AA1' } });
    assert.deepEqual(parseCommand('set TYPE=Tank platoon  purpose="Deny the crossing"', ctx), { verb: 'set', values: { type: 'Tank platoon', purpose: 'Deny the crossing' } });
    assert.deepEqual(parseCommand(':add', ctx), { verb: 'add', values: {} }, 'the form as it stands; a leading colon is allowed');
    assert.deepEqual(parseCommand('add model=ATTACK end state=Seized', { sheets, columns: ['model', 'end state'] }).values, { model: 'ATTACK', 'end state': 'Seized' });
  });
  it('names a column the sheet does not have, and a command it does not know', () => {
    assert.match(parseCommand('add label=1/A grid=11S NV 4500 2300', ctx).error, /"grid" is not a column of this sheet: label, sidc/);
    assert.match(parseCommand('add colour=red', ctx).error, /"colour" is not a column/);
    assert.match(parseCommand('add 1/A', ctx).error, /write COLUMN=TEXT/);
    assert.match(parseCommand('set', ctx).error, /set COLUMN=TEXT/);
    assert.match(parseCommand('launch', ctx).error, /"launch" is not a command \(help lists them\)/);
    assert.match(parseCommand('apply now', ctx).error, /apply takes nothing after it/);
  });
  it('the other words', () => {
    assert.deepEqual(['help', '?', 'sheets', 'clear', 'apply', 'undo', 'discard', ''].map((t) => parseCommand(t, ctx).verb), ['help', 'help', 'sheets', 'clear', 'apply', 'undo', 'discard', 'none']);
    assert.deepEqual([parseCommand('term', ctx), parseCommand('zoom', ctx), parseCommand('zoom sheet', ctx)], [{ verb: 'focus', pane: 'term' }, { verb: 'zoom', pane: null }, { verb: 'zoom', pane: 'sheet' }]);
    assert.match(parseCommand('zoom map', ctx).error, /zoom takes form, preview, sheet, term/);
    assert.ok(COMMANDS.every(([word, what]) => word && what));
  });
  it('writes a row as the command that adds it, and reads its own writing', () => {
    const values = { label: '1/A', sidc: 'hostile armor platoon', type: '', mgrs: ' 11S NV 4500 2300 ' };
    assert.equal(commandFor(values), 'add label=1/A sidc=hostile armor platoon mgrs=11S NV 4500 2300');
    assert.deepEqual(parseCommand(commandFor(values), ctx).values, { label: '1/A', sidc: 'hostile armor platoon', mgrs: '11S NV 4500 2300' });
  });
  it('Tab finishes a command, a sheet, a column and what the column takes', () => {
    const choicesFor = (c) => ({ type: ['Tank platoon', 'Tank company', 'Mortar section'], sidc: ['hostile armor platoon', 'hostile armor company'] })[c] ?? null;
    const tab = (t) => completeCommand(t, { ...ctx, choicesFor });
    assert.deepEqual(tab('ap'), { text: 'apply ', options: [] });
    assert.deepEqual(tab('go sy'), { text: 'go Systems ', options: [] });
    assert.deepEqual(tab('go coa_'), { text: 'go COA_', options: ['COA_1_units', 'COA_1_line', 'COA_2_units'] });
    assert.deepEqual(tab('add la'), { text: 'add label=', options: [] });
    assert.deepEqual(tab('add label=1/A p'), { text: 'add label=1/A purpose=', options: [] });
    assert.deepEqual(tab('add type=mo'), { text: 'add type=Mortar section ', options: [] });
    assert.deepEqual(tab('add type=ta'), { text: 'add type=Tank ', options: ['Tank platoon', 'Tank company'] });
    assert.deepEqual(tab('add type=Tank p'), { text: 'add type=Tank platoon ', options: [] });
    assert.deepEqual(tab('add sidc=hostile armor c'), { text: 'add sidc=hostile armor company ', options: [] });
    assert.deepEqual(tab('add label=1/A '), { text: 'add label=1/A ', options: ['sidc', 'higherFormation', 'type', 'task', 'purpose', 'mgrs'] });
    assert.deepEqual(tab('zz'), { text: 'zz', options: [] });
  });

  it('find and vim (D129)', () => {
    assert.deepEqual(parseCommand('find tank platoon', ctx), { verb: 'find', text: 'tank platoon' });
    assert.deepEqual(parseCommand('/1/A', ctx), { verb: 'find', text: '1/A' });
    assert.match(parseCommand('find', ctx).error, /find TEXT/);
    assert.deepEqual(parseCommand('vim on', ctx), { verb: 'vim', on: true });
    assert.deepEqual(parseCommand('vim off', ctx), { verb: 'vim', on: false });
    assert.deepEqual(parseCommand('vim', ctx), { verb: 'vim', on: null });
    assert.match(parseCommand('vim maybe', ctx).error, /vim on, or vim off/);
    assert.equal(completeCommand('vim o', ctx).options.join(' '), 'on off');
  });

  it('the tutorial: open, close, next, back, a lesson by number (D130)', () => {
    assert.deepEqual(parseCommand('tutorial', ctx), { verb: 'tutorial', on: true });
    assert.deepEqual(parseCommand('tutorial off', ctx), { verb: 'tutorial', on: false });
    assert.deepEqual(parseCommand('next', ctx), { verb: 'next' });
    assert.deepEqual(parseCommand('back', ctx), { verb: 'back' });
    assert.deepEqual(parseCommand('lesson 3', ctx), { verb: 'lesson', number: 3 });
    assert.match(parseCommand('lesson three', ctx).error, /lesson 3/);
  });
});
