// Threat models (Epic 3, T-2a): threat-model.create / update / delete / set-template, and the
// threat-model.list / threat-model.get queries. Stored in the DocumentRepository's "threat-models".
import { defineMessage, checkId, checkRevision, validationFailed, staleRevision } from '../message-definition.js';
import { withExtras } from '../../domain/weapon.js';
import { readModelFile, modelFromFile, THREAT_MODEL_FORMAT, THREAT_MODEL_FORMAT_VERSION } from '../../domain/threat-model.js';
import { headerFor } from '../queries/export-header.js';
import { isObject } from '../../shared/values.js';
import { createThreatModel, updateThreatModel, setTemplate, readThreatModel, modelSummary, addThreatCoa, updateThreatCoa, removeThreatCoa, setThreatCoaPhases } from '../../domain/threat-model.js';
import { readSystem } from '../../domain/system.js';
import { placePlay, mergePlacement, POSITIONS } from '../../domain/placement.js';
import { parseLatLng } from '../../domain/lat-lng.js';
import { parseSymbolFields } from '../../domain/map-symbol.js';
import { parseNewGraphic } from '../../domain/graphic.js';
import { createPlacedCoa, syncPlacedCoa, snapSymbol } from '../../domain/coa.js';
import { ok, err } from '../../shared/result.js';
import { ErrorCode } from '../../shared/errors.js';

const COLLECTION = 'threat-models';

function asModelError(result) {
  const { code, message, details } = result.error;
  if (code === ErrorCode.NOT_FOUND) return err(code, `Threat model ${details.id} not found`, { modelId: details.id });
  if (code === ErrorCode.CONFLICT) return err(code, 'This threat model was changed elsewhere; reload and try again', { modelId: details.id, expectedRevision: details.expectedRevision, actualRevision: details.actualRevision });
  return err(code, message, details);
}

/** The systems list by id: templates kept before M10-3 name systems, which are read as weapons (D28). */
async function systemsById(documentRepository) {
  const listed = await documentRepository.list('systems');
  return listed.ok ? ok(new Map(listed.value.map(readSystem).filter(Boolean).map((s) => [s.id, s]))) : listed;
}

async function load(documentRepository, modelId) {
  const got = await documentRepository.get(COLLECTION, modelId);
  if (!got.ok) return asModelError(got);
  const systems = await systemsById(documentRepository);
  if (!systems.ok) return systems;
  const model = readThreatModel(got.value, systems.value);
  return model ? ok(model) : err(ErrorCode.STORAGE_UNAVAILABLE, `The stored threat model ${modelId} is not valid`, { modelId });
}

/** load → stale-revision check → change → save (only when something changed) → emit. */
async function mutate({ documentRepository, ctx, modelId, expectedRevision, change }) {
  const problems = [...checkId('modelId', modelId), ...checkRevision('expectedRevision', expectedRevision)];
  if (problems.length) return validationFailed('Invalid threat model payload', problems);
  const loaded = await load(documentRepository, modelId);
  if (!loaded.ok) return loaded;
  if (loaded.value.revision !== expectedRevision) {
    return err(ErrorCode.CONFLICT, 'This threat model was changed elsewhere; reload and try again', { modelId, expectedRevision, actualRevision: loaded.value.revision });
  }
  const changed = await change(loaded.value);
  if (!changed.ok) return changed;
  if (changed.value.events.length > 0) {
    const saved = await documentRepository.save(COLLECTION, changed.value.model, { expectedRevision });
    if (!saved.ok) return asModelError(saved);
    changed.value.events.forEach((e) => ctx.emit(e));
  }
  return ok(changed.value.model);
}

/** threat-model.create { name, description? } → ok(ThreatModel); emits threat-model.created { model }. */
export const createModel = defineMessage({
  kind: 'command', type: 'threat-model.create', v: 1,
  required: ['name'], optional: ['description'],
  async handle({ payload, ctx, ports: { documentRepository, ids, clock } }) {
    const created = createThreatModel({ id: ids.next('tm'), ...payload }, { now: clock.now() });
    if (!created.ok) return created;
    const saved = await documentRepository.save(COLLECTION, created.value.model, { expectedRevision: 0 });
    if (!saved.ok) return asModelError(saved);
    created.value.events.forEach((e) => ctx.emit(e));
    return ok(created.value.model);
  },
});

