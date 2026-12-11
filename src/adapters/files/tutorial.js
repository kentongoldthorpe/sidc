// The tutorial (D130): lessons kept as data in a folder beside the app (tutorial/tutorial.js), so a
// unit can rewrite them for its own order without touching the app. Pure: the lessons and the state
// of the sheets in, where the learner is and whether a step is done out.
//
//   readTutorial(data)          → { ok: true, tutorial } | { ok: false, reason }
//   stepDone(done, state)       → boolean     state: { shown, sheets, applied, ran }
//   placeIn(tutorial, place)    → { lesson, step } kept inside the lessons
//   stepAfter / stepBefore(tutorial, place) → the next place, or null at an end
//   stepCount(tutorial, place)  → { lesson, lessons, step, steps, done, total }
//
// A step: { say, type?, done? }. `say` is what to do; `type` a command to type; `done` how the app
// can tell it was done (none: a step to read). `done` is one of, or { all: [ … ] } of:
//   { shown: 'Systems' }                      that sheet is the one shown
//   { ran: 'help' }                           a command starting with this was run (typed or clicked)
//   { sheet: 'Systems', row: { name: 'Tank gun' } }   a row with these cells (edits count)
//   { sheet: 'Systems', rows: 3 }             at least that many rows
//   { sheet: 'COA_1_units' }                  the sheet is there
//   … with applied: true                      in the workbook itself, not only as an edit

export const TUTORIAL_FORMAT = 'coa-builder/tutorial';
const lower = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const sheetName = (v) => lower(v).replace(/ /g, '_');
const isText = (v) => typeof v === 'string' && v.trim() !== '';

function checkDone(done, where) {
  if (done === undefined || done === null) return null;
  if (typeof done !== 'object' || Array.isArray(done)) return `${where}: done is not a set of things to look for`;
  if (done.all !== undefined) {
    if (!Array.isArray(done.all) || !done.all.length) return `${where}: done.all is a list of things to look for`;
    for (const d of done.all) { const p = checkDone(d, where); if (p) return p; }
    return null;
  }
  const known = ['shown', 'ran', 'sheet', 'row', 'rows', 'applied'];
  const stray = Object.keys(done).find((k) => !known.includes(k));
  if (stray) return `${where}: done has "${stray}", which is not one of ${known.join(', ')}`;
  if (!isText(done.shown) && !isText(done.ran) && !isText(done.sheet)) return `${where}: done names a sheet (sheet), the sheet shown (shown) or a command (ran)`;
  if ((done.row !== undefined || done.rows !== undefined) && !isText(done.sheet)) return `${where}: done.row and done.rows need the sheet they are in`;
  if (done.row !== undefined && (typeof done.row !== 'object' || !done.row || !Object.keys(done.row).length)) return `${where}: done.row is the cells to look for, as { column: text }`;
  if (done.rows !== undefined && !(Number.isInteger(done.rows) && done.rows > 0)) return `${where}: done.rows is a whole number of rows`;
  return null;
}

/** Check a tutorial file's contents; the reason says where it is wrong, for the person who wrote it. */
export function readTutorial(data) {
  if (!data || typeof data !== 'object') return { ok: false, reason: 'the tutorial file holds no tutorial' };
  if (data.format !== TUTORIAL_FORMAT) return { ok: false, reason: `the tutorial file's format is not "${TUTORIAL_FORMAT}"` };
  if (!isText(data.title)) return { ok: false, reason: 'the tutorial has no title' };
  if (!Array.isArray(data.lessons) || !data.lessons.length) return { ok: false, reason: 'the tutorial has no lessons' };
  const lessons = [];
  for (const [i, l] of data.lessons.entries()) {
    const where = `lesson ${i + 1}`;
    if (!l || !isText(l.title)) return { ok: false, reason: `${where} has no title` };
    if (!Array.isArray(l.steps) || !l.steps.length) return { ok: false, reason: `${where} (${l.title}) has no steps` };
    const steps = [];
    for (const [j, s] of l.steps.entries()) {
      const at = `${where}, step ${j + 1}`;
      if (!s || !isText(s.say)) return { ok: false, reason: `${at} does not say what to do` };
      if (s.type !== undefined && !isText(s.type)) return { ok: false, reason: `${at}: type is the command to type` };
      const p = checkDone(s.done, at);
      if (p) return { ok: false, reason: p };
      steps.push({ say: s.say.trim(), type: s.type?.trim() ?? null, done: s.done ?? null });
    }
    lessons.push({ title: l.title.trim(), minutes: Number.isFinite(l.minutes) ? l.minutes : null, steps });
  }
  return { ok: true, tutorial: { title: data.title.trim(), intro: isText(data.intro) ? data.intro.trim() : '', order: isText(data.order) ? data.order.trim() : null, lessons } };
}

const filled = (rows) => rows.slice(1).filter((r) => r.some((c) => lower(c) !== ''));

/** Has this been done? `state`: the sheet shown, the sheets with edits, the sheets as applied, the commands run. */
export function stepDone(done, state) {
  if (!done) return false;
  if (done.all) return done.all.every((d) => stepDone(d, state));
  if (done.shown && sheetName(state.shown) !== sheetName(done.shown)) return false;
  if (done.ran && !(state.ran ?? []).some((c) => lower(c).startsWith(lower(done.ran)))) return false;
  if (done.sheet) {
    const sheet = ((done.applied ? state.applied : state.sheets) ?? []).find((s) => sheetName(s.name) === sheetName(done.sheet));
    if (!sheet) return false;
    const rows = sheet.rows ?? [];
    if (done.rows && filled(rows).length < done.rows) return false;
    if (done.row) {
      const head = (rows[0] ?? []).map(lower);
      const want = Object.entries(done.row).map(([column, text]) => [head.indexOf(lower(column)), lower(text)]);
      if (want.some(([c]) => c < 0) || !rows.slice(1).some((r) => want.every(([c, text]) => lower(r[c]) === text))) return false;
    }
  }
  return true;
}

export function placeIn(tutorial, place) {
  const lesson = Math.max(0, Math.min(Number.isInteger(place?.lesson) ? place.lesson : 0, tutorial.lessons.length - 1));
  const step = Math.max(0, Math.min(Number.isInteger(place?.step) ? place.step : 0, tutorial.lessons[lesson].steps.length - 1));
  return { lesson, step };
}
export function stepAfter(tutorial, place) {
  const at = placeIn(tutorial, place);
  if (at.step + 1 < tutorial.lessons[at.lesson].steps.length) return { lesson: at.lesson, step: at.step + 1 };
  return at.lesson + 1 < tutorial.lessons.length ? { lesson: at.lesson + 1, step: 0 } : null;
}
export function stepBefore(tutorial, place) {
  const at = placeIn(tutorial, place);
  if (at.step > 0) return { lesson: at.lesson, step: at.step - 1 };
  return at.lesson > 0 ? { lesson: at.lesson - 1, step: tutorial.lessons[at.lesson - 1].steps.length - 1 } : null;
}
/** Where a place is among all the steps: for "lesson 2 of 7, step 3 of 5" and a bar. */
export function stepCount(tutorial, place) {
  const at = placeIn(tutorial, place);
  const before = tutorial.lessons.slice(0, at.lesson).reduce((n, l) => n + l.steps.length, 0);
  return { lesson: at.lesson + 1, lessons: tutorial.lessons.length, step: at.step + 1, steps: tutorial.lessons[at.lesson].steps.length,
    done: before + at.step, total: tutorial.lessons.reduce((n, l) => n + l.steps.length, 0) };
}
