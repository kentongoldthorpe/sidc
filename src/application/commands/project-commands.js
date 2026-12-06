// Projects (D27, M10-2): project.list / project.get / project.export queries and project.create,
// project.rename, project.delete and project.import commands. Projects are stored in the shared
// "projects" collection; each project's own documents are in collections scoped to it. The app runs
// inside one project, chosen when it is created (ports.projectId); switching means a new app.
import { treeHashes } from '../../domain/coa-tree.js';
import { readTransfers } from '../../domain/coa-changes.js';
import { readOrbat } from '../../domain/orbat.js';
import { readEventMatrix, parseEventRows, EVENT_MATRIX_ID } from '../../domain/event-matrix.js';
import { readGaps, parseGapRows, GAPS_ID } from '../../domain/gaps.js';
import { contentOf, ORIGINS, MAX_SNAPSHOTS } from './sync-commands.js';
import { defineMessage, checkRevision, validationFailed, checkSidcKnown } from '../message-definition.js';
import {
  DEFAULT_PROJECT, DEFAULT_PROJECT_ID, PROJECT_COLLECTIONS, PROJECT_FORMAT, PROJECT_FORMAT_VERSION,
  createProject as create, renameProject, readProject, projectIdFrom, isProjectId, checkProjectName, scopedCollection,
} from '../../domain/project.js';
import { parseCoaContent, restoreCoa, readSource, parseLayer } from '../../domain/coa.js';
import { readSystem } from '../../domain/system.js';
import { readThreatModel } from '../../domain/threat-model.js';
import { readUnitTemplate } from '../../domain/unit-template.js';
import { readForecast, readCriterion } from '../../domain/weather.js';
import { headerFor } from '../queries/export-header.js';
import { DEFAULT_SETTINGS, checkSettingsChange, parseLegend } from '../../domain/settings.js';
import { parseAo } from '../../domain/area-of-operations.js';
import { isObject } from '../../shared/values.js';
import { ok, err } from '../../shared/result.js';
import { ErrorCode } from '../../shared/errors.js';

const PROJECTS = 'projects';
const systemsById = (systems) => new Map(systems.map((s) => [s.id, s]));
const notFound = (projectId) => err(ErrorCode.NOT_FOUND, `Project ${projectId} not found`, { projectId });
const checkProjectId = (value) => (isProjectId(value) ? [] : [{ field: 'projectId', reason: 'must be a project id' }]);

/** Every stored project plus the Default one (which exists before it is stored). */
async function allProjects(documents) {
  const listed = await documents.list(PROJECTS);
  if (!listed.ok) return listed;
  const stored = listed.value.map(readProject).filter(Boolean);
  const others = stored.filter((p) => p.id !== DEFAULT_PROJECT_ID).sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  return ok([stored.find((p) => p.id === DEFAULT_PROJECT_ID) ?? DEFAULT_PROJECT, ...others]);
}

async function loadProject(documents, projectId) {
  const got = await documents.get(PROJECTS, projectId);
  if (got.ok) {
    const project = readProject(got.value);
    return project ? ok(project) : err(ErrorCode.STORAGE_UNAVAILABLE, `The stored project ${projectId} is not valid`, { projectId });
  }
  if (got.error.code !== ErrorCode.NOT_FOUND) return got;
  return projectId === DEFAULT_PROJECT_ID ? ok(DEFAULT_PROJECT) : notFound(projectId);
}

function asProjectError(result, projectId) {
  const { code, message, details } = result.error;
  if (code === ErrorCode.CONFLICT) return err(code, 'This project was changed elsewhere; reload and try again', { projectId, expectedRevision: details.expectedRevision, actualRevision: details.actualRevision });
  if (code === ErrorCode.NOT_FOUND) return notFound(projectId);
  return err(code, message, details);
}