/** threat-model.update { modelId, expectedRevision, name?, description? } → ok(ThreatModel); emits threat-model.updated { model, changed }. */
export const updateModel = defineMessage({
  kind: 'command', type: 'threat-model.update', v: 1,
  required: ['modelId', 'expectedRevision'], optional: ['name', 'description'],
  handle: ({ payload: { modelId, expectedRevision, ...changes }, ctx, ports: { documentRepository, clock } }) =>
    mutate({ documentRepository, ctx, modelId, expectedRevision, change: (model) => updateThreatModel(model, changes, { now: clock.now() }) }),
});

/**
 * threat-model.set-template { modelId, expectedRevision, target: "formation" | <threat COA id>, template: { units, graphics } }
 *   Replaces the whole template; items without an id get one. → ok(ThreatModel); emits threat-model.updated.
 */
export const setModelTemplate = defineMessage({
  kind: 'command', type: 'threat-model.set-template', v: 1,
  required: ['modelId', 'expectedRevision', 'target', 'template'],
  handle: ({ payload: { modelId, expectedRevision, target, template }, ctx, ports: { documentRepository, clock, ids, symbolRenderer } }) =>
    mutate({
      documentRepository, ctx, modelId, expectedRevision,
      change: async (model) => {
        const systems = await systemsById(documentRepository);
        if (!systems.ok) return systems;
        return setTemplate(model, { target, template }, {
          now: clock.now(), newId: (prefix) => ids.next(prefix), systemsById: systems.value,
          knownSidc: (sidc) => symbolRenderer.render(sidc, {}).valid,
        });
      },
    }),
});

/** threat-model.delete { modelId, expectedRevision } → ok({ modelId }); emits threat-model.deleted { modelId }. */
export const deleteModel = defineMessage({
  kind: 'command', type: 'threat-model.delete', v: 1,
  required: ['modelId', 'expectedRevision'],
  async handle({ payload: { modelId, expectedRevision }, ctx, ports: { documentRepository } }) {
    const problems = [...checkId('modelId', modelId), ...checkRevision('expectedRevision', expectedRevision)];
    if (problems.length) return validationFailed('Invalid threat-model.delete payload', problems);
    const removed = await documentRepository.remove(COLLECTION, modelId, { expectedRevision });
    if (!removed.ok) return asModelError(removed);
    ctx.emit({ type: 'threat-model.deleted', v: 1, payload: { modelId } });
    return ok({ modelId });
  },
});

