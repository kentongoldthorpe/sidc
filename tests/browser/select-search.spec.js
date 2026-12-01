// Search in every dropdown (D57): a click or typing on a <select> opens a list with a search box;
// fuzzy matching narrows it; choosing sets the select and fires its change event.
import { describe, it, afterEach, assert } from './runner.js';
import { sandbox, type } from './app-fixture.js';
import { installSelectSearch } from '../../src/adapters/ui/select-search.js';

let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });

function setup(html) {
  const uninstall = installSelectSearch(document);
  const host = sandbox(html);
  cleanups.push(() => { uninstall(); host.remove(); });
  const select = host.querySelector('select');
  const changes = [];
  select.addEventListener('change', () => changes.push(select.value));
  return { host, select, changes };
}
const popup = () => document.querySelector('[data-select-search]');
const optionTexts = () => [...document.querySelectorAll('[data-select-search] [role="option"] .select-search-text')].map((t) => t.textContent);
const key = (el, k, extra = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }));
const mousedown = (el) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));

const ENTITIES = `<select aria-label="Entity"><option value="000000">Unspecified</option>
  <optgroup label="Movement and Maneuver"><option value="121100">Infantry</option><option value="120500">Armor/Armored/Mechanized</option><option value="121300">Reconnaissance/Cavalry/Scout</option></optgroup>
  <optgroup label="Fires"><option value="130100">Air Defense</option><option value="130300">Field Artillery</option><option value="130800">Mortar</option></optgroup></select>`;

describe('search in dropdowns', () => {
  it('opens on typing, narrows by fuzzy match, and Enter chooses (firing change)', () => {
    const { select, changes } = setup(ENTITIES);
    select.focus();
    assert.equal(key(select, 'a'), false, 'the browser’s own type-ahead is replaced');
    assert.ok(popup());
    const input = popup().querySelector('input');
    assert.equal(input.value, 'a');
    assert.equal(document.activeElement, input);
    type(input, 'air def');
    assert.deepEqual(optionTexts(), ['Air Defense']);
    key(input, 'Enter');
    assert.equal(popup(), null);
    assert.equal(select.value, '130100');
    assert.deepEqual(changes, ['130100']);
    assert.equal(document.activeElement, select, 'focus goes back to the select');
  });
  it('opens on a click with every option under its group, the chosen one active; a click chooses', () => {
    const { select, changes } = setup(ENTITIES);
    select.value = '130300';
    assert.equal(mousedown(select), false, 'instead of the browser’s own list');
    assert.deepEqual([...popup().querySelectorAll('.select-search-group')].map((g) => g.textContent), ['Movement and Maneuver', 'Fires']);
    assert.equal(popup().querySelector('.is-active').dataset.value, '130300');
    mousedown(popup().querySelector('[data-value="121300"]'));
    assert.equal(select.value, '121300');
    assert.deepEqual(changes, ['121300']);
  });
  it('finds initials and the group, shows where each match is from, and says when nothing matches', () => {
    const { select } = setup(ENTITIES);
    mousedown(select);
    const input = popup().querySelector('input');
    type(input, 'fa');
    assert.equal(optionTexts()[0], 'Field Artillery');
    assert.ok(popup().querySelector('[role="option"] mark'), 'matched letters are marked');
    type(input, 'fires mor');
    assert.deepEqual(optionTexts(), ['Mortar']);
    assert.equal(popup().querySelector('.select-search-in').textContent, 'Fires');
    type(input, 'zzz');
    assert.match(popup().querySelector('.select-search-none').textContent, /Nothing matches "zzz"/);
  });
  it('arrow keys move, Escape closes without changing, a click outside closes', () => {
    const { select, changes } = setup(ENTITIES);
    mousedown(select);
    const input = popup().querySelector('input');
    key(input, 'ArrowDown'); key(input, 'ArrowDown');
    assert.equal(popup().querySelector('.is-active').dataset.value, '120500');
    key(input, 'Escape');
    assert.equal(popup(), null);
    assert.deepEqual(changes, []);
    mousedown(select);
    mousedown(document.body);
    assert.equal(popup(), null);
  });
  it('arrow keys on a closed select still step through it; a native or disabled select is left alone', () => {
    const { select, host } = setup(`${ENTITIES}<select data-native-select><option>a</option></select><select disabled><option>b</option></select>`);
    select.focus();
    assert.equal(key(select, 'ArrowDown'), true, 'not taken over');
    assert.equal(popup(), null);
    const [, native, disabled] = host.querySelectorAll('select');
    assert.equal(mousedown(native), true);
    assert.equal(mousedown(disabled), true);
    assert.equal(popup(), null);
  });
  it('a disabled option is shown but cannot be chosen', () => {
    const { select } = setup('<select><option value="a">Alpha</option><option value="b" disabled>Bravo</option></select>');
    mousedown(select);
    mousedown(popup().querySelector('[data-value="b"]'));
    assert.equal(select.value, 'a');
    assert.ok(popup(), 'still open');
  });
});
