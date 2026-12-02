// The process and its gaps (D75): gaps.get / gaps.set (the rows, as one revision; one document per
// project, in its "gaps" collection) and process.get (the IPOE steps, read from the project's data).
import { defineMessage, checkRevision, validationFailed } from '../message-definition.js';
import { GAPS_ID, emptyGaps, readGaps, setGapRows, gapCounts } from '../../domain/gaps.js';
import { readEventMatrix } from '../../domain/event-matrix.js';
import { ipoeProcess } from '../../domain/process.js';
import { ok, err } from '../../shared/result.js';
import { ErrorCode } from '../../shared/errors.js';

export const GAPS = 'gaps';

export async function loadGaps(documents) {
  const got = await documents.get(GAPS, GAPS_ID);
  if (!got.ok) return got.error.code === ErrorCode.NOT_FOUND ? ok(emptyGaps()) : got;
  return ok(readGaps(got.value) ?? emptyGaps());
}

/** gaps.get {} → ok({ revision, rows, counts: { total, open } }) */
export const getGaps = defineMessage({
  kind: 'query', type: 'gaps.get', v: 1,
  async handle({ ports: { documentRepository } }) {
    const loaded = await loadGaps(documentRepository);
    if (!loaded.ok) return loaded;
    return ok({ revision: loaded.value.revision, rows: loaded.value.rows, counts: gapCounts(loaded.value.rows) });
  },
});

/** gaps.set { expectedRevision, rows } → ok({ revision, rows }); a row without an id is new. Emits gaps.updated. */
export const setGaps = defineMessage({
  kind: 'command', type: 'gaps.set', v: 1, required: ['expectedRevision', 'rows'],
  async handle({ payload: { expectedRevision, rows }, ctx, ports: { documentRepository, ids } }) {
    const problems = Number.isInteger(expectedRevision) && expectedRevision >= 0 ? [] : checkRevision('expectedRevision', expectedRevision);
    if (problems.length) return validationFailed('Invalid gaps.set payload', problems);
    const loaded = await loadGaps(documentRepository);
    if (!loaded.ok) return loaded;
    if (loaded.value.revision !== expectedRevision) return err(ErrorCode.CONFLICT, 'The gaps were changed elsewhere; reload and try again', { expectedRevision, actualRevision: loaded.value.revision });
    const updated = setGapRows(loaded.value, rows, { newId: (p) => ids.next(p) });
    if (!updated.ok) return updated;
    const { gaps, events } = updated.value;
    if (!events.length) return ok({ revision: gaps.revision, rows: gaps.rows });
    const saved = await documentRepository.save(GAPS, gaps, { expectedRevision });
    if (!saved.ok) return saved;
    events.forEach((e) => ctx.emit(e));
    return ok({ revision: gaps.revision, rows: gaps.rows });
  },
});

/** process.get {} → ok({ steps: [{ n, title, items: [{ key, text, done, detail, section }] }], done, total, next }) */
export const getProcess = defineMessage({
  kind: 'query', type: 'process.get', v: 1,
  async handle({ ports: { documentRepository, settingsStore } }) {
    const settings = await settingsStore.get();
    if (!settings.ok) return settings;
    const lists = await Promise.all(['coas', 'systems', 'threat-models', 'weather-forecasts', 'orbats', 'event-matrix'].map((c) => documentRepository.list(c)));
    const failed = lists.find((r) => !r.ok);
    if (failed) return failed;
    const [coas, systems, threatModels, weatherForecasts, orbats, eventDocs] = lists.map((r) => r.value);
    const gaps = await loadGaps(documentRepository);
    if (!gaps.ok) return gaps;
    return ok(ipoeProcess({ settings: settings.value ?? {}, coas, systems, threatModels, weatherForecasts, orbats, eventMatrix: eventDocs.map(readEventMatrix).filter(Boolean)[0]?.rows ?? [], gaps: gaps.value.rows }));
  },
});

export const PROCESS_MESSAGES = Object.freeze([getGaps, setGaps, getProcess]);
