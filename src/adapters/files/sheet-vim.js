// Vim keys for the Sheets grid (D129): off until "vim on" is typed in the terminal. Pure: a key and
// what was pressed before it in, what to do out; the view does it. Only the keys that mean something
// in a table are here, and they mean what they mean in vim.
//
//   vimKey(pending, key) → { pending, action }   action: null (more keys to come, or not a key of ours)
//   findCell(rows, from, text, back)             → { r, c } | null   (search; wraps round)
//   VIM_KEYS                                     → [keys, what they do][]   (help)

export const VIM_KEYS = Object.freeze([
  ['h j k l', 'left, down, up, right (a number first repeats: 5j)'],
  ['w b', 'next cell, cell before'],
  ['0 $', 'first cell of the row, last'],
  ['gg G', 'first row, last row (a number first: that row, 12G)'],
  ['i a Enter', 'type in the cell, keeping what is there'],
  ['c s', 'type in the cell, starting empty'],
  ['Escape', 'while typing: keep the text and stop typing'],
  ['x', 'empty the cell'],
  ['dd', 'delete the row'],
  ['o O', 'add a row below, above'],
  ['u', 'take back the last edit'],
  ['/', 'search: type the text and Enter'],
  ['n N', 'next match, the one before'],
  [':', 'the command line'],
]);

const MOVES = { h: [0, -1], j: [1, 0], k: [-1, 0], l: [0, 1], w: [0, 1], b: [0, -1] };
const SIMPLE = { i: { do: 'edit' }, a: { do: 'edit' }, c: { do: 'edit', empty: true }, s: { do: 'edit', empty: true }, x: { do: 'clear' }, u: { do: 'undo' },
  o: { do: 'addRow', by: 1 }, O: { do: 'addRow', by: 0 }, '/': { do: 'search' }, n: { do: 'next', back: false }, N: { do: 'next', back: true },
  $: { do: 'rowEnd' }, ':': { do: 'command' } };

/**
 * @param {string} pending  keys pressed so far that are not yet a whole command ("", "5", "d", "1g")
 * @param {string} key      the key pressed (KeyboardEvent.key)
 * @returns {{ pending: string, action: object | null, ours: boolean }}  ours: the key was taken (do not type it)
 */
export function vimKey(pending, key) {
  const m = /^(\d*)([gd]?)$/.exec(pending ?? '') ?? ['', '', ''];
  const count = m[1] ? Number(m[1]) : null;
  const done = (action) => ({ pending: '', action, ours: true });
  if (key === 'Escape') return { pending: '', action: null, ours: pending !== '' };
  if (key.length !== 1) return { pending: pending ?? '', action: null, ours: false };
  if (m[2] === 'g') return key === 'g' ? done({ do: 'row', row: count ?? 1 }) : done(null);
  if (m[2] === 'd') return key === 'd' ? done({ do: 'deleteRow' }) : done(null);
  if (/\d/.test(key) && (key !== '0' || m[1])) return { pending: `${m[1]}${key}`, action: null, ours: true };
  if (key === '0') return done({ do: 'rowStart' });
  if (key === 'g' || key === 'd') return { pending: `${m[1]}${key}`, action: null, ours: true };
  if (key === 'G') return done({ do: 'row', row: count ?? 'last' });
  if (MOVES[key]) { const n = count ?? 1; return done({ do: 'move', by: [MOVES[key][0] * n, MOVES[key][1] * n] }); }
  if (SIMPLE[key]) return done({ ...SIMPLE[key] });
  return done(null); // a letter that is no command does nothing; it does not start typing
}

/**
 * The next cell holding the text after `from` (before it, with back), reading row by row and going
 * round at the end. Row 0 is the header and is not searched. Case does not matter.
 */
export function findCell(rows, from, text, back = false) {
  const want = String(text ?? '').trim().toLowerCase();
  const width = rows[0]?.length ?? 0;
  const cells = (rows.length - 1) * width;
  if (!want || cells <= 0) return null;
  const start = (Math.max(1, from.r) - 1) * width + from.c;
  for (let i = 1; i <= cells; i += 1) {
    const at = (((start + (back ? -i : i)) % cells) + cells) % cells;
    const r = Math.floor(at / width) + 1;
    const c = at % width;
    const cell = rows[r]?.[c];
    const shown = cell && typeof cell === 'object' ? (cell.v ?? cell.text ?? '') : (cell ?? '');
    if (String(shown).toLowerCase().includes(want)) return { r, c };
  }
  return null;
}