/** project.list {} → ok([{ id, name, revision, updatedAt, current }]): Default first, then by name. */
export const listProjects = defineMessage({
  kind: 'query', type: 'project.list', v: 1,
  async handle({ ports: { allDocuments, projectId } }) {
    const all = await allProjects(allDocuments);
    if (!all.ok) return all;
    return ok(all.value.map(({ id, name, revision, updatedAt }) => ({ id, name, revision, updatedAt, current: id === projectId })));
  },
});

/** project.get { projectId? } → ok(Project), the open project when projectId is left out. */
export const getProject = defineMessage({
  kind: 'query', type: 'project.get', v: 1, optional: ['projectId'],
  async handle({ payload: { projectId: wanted }, ports: { allDocuments, projectId } }) {
    const id = wanted ?? projectId;
    const problems = checkProjectId(id);
    if (problems.length) return validationFailed('Invalid project.get payload', problems);
    return loadProject(allDocuments, id);
  },
});

async function newProjectId(documents, ids) {
  const all = await allProjects(documents);
  if (!all.ok) return all;
  return ok(projectIdFrom(ids.next('p'), new Set(all.value.map((p) => p.id))));
}

/** project.create { name } → ok(Project); emits project.created { project }. The app stays in its project. */
export const createProject = defineMessage({
  kind: 'command', type: 'project.create', v: 1, required: ['name'],
  async handle({ payload: { name }, ctx, ports: { allDocuments, ids, clock } }) {
    const problems = checkProjectName(name);
    if (problems.length) return validationFailed('Invalid project.create payload', problems);
    const id = await newProjectId(allDocuments, ids);
    if (!id.ok) return id;
    const created = create({ id: id.value, name }, { now: clock.now() });
    if (!created.ok) return created;
    const saved = await allDocuments.save(PROJECTS, created.value.project, { expectedRevision: 0 });
    if (!saved.ok) return asProjectError(saved, id.value);
    created.value.events.forEach((e) => ctx.emit(e));
    return ok(created.value.project);
  },
});

/** project.rename { projectId, expectedRevision, name } → ok(Project); emits project.renamed. Default starts at revision 0. */
export const renameProjectMessage = defineMessage({
  kind: 'command', type: 'project.rename', v: 1, required: ['projectId', 'expectedRevision', 'name'],
  async handle({ payload: { projectId, expectedRevision, name }, ctx, ports: { allDocuments, clock } }) {
    const problems = [
      ...checkProjectId(projectId),
      ...(Number.isInteger(expectedRevision) && expectedRevision >= 0 ? [] : [{ field: 'expectedRevision', reason: 'must be an integer ≥ 0' }]),
      ...checkProjectName(name),
    ];
    if (problems.length) return validationFailed('Invalid project.rename payload', problems);
    const loaded = await loadProject(allDocuments, projectId);
    if (!loaded.ok) return loaded;
    if (loaded.value.revision !== expectedRevision) {
      return err(ErrorCode.CONFLICT, 'This project was changed elsewhere; reload and try again', { projectId, expectedRevision, actualRevision: loaded.value.revision });
    }
    const renamed = renameProject(loaded.value, { name }, { now: clock.now() });
    if (!renamed.ok) return renamed;
    if (renamed.value.events.length === 0) return ok(renamed.value.project);
    const saved = await allDocuments.save(PROJECTS, renamed.value.project, { expectedRevision });
    if (!saved.ok) return asProjectError(saved, projectId);
    renamed.value.events.forEach((e) => ctx.emit(e));
    return ok(renamed.value.project);
  },
});

/** Remove every document a project owns. */
async function emptyProject(documents, projectId) {
  for (const collection of PROJECT_COLLECTIONS) {
    const name = scopedCollection(collection, projectId);
    const listed = await documents.list(name);
    if (!listed.ok) return listed;
    for (const doc of listed.value) {
      const removed = await documents.remove(name, doc.id, { expectedRevision: doc.revision });
      if (!removed.ok && removed.error.code !== ErrorCode.NOT_FOUND) return removed;
    }
  }
  return ok();
}

