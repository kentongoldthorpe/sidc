// The command line of the Sheets workspace (D128): a row typed on one line, and the few words that
// move about. Pure: text in, what to do out; the view does it. A command is the form filled in at
// once ("add label=1/A sidc=hostile armor platoon mgrs=11S NV 4500 2300"), read into the same boxes
// and checked by the same rules, so there is one behaviour to learn.
//
//   parseCommand(text, { sheets, columns }) → { verb, … } | { error }
//   commandFor(values)                      → "add label=1/A sidc=hostile armor platoon"   (what a click did, as typed)
//   completeCommand(text, { sheets, columns, choicesFor }) → { text, options }             (Tab)
//   COMMANDS                                → [word, what it does][]                        (help)

export const COMMANDS = Object.freeze([
  ['go NAME', 'show a sheet (its name, or the start of it); a sheet\'s name alone does the same'],
  ['sheets', 'list the sheets'],
  ['set COLUMN=TEXT …', 'put text in the form\'s boxes'],
  ['add COLUMN=TEXT …', 'add a row: the boxes as given (with none: the form as it stands)'],
  ['clear', 'empty the form'],
  ['apply', 'check the edits and list what they change'],
  ['undo', 'take back the last edit'],
  ['discard', 'drop this sheet\'s edits'],
  ['form | preview | sheet | term', 'go to that pane'],
  ['view N | NAME | next | back', 'the screens in turn: 1 all four, 2 input (form, command line), 3 data (picture, sheet), 4 term, 5 form, 6 sheet, 7 picture'],
  ['tool NAME', 'what the form quadrant shows: row (the form to add a row), or a tool by the name on its tab (coas, terrain, weather-forecasts …)'],
  ['visual NAME', 'what the picture shows: row (the row drawn), map, mcoo, threat, weather, export'],
  ['zoom [PANE]', 'give one pane the whole screen; zoom alone: all four again'],
  ['?', 'what can come next (a word may be cut short where no other starts the same: disc, sh, lab=)'],
  ['find TEXT   (or /TEXT)', 'go to the next cell holding the text'],
  ['vim on | off', 'vim keys in the sheet: h j k l, i, x, dd, o, u, gg, G, /, n (vim alone says which, and lists them)'],
  ['tutorial [off] | next | back | lesson N', 'the tutorial, where its folder is beside the app'],
  ['help', 'this list'],
]);
export const PANES = Object.freeze(['form', 'preview', 'sheet', 'term']);
/** The screens, in the order next and back go through them (D131). Each: [name, the panes it shows]. */
export const VIEWS = Object.freeze([
  ['all', PANES], ['input', ['form', 'term']], ['data', ['preview', 'sheet']],
  ['term', ['term']], ['form', ['form']], ['sheet', ['sheet']], ['picture', ['preview']], // the picture alone: the map and the other visuals, expanded (D136)
].map(([name, panes]) => Object.freeze({ name, panes: Object.freeze(panes) })));
export const VIEW_NAMES = Object.freeze(VIEWS.map((v) => v.name));
/** The screen `by` steps on from this one, going round at the ends. */
export const viewAfter = (name, by = 1) => VIEW_NAMES[(((Math.max(0, VIEW_NAMES.indexOf(name)) + by) % VIEWS.length) + VIEWS.length) % VIEWS.length];
/** The screen that is one pane alone. */
export const viewOfPane = (pane) => (pane === 'preview' ? 'picture' : pane);
const VERBS = Object.freeze(['go', 'sheets', 'set', 'add', 'clear', 'apply', 'undo', 'discard', 'zoom', 'view', 'visual', 'tool', 'find', 'vim', 'tutorial', 'next', 'back', 'lesson', 'help', ...PANES]);
const lower = (s) => String(s ?? '').trim().toLowerCase();

/** The sheet a word names: exactly, else the only one starting with it, else the only one holding it. */
export function findSheet(word, sheets) {
  const norm = (x) => lower(x).replace(/\s+/g, '_');
  const w = norm(word);
  if (!w) return { error: 'name a sheet' };
  const exact = sheets.find((s) => norm(s) === w);
  if (exact) return { sheet: exact };
  for (const test of [(s) => norm(s).startsWith(w), (s) => norm(s).includes(w)]) {
    const found = sheets.filter(test);
    if (found.length === 1) return { sheet: found[0] };
    if (found.length > 1) return { error: `"${word}" could be ${found.slice(0, 8).join(', ')}${found.length > 8 ? ', …' : ''}` };
  }
  return { error: `there is no sheet "${word}" (sheets lists them)` };
}

