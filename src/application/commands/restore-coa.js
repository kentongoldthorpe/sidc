// coa.restore: put back a COA's content (undo / redo), bring back a deleted COA, or (with a transfer)
// apply content edited outside the app, such as a workbook's tabs (D51), with a record of it.
import { defineMessage, checkId, staleRevision, validationFailed } from '../message-definition.js';
import { restoreCoa as restore, parseCoaContent } from '../../domain/coa.js';
import { coaFingerprint, parseTransfer, MAX_TRANSFERS } from '../../domain/coa-changes.js';
import { changesSince } from '../../domain/coa-tree.js';
import { mutateCoa } from './mutate-coa.js';
import { ok } from '../../shared/result.js';
import { deepFreeze } from '../../shared/freeze.js';

const contentOf = ({ name, description, frame, symbols, graphics }) => ({ name, description: description ?? '', ...(frame ? { frame } : {}), symbols, graphics });

/**
 * coa.restore { coaId, expectedRevision, content: { name, description, frame?, symbols, graphics }, transfer? }
 *   expectedRevision 0 brings back a deleted COA under the same id (CONFLICT if it exists).
 *   transfer { file?, enteredBy?, checkedBy? }: record it in coa.transfers (kind "edit": from, to, counts).
 *   → ok(Coa); emits coa.restored { coa } (nothing when the content is already the same).
 */
export const restoreCoa = defineMessage({
  kind: 'command', type: 'coa.restore', v: 1,
  required: ['coaId', 'expectedRevision', 'content'], optional: ['transfer'],
  async handle({ payload: { coaId, expectedRevision, content, transfer }, ctx, ports: { coaStore, clock, symbolRenderer } }) {
    const parsed = parseCoaContent(content);
    const t = parseTransfer(transfer);
    const problems = [
      ...checkId('coaId', coaId),
      ...(Number.isInteger(expectedRevision) && expectedRevision >= 0 ? [] : [{ field: 'expectedRevision', reason: 'must be an integer ≥ 0 (0 brings back a deleted COA)' }]),
      ...parsed.problems,
      ...(parsed.value?.symbols ?? []).flatMap((s, i) => (symbolRenderer.render(s.sidc, {}).valid ? [] : [{ field: `content.symbols[${i}].sidc`, reason: 'is not a recognised symbol' }])),
      ...t.problems,
    ];
    if (problems.length) return validationFailed('Invalid coa.restore payload', problems);
    const now = clock.now();
    /** With a transfer: the record added, and the event carrying it. */
    const recorded = (result, before) => {
      if (!transfer || !result.ok || result.value.coa === before) return result;
      const coa = result.value.coa;
      const d = changesSince(before ? contentOf(before) : null, contentOf(coa)).changes;
      const record = { at: now, kind: 'edit', ...t.value, from: before ? coaFingerprint(before) : null, to: coaFingerprint(coa),
        added: d.filter((c) => c.theirs).length, changed: d.filter((c) => c.fields).length, removed: d.filter((c) => !c.theirs && !c.fields).length };
      const withRecord = deepFreeze({ ...coa, transfers: [...(coa.transfers ?? []), record].slice(-MAX_TRANSFERS) });
      return ok({ coa: withRecord, events: [{ type: 'coa.restored', v: 1, payload: { coa: withRecord } }] });
    };

    if (expectedRevision === 0) {
      const existing = await coaStore.get(coaId);
      if (existing.ok) return staleRevision(coaId, 0, existing.value.revision);
      if (existing.error.code !== 'NOT_FOUND') return existing;
      const restored = recorded(restore(null, { id: coaId, content }, { now }), null);
      const saved = await coaStore.save(restored.value.coa, { expectedRevision: 0 });
      if (!saved.ok) return saved;
      restored.value.events.forEach((e) => ctx.emit(e));
      return ok(restored.value.coa);
    }
    const result = await mutateCoa({
      coaStore, ctx, coaId, expectedRevision,
      change: (coa) => recorded(restore(coa, { id: coaId, content }, { now }), coa),
    });
    return result.ok ? ok(result.value.coa) : result;
  },
});
