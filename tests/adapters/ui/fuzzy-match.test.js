// The dropdown search's fuzzy matching (D57).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fuzzyMatch, fuzzyFilter } from '../../../src/adapters/ui/fuzzy-match.js';
import { SYMBOL_SETS } from '../../../src/adapters/ui/symbology-2525d.js';

const names = (query, list, extra = () => '') => fuzzyFilter(query, list, (t) => [t, extra(t)]).map((r) => r.item);

describe('fuzzy matching', () => {
  it('finds words as they are, letters in order, and every word of the query', () => {
    assert.ok(fuzzyMatch('def', 'Air Defense'));
    assert.ok(fuzzyMatch('adf', 'Air Defense'), 'letters in order, with gaps');
    assert.ok(fuzzyMatch('air def', 'Air Defense'));
    assert.equal(fuzzyMatch('daf', 'Air Defense'), null, 'not in order');
    assert.equal(fuzzyMatch('air tank', 'Air Defense'), null, 'every word must be found');
    assert.deepEqual(fuzzyMatch('', 'x'), { score: 0, marks: [] });
  });
  it('marks the letters it found, to highlight', () => {
    assert.deepEqual(fuzzyMatch('def', 'Air Defense').marks, [4, 5, 6]);
    assert.deepEqual(fuzzyMatch('ad', 'Air Defense').marks, [0, 4]);
  });
  it('ranks a whole word, then a word start, above letters scattered (and drops those when something matches well)', () => {
    assert.deepEqual(names('arm', ['Field Artillery Mortar', 'Armor', 'Swarm']), ['Armor', 'Swarm']);
    assert.deepEqual(names('flm', ['Field Artillery Mortar', 'Armor']), ['Field Artillery Mortar'], 'scattered letters are kept when nothing matches better');
    assert.deepEqual(names('fa', ['Infantry', 'Field Artillery']), ['Field Artillery', 'Infantry']);
  });
  it('searches the group and the code after the text, scoring less', () => {
    const extra = (t) => ({ Mortar: 'Fires 130800', Infantry: 'Movement and Maneuver 121100' })[t];
    assert.deepEqual(names('fires', ['Infantry', 'Mortar'], extra), ['Mortar']);
    assert.deepEqual(names('121100', ['Infantry', 'Mortar'], extra), ['Infantry']);
    assert.equal(fuzzyMatch('mortar fires', 'Mortar', 'Fires').marks.length, 6, 'marks are in the text only');
  });
  it('with no query, keeps every item in order', () => assert.deepEqual(names('  ', ['b', 'a']), ['b', 'a']));
  it('finds what people type in the land unit list', () => {
    const land = SYMBOL_SETS.find((s) => s.code === '10').entities.map((e) => e[1]);
    assert.equal(names('air def', land)[0], 'Air Defense');
    assert.match(names('arm recon', land)[0], /Recon/);
    assert.equal(names('mtr', land).includes('Mortar'), true);
    const airDef = names('air def', land);
    assert.deepEqual(airDef.slice(0, 2), ['Air Defense', 'Air and Missile Defense']);
    assert.ok(airDef.length <= 6, `a short list, not every name with those letters: ${airDef.join(' | ')}`);
  });
});
