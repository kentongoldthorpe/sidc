// T-7 Template slide from the Threat COAs panel: the play shown becomes a PNG.
import { describe, it, afterEach, assert, waitFor } from './runner.js';
import { createTestApp, sandbox } from './app-fixture.js';
import { mountThreatCoasView } from '../../src/adapters/ui/views/threat-coas-view.js';
import { createThreatModelStore } from '../../src/adapters/ui/threat-model-store.js';
import { createSelection } from '../../src/adapters/ui/selection.js';

const INF = '10061000001211000000';
let cleanups = [];
afterEach(() => { cleanups.forEach((f) => f()); cleanups = []; });

describe('Slide (PNG) of a threat play', () => {
  it('saves the COA\'s play as a slide with the project\'s marking and slide shape', async () => {
    const fixture = createTestApp();
    await fixture.client.send('settings.update', { expectedRevision: 0, marking: { text: 'SECRET', color: '#c8102e' }, frame: { aspect: '4:3', center: { lat: 0, lng: 0 }, width: 1 } });
    let m = (await fixture.client.send('threat-model.create', { name: 'MRB attack' })).value;
    m = (await fixture.client.send('threat-model.set-template', { modelId: m.id, expectedRevision: 1, target: 'formation', template: {
      units: [{ id: 'u1', sidc: INF, label: '1 MRC', x: -900, y: 0, hvt: true, weapons: [{ name: 'Gun', role: 'direct', maxRange: 2500, arc: 60 }] }], graphics: [] } })).value;
    m = (await fixture.client.send('threat-coa.add', { modelId: m.id, expectedRevision: m.revision, name: 'COA 1', rank: 'mostLikely' })).value;
    const playSelection = createSelection(m.coas[0].id);
    const store = createThreatModelStore({ client: fixture.client, modelSelection: createSelection(m.id), playSelection });
    const host = sandbox();
    const saved = [];
    const view = mountThreatCoasView({ client: fixture.client, root: host, store, saveFile: async (blob, name) => saved.push({ blob, name }) });
    cleanups.push(() => { view.destroy(); store.destroy(); host.remove(); });
    await Promise.all([store.ready, view.ready]);
    await waitFor(() => host.querySelector('[data-template-slide]'));
    host.querySelector('[data-template-slide]').click();
    await waitFor(() => saved.length === 1, { timeout: 5000 });
    assert.match(saved[0].name, /^mrb-attack-coa-1-mlcoa_\d{6}Z[A-Z]{3}\d{2}\.png$/);
    assert.equal(saved[0].blob.type, 'image/png');
    const image = await createImageBitmap(saved[0].blob);
    assert.deepEqual([image.width, image.height], [1600, 1200], 'the project\'s slide shape (4:3)');
    await waitFor(() => /Exported/.test(host.textContent));
  });
});