/** threat-model.list {} → ok(summaries { id, name, revision, updatedAt, unitCount, coaCount } by name). */
export const listModels = defineMessage({
  kind: 'query', type: 'threat-model.list', v: 1,
  async handle({ ports: { documentRepository } }) {
    const listed = await documentRepository.list(COLLECTION);
    if (!listed.ok) return listed;
    const systems = await systemsById(documentRepository);
    if (!systems.ok) return systems;
    return ok(listed.value.map((doc) => readThreatModel(doc, systems.value)).filter(Boolean).map(modelSummary)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
  },
});

/** threat-model.get { modelId } → ok(ThreatModel) | NOT_FOUND { modelId }. */
export const getModel = defineMessage({
  kind: 'query', type: 'threat-model.get', v: 1,
  required: ['modelId'],
  async handle({ payload: { modelId }, ports: { documentRepository } }) {
    const problems = checkId('modelId', modelId);
    if (problems.length) return validationFailed('Invalid threat-model.get payload', problems);
    return load(documentRepository, modelId);
  },
});

/** threat-coa.add { modelId, expectedRevision, name, rank? } → ok(ThreatModel): a COA whose play is a copy of the formation. */
export const addCoa = defineMessage({
  kind: 'command', type: 'threat-coa.add', v: 1,
  required: ['modelId', 'expectedRevision', 'name'], optional: ['rank'],
  handle: ({ payload: { modelId, expectedRevision, name, rank }, ctx, ports: { documentRepository, clock, ids } }) =>
    mutate({ documentRepository, ctx, modelId, expectedRevision, change: (model) => addThreatCoa(model, { id: ids.next('tc'), name, ...(rank === undefined ? {} : { rank }) }, { now: clock.now() }) }),
});

/** threat-coa.update { modelId, expectedRevision, coaId, name?, rank?, statement?: { who?, what?, when?, where?, why?, how? }, endState? } → ok(ThreatModel). */
export const updateCoa = defineMessage({
  kind: 'command', type: 'threat-coa.update', v: 1,
  required: ['modelId', 'expectedRevision', 'coaId'], optional: ['name', 'rank', 'statement', 'endState'],
  handle: ({ payload: { modelId, expectedRevision, ...changes }, ctx, ports: { documentRepository, clock } }) =>
    mutate({ documentRepository, ctx, modelId, expectedRevision, change: (model) => updateThreatCoa(model, changes, { now: clock.now() }) }),
});

/** threat-coa.remove { modelId, expectedRevision, coaId } → ok(ThreatModel). */
export const removeCoa = defineMessage({
  kind: 'command', type: 'threat-coa.remove', v: 1,
  required: ['modelId', 'expectedRevision', 'coaId'],
  handle: ({ payload: { modelId, expectedRevision, coaId }, ctx, ports: { documentRepository, clock } }) =>
    mutate({ documentRepository, ctx, modelId, expectedRevision, change: (model) => removeThreatCoa(model, { coaId }, { now: clock.now() }) }),
});

/**
 * threat-coa.set-phases { modelId, expectedRevision, coaId, phases: [{ id?, name, time?, units: [{ unit, cell?: { zone, lane } | x?, y?, task?, purpose?, out? }] }] }
 * (D70): the COA by phase, each phase the exceptions to the formation (and to the phase before). [] makes it a plain play again. → ok(ThreatModel).
 */
export const setCoaPhases = defineMessage({
  kind: 'command', type: 'threat-coa.set-phases', v: 1,
  required: ['modelId', 'expectedRevision', 'coaId', 'phases'],
  handle: ({ payload: { modelId, expectedRevision, coaId, phases }, ctx, ports: { documentRepository, clock, ids } }) =>
    mutate({ documentRepository, ctx, modelId, expectedRevision, change: (model) => setThreatCoaPhases(model, { coaId, phases }, { now: clock.now(), newId: (p) => ids.next(p) }) }),
});

/** Every placed unit and graphic is checked like any other (e.g. a template that reaches past a pole). Links are kept. */
function checkPlaced(placed) {
  const problems = [];
  const symbols = placed.symbols.map(({ link, ...fields }, i) => {
    const parsed = parseSymbolFields(fields);
    problems.push(...parsed.problems.map((p) => ({ ...p, field: `symbols[${i}].${p.field}` })));
    const v = parsed.value;
    return parsed.problems.length ? null : { ...withExtras({ sidc: v.sidc, position: v.position, label: v.label, modifiers: v.modifiers }, v), link };
  });
  const graphics = placed.graphics.map(({ link, ...g }, i) => {
    const parsed = parseNewGraphic(g);
    problems.push(...parsed.problems.map((p) => ({ ...p, field: `graphics[${i}].${p.field}` })));
    return parsed.problems.length ? null : { ...parsed.value, link };
  });
  return { problems, symbols, graphics };
}

const checkBearing = (bearing) => (typeof bearing === 'number' && Number.isFinite(bearing) && bearing >= 0 && bearing < 360 ? [] : [{ field: 'bearing', reason: 'must be degrees from true north, 0 to less than 360' }]);

/**
 * Load a linked (placed) COA and its play, and place the play again at `georef` (default: where it is).
 * → ok({ coa, model, placed, built }) | NOT_FOUND | VALIDATION_FAILED
 */
async function replace({ coaStore, documentRepository, coaId, expectedRevision, georef = {} }) {
  const loaded = await coaStore.get(coaId);
  if (!loaded.ok) return loaded;
  const coa = loaded.value;
  if (coa.revision !== expectedRevision) return staleRevision(coaId, expectedRevision, coa.revision);
  if (!coa.source) return validationFailed('This COA was not placed from a threat play', [{ field: 'coaId', reason: 'is not linked to a threat play' }]);
  const model = await load(documentRepository, coa.source.threatModelId);
  if (!model.ok) return err(ErrorCode.NOT_FOUND, 'The threat model this COA was placed from is gone', { coaId, modelId: coa.source.threatModelId });
  const where = { ...(coa.source.phase ? { phase: coa.source.phase } : {}), anchor: coa.source.anchor, bearing: coa.source.bearing, positions: coa.source.positions, ...georef };
  const placed = placePlay(model.value, { play: coa.source.play, ...where });
  if (!placed) return err(ErrorCode.NOT_FOUND, 'The threat play this COA was placed from is gone', { coaId, modelId: model.value.id, play: coa.source.play });
  const built = checkPlaced(placed);
  if (built.problems.length) return validationFailed('The template does not fit on the map here', built.problems);
  return ok({ coa, model: model.value, placed, built, where });
}

/** Bring a linked COA up to date (merge, new source), save and emit coa.synced. */
async function sync({ coaStore, ctx, clock, ids, found }) {
  const { coa, model, built, where } = found;
  const merged = mergePlacement(coa, built, { newId: (prefix) => ids.next(prefix) });
  // The phase is the one just placed (none for a play without phases).
  const { phase: _was, ...source } = { ...coa.source, ...where, modelRevision: model.revision };
  if (found.placed.source.phase) source.phase = found.placed.source.phase;
  const synced = syncPlacedCoa(coa, { ...merged, source }, { now: clock.now() });
  const saved = await coaStore.save(synced.value.coa, { expectedRevision: coa.revision });
  if (!saved.ok) return saved;
  synced.value.events.forEach((e) => ctx.emit(e));
  return ok(synced.value.coa);
}

/**
 * coa.update-from-template { coaId, expectedRevision } (M10-4a, D30): a COA placed from a threat play
 * takes the play as it is now: new units and drawings appear, removed ones go, linked units follow
 * the play's symbols, labels, weapons, HVT tags and details. Units moved on the map keep their
 * position; items made the user's own or deleted are left alone. → ok(Coa); emits coa.synced.
 */
export const updateFromTemplate = defineMessage({
  kind: 'command', type: 'coa.update-from-template', v: 1, required: ['coaId', 'expectedRevision'],
  async handle({ payload: { coaId, expectedRevision }, ctx, ports: { coaStore, documentRepository, clock, ids } }) {
    const problems = [...checkId('coaId', coaId), ...checkRevision('expectedRevision', expectedRevision)];
    if (problems.length) return validationFailed('Invalid coa.update-from-template payload', problems);
    const found = await replace({ coaStore, documentRepository, coaId, expectedRevision });
    return found.ok ? sync({ coaStore, ctx, clock, ids, found: found.value }) : found;
  },
});

/**
 * coa.re-place { coaId, expectedRevision, anchor?, bearing?, positions? }: moves or turns a placed
 * COA as one piece (its georeference, D30). Units moved on the map stay where they were put.
 * → ok(Coa); emits coa.synced.
 */
export const rePlace = defineMessage({
  kind: 'command', type: 'coa.re-place', v: 1, required: ['coaId', 'expectedRevision'], optional: ['anchor', 'bearing', 'positions', 'phase'],
  async handle({ payload: { coaId, expectedRevision, anchor, bearing, positions, phase }, ctx, ports: { coaStore, documentRepository, clock, ids } }) {
    const at = anchor === undefined ? null : parseLatLng(anchor, 'anchor');
    const problems = [
      ...checkId('coaId', coaId), ...checkRevision('expectedRevision', expectedRevision),
      ...(at?.problems ?? []), ...(bearing === undefined ? [] : checkBearing(bearing)),
      ...(positions === undefined || POSITIONS.includes(positions) ? [] : [{ field: 'positions', reason: `must be one of ${POSITIONS.join(', ')}` }]),
    ];
    if (problems.length) return validationFailed('Invalid coa.re-place payload', problems);
    const georef = { ...(at ? { anchor: at.value } : {}), ...(bearing === undefined ? {} : { bearing }), ...(positions === undefined ? {} : { positions }), ...(typeof phase === 'string' && phase ? { phase } : {}) };
    const found = await replace({ coaStore, documentRepository, coaId, expectedRevision, georef });
    return found.ok ? sync({ coaStore, ctx, clock, ids, found: found.value }) : found;
  },
});

/**
 * symbol.snap-to-template { coaId, expectedRevision, symbolId }: puts a linked unit that was moved on
 * the map back where the template places it. → ok({ coaId, revision, symbolId, from, to }); emits symbol.moved.
 */
export const snapToTemplate = defineMessage({
  kind: 'command', type: 'symbol.snap-to-template', v: 1, required: ['coaId', 'expectedRevision', 'symbolId'],
  async handle({ payload: { coaId, expectedRevision, symbolId }, ctx, ports: { coaStore, documentRepository, clock } }) {
    const problems = [...checkId('coaId', coaId), ...checkRevision('expectedRevision', expectedRevision), ...checkId('symbolId', symbolId)];
    if (problems.length) return validationFailed('Invalid symbol.snap-to-template payload', problems);
    const found = await replace({ coaStore, documentRepository, coaId, expectedRevision });
    if (!found.ok) return found;
    const { coa, built } = found.value;
    const symbol = coa.symbols.find((s) => s.id === symbolId);
    if (!symbol) return err(ErrorCode.NOT_FOUND, `Symbol ${symbolId} not found in COA ${coaId}`, { coaId, symbolId });
    const fresh = symbol.link && built.symbols.find((s) => s.link.key === symbol.link.key);
    if (!fresh) return validationFailed('This unit is not linked to the template', [{ field: 'symbolId', reason: 'is not a unit placed from the template' }]);
    const snapped = snapSymbol(coa, { symbolId, position: fresh.position }, { now: clock.now() });
    const saved = await coaStore.save(snapped.value.coa, { expectedRevision });
    if (!saved.ok) return saved;
    snapped.value.events.forEach((e) => ctx.emit(e));
    return ok(snapped.value.events[0].payload);
  },
});

/**
 * threat-coa.place { modelId, play: "formation" | <threat COA id>, anchor: { lat, lng }, bearing, positions: start | end | endWithMoves, name? }
 *   Lays the play on the map at the anchor, with +y along `bearing` (degrees from true north), keeping
 *   every distance (D24). → ok(Coa), a new COA with `source` linking back; emits coa.placed { coa }.
 */
export const placeCoa = defineMessage({
  kind: 'command', type: 'threat-coa.place', v: 1,
  required: ['modelId', 'play', 'anchor', 'bearing', 'positions'], optional: ['name', 'phase'],
  async handle({ payload: { modelId, play, anchor, bearing, positions, name, phase }, ctx, ports: { documentRepository, coaStore, clock, ids } }) {
    const at = parseLatLng(anchor, 'anchor');
    const problems = [
      ...checkId('modelId', modelId),
      ...(typeof play === 'string' && play !== '' ? [] : [{ field: 'play', reason: 'must be "formation" or a threat COA id' }]),
      ...(at.problems ?? []),
      ...(typeof bearing === 'number' && Number.isFinite(bearing) && bearing >= 0 && bearing < 360 ? [] : [{ field: 'bearing', reason: 'must be degrees from true north, 0 to less than 360' }]),
      ...(POSITIONS.includes(positions) ? [] : [{ field: 'positions', reason: `must be one of ${POSITIONS.join(', ')}` }]),
      ...(name === undefined || (typeof name === 'string' && name.trim() !== '') ? [] : [{ field: 'name', reason: 'must not be blank' }]),
    ];
    if (problems.length) return validationFailed('Invalid threat-coa.place payload', problems);
    const loaded = await load(documentRepository, modelId);
    if (!loaded.ok) return loaded;
    const placed = placePlay(loaded.value, { play, ...(typeof phase === 'string' && phase ? { phase } : {}), anchor: at.value, bearing, positions });
    if (!placed) return err(ErrorCode.NOT_FOUND, `Threat COA ${play} not found`, { modelId, coaId: play });

    const built = checkPlaced(placed);
    if (built.problems.length) return validationFailed('The placed template does not fit on the map here', built.problems);
    const symbols = built.symbols.map((u) => ({ id: ids.next('sym'), ...u }));
    const graphics = built.graphics.map((g) => ({ id: ids.next('gfx'), ...g }));

    const created = createPlacedCoa({ id: ids.next('coa'), name: name ?? placed.name, description: placed.description, symbols, graphics, source: placed.source }, { now: clock.now() });
    if (!created.ok) return created;
    const saved = await coaStore.save(created.value.coa, { expectedRevision: 0 });
    if (!saved.ok) return saved;
    created.value.events.forEach((e) => ctx.emit(e));
    return ok(created.value.coa);
  },
});

/**
 * threat-model.export { modelId } → ok({ format: "coa-builder/threat-model", version: 1, header, model }):
 * one threat model as a file (docs/THREAT-MODEL-FORMAT.md), in template metres (Epic 5 X-4).
 */
export const exportModel = defineMessage({
  kind: 'query', type: 'threat-model.export', v: 1, required: ['modelId'],
  async handle({ payload: { modelId }, ports }) {
    const problems = checkId('modelId', modelId);
    if (problems.length) return validationFailed('Invalid threat-model.export payload', problems);
    const loaded = await load(ports.documentRepository, modelId);
    if (!loaded.ok) return loaded;
    const header = await headerFor(ports, THREAT_MODEL_FORMAT, THREAT_MODEL_FORMAT_VERSION);
    if (!header.ok) return header;
    const { name, description, formation, coas } = loaded.value;
    return ok({ format: THREAT_MODEL_FORMAT, version: THREAT_MODEL_FORMAT_VERSION, header: header.value, model: JSON.parse(JSON.stringify({ name, description, formation, coas })) });
  },
});

/**
 * threat-model.import { document } → ok(ThreatModel): a new threat model from a
 * coa-builder/threat-model file; ids inside it are kept; a name already used gets "(2)".
 * IMPORT_INVALID { problems } (every problem, by path) | UNSUPPORTED_VERSION. Emits threat-model.created.
 */
export const importModel = defineMessage({
  kind: 'command', type: 'threat-model.import', v: 1, required: ['document'],
  async handle({ payload: { document: doc }, ctx, ports: { documentRepository, ids, clock, symbolRenderer } }) {
    const bad = (problems) => err(ErrorCode.IMPORT_INVALID, 'The threat model file has problems', { problems });
    if (!isObject(doc) || doc.format !== THREAT_MODEL_FORMAT) return bad([{ field: 'format', reason: `must be "${THREAT_MODEL_FORMAT}"` }]);
    if (doc.version !== THREAT_MODEL_FORMAT_VERSION) {
      if (Number.isInteger(doc.version) && doc.version > THREAT_MODEL_FORMAT_VERSION) {
        return err(ErrorCode.UNSUPPORTED_VERSION, `Threat model file version ${doc.version} is newer than this app supports`, { found: doc.version, supported: [THREAT_MODEL_FORMAT_VERSION] });
      }
      return bad([{ field: 'version', reason: `must be ${THREAT_MODEL_FORMAT_VERSION}` }]);
    }
    const unknown = Object.keys(doc).filter((k) => !['format', 'version', 'header', 'model'].includes(k)).map((k) => ({ field: k, reason: 'unknown field' }));
    const read = readModelFile(doc.model, { knownSidc: (sidc) => symbolRenderer.render(sidc, {}).valid });
    if (unknown.length || read.problems.length) return bad([...unknown, ...read.problems]);
    const listed = await documentRepository.list(COLLECTION);
    if (!listed.ok) return listed;
    const taken = new Set(listed.value.map((m) => m.name));
    let name = read.value.name;
    for (let n = 2; taken.has(name); n += 1) name = `${read.value.name.slice(0, 115)} (${n})`;
    const created = modelFromFile({ id: ids.next('tm'), value: { ...read.value, name } }, { now: clock.now() });
    const saved = await documentRepository.save(COLLECTION, created.value.model, { expectedRevision: 0 });
    if (!saved.ok) return asModelError(saved);
    created.value.events.forEach((e) => ctx.emit(e));
    return ok(created.value.model);
  },
});