/** project.delete { projectId, expectedRevision } → ok(); deletes the project and all it holds; emits project.deleted { projectId }. */
export const deleteProject = defineMessage({
  kind: 'command', type: 'project.delete', v: 1, required: ['projectId', 'expectedRevision'],
  async handle({ payload: { projectId: target, expectedRevision }, ctx, ports: { allDocuments, projectId } }) {
    const problems = [
      ...checkProjectId(target),
      ...(target === DEFAULT_PROJECT_ID ? [{ field: 'projectId', reason: 'the Default project cannot be deleted' }] : checkRevision('expectedRevision', expectedRevision)),
      ...(target === projectId && target !== DEFAULT_PROJECT_ID ? [{ field: 'projectId', reason: 'is the open project; open another one first' }] : []),
    ];
    if (problems.length) return validationFailed('Invalid project.delete payload', [...new Map(problems.map((p) => [p.field, p])).values()]);
    const loaded = await loadProject(allDocuments, target);
    if (!loaded.ok) return loaded;
    if (loaded.value.revision !== expectedRevision) {
      return err(ErrorCode.CONFLICT, 'This project was changed elsewhere; reload and try again', { projectId: target, expectedRevision, actualRevision: loaded.value.revision });
    }
    const emptied = await emptyProject(allDocuments, target);
    if (!emptied.ok) return emptied;
    const removed = await allDocuments.remove(PROJECTS, target, { expectedRevision });
    if (!removed.ok) return asProjectError(removed, target);
    ctx.emit({ type: 'project.deleted', v: 1, payload: { projectId: target } });
    return ok();
  },
});

/** project.export {} → ok(ProjectDocument): the open project as one plain-JSON document. */
export const exportProject = defineMessage({
  kind: 'query', type: 'project.export', v: 1,
  async handle({ ports: { allDocuments, documentRepository, settingsStore, projectId, clock } }) {
    const project = await loadProject(allDocuments, projectId);
    if (!project.ok) return project;
    const settings = await settingsStore.get();
    if (!settings.ok) return settings;
    const lists = await Promise.all(['coas', 'systems', 'threat-models', 'unit-templates', 'weather-forecasts', 'weather-criteria', 'coa-snapshots', 'orbats', 'event-matrix', 'gaps'].map((c) => documentRepository.list(c)));
    const failed = lists.find((r) => !r.ok);
    if (failed) return failed;
    const [coas, systems, models, templates, forecasts, criteria, known, orbats, eventDocs, gapDocs] = lists.map((r) => r.value);
    const gapRows = gapDocs.map(readGaps).filter(Boolean)[0]?.rows ?? [];
    const eventRows = eventDocs.map(readEventMatrix).filter(Boolean)[0]?.rows ?? [];
    const coaIds = new Set(coas.map((c) => c.id));
    const knownVersions = known.filter((k) => coaIds.has(k.id) && k.snapshots?.length).map((k) => ({ coaId: k.id, snapshots: k.snapshots }));
    const { frame, marking, ao, legend } = settings.value ?? DEFAULT_SETTINGS;
    const header = await headerFor({ settingsStore, allDocuments, projectId, clock }, PROJECT_FORMAT, PROJECT_FORMAT_VERSION);
    if (!header.ok) return header;
    return ok({
      format: PROJECT_FORMAT, version: PROJECT_FORMAT_VERSION, header: header.value, name: project.value.name, exportedAt: clock.now(),
      settings: { frame: frame ?? null, marking, ...(ao ? { ao } : {}), ...(legend ? { legend } : {}) },
      coas: JSON.parse(JSON.stringify(coas)),
      systems: systems.map(readSystem).filter(Boolean),
      threatModels: models.map((m) => readThreatModel(m, systemsById(systems.map(readSystem).filter(Boolean)))).filter(Boolean),
      unitTemplates: templates.map(readUnitTemplate).filter(Boolean),
      weatherForecasts: forecasts.map(readForecast).filter(Boolean),
      weatherCriteria: criteria.map(readCriterion).filter(Boolean),
      ...(orbats.length ? { orbats: orbats.map(readOrbat).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) } : {}), // Epic 8
      ...(eventRows.length ? { eventMatrix: JSON.parse(JSON.stringify(eventRows)) } : {}), // D69
      ...(gapRows.length ? { gaps: JSON.parse(JSON.stringify(gapRows)) } : {}), // D75
      ...(knownVersions.length ? { knownVersions: JSON.parse(JSON.stringify(knownVersions)) } : {}), // Epic 7: so sync carries on after the file is opened again
    });
  },
});

