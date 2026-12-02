// Orders of battle (Epic 8, D52): orbat.create / update / delete and the orbat.list / orbat.get
// queries. Stored in the open project's "orbats" collection; carried by the project file.
import { defineMessage, checkId, checkRevision, validationFailed } from '../message-definition.js';
import { createOrbat, updateOrbat, readOrbat } from '../../domain/orbat.js';
import { coaStrength, atStrength } from '../../domain/equipment.js';
import { taskOrganisation } from '../../domain/task-org.js';
import { withTypes } from '../../domain/unit-type.js';
import { listTemplates } from './unit-template-commands.js';
import { ok, err } from '../../shared/result.js';
import { ErrorCode } from '../../shared/errors.js';

export const ORBATS = 'orbats';
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const knownSidc = (symbolRenderer) => (sidc) => symbolRenderer.render(sidc, {}).valid;

function asOrbatError(result, orbatId) {
  const { code, message, details } = result.error;
  if (code === ErrorCode.NOT_FOUND) return err(code, `Order of battle ${orbatId} not found`, { orbatId });
  if (code === ErrorCode.CONFLICT) return err(code, 'This order of battle was changed elsewhere; reload and try again', { orbatId, expectedRevision: details.expectedRevision, actualRevision: details.actualRevision });
  return err(code, message, details);
}

async function load(documents, orbatId) {
  const got = await documents.get(ORBATS, orbatId);
  if (!got.ok) return asOrbatError(got, orbatId);
  const orbat = readOrbat(got.value);
  return orbat ? ok(orbat) : err(ErrorCode.STORAGE_UNAVAILABLE, `The stored order of battle ${orbatId} is not valid`, { orbatId });
}

export async function listOrbats(documents) {
  const listed = await documents.list(ORBATS);
  return listed.ok ? ok(listed.value.map(readOrbat).filter(Boolean).sort(byName)) : listed;
}

/** orbat.create { name, units? } → ok(Orbat); emits orbat.created. */
export const createOrbatMessage = defineMessage({
  kind: 'command', type: 'orbat.create', v: 1, required: ['name'], optional: ['units', 'strength'],
  async handle({ payload: { name, units, strength }, ctx, ports: { documentRepository, ids, clock, symbolRenderer } }) {
    const created = createOrbat({ id: ids.next('ob'), name, ...(units ? { units } : {}), ...(strength !== undefined ? { strength } : {}) }, { now: clock.now(), newId: (p) => ids.next(p), isKnownSidc: knownSidc(symbolRenderer) });
    if (!created.ok) return created;
    const saved = await documentRepository.save(ORBATS, created.value.orbat, { expectedRevision: 0 });
    if (!saved.ok) return asOrbatError(saved, created.value.orbat.id);
    created.value.events.forEach((e) => ctx.emit(e));
    return ok(created.value.orbat);
  },
});

/** orbat.update { orbatId, expectedRevision, name?, units? } → ok(Orbat); units replace the list (new ones without an id). */
export const updateOrbatMessage = defineMessage({
  kind: 'command', type: 'orbat.update', v: 1, required: ['orbatId', 'expectedRevision'], optional: ['name', 'units', 'strength'],
  async handle({ payload: { orbatId, expectedRevision, ...changes }, ctx, ports: { documentRepository, ids, clock, symbolRenderer } }) {
    const problems = [...checkId('orbatId', orbatId), ...checkRevision('expectedRevision', expectedRevision)];
    if (problems.length) return validationFailed('Invalid orbat.update payload', problems);
    const loaded = await load(documentRepository, orbatId);
    if (!loaded.ok) return loaded;
    if (loaded.value.revision !== expectedRevision) return asOrbatError(err(ErrorCode.CONFLICT, 'changed elsewhere', { expectedRevision, actualRevision: loaded.value.revision }), orbatId);
    const updated = updateOrbat(loaded.value, changes, { now: clock.now(), newId: (p) => ids.next(p), isKnownSidc: knownSidc(symbolRenderer) });
    if (!updated.ok) return updated;
    if (!updated.value.events.length) return ok(loaded.value);
    const saved = await documentRepository.save(ORBATS, updated.value.orbat, { expectedRevision });
    if (!saved.ok) return asOrbatError(saved, orbatId);
    updated.value.events.forEach((e) => ctx.emit(e));
    return ok(updated.value.orbat);
  },
});