/** Where each "column=" begins in the text: [{ column, at, from }] in order. A column's name may hold spaces. */
function assignments(text, columns) {
  const found = [];
  const byLength = [...columns].sort((a, b) => b.length - a.length);
  for (let i = 0; i < text.length; i += 1) {
    if (i > 0 && !/\s/.test(text[i - 1])) continue;
    const column = byLength.find((c) => lower(text.slice(i, i + c.length)) === lower(c) && text[i + c.length] === '=');
    if (column) { found.push({ column, at: i, from: i + column.length + 1 }); i += column.length; continue; }
    // cut short, as far as no other column starts the same ("lab=" for label)
    const short = /^([A-Za-z_]\w*)=/.exec(text.slice(i));
    const starts = short ? columns.filter((c) => lower(c).startsWith(lower(short[1]))) : [];
    if (starts.length === 1) { found.push({ column: starts[0], at: i, from: i + short[1].length + 1 }); i += short[1].length; }
  }
  return found;
}
/** "a=1 b=two words" → { a: '1', b: 'two words' } for the sheet's columns; a word= that is no column is an error. */
function readValues(text, columns) {
  const found = assignments(text, columns);
  const stray = (found.length ? text.slice(0, found[0].at) : text).trim();
  if (stray) return { error: found.length || /=/.test(stray) ? `"${stray.split('=')[0].trim()}" is not a column of this sheet: ${columns.join(', ')}` : `write COLUMN=TEXT: ${columns.join(', ')}` };
  const values = {};
  found.forEach((f, i) => {
    const raw = text.slice(f.from, found[i + 1]?.at ?? text.length).trim();
    values[f.column] = raw.replace(/^"(.*)"$/, '$1');
  });
  for (const [column, value] of Object.entries(values)) {
    const m = /(?:^|\s)([A-Za-z_][\w]*)=/.exec(value);
    if (m) return { error: `"${m[1]}" is not a column of this sheet: ${columns.join(', ')}` };
    values[column] = value;
  }
  return { values };
}

/**
 * @param {string} text  what was typed
 * @param {{ sheets: string[], columns: string[] }} context  the sheets' names, and the shown sheet's columns a person fills in
 */
