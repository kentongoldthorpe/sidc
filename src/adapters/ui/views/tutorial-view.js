// The tutorial bar (D130): one step at a time, in a fixed place above the panes of the Sheets
// workspace. It says what to do, shows the command to type, and ticks the step when the sheets show
// it was done. The lessons are data (tutorial/tutorial.js beside the app); nothing here knows them.
import { el } from './dom.js';
import { stepDone, placeIn, stepAfter, stepBefore, stepCount } from '../../files/tutorial.js';

/**
 * @param {HTMLElement} host
 * @param {{ tutorial: object | null, problem?: string | null, prefs?: { get: Function, set: Function },
 *           state: () => { shown: string, sheets: object[], applied: object[], ran: string[] },
 *           putCommand: (text: string) => void }} options
 *   tutorial: as read by readTutorial, or null when there is none; problem: why a file there could not be used.
 */
export function mountTutorial(host, { tutorial, problem = null, prefs = null, state, putCommand }) {
  let open = false;
  let place = tutorial ? placeIn(tutorial, prefs?.get('tutorialPlace', null)) : null;
  const where = el('span', { class: 'tutorial-where', dataset: { tutorialWhere: '' } });
  const meter = el('progress', { class: 'tutorial-meter', attrs: { max: '1', value: '0', 'aria-label': 'How far through the tutorial' } });
  const orderLink = el('a', { class: 'link', attrs: { target: '_blank', rel: 'noopener' }, text: 'Practice order', dataset: { tutorialOrder: '' } });
  const say = el('p', { class: 'tutorial-say', dataset: { tutorialSay: '' } });
  const typeText = el('code', { dataset: { tutorialType: '' } });
  const typeButton = el('button', { class: 'link', attrs: { type: 'button', title: 'Put this in the command line; press Enter there to run it' }, text: 'Put it in the command line', dataset: { tutorialPut: '' }, on: { click: () => putCommand(tutorial.lessons[place.lesson].steps[place.step].type) } });
  const typeRow = el('p', { class: 'tutorial-type' }, el('span', { class: 'hint', text: 'Type ' }), typeText, typeButton);
  const busyNote = el('p', { class: 'tutorial-busy', attrs: { hidden: true }, dataset: { tutorialBusy: '' }, text: 'This workbook already has work in it, and the tutorial adds practice rows to whatever is open. Better: Tools, Workbook, New, then type tutorial.' });
  const tick = el('span', { class: 'tutorial-tick', attrs: { role: 'status' }, dataset: { tutorialTick: '' } });
  const backButton = el('button', { attrs: { type: 'button' }, text: 'Back', dataset: { tutorialBack: '' }, on: { click: () => back() } });
  const nextButton = el('button', { attrs: { type: 'button' }, text: 'Next', dataset: { tutorialNext: '' }, on: { click: () => next() } });
  const closeButton = el('button', { class: 'link', attrs: { type: 'button', title: 'Close the tutorial; "tutorial" in the terminal opens it where you left it' }, text: 'Close', dataset: { tutorialClose: '' }, on: { click: () => close() } });
  const bar = el('section', { class: 'tutorial-bar', attrs: { 'aria-label': 'Tutorial', hidden: true }, dataset: { tutorial: '' } },
    el('div', { class: 'tutorial-head' }, where, meter, orderLink, closeButton),
    busyNote, say, typeRow,
    el('div', { class: 'tutorial-foot' }, tick, backButton, nextButton));
  host.append(bar);

  const step = () => tutorial.lessons[place.lesson].steps[place.step];
  function refresh() {
    if (!open || !tutorial) return;
    const s = step();
    const n = stepCount(tutorial, place);
    const lesson = tutorial.lessons[place.lesson];
    where.textContent = `Tutorial · ${n.lesson} of ${n.lessons}: ${lesson.title} · step ${n.step} of ${n.steps}`;
    meter.value = n.done / n.total;
    orderLink.hidden = !tutorial.order;
    if (tutorial.order) orderLink.setAttribute('href', tutorial.order);
    say.textContent = s.say;
    typeRow.hidden = !s.type;
    typeText.textContent = s.type ?? '';
    const now = state();
    busyNote.hidden = !(place.lesson === 0 && ['Systems', 'Types', 'COAs'].some((name) => (now.applied.find((x) => x.name === name)?.rows ?? []).slice(1).some((r) => r.some((c) => String(c ?? '').trim() !== ''))));
    const done = s.done ? stepDone(s.done, now) : null;
    const last = !stepAfter(tutorial, place);
    tick.textContent = done ? 'Done.' : s.done ? 'Not done yet.' : '';
    bar.classList.toggle('is-done', done === true);
    backButton.disabled = !stepBefore(tutorial, place);
    nextButton.textContent = last ? 'Finish' : done === false ? 'Skip' : 'Next';
    nextButton.classList.toggle('primary', done !== false);
  }
  function go(to) { place = placeIn(tutorial, to); prefs?.set('tutorialPlace', place); refresh(); }
  const none = () => ({ ok: false, text: problem ? `The tutorial folder is there but cannot be used: ${problem}.` : 'There is no tutorial folder beside the app.' });
  /** Each returns { ok, text } for the terminal. */
  function openIt() {
    if (!tutorial) return none();
    open = true;
    bar.hidden = false;
    refresh();
    return { ok: true, text: `${tutorial.title}. ${tutorial.intro} next and back move through it; tutorial off closes it.`.replace(/\s+/g, ' ') };
  }
  function close() { open = false; bar.hidden = true; return { ok: true, text: 'The tutorial is closed. tutorial opens it where you left it.' }; }
  function next() {
    if (!tutorial) return none();
    if (!open) return openIt();
    const to = stepAfter(tutorial, place);
    if (!to) { close(); go({ lesson: 0, step: 0 }); return { ok: true, text: 'That is the end of the tutorial.' }; }
    go(to);
    return { ok: true, text: step().say };
  }
  function back() {
    if (!tutorial) return none();
    if (!open) return openIt();
    const to = stepBefore(tutorial, place);
    if (!to) return { ok: false, text: 'This is the first step.' };
    go(to);
    return { ok: true, text: step().say };
  }
  function lesson(number) {
    if (!tutorial) return none();
    if (!(number >= 1 && number <= tutorial.lessons.length)) return { ok: false, text: `There are ${tutorial.lessons.length} lessons: ${tutorial.lessons.map((l, i) => `${i + 1} ${l.title}`).join(', ')}.` };
    if (!open) openIt();
    go({ lesson: number - 1, step: 0 });
    return { ok: true, text: `${tutorial.lessons[number - 1].title}. ${step().say}` };
  }
  return { open: openIt, close, next, back, lesson, refresh, isOpen: () => open, has: () => Boolean(tutorial), destroy() { bar.remove(); } };
}