/** orbat.delete { orbatId, expectedRevision } → ok({ orbatId }); emits orbat.deleted. */
export const deleteOrbatMessage = defineMessage({
  kind: 'command', type: 'orbat.delete', v: 1, required: ['orbatId', 'expectedRevision'],
  async handle({ payload: { orbatId, expectedRevision }, ctx, ports: { documentRepository } }) {
    const problems = [...checkId('orbatId', orbatId), ...checkRevision('expectedRevision', expectedRevision)];
    if (problems.length) return validationFailed('Invalid orbat.delete payload', problems);
    const removed = await documentRepository.remove(ORBATS, orbatId, { expectedRevision });
    if (!removed.ok) return asOrbatError(removed, orbatId);
    ctx.emit({ type: 'orbat.deleted', v: 1, payload: { orbatId } });
    return ok({ orbatId });
  },
});

/** The orders of battle with each unit given what its type gives it (D66): what is shown, never what is saved. */
export async function listResolvedOrbats(documents) {
  const [orbats, types] = await Promise.all([listOrbats(documents), listTemplates(documents)]);
  if (!orbats.ok) return orbats;
  // Then the force's strength (D81): every unit's own equipment reduced, so what is shown and worked out is the force as it stands.
  return ok(withTypes(orbats.value, types.ok ? types.value : []).map((o) => (o.strength ? { ...o, units: atStrength(o.units, o.strength) } : o)));
}

/**
 * orbat.list { resolved? } → ok(Orbat[]) by name (whole: they are small). With `resolved: true`, each
 * unit of a type (its `template`) has the type's equipment, details and weapons where it gives none
 * itself (D66): for showing and working out. Without, the units as stored: for editing and saving.
 */
export const listOrbatsMessage = defineMessage({
  kind: 'query', type: 'orbat.list', v: 1, optional: ['resolved'],
  handle: ({ payload, ports: { documentRepository } }) => (payload?.resolved === true ? listResolvedOrbats(documentRepository) : listOrbats(documentRepository)),
});

/** orbat.get { orbatId } → ok(Orbat). */
export const getOrbatMessage = defineMessage({
  kind: 'query', type: 'orbat.get', v: 1, required: ['orbatId'],
  async handle({ payload: { orbatId }, ports: { documentRepository } }) {
    const problems = checkId('orbatId', orbatId);
    if (problems.length) return validationFailed('Invalid orbat.get payload', problems);
    return load(documentRepository, orbatId);
  },
});

/**
 * orbat.strength { coaId } → ok({ coaId, units: [{ symbolId, label, own, total, includes, orbat, state, amplifier, detached, attached }], accounting }) (D55, D60):
 * each unit on the COA with its own equipment and its total with the units under it (in its order
 * of battle, by higherFormation) that are not on the COA themselves.
 */
export const orbatStrengthMessage = defineMessage({
  kind: 'query', type: 'orbat.strength', v: 1, required: ['coaId'],
  async handle({ payload: { coaId }, ports: { documentRepository, coaStore } }) {
    const problems = checkId('coaId', coaId);
    if (problems.length) return validationFailed('Invalid orbat.strength payload', problems);
    const coa = await coaStore.get(coaId);
    if (!coa.ok) return coa;
    const orbats = await listResolvedOrbats(documentRepository);
    if (!orbats.ok) return orbats;
    const strength = coaStrength(coa.value, orbats.value);
    const org = taskOrganisation(coa.value.symbols, orbats.value); // D60
    const none = { state: 'whole', amplifier: '', detached: [], attached: [], parent: null };
    return ok({
      coaId,
      units: coa.value.symbols.map((s) => { const t = org.units.get(s.id) ?? none; return { symbolId: s.id, label: s.label, ...strength.get(s.id), state: t.state, amplifier: t.amplifier, detached: t.detached, attached: t.attached }; }),
      accounting: org.accounting,
    });
  },
});

export const ORBAT_MESSAGES = Object.freeze([createOrbatMessage, updateOrbatMessage, deleteOrbatMessage, listOrbatsMessage, getOrbatMessage, orbatStrengthMessage]);
