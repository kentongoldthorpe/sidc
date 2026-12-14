// D128: the command line of the Sheets workspace: a row on one line, and words that move about.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, commandFor, completeCommand, findSheet, whatNext, viewAfter, VIEW_NAMES, COMMANDS } from '../../../src/adapters/files/sheet-command.js';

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
    assert.match(parseCommand('set', ctx).error, /set ROW COLUMN TEXT changes a row; set COLUMN TEXT fills the form/);
    assert.match(parseCommand('set 1/A', ctx).error, /set ROW COLUMN TEXT/);
    assert.match(parseCommand('launch', ctx).error, /"launch" is not a command \(help lists them\)/);
    assert.match(parseCommand('apply now', ctx).error, /apply takes nothing after it/);
  });
  it('the other words', () => {
    assert.deepEqual(['help', '?', 'sheets', 'clear', 'apply', 'undo', 'discard', ''].map((t) => parseCommand(t, ctx).verb), ['help', 'help', 'sheets', 'clear', 'apply', 'undo', 'discard', 'none']);
    assert.deepEqual([parseCommand('term', ctx), parseCommand('zoom', ctx), parseCommand('zoom sheet', ctx)], [{ verb: 'focus', pane: 'term' }, { verb: 'view', view: 'all' }, { verb: 'view', view: 'sheet' }]);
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

  it('reads a word cut short where no other starts the same, as a router does (D131)', () => {
    assert.deepEqual(parseCommand('disc', ctx), { verb: 'discard' });
    assert.deepEqual(parseCommand('ap', ctx), { verb: 'apply' });
    assert.deepEqual(parseCommand('u', ctx), { verb: 'undo' });
    assert.deepEqual(parseCommand('g sys', ctx), { verb: 'go', sheet: 'Systems' });
    assert.deepEqual(parseCommand('ad lab=1/A ty=Tank platoon', ctx), { verb: 'add', values: { label: '1/A', type: 'Tank platoon' } });
    assert.match(parseCommand('s', ctx).error, /"s" could be sheets, show, set, sheet, Systems/);
    assert.match(parseCommand('add t=x', ctx).error, /"t" is not a column/, 'type and task: not cut short enough');
    assert.deepEqual(parseCommand('gaps', ctx), { verb: 'go', sheet: 'Gaps' }, 'a sheet by its name still goes there');
    assert.equal(completeCommand('ad lab=1/A ty=Ta', { ...ctx, choicesFor: (c) => (c === 'type' ? ['Tank platoon', 'Company HQ'] : null) }).text, 'ad lab=1/A ty=Tank platoon ', 'Tab finishes the word after words cut short');
    assert.equal(completeCommand('g sy', ctx).text, 'g Systems ');
    assert.deepEqual(parseCommand('types', ctx), { verb: 'go', sheet: 'Types' });
  });

  it('reads a row without "=", the name of the row first, as a router does (D146)', () => {
    assert.deepEqual(parseCommand('add 1/A type Tank platoon task Block', ctx), { verb: 'add', values: { label: '1/A', type: 'Tank platoon', task: 'Block' } });
    assert.deepEqual(parseCommand('add label 1/A task Block', ctx), { verb: 'add', values: { label: '1/A', task: 'Block' } });
    assert.deepEqual(parseCommand('add 1/A', ctx), { verb: 'add', values: { label: '1/A' } });
    assert.deepEqual(parseCommand('add 1/A task "Block the type of road"', ctx), { verb: 'add', values: { label: '1/A', task: 'Block the type of road' } }, 'quotes keep a column\'s name in a text');
    assert.match(parseCommand('add 1/A label 2/A', ctx).error, /which is the row's label/);
    assert.deepEqual(parseCommand('add 1/A type=Tank platoon', ctx), { verb: 'add', values: { label: '1/A', type: 'Tank platoon' } }, 'the two ways together');
    assert.deepEqual(parseCommand('add label=Tank type task', ctx), { verb: 'add', values: { label: 'Tank type task' } }, 'with = written, only = begins a column');
  });
  it('set changes a row when a row is named before the columns; with none it fills the form (D146)', () => {
    assert.deepEqual(parseCommand('set 1/A task Screen', ctx), { verb: 'set', row: '1/A', values: { task: 'Screen' } });
    assert.deepEqual(parseCommand('set 4 task=Screen type=Tank platoon', ctx), { verb: 'set', row: '4', values: { task: 'Screen', type: 'Tank platoon' } });
    assert.deepEqual(parseCommand('set "A CO" task Screen', ctx), { verb: 'set', row: 'A CO', values: { task: 'Screen' } });
    assert.deepEqual(parseCommand('set task Screen', ctx), { verb: 'set', values: { task: 'Screen' } });
    assert.deepEqual(parseCommand('set task=Screen', ctx), { verb: 'set', values: { task: 'Screen' } });
  });
  it('show and no (D146)', () => {
    assert.deepEqual(parseCommand('show', ctx), { verb: 'show', what: 'sheet' });
    assert.deepEqual(parseCommand('sho ch', ctx), { verb: 'show', what: 'changes' });
    assert.deepEqual(parseCommand('show problems', ctx), { verb: 'show', what: 'problems' });
    assert.deepEqual(parseCommand('show sheets', ctx), { verb: 'sheets' });
    assert.deepEqual(parseCommand('show 1/A', ctx), { verb: 'show', what: 'row', row: '1/A' });
    assert.deepEqual(parseCommand('no 1/A', ctx), { verb: 'no', row: '1/A' });
    assert.match(parseCommand('no', ctx).error, /no ROW/);
    const rows = { ...ctx, rowNames: ['1/A', '2/A', 'A CO'] };
    assert.equal(completeCommand('no A', rows).text, 'no A CO ');
    assert.deepEqual(whatNext('show ', rows).options, ['changes', 'problems', '1/A', '2/A', 'A CO']);
  });
  it('reads a column\'s name in quotes before = ("threat model"=MECH)', () => {
    assert.deepEqual(parseCommand('add name=X "threat model"=MECH', { sheets: [], columns: ['name', 'threat model'] }), { verb: 'add', values: { name: 'X', 'threat model': 'MECH' } });
    assert.deepEqual(parseCommand('add X threat model MECH', { sheets: [], columns: ['name', 'threat model'] }), { verb: 'add', values: { name: 'X', 'threat model': 'MECH' } });
  });

  it('view: the screens by number, name, next and back; zoom is the same thing by pane (D131)', () => {
    assert.deepEqual(VIEW_NAMES, ['all', 'input', 'data', 'term', 'form', 'sheet', 'picture']);
    assert.deepEqual(parseCommand('view 2', ctx), { verb: 'view', view: 'input' });
    assert.deepEqual(parseCommand('view map', ctx), { verb: 'view', view: 'picture' }, 'its old name still goes there');
    assert.deepEqual(parseCommand('view pic', ctx), { verb: 'view', view: 'picture' });
    assert.deepEqual(parseCommand('visual weather', ctx), { verb: 'visual', name: 'weather' });
    assert.match(parseCommand('visual', ctx).error, /row, map, mcoo, threat, weather or export/);
    assert.deepEqual(parseCommand('view d', ctx), { verb: 'view', view: 'data' });
    assert.deepEqual(parseCommand('view next', ctx), { verb: 'view', step: 1 });
    assert.deepEqual(parseCommand('view back', ctx), { verb: 'view', step: -1 });
    assert.match(parseCommand('view 9', ctx).error, /1 all, 2 input, 3 data, 4 term, 5 form, 6 sheet, 7 picture/);
    assert.deepEqual(parseCommand('zoom sheet', ctx), { verb: 'view', view: 'sheet' });
    assert.deepEqual(parseCommand('zoom preview', ctx), { verb: 'view', view: 'picture' });
    assert.deepEqual(parseCommand('zoom', ctx), { verb: 'view', view: 'all' });
    assert.equal(viewAfter('all', 1), 'input');
    assert.equal(viewAfter('all', -1), 'picture', 'back from the first is the picture alone');
    assert.equal(viewAfter('picture', 1), 'all');
  });

  it('? says what can come next, and is a ? inside a value (D131)', () => {
    const more = { ...ctx, choicesFor: (c) => (c === 'type' ? ['Tank platoon', 'Company HQ'] : null) };
    assert.ok(whatNext('', more).options.includes('add'));
    assert.deepEqual(whatNext('s', more).options, ['sheets', 'show', 'set', 'sheet', 'Systems']);
    assert.deepEqual(whatNext('go coa_1', more).options, ['COA_1_units', 'COA_1_line']);
    assert.deepEqual(whatNext('add ', more).options, columns.map((c) => `${c}=`));
    assert.deepEqual(whatNext('add label=1/A t', more).options, ['type=', 'task=']);
    assert.deepEqual(whatNext('add type=', more), { what: 'type takes', options: ['Tank platoon', 'Company HQ'] });
    assert.equal(whatNext('add label=Who', more), null, 'a ? in a name is typed');
    assert.equal(whatNext('find wh', more), null);
    assert.deepEqual(whatNext('view ', more).options.slice(0, 2), ['1 all', '2 input']);
  });
});
