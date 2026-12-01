// Import from a battle book (D64): the panel reads the pages (here the saved text of real pages), lists
// the organisation charts, fills each kind of unit from the dictionary, and imports the order of battle.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox, type } from './app-fixture.js';
import { mountBattleBookImport } from '../../src/adapters/ui/views/battle-book-view.js';
import { createMemoryPrefs } from '../../src/adapters/ui/prefs.js';

let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });
const PAGES = [52, 64, 74, 80, 82, 83, 86, 101, 105];

describe('battle book import', () => {
  it('builds the brigade from its chart page, with symbols and equipment, and remembers what was set', async () => {
    const { client } = createTestApp();
    const pages = await Promise.all(PAGES.map(async (number) => ({ number, items: await (await fetch(`../fixtures/battle-book/p${number}.json`)).json() })));
    const prefs = createMemoryPrefs();
    const host = sandbox();
    const view = mountBattleBookImport({ client, root: host, prefs, readPages: async () => pages });
    cleanups.push(() => { view.destroy(); host.remove(); });
    const input = host.querySelector('input[type="file"]');
    const data = new DataTransfer();
    data.items.add(new File(['%PDF'], 'book.pdf', { type: 'application/pdf' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change'));
    await waitFor(() => host.querySelector('[name="book-chart"]'));
    assert.match(host.querySelector('[data-book-status]').textContent, /2 organisation charts, \d+ equipment pages/);
    assert.equal(host.querySelectorAll('[data-book-row]').length, 43);
    assert.equal(host.querySelectorAll('.book-row.is-unknown').length, 0, 'every kind known from the 21 BDE');
    type(host.querySelector('[name="book-name"]'), '21 MECH APC BDE');
    type(host.querySelector('[name="book-number"]'), '21');
    // Change one symbol: it is used, and remembered for the next chart of this kind.
    const tap = host.querySelector('[data-book-key="TAP|FA-Bn"]');
    type(tap, '10061000141303000000');
    host.querySelector('[data-book-go]').click();
    await waitFor(() => /Imported 21 MECH APC BDE: 67 units of \d+ unit types from p\.52/.test(host.querySelector('[data-book-status]').textContent), { timeout: 4000 });
    const [o] = (await client.ask('orbat.list')).value;
    const by = Object.fromEntries(o.units.map((u) => [u.label, u]));
    assert.equal(by['TAP/7-21'].sidc, '10061000141303000000');
    assert.equal(by['1/2-21'].details, undefined, 'a unit of a type carries no equipment of its own (D66)');
    const [shown] = (await client.ask('orbat.list', { resolved: true })).value;
    assert.equal(shown.units.find((u) => u.label === '1/2-21').details.equipment[0].count, 14);
    assert.ok((await client.ask('unit-template.list')).value.some((t) => t.name === by['1/2-21'].template));
    assert.equal(prefs.get('battleBookSymbols')['Medium CA-Bde']['TAP|FA-Bn'].sidc, '10061000141303000000');
  });
});