/** "IRON", or "IRON (2)", "IRON (3)" … when a project already has that name. */
function uniqueName(name, taken) {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n += 1) {
    const suffix = ` (${n})`;
    const candidate = `${name.slice(0, 120 - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export const PROJECT_DOCUMENT_KEYS = ['format', 'version', 'header', 'name', 'exportedAt', 'settings', 'coas', 'systems', 'threatModels', 'unitTemplates', 'weatherForecasts', 'weatherCriteria', 'knownVersions', 'orbats', 'eventMatrix', 'gaps'];
const COA_META_KEYS = ['id', 'createdAt', 'updatedAt', 'revision', 'source', 'transfers', 'layer'];

/** Check a project document; every problem is listed. → { problems, value?: { name, settings, coas, systems, threatModels } } */
function readProjectDocument(doc, { symbolRenderer, now }) {
  const problems = Object.keys(doc).filter((k) => !PROJECT_DOCUMENT_KEYS.includes(k)).map((k) => ({ field: k, reason: 'unknown field' }));
  problems.push(...checkProjectName(doc.name));
  const settings = doc.settings === undefined ? { frame: null, marking: DEFAULT_SETTINGS.marking } : doc.settings;
  if (!isObject(settings)) problems.push({ field: 'settings', reason: 'must be an object { frame, marking }' });
  else problems.push(...checkSettingsChange(settings).map((p) => ({ ...p, field: `settings.${p.field}` })));
  const list = (key) => {
    if (doc[key] === undefined) return [];
    if (Array.isArray(doc[key])) return doc[key];
    problems.push({ field: key, reason: 'must be a list' });
    return [];
  };
  const uniqueIds = (key, items) => {
    const seen = new Set();
    items.forEach((item, i) => { if (item && seen.has(item.id)) problems.push({ field: `${key}[${i}].id`, reason: 'is used twice' }); else if (item) seen.add(item.id); });
  };
  const coas = list('coas').map((raw, i) => {
    const at = `coas[${i}]`;
    if (!isObject(raw) || typeof raw.id !== 'string' || raw.id.trim() === '' || raw.id.length > 128) { problems.push({ field: at, reason: 'must be a COA with an id' }); return null; }
    const content = Object.fromEntries(Object.entries(raw).filter(([k]) => !COA_META_KEYS.includes(k)));
    const parsed = parseCoaContent(content);
    const found = parsed.problems.map((p) => ({ ...p, field: p.field.replace(/^content/, at) }));
    (parsed.value?.symbols ?? []).forEach((s, j) => { if (!checkSidcKnown(symbolRenderer, s.sidc).ok) found.push({ field: `${at}.symbols[${j}].sidc`, reason: 'is not a symbol the app can draw' }); });
    problems.push(...found);
    if (found.length) return null;
    const coa = restoreCoa(null, { id: raw.id, content: parsed.value }, { now }).value.coa;
    const source = raw.source === undefined ? null : readSource(raw.source); // placed from a threat play in this project: keep the link
    const transfers = readTransfers(raw.transfers, `${at}.transfers`); // its record of updates from files and syncs
    if (transfers.problems.length) { problems.push(...transfers.problems); return null; }
    const layer = raw.layer === undefined ? null : parseLayer(raw.layer, `${at}.layer`); // a layer of the project's graphics (Epic 8)
    if (layer?.problems.length) { problems.push(...layer.problems); return null; }
    return { ...coa, ...(layer ? { layer: layer.value } : {}), ...(source ? { source } : {}), ...(transfers.value ? { transfers: transfers.value } : {}) };
  });
  const systems = list('systems').map((raw, i) => readSystem(raw) ?? (problems.push({ field: `systems[${i}]`, reason: 'is not a valid system' }), null));
  const threatModels = list('threatModels').map((raw, i) => readThreatModel(raw, systemsById(systems.filter(Boolean))) ?? (problems.push({ field: `threatModels[${i}]`, reason: 'is not a valid threat model' }), null));
  const unitTemplates = list('unitTemplates').map((raw, i) => readUnitTemplate(raw) ?? (problems.push({ field: `unitTemplates[${i}]`, reason: 'is not a valid unit template' }), null));
  const weatherForecasts = list('weatherForecasts').map((raw, i) => readForecast(raw) ?? (problems.push({ field: `weatherForecasts[${i}]`, reason: 'is not a valid forecast' }), null));
  const weatherCriteria = list('weatherCriteria').map((raw, i) => readCriterion(raw) ?? (problems.push({ field: `weatherCriteria[${i}]`, reason: 'are not valid critical values' }), null));
  uniqueIds('coas', coas); uniqueIds('systems', systems); uniqueIds('threatModels', threatModels); uniqueIds('unitTemplates', unitTemplates);
  const orbats = list('orbats').map((raw, i) => readOrbat(raw) ?? (problems.push({ field: `orbats[${i}]`, reason: 'is not a valid order of battle' }), null));
  uniqueIds('weatherForecasts', weatherForecasts); uniqueIds('weatherCriteria', weatherCriteria); uniqueIds('orbats', orbats);
  const events = doc.eventMatrix === undefined ? { problems: [], value: [] } : parseEventRows(doc.eventMatrix, () => null, 'eventMatrix'); // D69
  problems.push(...events.problems);
  const gaps = doc.gaps === undefined ? { problems: [], value: [] } : parseGapRows(doc.gaps, () => null, 'gaps'); // D75
  problems.push(...gaps.problems);
  // Known versions (Epic 7): optional; each COA's, checked like a COA's content.
  const coaIdSet = new Set(coas.filter(Boolean).map((c) => c.id));
  const knownVersions = list('knownVersions').map((k, i) => {
    const at = `knownVersions[${i}]`;
    if (!isObject(k) || !coaIdSet.has(k.coaId) || !Array.isArray(k.snapshots) || k.snapshots.length > MAX_SNAPSHOTS) { problems.push({ field: at, reason: `must be { coaId (a COA in this file), snapshots: up to ${MAX_SNAPSHOTS} versions }` }); return null; }
    const snapshots = k.snapshots.map((v, j) => {
      const where = `${at}.snapshots[${j}]`;
      if (!isObject(v) || !/^[0-9a-f]{16}$/.test(v.root) || typeof v.at !== 'string' || !ORIGINS.includes(v.origin)) { problems.push({ field: where, reason: 'must be { root, at, origin, content }' }); return null; }
      const parsed = parseCoaContent(v.content);
      problems.push(...parsed.problems.map((p) => ({ ...p, field: p.field.replace(/^content/, `${where}.content`) })));
      return parsed.problems.length ? null : { root: v.root, at: v.at, origin: v.origin, content: parsed.value };
    });
    return { coaId: k.coaId, snapshots };
  });
  if (problems.length) return { problems };
  return { problems: [], knownVersions, value: { name: doc.name.trim(), settings: { frame: settings.frame ?? null, marking: settings.marking ?? DEFAULT_SETTINGS.marking, ...(settings.ao ? { ao: parseAo(settings.ao).value } : {}), ...(settings.legend && parseLegend(settings.legend).value ? { legend: parseLegend(settings.legend).value } : {}) }, coas, systems, threatModels, unitTemplates, weatherForecasts, weatherCriteria, orbats, eventMatrix: events.value ?? [], gaps: gaps.value ?? [] } };
}

/**
 * project.import { document } → ok(Project): a new project holding the document's settings, COAs,
 * systems and threat models with their ids. Emits project.imported { project, counts }.
 * IMPORT_INVALID { problems } (every problem, nothing stored) | UNSUPPORTED_VERSION { found, supported }.
 */
export const importProject = defineMessage({
  kind: 'command', type: 'project.import', v: 1, required: ['document'],
  async handle({ payload: { document: doc }, ctx, ports: { allDocuments, ids, clock, symbolRenderer } }) {
    if (!isObject(doc) || doc.format !== PROJECT_FORMAT) {
      return err(ErrorCode.IMPORT_INVALID, 'This is not a COA Builder project file', { problems: [{ field: 'format', reason: `must be "${PROJECT_FORMAT}"` }] });
    }
    if (doc.version !== PROJECT_FORMAT_VERSION) {
      if (Number.isInteger(doc.version) && doc.version > PROJECT_FORMAT_VERSION) {
        return err(ErrorCode.UNSUPPORTED_VERSION, `Project file version ${doc.version} is newer than this app supports`, { found: doc.version, supported: [PROJECT_FORMAT_VERSION] });
      }
      return err(ErrorCode.IMPORT_INVALID, 'The project file has problems', { problems: [{ field: 'version', reason: `must be ${PROJECT_FORMAT_VERSION}` }] });
    }
    const now = clock.now();
    const read = readProjectDocument(doc, { symbolRenderer, now });
    if (read.problems.length) return err(ErrorCode.IMPORT_INVALID, 'The project file has problems', { problems: read.problems });
    const all = await allProjects(allDocuments);
    if (!all.ok) return all;
    const id = ok(projectIdFrom(ids.next('p'), new Set(all.value.map((p) => p.id))));
    const { settings, coas, systems, threatModels, unitTemplates, weatherForecasts, weatherCriteria, orbats, eventMatrix, gaps } = read.value;
    const known = new Map(read.knownVersions.map((k) => [k.coaId, k.snapshots]));
    const name = uniqueName(read.value.name, new Set(all.value.map((p) => p.name)));
    const writes = [
      ['settings', { id: 'settings', revision: 1, ...settings }],
      ...coas.map((d) => ['coas', d]), ...systems.map((d) => ['systems', d]), ...threatModels.map((d) => ['threat-models', d]), ...unitTemplates.map((d) => ['unit-templates', d]), ...weatherForecasts.map((d) => ['weather-forecasts', d]), ...weatherCriteria.map((d) => ['weather-criteria', d]), ...orbats.map((d) => ['orbats', d]),
      ...(eventMatrix.length ? [['event-matrix', { id: EVENT_MATRIX_ID, revision: 1, rows: eventMatrix }]] : []),
      ...(gaps.length ? [['gaps', { id: GAPS_ID, revision: 1, rows: gaps }]] : []),
      // Every COA in a project file is a version the others have too (Epic 7, D49).
      // (or, when the file carries them, the versions it knew).
      ...coas.map((d) => ['coa-snapshots', { id: d.id, revision: 1, snapshots: known.get(d.id) ?? [{ root: treeHashes(contentOf(d)).root, at: now, origin: 'shared', content: JSON.parse(JSON.stringify(contentOf(d))) }] }]),
    ];
    for (const [collection, doc] of writes) {
      const saved = await allDocuments.save(scopedCollection(collection, id.value), doc, { expectedRevision: 0 });
      if (!saved.ok) { await emptyProject(allDocuments, id.value); return saved; } // the project never appears half-made
    }
    const created = create({ id: id.value, name }, { now });
    const saved = await allDocuments.save(PROJECTS, created.value.project, { expectedRevision: 0 });
    if (!saved.ok) { await emptyProject(allDocuments, id.value); return asProjectError(saved, id.value); }
    const project = created.value.project;
    ctx.emit({ type: 'project.imported', v: 1, payload: { project, counts: { coas: coas.length, systems: systems.length, threatModels: threatModels.length, unitTemplates: unitTemplates.length, weatherForecasts: weatherForecasts.length } } });
    return ok(project);
  },
});

export const PROJECT_MESSAGES = Object.freeze([listProjects, getProject, createProject, renameProjectMessage, deleteProject, exportProject, importProject]);
