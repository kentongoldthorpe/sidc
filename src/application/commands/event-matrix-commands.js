// The event matrix (D69): event-matrix.get (the rows, with what does not line up with the NAIs and
// decision points drawn and the threat COAs named) and event-matrix.set (the rows, as one revision).
// One document per project, in its "event-matrix" collection.
import { defineMessage, checkRevision, validationFailed } from '../message-definition.js';
import { EVENT_MATRIX_ID, emptyEventMatrix, readEventMatrix, setEventRows, eventChecks } from '../../domain/event-matrix.js';
import { ok, err } from '../../shared/result.js';
import { ErrorCode } from '../../shared/errors.js';

export const EVENT_MATRIX = 'event-matrix';

export async function loadEventMatrix(documents) {
  const got = await documents.get(EVENT_MATRIX, EVENT_MATRIX_ID);
  if (!got.ok) return got.error.code === ErrorCode.NOT_FOUND ? ok(emptyEventMatrix()) : got;
  return ok(readEventMatrix(got.value) ?? emptyEventMatrix());
}

/** What the rows are checked against: the NAIs, TAIs and decision points drawn anywhere, the COAs by name. */
async function projectNames(documents) {
  const [coas, models] = await Promise.all([documents.list('coas'), documents.list('threat-models')]);
  const graphics = (coas.ok ? coas.value : []).flatMap((c) => c.graphics ?? []);
  const label = (g) => g.label ?? '';
  const threatCoas = (models.ok ? models.value : []).flatMap((m) => (m.coas ?? []).map((c) => c.name));
  return {
    nais: graphics.filter((g) => (g.kind === 'nai' || g.kind === 'tai') && label(g)).map(label),
    dps: graphics.filter((g) => g.kind === 'decisionPoint' && label(g)).map(label),
    threatCoas,
    names: [...threatCoas, ...(models.ok ? models.value : []).map((m) => m.name), ...(coas.ok ? coas.value : []).filter((c) => !c.layer).map((c) => c.name)],
  };
}

/**
 * event-matrix.get {} → ok({ revision, rows, checks }): the rows as typed and, against the project,
 * checks { unknownNais, emptyNais, unknownDps, unknownCoas, backwards (row ids), sameForAll, silentCoas }.
 */
export const getEventMatrix = defineMessage({
  kind: 'query', type: 'event-matrix.get', v: 1,
  async handle({ ports: { documentRepository } }) {
    const loaded = await loadEventMatrix(documentRepository);
    if (!loaded.ok) return loaded;
    const names = await projectNames(documentRepository);
    const { rows, revision } = loaded.value;
    const known = eventChecks(rows, { nais: names.nais, dps: names.dps, coas: names.names });
    const threat = eventChecks(rows, { nais: names.nais, dps: names.dps, coas: names.threatCoas });
    return ok({ revision, rows, checks: { ...known, silentCoas: threat.silentCoas, backwards: known.backwards.map((r) => r.id) } });
  },
});

/** event-matrix.set { expectedRevision, rows } → ok({ revision, rows }); a row without an id is new. Emits event-matrix.updated. */
export const setEventMatrix = defineMessage({
  kind: 'command', type: 'event-matrix.set', v: 1, required: ['expectedRevision', 'rows'],
  async handle({ payload: { expectedRevision, rows }, ctx, ports: { documentRepository, ids } }) {
    const problems = Number.isInteger(expectedRevision) && expectedRevision >= 0 ? [] : checkRevision('expectedRevision', expectedRevision);
    if (problems.length) return validationFailed('Invalid event-matrix.set payload', problems);
    const loaded = await loadEventMatrix(documentRepository);
    if (!loaded.ok) return loaded;
    if (loaded.value.revision !== expectedRevision) return err(ErrorCode.CONFLICT, 'The event matrix was changed elsewhere; reload and try again', { expectedRevision, actualRevision: loaded.value.revision });
    const updated = setEventRows(loaded.value, rows, { newId: (p) => ids.next(p) });
    if (!updated.ok) return updated;
    const { matrix, events } = updated.value;
    if (!events.length) return ok({ revision: matrix.revision, rows: matrix.rows });
    const saved = await documentRepository.save(EVENT_MATRIX, matrix, { expectedRevision });
    if (!saved.ok) return saved;
    events.forEach((e) => ctx.emit(e));
    return ok({ revision: matrix.revision, rows: matrix.rows });
  },
});

export const EVENT_MATRIX_MESSAGES = Object.freeze([getEventMatrix, setEventMatrix]);