export function parseCommand(text, { sheets = [], columns = [] } = {}) {
  const line = String(text ?? '').trim().replace(/^:/, '').trim();
  if (!line) return { verb: 'none' };
  if (line.startsWith('/')) return line.length > 1 ? { verb: 'find', text: line.slice(1).trim() } : { error: 'write the text to find after /' };
  const [first, ...restWords] = line.split(/\s+/);
  const rest = line.slice(first.length).trim();
  let verb = lower(first);
  if (!VERBS.includes(verb) && verb !== '?') { // a word cut short, as far as no other command starts the same
    const starts = VERBS.filter((v) => v.startsWith(verb));
    const w = line.toLowerCase().replace(/\s+/g, '_');
    const named = sheets.filter((x) => x.toLowerCase().replace(/\s+/g, '_').startsWith(w));
    const exact = named.some((x) => x.toLowerCase().replace(/\s+/g, '_') === w);
    if (!exact && starts.length && (named.length || starts.length > 1) && !restWords.length) return { error: `"${first}" could be ${[...starts, ...named].slice(0, 10).join(', ')}` };
    if (!exact && starts.length > 1) return { error: `"${first}" could be ${starts.join(', ')}` };
    if (!exact && starts.length === 1) verb = starts[0];
  }
  if (verb === 'help' || verb === '?') return { verb: 'help' };
  if (['sheets', 'clear', 'apply', 'undo', 'discard'].includes(verb)) return rest ? { error: `${verb} takes nothing after it` } : { verb };
  if (PANES.includes(verb)) return { verb: 'focus', pane: verb };
  if (verb === 'tool') return /^[a-z][a-z-]*$/i.test(rest.trim()) ? { verb: 'tool', name: lower(rest) } : { error: 'tool takes one name: row, or the name on a tab of the form quadrant' };
  if (verb === 'visual') return /^[a-z]+$/i.test(rest.trim()) ? { verb: 'visual', name: lower(rest) } : { error: 'visual takes one name: row, map, mcoo, threat, weather or export' };
  if (verb === 'zoom') {
    if (!rest) return { verb: 'view', view: 'all' };
    return PANES.includes(lower(rest)) ? { verb: 'view', view: viewOfPane(lower(rest)) } : { error: `zoom takes ${PANES.join(', ')}` };
  }
  if (verb === 'view') {
    const w = lower(rest);
    if (w === 'next' || w === 'back') return { verb: 'view', step: w === 'next' ? 1 : -1 };
    if (/^\d+$/.test(w) && VIEWS[Number(w) - 1]) return { verb: 'view', view: VIEWS[Number(w) - 1].name };
    if (w === 'map') return { verb: 'view', view: 'picture' }; // its old name
    const named = VIEW_NAMES.filter((n) => n.startsWith(w));
    if (w && (VIEW_NAMES.includes(w) || named.length === 1)) return { verb: 'view', view: VIEW_NAMES.includes(w) ? w : named[0] };
    return { error: `view takes a number or a name: ${VIEWS.map((v, i) => `${i + 1} ${v.name}`).join(', ')}; or next, back` };
  }
  if (verb === 'tutorial') {
    if (!rest || lower(rest) === 'on') return { verb: 'tutorial', on: true };
    return lower(rest) === 'off' ? { verb: 'tutorial', on: false } : { error: 'tutorial, or tutorial off' };
  }
  if (verb === 'next' || verb === 'back') return rest ? { error: `${verb} takes nothing after it` } : { verb };
  if (verb === 'lesson') return /^\d+$/.test(rest) ? { verb: 'lesson', number: Number(rest) } : { error: 'lesson and its number: lesson 3' };
  if (verb === 'find') return rest ? { verb: 'find', text: rest } : { error: 'find TEXT' };
  if (verb === 'vim') {
    if (!rest) return { verb: 'vim', on: null };
    return ['on', 'off'].includes(lower(rest)) ? { verb: 'vim', on: lower(rest) === 'on' } : { error: 'vim on, or vim off' };
  }
  if (verb === 'go') { const r = findSheet(rest, sheets); return r.error ? { error: r.error } : { verb: 'go', sheet: r.sheet }; }
  if (verb === 'set' || verb === 'add') {
    if (!rest) return verb === 'add' ? { verb: 'add', values: {} } : { error: `set COLUMN=TEXT: ${columns.join(', ')}` };
    const r = readValues(rest, columns);
    return r.error ? { error: r.error } : { verb, values: r.values };
  }
  const named = findSheet(line, sheets); // a sheet's name alone
  if (!named.error) return { verb: 'go', sheet: named.sheet };
  return { error: `"${restWords.length ? first : line}" is not a command (help lists them)` };
}

/** A row as the command that adds it: only the filled boxes, in the order given. */
export const commandFor = (values) => `add ${Object.entries(values).filter(([, v]) => String(v ?? '').trim()).map(([k, v]) => `${k}=${String(v).trim()}`).join(' ')}`.trim();

const startsWith = (list, typed) => list.filter((x) => lower(x).startsWith(lower(typed)));
const common = (list) => list.reduce((a, b) => { let i = 0; while (i < a.length && i < b.length && a[i].toLowerCase() === b[i].toLowerCase()) i += 1; return a.slice(0, i); });

/**
 * Tab: finish the word being typed. One match: written out; several: as far as they agree, and listed.
 * @param {{ sheets: string[], columns: string[], choicesFor: (column: string) => string[] | null }} context
 * @returns {{ text: string, options: string[] }}
 */
