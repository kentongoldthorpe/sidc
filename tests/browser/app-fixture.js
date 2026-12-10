// A real application for UI tests: real handlers, in-memory storage, real milsymbol.
// Views are driven through the DOM; the app is only read back to check effects.
import { createApplication } from '../../src/application/create-application.js';
import { InMemoryDocumentRepository } from '../../src/adapters/persistence/in-memory-document-repository.js';
import { MilsymbolRenderer } from '../../src/adapters/rendering/milsymbol-renderer.js';
import { SystemClock } from '../../src/adapters/system/system-clock.js';
import { CryptoIdGenerator } from '../../src/adapters/system/crypto-id-generator.js';
import { createAppClient } from '../../src/adapters/ui/app-client.js';

export function createTestApp({ documentRepository = new InMemoryDocumentRepository() } = {}) {
  const clock = new SystemClock();
  const ids = new CryptoIdGenerator(window.crypto);
  const app = createApplication({ clock, ids, symbolRenderer: new MilsymbolRenderer(window.ms), documentRepository });
  return { app, client: createAppClient(app, { clock, ids, source: 'ui.test' }), other: createAppClient(app, { clock, ids, source: 'other-tab' }) };
}

/** A fresh element in the off-screen sandbox. */
export function sandbox(html = '') {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.getElementById('sandbox').append(host);
  return host;
}

/** Type into an input the way a user would (value + input event). */
export function type(input, text) {
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

export const press = (el, key, more = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...more }));
export const texts = (root, selector) => [...root.querySelectorAll(selector)].map((el) => el.textContent.trim());

/** In-memory storage that can be switched to fail, like a stopped serve.ps1 or full browser storage. */
export class BreakableRepository extends InMemoryDocumentRepository {
  failWrites = null; // null, or an error code such as 'STORAGE_UNAVAILABLE'
  failReads = null;
  #fail = (code) => ({ ok: false, error: { code, message: code === 'STORAGE_QUOTA_EXCEEDED' ? 'Browser storage is full' : 'The COA file server is not responding', details: {} } });
  async list(collection) { return this.failReads ? this.#fail(this.failReads) : super.list(collection); }
  async get(collection, id) { return this.failReads ? this.#fail(this.failReads) : super.get(collection, id); }
  async save(collection, doc, options) { return this.failWrites ? this.#fail(this.failWrites) : super.save(collection, doc, options); }
  async remove(collection, id, options) { return this.failWrites ? this.#fail(this.failWrites) : super.remove(collection, id, options); }
}

/**
 * The whole UI (real index.html markup) on a real app with the full example imported, the first COA
 * selected. Returns { ui, root, host, fixture, coa }. Call ui.destroy() and host.remove() afterwards.
 */
export async function mountFullApp({ mountUi, createMemoryPrefs, saveFile = async () => {} }) {
  const html = await (await fetch('../../index.html')).text();
  const markup = new DOMParser().parseFromString(html, 'text/html').querySelector('#app');
  const host = document.createElement('div');
  host.style.cssText = 'position: relative; width: 1200px; height: 800px;';
  host.append(document.importNode(markup, true));
  document.getElementById('sandbox').append(host);
  const fixture = createTestApp();
  const ui = mountUi({ client: fixture.client, L: window.L, root: host.querySelector('#app'), narrow: false, prefs: createMemoryPrefs(), saveFile });
  await ui.ready;
  const doc = await (await fetch('../../docs/import/examples/two-coas-full.json')).json();
  const { coas } = (await fixture.client.send('coa.import', { document: doc })).value;
  ui.selection.set(coas[0].id);
  const root = host.querySelector('#app');
  for (let i = 0; i < 100 && !(root.querySelectorAll('.unit-marker').length && root.querySelectorAll('[data-graphic-item]').length); i++) await new Promise((r) => setTimeout(r, 20));
  return { ui, root, host, fixture, coa: coas[0] };
}
