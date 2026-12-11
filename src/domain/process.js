// The process (D75): the four steps of IPOE (ATP 2-01.3) as a checklist read from the project itself.
// Nothing is ticked by hand: an item is done when the data that makes it exists, so the list says where
// the work stands and what comes next, whoever did it and in whichever file.
//
//   ipoeProcess(project) → { steps: [{ n, title, items: [{ key, text, done, detail, section }] }], done, total, next }
//   project: the project file's shape { settings, coas, systems, threatModels, orbats, weatherForecasts, eventMatrix, gaps }
//   sheet: the sheet where the item is filled in (D133: a name or the start of one); mode + section: the screen and its tools
//   section where it is done when it is not a sheet's work (or the sheet is not there yet); next: the first item not done { step, key, text, section }
import { draftedClass } from './terrain.js';
import { eventChecks } from './event-matrix.js';
import { gapCounts } from './gaps.js';

const some = (list, n = 3) => `${list.slice(0, n).join(', ')}${list.length > n ? `, and ${list.length - n} more` : ''}`;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const STATEMENT_NEEDS = ['who', 'what', 'where', 'why', 'how']; // "when" waits for a timeline

export function ipoeProcess(project = {}) {
  const coas = project.coas ?? [];
  const layers = coas.filter((c) => c.layer);
  const graphics = coas.flatMap((c) => c.graphics ?? []);
  const layerGraphics = layers.flatMap((c) => c.graphics ?? []);
  const ao = project.settings?.ao ?? null;
  const gaps = gapCounts(project.gaps ?? []);
  const drafted = layerGraphics.map((g) => draftedClass(g)?.id).filter(Boolean);
  const slope = drafted.filter((id) => id === 'restricted' || id === 'severe').length;
  const forecasts = project.weatherForecasts ?? [];
  const systems = project.systems ?? [];
  const orbats = project.orbats ?? [];
  const orbatUnits = orbats.flatMap((o) => o.units ?? []);
  const models = project.threatModels ?? [];
  const formationUnits = models.flatMap((m) => m.formation?.units ?? []);
  const inZones = formationUnits.filter((u) => u.cell).length;
  const hvts = [...orbatUnits, ...formationUnits].filter((u) => u.hvt).length;
  const threatCoas = models.flatMap((m) => (m.coas ?? []).map((c) => ({ ...c, modelId: m.id })));
  const ranks = new Set(threatCoas.map((c) => c.rank));
  const noStatement = threatCoas.filter((c) => STATEMENT_NEEDS.some((p) => !(c.statement?.[p] ?? '').trim())).map((c) => c.name);
  const noPhases = threatCoas.filter((c) => !(c.phases ?? []).length).map((c) => c.name);
  const emptyPhases = threatCoas.filter((c) => (c.phases ?? []).length && !c.phases.some((p) => (p.units ?? []).length)).map((c) => c.name); // phases named, nothing changes in them
  const placed = new Set(coas.filter((c) => c.source).map((c) => `${c.source.threatModelId}/${c.source.play}`));
  const notPlaced = threatCoas.filter((c) => !placed.has(`${c.modelId}/${c.id}`)).map((c) => c.name);
  const label = (g) => g.label ?? '';
  const nais = graphics.filter((g) => (g.kind === 'nai' || g.kind === 'tai') && label(g)).map(label);
  const dps = graphics.filter((g) => g.kind === 'decisionPoint' && label(g)).map(label);
  const rows = project.eventMatrix ?? [];
  const checks = eventChecks(rows, { nais, dps, coas: threatCoas.map((c) => c.name) });
  const aoi = layerGraphics.some((g) => /^AOI\b|area of interest/i.test(label(g)));

  // Where each item is worked on, once (D133): a sheet (a name, or the start of one), else a mode and its tools section.
  const AT = {
    ao: { sheet: 'AO' }, aoi: { mode: 'mcoo', section: 'layers' }, gaps: { sheet: 'Gaps' },
    terrain: { mode: 'mcoo', section: 'terrain' }, weather: { sheet: 'Forecast', mode: 'weather', section: 'weather-forecasts' },
    systems: { sheet: 'Systems' }, orbat: { sheet: 'ORBAT_', mode: 'map', section: 'orbats' }, model: { sheet: 'TM_', mode: 'threat', section: 'threat-models' }, hvt: { sheet: 'ORBAT_', mode: 'map', section: 'orbats' },
    coas: { sheet: 'Threat COAs' }, statements: { sheet: 'Threat COAs' }, phases: { sheet: 'Phases' }, sittemps: { sheet: 'COAs' },
    nais: { mode: 'map', section: 'layers' }, events: { sheet: 'Events' }, tells: { sheet: 'Events' },
  };
  const item = (key, text, done, detail, section) => ({ key, text, done: Boolean(done), detail, section: AT[key].section ?? section, ...(AT[key].sheet ? { sheet: AT[key].sheet } : {}), ...(AT[key].mode ? { mode: AT[key].mode } : {}) });
  const steps = [
    { n: 1, title: 'Define the operational environment', items: [
      item('ao', 'Area of operations drawn', ao?.points?.length >= 3, ao?.points?.length >= 3 ? `${ao.name || 'AO'}: ${count(ao.points.length, 'point')}` : 'AO sheet: one row per corner grid.', 'map'),
      item('aoi', 'Area of interest drawn', aoi, aoi ? 'In a layer.' : 'MCOO › Layers › Area of interest drafts it: the AO pushed out by the reach of the enemy\'s longest artillery.', 'map'),
      item('gaps', 'Gaps and assumptions written down', gaps.total > 0, gaps.total ? `${gaps.open} open of ${gaps.total}` : 'What the order does not say, and what you assume meanwhile: the Gaps sheet.', 'process'),
    ] },
    { n: 2, title: 'Describe the environmental effects', items: [
      item('terrain', 'Terrain drafted (MCOO)', slope > 0, slope ? `${count(slope, 'slope area')}; ${count(drafted.length - slope, 'other feature')}` : 'MCOO › Terrain: load elevation, then draft the slope areas, water and roads.', 'terrain'),
      item('weather', 'Weather forecast loaded', forecasts.length > 0, forecasts.length ? some(forecasts.map((f) => f.name ?? 'forecast')) : 'Forecast sheet: one row per period; or import a forecast in Weather.', 'weather-forecasts'),
    ] },
    { n: 3, title: 'Evaluate the threat', items: [
      item('systems', 'Equipment has ranges', systems.length > 0, systems.length ? count(systems.length, 'system') : 'Systems sheet: one row per kind of equipment (role and range), so units get range rings.', 'systems'),
      item('orbat', 'Order of battle loaded', orbatUnits.length > 0, orbats.length ? orbats.map((o) => `${o.name}: ${count(o.units.length, 'unit')}`).join('; ') : 'An ORBAT sheet: one row per unit; or open an ORBAT file in Map › Orders of battle.', 'orbats'),
      item('model', 'Threat model: the formation in zones', inZones > 0, formationUnits.length ? `${inZones} of ${count(formationUnits.length, 'unit')} in a zone` : models.length ? 'Zone grid: add the ORBAT units to zones and lanes.' : 'Threat models: make one for the enemy formation.', models.length ? 'zone-grid' : 'threat-models'),
      item('hvt', 'High-value targets marked', hvts > 0, hvts ? count(hvts, 'unit') : 'Mark the units the enemy commander needs (hvt column in the ORBAT sheet).', 'orbats'),
    ] },
    { n: 4, title: 'Determine threat courses of action', items: [
      item('coas', 'Most likely and most dangerous COA named', ranks.has('mostLikely') && ranks.has('mostDangerous'),
        threatCoas.length ? `${some(threatCoas.map((c) => c.name))}${ranks.has('mostLikely') ? '' : '; none is most likely'}${ranks.has('mostDangerous') ? '' : '; none is most dangerous'}` : 'Threat COAs sheet: add at least two.', 'threat-coas'),
      item('statements', 'Each COA has its statement', threatCoas.length && !noStatement.length, !threatCoas.length ? 'Who, what, where, why, how.' : noStatement.length ? `Not complete: ${some(noStatement)}` : 'Who, what, where, why and how are written.', 'threat-coas'),
      item('phases', 'Each COA is laid out by phase', threatCoas.length && !noPhases.length && !emptyPhases.length, !threatCoas.length ? 'Where each unit is and what it does, phase by phase.' : noPhases.length ? `No phases: ${some(noPhases)}` : emptyPhases.length ? `Phases named, but no unit moves or changes task in them (the Phases sheet): ${some(emptyPhases)}` : threatCoas.map((c) => `${c.name}: ${count(c.phases.length, 'phase')}`).join('; '), 'threat-coas'),
      item('sittemps', 'Situation template placed for each COA', threatCoas.length && !notPlaced.length, !threatCoas.length ? 'COAs sheet: one row per threat COA, with its threat model, play and anchor grid.' : notPlaced.length ? `Not placed on the map: ${some(notPlaced)}` : 'Each COA is on the map.', 'threat-coas'),
      item('nais', 'Event template: NAIs drawn', nais.length > 0, nais.length ? `${count(nais.length, 'NAI')}, ${count(dps.length, 'decision point')}` : 'Map › Layers: draw the NAIs in a layer, where the COAs look different.', 'layers'),
      item('events', 'Event matrix lines up with the map', rows.length && !checks.unknownNais.length && !checks.emptyNais.length,
        !rows.length ? 'Events sheet: one row per indicator: NAI, what is seen, when, the COA it points to.' : [count(rows.length, 'row'), checks.unknownNais.length ? `not drawn: ${some(checks.unknownNais)}` : '', checks.emptyNais.length ? `no indicator: ${some(checks.emptyNais)}` : ''].filter(Boolean).join('; '), 'event-matrix'),
      item('tells', 'Indicators tell the COAs apart', rows.length && threatCoas.length > 1 && !checks.silentCoas.length && !checks.sameForAll.length,
        threatCoas.length < 2 ? 'Needs two COAs to tell apart.' : checks.silentCoas.length ? `No indicator points to: ${some(checks.silentCoas)}` : checks.sameForAll.length ? `Point to every COA alike: ${some(checks.sameForAll)}` : rows.length ? 'Every COA has an indicator of its own.' : 'No indicators yet.', 'event-matrix'),
    ] },
  ];
  const all = steps.flatMap((s) => s.items.map((i) => ({ step: s.n, ...i })));
  const first = all.find((i) => !i.done) ?? null;
  return { steps, done: all.filter((i) => i.done).length, total: all.length, next: first ? { step: first.step, key: first.key, text: first.text, detail: first.detail, section: first.section, ...(first.sheet ? { sheet: first.sheet } : {}), ...(first.mode ? { mode: first.mode } : {}) } : null };
}
