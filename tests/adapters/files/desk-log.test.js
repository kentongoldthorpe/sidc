import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { logRows, logFile, LOG_FILE, LOG_COLUMNS } from '../../../src/adapters/files/desk-log.js';
import { createFileAccess } from '../../../src/adapters/ui/file-access.js';

const WHEN = '2026-12-07T10:00:00Z';

describe('the field desk log (D119)', () => {
  it('writes a row for each file that changed: new or changed, and the rows in and out', () => {
    const rows = logRows([
      { name: 'Gaps.csv', before: null, after: 'gap,status\nNo times,open\n' },
      { name: 'ORBAT_21.csv', before: 'label,sidc\nA,1\nB,2\n', after: 'label,sidc\nA,1\nB,3\nC,4\n' },
      { name: 'AO.csv', before: 'name\nX\n', after: 'name\nX\n' },
      { name: '_data.csv', before: 'a', after: 'b' },
    ], WHEN);
    assert.deepEqual(rows, [
      [WHEN, 'Gaps.csv', 'new', '', '1', '1', '0'],
      [WHEN, 'ORBAT_21.csv', 'changed', '2', '3', '2', '1'],
    ], 'an unchanged file and the app\'s own data file are not logged');
  });

  it('adds to the log that is there, starts one where there is none, and writes nothing when nothing changed', () => {
    const first = logFile(null, [{ name: 'Gaps.csv', before: null, after: 'gap\nA\n' }], WHEN);
    assert.equal(first.name, LOG_FILE);
    assert.equal(first.text.replace(/^\uFEFF/, '').split(/\r?\n/)[0], LOG_COLUMNS.join(','));
    const second = logFile(first.text, [{ name: 'Gaps.csv', before: 'gap\nA\n', after: 'gap\nA\nB\n' }], '2026-12-07T11:00:00Z');
    const lines = second.text.trim().split(/\r?\n/);
    assert.equal(lines.length, 3);
    assert.match(lines[1], /Gaps\.csv,new/);
    assert.match(lines[2], /11:00:00Z,Gaps\.csv,changed,1,2,1,0/);
    assert.equal(logFile(first.text, [], WHEN), null);
    assert.equal(logFile(first.text, [{ name: 'Gaps.csv', before: 'x', after: 'x' }], WHEN), null);
  });

  it('a save into a folder writes only the files that differ, then the log', async () => {
    const disk = new Map([['Gaps.csv', 'gap\nA\n'], ['AO.csv', 'name\nX\n']]);
    const writes = [];
    const handle = {
      name: 'DESK',
      getFileHandle: async (name, { create = false } = {}) => {
        if (!disk.has(name) && !create) throw new Error('NotFound');
        return {
          getFile: async () => ({ text: async () => disk.get(name) }),
          createWritable: async () => ({ write: async (blob) => { disk.set(name, await blob.text()); writes.push(name); }, close: async () => {} }),
        };
      },
    };
    const access = createFileAccess({ win: { showDirectoryPicker: async () => handle }, download: async () => {}, dtg: () => 'X' });
    const r = await access.saveFolder([{ name: 'Gaps.csv', text: 'gap\nA\nB\n' }, { name: 'AO.csv', text: 'name\nX\n' }, { name: 'Types.csv', text: 'name\n' }],
      { name: 'DESK', handle, zip: async () => new Uint8Array(), log: async (changes, textOf) => logFile(await textOf(LOG_FILE), changes, WHEN) });
    assert.deepEqual(writes, ['Gaps.csv', 'Types.csv', 'LOG.csv'], 'AO.csv was the same: left alone');
    assert.equal(r.changed, 2);
    assert.equal(r.count, 3);
    assert.match(disk.get('LOG.csv'), /Gaps\.csv,changed,1,2,1,0/);
    assert.match(disk.get('LOG.csv'), /Types\.csv,new,,0,0,0/);
  });
});