export function completeCommand(text, { sheets = [], columns = [], choicesFor = () => null } = {}) {
  const line = String(text ?? '').replace(/^\s+/, '');
  const finish = (head, typed, list, after = ' ') => {
    const found = startsWith(list, typed);
    if (!found.length) return { text: line, options: [] };
    if (found.length === 1) return { text: `${head}${found[0]}${after}`, options: [] };
    const shared = common(found);
    return { text: `${head}${shared.length >= typed.length ? shared : typed}`, options: found.slice(0, 30) };
  };
  if (!/\s/.test(line)) return finish('', line, [...VERBS, ...sheets.filter((s) => !VERBS.includes(lower(s)))]);
  const typedVerb = lower(line.split(/\s+/)[0]);
  const verb = VERBS.includes(typedVerb) ? typedVerb : (VERBS.filter((v) => v.startsWith(typedVerb)).length === 1 ? VERBS.find((v) => v.startsWith(typedVerb)) : typedVerb); // cut short
  const rest = line.slice(typedVerb.length).replace(/^\s+/, '');
  const head = line.slice(0, line.length - rest.length);
  if (verb === 'go') return finish(head, rest, sheets);
  if (verb === 'zoom') return finish(head, rest, PANES);
  if (verb === 'view') return finish(head, rest, [...VIEW_NAMES, 'next', 'back']);
  if (verb === 'vim') return finish(head, rest, ['on', 'off']);
  if (verb === 'visual') return finish(head, rest, ['row', 'map', 'mcoo', 'threat', 'weather', 'export']);
  if (verb === 'set' || verb === 'add') {
    const found = assignments(rest, columns);
    const last = found.at(-1);
    const tail = last ? rest.slice(last.from) : rest;
    const word = /(?:^|\s)(\S*)$/.exec(rest)[1];
    if (last && !/\s\S*$/.test(tail)) return finish(head + rest.slice(0, last.from), tail, choicesFor(last.column) ?? []); // a value: what the column takes
    if (last && (choicesFor(last.column) ?? []).some((c) => lower(c).startsWith(lower(tail)) && lower(c) !== lower(tail))) return finish(head + rest.slice(0, last.from), tail, choicesFor(last.column)); // a value of several words
    return finish(head + rest.slice(0, rest.length - word.length), word, columns.filter((c) => !found.some((f) => f.column === c)), '=');
  }
  return { text: line, options: [] };
}

/**
 * "?" as on a router: what can come next, without running anything. Null while a value is being
 * typed (there a ? is a ?).
 * @returns {{ options: string[], what: string } | null}
 */
export function whatNext(text, { sheets = [], columns = [], choicesFor = () => null } = {}) {
  const line = String(text ?? '').replace(/^\s+/, '');
  if (!line.trim()) return { what: 'A command', options: VERBS.filter((v) => !PANES.includes(v)) };
  const words = line.split(/\s+/);
  const verb = VERBS.find((v) => v === lower(words[0])) ?? (VERBS.filter((v) => v.startsWith(lower(words[0]))).length === 1 ? VERBS.find((v) => v.startsWith(lower(words[0]))) : null);
  if (words.length === 1) { const found = startsWith([...VERBS, ...sheets], words[0]); return { what: found.length ? 'Could be' : 'No command or sheet starts with that', options: found }; }
  const rest = line.slice(words[0].length).replace(/^\s+/, '');
  if (verb === 'go') return { what: 'A sheet', options: startsWith(sheets, rest) };
  if (verb === 'zoom') return { what: 'A pane', options: startsWith(PANES, rest) };
  if (verb === 'view') return { what: 'A screen', options: startsWith([...VIEWS.map((v, i) => `${i + 1} ${v.name}`), 'next', 'back'], rest) };
  if (verb === 'vim') return { what: 'One of', options: ['on', 'off'] };
  if (verb === 'tutorial') return { what: 'Nothing, or', options: ['off'] };
  if (verb === 'lesson') return { what: 'Its number', options: [] };
  if (verb === 'find') return null;
  if (verb === 'set' || verb === 'add') {
    const found = assignments(rest, columns);
    const last = found.at(-1);
    const tail = last ? rest.slice(last.from) : rest;
    const word = /(?:^|\s)(\S*)$/.exec(rest)[1];
    const free = columns.filter((c) => !found.some((f) => f.column === c));
    if (last && !/\s$/.test(tail)) { // in a value, unless its last word begins a column
      const offered = choicesFor(last.column);
      if (!tail.trim()) return offered?.length ? { what: `${last.column} takes`, options: offered.slice(0, 40) } : null;
      if (!/\s/.test(tail) || !word || !startsWith(free, word).length) return null;
    }
    return { what: 'A column', options: startsWith(free, word).map((c) => `${c}=`) };
  }
  return { what: 'Nothing more', options: [] };
}