describe('A threat template with zones as a slide to be read, and as SVG for PowerPoint (D100)', () => {
  const TANK = '10061000151205000000';
  async function mounted() {
    const fixture = createTestApp();
    let m = (await fixture.client.send('threat-model.create', { name: 'BDE defence' })).value;
    const band = (id, name) => ({ id, name, size: 3000 });
    const cell = (zone, lane, slot) => ({ zone, lane, slot });
    m = (await fixture.client.send('threat-model.set-template', { modelId: m.id, expectedRevision: 1, target: 'formation', template: {
      grid: { facing: 0, zones: [band('z1', 'Frontier'), band('z2', 'Depth')], lanes: [band('l1', 'Lane 1'), band('l2', 'Lane 2')] },
      units: [
        { id: 'a1', sidc: INF, label: '1 Coy', x: 0, y: 0, cell: cell('z1', 'l1', 0) }, { id: 'a2', sidc: INF, label: '2 Coy', x: 0, y: 0, cell: cell('z1', 'l1', 1) },
        { id: 'a3', sidc: INF, label: '3 Coy', x: 0, y: 0, cell: cell('z1', 'l1', 2) }, { id: 't1', sidc: TANK, label: 'Tk Coy', x: 0, y: 0, hvt: true, cell: cell('z2', 'l2', 0) },
      ], graphics: [] } })).value;
    const store = createThreatModelStore({ client: fixture.client, modelSelection: createSelection(m.id), playSelection: createSelection('formation') });
    const host = sandbox();
    const saved = [];
    const view = mountThreatCoasView({ client: fixture.client, root: host, store, saveFile: async (blob, name) => saved.push({ blob, name }) });
    cleanups.push(() => { view.destroy(); store.destroy(); host.remove(); });
    await Promise.all([store.ready, view.ready]);
    await waitFor(() => host.querySelector('[data-template-slide-svg]'));
    return { host, saved };
  }
  const parse = (text) => new DOMParser().parseFromString(text, 'image/svg+xml');

  it('Slide (SVG) saves the slide as a drawing: zones, a stack with its number, a key, each in its own group', async () => {
    const { host, saved } = await mounted();
    assert.ok(!host.querySelector('[data-slide-look]').hidden && host.querySelector('[name="template-fit"]').checked && host.querySelector('[name="template-stack"]').checked, 'fitted and stacked unless unticked');
    host.querySelector('[data-template-slide-svg]').click();
    await waitFor(() => saved.length === 1, { timeout: 5000 });
    assert.match(saved[0].name, /^bde-defence-formation_\d{6}Z[A-Z]{3}\d{2}\.svg$/);
    assert.equal(saved[0].blob.type, 'image/svg+xml');
    const doc = parse(await saved[0].blob.text());
    assert.equal(doc.querySelector('parsererror'), null, 'well-formed');
    assert.equal(doc.documentElement.getAttribute('viewBox'), '0 0 1920 1080');
    for (const id of ['frame', 'zones', 'unit-a1', 'unit-t1', 'key']) assert.ok(doc.getElementById(id), id);
    assert.equal(doc.getElementById('unit-a2'), null, 'the like units are one stack');
    const texts = [...doc.getElementById('unit-a1').querySelectorAll('text')].map((t) => t.textContent);
    assert.ok(texts.includes('3') && texts.some((t) => t.includes('1 Coy')), texts.join('|'));
    assert.ok(doc.getElementById('unit-a1').querySelector('path'), 'the symbol is shapes');
    assert.ok([...doc.querySelectorAll('text')].some((t) => t.textContent === 'Not to scale: zones sized to fit their units'));
    // A browser draws it: the same picture a PNG slide would be.
    const image = new Image();
    image.src = URL.createObjectURL(saved[0].blob);
    await image.decode();
    assert.ok(image.naturalWidth > 0 && Math.abs(image.naturalWidth / image.naturalHeight - 16 / 9) < 0.01);
    URL.revokeObjectURL(image.src);
  });

  it('unticked, the units are drawn apart and the slide is to scale; the PNG follows too', async () => {
    const { host, saved } = await mounted();
    host.querySelector('[name="template-stack"]').click();
    host.querySelector('[data-template-slide-svg]').click();
    await waitFor(() => saved.length === 1, { timeout: 5000 });
    assert.ok(parse(await saved[0].blob.text()).getElementById('unit-a2'), 'every unit drawn');
    host.querySelector('[name="template-fit"]').click();
    assert.ok(host.querySelector('[name="template-stack"]').disabled, 'stacking goes with fitting');
    host.querySelector('[data-template-slide-svg]').click();
    await waitFor(() => saved.length === 2, { timeout: 5000 });
    const toScale = parse(await saved[1].blob.text());
    assert.ok(toScale.getElementById('scale') && ![...toScale.querySelectorAll('text')].some((t) => /Not to scale/.test(t.textContent)));
    host.querySelector('[data-template-slide]').click();
    await waitFor(() => saved.length === 3, { timeout: 5000 });
    assert.equal(saved[2].blob.type, 'image/png');
  });

  it('Pieces (ZIP) saves the slide, the zones, the key, each unit and each symbol as separate SVG files', async () => {
    const { host, saved } = await mounted();
    host.querySelector('[data-template-slide-pieces]').click();
    await waitFor(() => saved.length === 1, { timeout: 5000 });
    assert.match(saved[0].name, /^bde-defence-formation-pieces_\d{6}Z[A-Z]{3}\d{2}\.zip$/);
    const bytes = new Uint8Array(await saved[0].blob.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04], 'a ZIP');
    const text = new TextDecoder().decode(bytes);
    // Stored without compression: the names and the files can be read as they are.
    for (const name of ['README.txt', 'slide.svg', 'zones.svg', 'key.svg', 'units/01-1-coy.svg', 'units/02-tk-coy.svg', 'symbols/']) assert.ok(text.includes(name), name);
    assert.ok(text.includes('Convert to Shape'));
    await waitFor(() => /Exported .*pieces.*\.zip/.test(host.textContent));
  });

  it('a template without zones has nothing to fit: the choices are hidden', async () => {
    const fixture = createTestApp();
    let m = (await fixture.client.send('threat-model.create', { name: 'Plain' })).value;
    m = (await fixture.client.send('threat-model.set-template', { modelId: m.id, expectedRevision: 1, target: 'formation', template: { units: [{ id: 'u1', sidc: INF, label: 'A', x: 0, y: 0 }], graphics: [] } })).value;
    const store = createThreatModelStore({ client: fixture.client, modelSelection: createSelection(m.id), playSelection: createSelection('formation') });
    const host = sandbox();
    const view = mountThreatCoasView({ client: fixture.client, root: host, store, saveFile: async () => {} });
    cleanups.push(() => { view.destroy(); store.destroy(); host.remove(); });
    await Promise.all([store.ready, view.ready]);
    await waitFor(() => host.querySelector('[data-slide-look]'));
    assert.ok(host.querySelector('[data-slide-look]').hidden);
  });
});

