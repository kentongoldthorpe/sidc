// The field desk's log (D119): LOG.csv in the folder, one row for each file a save changed: when,
// which file, new or changed, and how many rows went in and out. It is a record to read, not data:
// the app never reads it back, and the desk works the same if it is deleted.
import { readCsv, writeCsv } from './csv.js';
import { TABS } from './workbook.js';
import { DATA_FILE } from './sheet-folder.js';

export const LOG_FILE = 'LOG.csv';
export const LOG_COLUMNS = Object.freeze(['when', 'file', 'change', 'rows before', 'rows after', 'rows added', 'rows removed']);
/** Files that change on every save and say nothing a person wants logged. */
const QUIET = [DATA_FILE, `${TABS.data}.csv`, `${TABS.readme}.csv`, LOG_FILE].map((n) => n.toLowerCase());

const lines = (text) => (text ?? '').split(/\r?\n/).filter((l) => l.trim() !== '');
const dataRows = (text) => Math.max(0, lines(text).length - 1); // without the heading

/**
 * The log rows for one save.
 * @param {{ name: string, before: string | null, after: string }[]} changes  files written: what was there (null: nothing), what is now
 * @param {string} when  the time of the save, as written in the log
 * @returns {string[][]}
 */
export function logRows(changes, when) {
  return changes.filter((c) => !QUIET.includes(c.name.toLowerCase()) && c.before !== c.after).map((c) => {
    const was = lines(c.before).slice(1);
    const now = lines(c.after).slice(1);
    const count = (list) => { const m = new Map(); for (const l of list) m.set(l, (m.get(l) ?? 0) + 1); return m; };
    const [a, b] = [count(was), count(now)];
    const only = (x, y) => [...x].reduce((n, [line, k]) => n + Math.max(0, k - (y.get(line) ?? 0)), 0);
    return [when, c.name, c.before === null ? 'new' : 'changed', c.before === null ? '' : String(dataRows(c.before)), String(dataRows(c.after)), String(only(b, a)), String(only(a, b))];
  });
}

/**
 * LOG.csv with one save's rows added at the end. A log that cannot be read is started again, never an error.
 * @param {string | null} existing  the file as it is (null: none yet)
 * @returns {{ name: string, text: string } | null}  null: nothing to log
 */
export function logFile(existing, changes, when) {
  const rows = logRows(changes, when);
  if (!rows.length) return null;
  const read = existing ? readCsv(existing) : null;
  const kept = read?.ok ? read.rows.slice(1).map((r) => r.cells) : [];
  return { name: LOG_FILE, text: writeCsv([...LOG_COLUMNS], [...kept, ...rows]) };
}
