// Opening and saving a workbook through the app's messages (D51; docs/WORKBOOK.md). No DOM: the
// browser and the CLI both use it.
//
//   readWorkbookFile(bytes, { fileName, newId })   → { plan } | { problems }   (planWorkbook, below)
//   previewPlan(plan)                              → what the edited tabs change, item by item, to show
//   applyPlan(client, plan, { fileName })          → applies it: each COA as one revision with a record
//                                                    of the edit (coa.restore), each forecast replaced
//   workbookBytes(client, { savedAt })             → the open project as a workbook (.xlsx bytes)
import { readXlsx, writeXlsx, XlsxError } from './xlsx.js';
import { planWorkbook, workbookSheets } from './workbook.js';
import { changesSince } from '../../domain/coa-tree.js';
import { mgrsOf } from '../../domain/mgrs.js';
import { shapeOf, graphicText } from '../../domain/graphic.js';

const SHAPE_WORDS = Object.freeze({ line: 'Line', area: 'Area', point: 'Point', circle: 'Ring', sector: 'Sector' });

/** @returns {Promise<{ plan: object } | { problems: object[] }>} */
export async function readWorkbookFile(bytes, { fileName = 'workbook.xlsx', newId }) {
  let sheets;
  try { ({ sheets } = await readXlsx(bytes)); } catch (e) {
    if (e instanceof XlsxError) return { problems: [{ tab: '', row: 0, column: '', reason: `${fileName} is ${e.message.replace(/^not /, 'not ')}` }] };
    throw e;
  }
  const plan = planWorkbook(sheets, { newId, fileName });
  return plan.problems.length ? { problems: plan.problems, plan } : { plan };
}

const nameOf = (x) => x?.label || x?.name || '';
const FIELD_WORDS = Object.freeze({ position: 'grid', sidc: 'symbol', label: 'name', modifiers: 'text', points: 'points', center: 'centre', name: 'name', description: 'description' });

/**
 * What the plan changes, to show before applying.
 * @returns {{ coas: { name: string, isNew: boolean, changes: { action: 'add'|'change'|'remove', kind: string, name: string, detail: string }[] }[],
 *             forecasts: { name: string, isNew: boolean, periods: number|null, light: number|null }[], edited: string[], notes: string[] }}
 */
export function previewPlan(plan) {
  return {
    edited: plan.edited,
    notes: plan.notes,
    coas: plan.coas.map((c) => {
      const d = changesSince(c.before, c.after);
      const before = (kind, id) => (c.before?.[kind === 'unit' ? 'symbols' : 'graphics'] ?? []).find((x) => x.id === id);
      const l = c.layer ?? { before: null, after: null };
      const layerNote = c.before && JSON.stringify(l.before) !== JSON.stringify(l.after)
        ? [{ action: 'change', kind: 'coa', name: c.name, detail: !l.after ? 'now a COA (was a layer)' : !l.before ? 'now a layer' : l.after.slides === false ? 'kept off slides' : 'put on slides' }] : [];
      return {
        name: c.name, isNew: !c.before, isLayer: Boolean(l.after),
        changes: [
          ...layerNote,
          ...(c.before && d.meta ? [{ action: 'change', kind: 'coa', name: c.name, detail: Object.keys(d.meta.theirs).filter((k) => JSON.stringify(d.meta.theirs[k]) !== JSON.stringify(d.meta.base?.[k])).map((k) => FIELD_WORDS[k] ?? k).join(', ') }] : []),
          ...d.changes.map((x) => {
            const was = before(x.kind, x.id);
            const g = x.kind === 'line' ? (x.theirs ?? (was && x.fields ? { ...was, ...Object.fromEntries(Object.entries(x.fields).map(([k, v]) => [k, v.theirs])) } : was)) : null;
            const what = g ? SHAPE_WORDS[shapeOf(g.kind)] ?? 'Line' : 'Unit';
            const label = g ? graphicText(g) : null;
            if (x.theirs) return { action: 'add', kind: x.kind, what, name: label ?? nameOf(x.theirs), detail: x.kind === 'unit' ? `at ${mgrsOf(x.theirs.position)}` : g.points?.length === 1 ? `at ${mgrsOf(g.points[0])}` : 'new' };
            if (!x.fields) return { action: 'remove', kind: x.kind, what, name: label ?? nameOf(was), detail: 'row deleted' };
            return { action: 'change', kind: x.kind, what, name: label ?? x.fields.label?.theirs ?? nameOf(was), detail: Object.keys(x.fields).map((f) => (f === 'position' ? `grid ${mgrsOf(x.fields.position.base)} → ${mgrsOf(x.fields.position.theirs)}` : f === 'label' ? `renamed from ${x.fields.label.base ?? '(none)'}` : FIELD_WORDS[f] ?? f)).join('; ') };
          }),
        ],
      };
    }),
    orbats: (plan.orbats ?? []).map((o) => {
      const was = new Map((o.before?.units ?? []).map((u) => [u.id, u]));
      const now = new Set(o.after.units.filter((u) => u.id).map((u) => u.id));
      return { name: o.name, isNew: !o.before,
        added: o.after.units.filter((u) => !u.id || !was.has(u.id)).map((u) => u.label),
        changed: o.after.units.filter((u) => u.id && was.has(u.id) && JSON.stringify(u) !== JSON.stringify(was.get(u.id))).map((u) => u.label),
        removed: [...was.values()].filter((u) => !now.has(u.id)).map((u) => u.label) };
    }),
    config: plan.config ? [{ action: 'change', name: 'Classification marking', detail: `${plan.config.before.text} → ${plan.config.marking.text}${plan.config.before.color !== plan.config.marking.color ? `, colour ${plan.config.marking.color}` : ''}` }] : [],
    systems: plan.systems ? [...plan.systems.added.map((s) => ({ action: 'add', name: s.name, detail: 'new system' })),
      ...plan.systems.changed.map((s) => ({ action: 'change', name: s.name, detail: 'name, role or ranges' })),
      ...plan.systems.removed.map((s) => ({ action: 'remove', name: s.name, detail: 'row deleted: units that name it lose its range rings' }))] : [],
    criteria: plan.criteria ? [...plan.criteria.added.map((c) => ({ action: 'add', name: c.name, detail: `new set, ${c.fields.rules.length} rule${c.fields.rules.length === 1 ? '' : 's'}` })),
      ...plan.criteria.changed.map((c) => ({ action: 'change', name: c.name, detail: `group or rules (${c.fields.rules.length} rule${c.fields.rules.length === 1 ? '' : 's'})` })),
      ...plan.criteria.removed.map((c) => ({ action: 'remove', name: c.name, detail: 'no rows left: the weather is no longer rated against it' }))] : [],
    types: plan.types ? [...plan.types.added.map((t) => ({ action: 'add', name: t.name, detail: 'new type' })),
      ...plan.types.changed.map((t) => ({ action: 'change', name: t.name, detail: Object.keys(t.fields).map((k) => (k === 'details' ? 'equipment' : FIELD_WORDS[k] ?? k)).join(', ') })),
      ...plan.types.removed.map((t) => ({ action: 'remove', name: t.name, detail: 'row deleted: its units keep the name, with no equipment from it' }))] : [],
    threatModels: (plan.threatModels ?? []).map((m) => {
      const was = new Map((m.before?.formation.units ?? []).map((u) => [u.id, u]));
      const now = m.template?.units ?? [...was.values()];
      const ids = new Set(now.map((u) => u.id));
      const moved = (u) => { const w = was.get(u.id); return w && JSON.stringify(u.cell ?? [u.x, u.y]) !== JSON.stringify(w.cell ?? [w.x, w.y]); };
      const zones = m.template && JSON.stringify(m.template.grid ?? null) !== JSON.stringify(m.before?.formation.grid ?? null);
      return { name: m.name, isNew: !m.before, renamed: Boolean(m.before && m.metaChanged), zones: Boolean(zones),
        added: now.filter((u) => !was.has(u.id)).map((u) => u.label), moved: now.filter(moved).map((u) => u.label),
        changed: now.filter((u) => was.has(u.id) && !moved(u) && JSON.stringify(u) !== JSON.stringify(was.get(u.id))).map((u) => u.label),
        removed: [...was.values()].filter((u) => !ids.has(u.id)).map((u) => u.label) };
    }),
    threatCoas: [
      ...(plan.threatCoas?.added ?? []).map((x) => ({ action: 'add', name: `${x.model}: ${x.name}`, detail: 'new threat COA' })),
      ...(plan.threatCoas?.changed ?? []).map((x) => ({ action: 'change', name: x.name, detail: Object.keys(x.fields).flatMap((k) => (k === 'statement' ? Object.keys(x.fields.statement) : [k === 'endState' ? 'end state' : k])).join(', ') })),
      ...(plan.phases ?? []).map((x) => ({ action: 'change', name: `${x.model}: ${x.coa}`, detail: x.phases.length ? `by phase: ${x.phases.map((ph) => `${ph.name}${ph.time ? ` (${ph.time})` : ''}, ${ph.rows.length} change${ph.rows.length === 1 ? '' : 's'}`).join('; ')}` : 'no longer by phase' })),
    ],
    // Situation templates (D68): placed new, moved or turned whole, or following their threat model's change.
    sittemps: [
      ...(plan.placements ?? []).map((x) => ({ action: 'add', name: x.name, detail: `${x.model}${x.play === 'formation' ? '' : `, ${x.play}`} at ${mgrsOf(x.anchor)}, facing ${x.bearing}°` })),
      ...(plan.replaces ?? []).map((x) => ({ action: 'change', name: x.name, detail: [x.georef.phaseName ? `phase: ${x.georef.phaseName}` : '', x.georef.anchor ? `moved to ${mgrsOf(x.georef.anchor)}` : '', x.georef.bearing !== undefined ? `turned to ${x.georef.bearing}°` : '', x.georef.positions ? `positions: ${x.georef.positions}` : ''].filter(Boolean).join(', ') })),
      ...followers(plan).map((c) => ({ action: 'change', name: c.name, detail: 'follows its threat model (units given a grid of their own stay)' })),
    ],
    events: plan.events ? (() => {
      const was = new Map(plan.events.before.map((r) => [r.id, r]));
      const now = new Set(plan.events.rows.map((r) => r.id));
      return { added: plan.events.rows.filter((r) => !was.has(r.id)).length, changed: plan.events.rows.filter((r) => was.has(r.id) && JSON.stringify(r) !== JSON.stringify(was.get(r.id))).length, removed: [...was.keys()].filter((id) => !now.has(id)).length, rows: plan.events.rows.length };
    })() : null,
    gaps: plan.gaps ? (() => {
      const was = new Map(plan.gaps.before.map((r) => [r.id, r]));
      const now = new Set(plan.gaps.rows.map((r) => r.id));
      return { added: plan.gaps.rows.filter((r) => !was.has(r.id)).length, changed: plan.gaps.rows.filter((r) => was.has(r.id) && JSON.stringify(r) !== JSON.stringify(was.get(r.id))).length, removed: [...was.keys()].filter((id) => !now.has(id)).length, rows: plan.gaps.rows.length };
    })() : null,
    forecasts: plan.forecasts.map((f) => ({ name: f.name, isNew: !f.id, periods: f.periods?.length ?? null, light: f.light?.length ?? null })),
    ao: plan.ao ? { action: !plan.ao.value ? 'clear' : plan.project.settings?.ao ? 'change' : 'set', name: plan.ao.value?.name ?? '', corners: plan.ao.value?.points.length ?? 0, first: plan.ao.value ? mgrsOf(plan.ao.value.points[0]) : null } : null,
  };
}

/** The situation templates of the threat models whose formation the plan changes (not those it moves anyway). */
function followers(plan) {
  const models = plan.project?.threatModels ?? [];
  const changed = new Set((plan.threatModels ?? []).filter((m) => m.id && m.template).map((m) => m.id));
  // A COA by phase is laid from the formation too, so it follows it; and its own phases changed (D70).
  const phased = new Set((plan.phases ?? []).map((x) => { const m = models.find((k) => k.name.toLowerCase() === x.model.toLowerCase()); return `${m?.id}|${m?.coas.find((c) => c.name.toLowerCase() === x.coa.toLowerCase())?.id}`; }));
  const byPhase = (src) => src.play !== 'formation' && (phased.has(`${src.threatModelId}|${src.play}`) || (changed.has(src.threatModelId) && Boolean(models.find((m) => m.id === src.threatModelId)?.coas.find((c) => c.id === src.play)?.phases?.length)));
  const moved = new Set((plan.replaces ?? []).map((x) => x.id));
  return (plan.project?.coas ?? []).filter((c) => c.source && !moved.has(c.id) && ((c.source.play === 'formation' && changed.has(c.source.threatModelId)) || byPhase(c.source)));
}

/**
 * Apply the plan's edits (the project from _data must already be open in `client`).
 * @returns {Promise<{ ok: boolean, applied: string[], problems: { tab: string, row: number, column: string, reason: string }[] }>}
 */
export async function applyPlan(client, plan, { fileName = 'workbook.xlsx' } = {}) {
  const applied = [];
  const problems = [];
  const transfer = { file: fileName.slice(0, 120) };
  for (const c of plan.coas) {
    const got = c.before ? await client.ask('coa.get', { coaId: c.id }) : null;
    if (got && !got.ok) { problems.push({ tab: 'COAs', row: 0, column: '', reason: `${c.name}: ${got.error.message}` }); continue; }
    let revision = got ? got.value.revision : 0;
    if (c.contentChanged !== false || !c.before) {
      const r = await client.send('coa.restore', { coaId: c.id, expectedRevision: revision, content: c.after, transfer });
      if (!r.ok) { problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((p) => ({ tab: 'COAs', row: 0, column: '', reason: `${c.name}: ${p.field.replace(/^content\./, '')} ${p.reason}`.trim() }))); continue; }
      revision = r.value.revision;
    }
    const layer = c.layer ?? { before: null, after: null };
    if (JSON.stringify(layer.before) !== JSON.stringify(layer.after)) { // a layer, or no longer one (Epic 8)
      const r = await client.send('coa.update', { coaId: c.id, expectedRevision: revision, layer: layer.after });
      if (!r.ok) { problems.push({ tab: 'COAs', row: 0, column: 'type', reason: `${c.name}: ${r.error.message}` }); continue; }
    }
    applied.push(c.name);
  }
  if (plan.config) { // the classification marking, from the Config sheet (D121)
    const now = await client.ask('settings.get');
    const r = now.ok ? await client.send('settings.update', { expectedRevision: now.value.revision, marking: plan.config.marking }) : now;
    if (r.ok) applied.push('classification marking'); else problems.push({ tab: 'Config', row: 0, column: 'value', reason: r.error.message });
  }
  if (plan.systems) { // the equipment catalogue (D120)
    const listed = await client.ask('system.list');
    const now = new Map((listed.ok ? listed.value : []).map((s) => [s.id, s]));
    const fail = (s, r) => problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((q) => ({ tab: 'Systems', row: s.line ?? 0, column: q.field, reason: `${s.name}: ${q.reason}` })));
    const gone = { ok: false, error: { message: 'is no longer in the project' } };
    for (const s of plan.systems.added) { const r = await client.send('system.create', s.fields); if (r.ok) applied.push(`system ${s.name}`); else fail(s, r); }
    for (const s of plan.systems.changed) {
      const r = now.has(s.id) ? await client.send('system.update', { systemId: s.id, expectedRevision: now.get(s.id).revision, ...s.fields }) : gone;
      if (r.ok) applied.push(`system ${s.name}`); else fail(s, r);
    }
    for (const s of plan.systems.removed) {
      if (!now.has(s.id)) continue;
      const r = await client.send('system.delete', { systemId: s.id, expectedRevision: now.get(s.id).revision });
      if (r.ok) applied.push(`system ${s.name} (removed)`); else fail(s, r);
    }
  }
  if (plan.criteria) { // critical values (D139)
    const listed = await client.ask('weather-criterion.list');
    const now = new Map((listed.ok ? listed.value : []).map((c) => [c.id, c]));
    const fail = (c, r) => problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((q) => ({ tab: 'Critical values', row: c.line ?? 0, column: q.field, reason: `${c.name}: ${q.reason}` })));
    const gone = { ok: false, error: { message: 'is no longer in the project' } };
    for (const c of plan.criteria.added) { const r = await client.send('weather-criterion.create', c.fields); if (r.ok) applied.push(`critical values ${c.name}`); else fail(c, r); }
    for (const c of plan.criteria.changed) {
      const r = now.has(c.id) ? await client.send('weather-criterion.update', { criterionId: c.id, expectedRevision: now.get(c.id).revision, ...c.fields }) : gone;
      if (r.ok) applied.push(`critical values ${c.name}`); else fail(c, r);
    }
    for (const c of plan.criteria.removed) {
      if (!now.has(c.id)) continue;
      const r = await client.send('weather-criterion.delete', { criterionId: c.id, expectedRevision: now.get(c.id).revision });
      if (r.ok) applied.push(`critical values ${c.name} (removed)`); else fail(c, r);
    }
  }
  if (plan.types) { // unit types (D66), before the orders of battle that name them
    const listed = await client.ask('unit-template.list');
    const now = new Map((listed.ok ? listed.value : []).map((t) => [t.id, t]));
    const fail = (t, r) => problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((q) => ({ tab: 'Types', row: t.line ?? 0, column: q.field.startsWith('details') ? 'equipment' : q.field, reason: `${t.name}: ${q.reason}` })));
    for (const t of plan.types.added) { const r = await client.send('unit-template.create', t.fields); if (r.ok) applied.push(`type ${t.name}`); else fail(t, r); }
    for (const t of plan.types.changed) {
      const r = now.has(t.id) ? await client.send('unit-template.update', { templateId: t.id, expectedRevision: now.get(t.id).revision, ...t.fields }) : { ok: false, error: { message: 'is no longer in the project' } };
      if (r.ok) applied.push(`type ${t.name}`); else fail(t, r);
    }
    for (const t of plan.types.removed) {
      if (!now.has(t.id)) continue;
      const r = await client.send('unit-template.delete', { templateId: t.id, expectedRevision: now.get(t.id).revision });
      if (r.ok) applied.push(`type ${t.name} (removed)`); else fail(t, r);
    }
  }
  for (const o of plan.orbats ?? []) { // orders of battle (Epic 8)
    const units = o.after.units;
    let r;
    if (o.id) {
      const got = await client.ask('orbat.get', { orbatId: o.id });
      r = got.ok ? await client.send('orbat.update', { orbatId: o.id, expectedRevision: got.value.revision, units }) : got;
    } else r = await client.send('orbat.create', { name: o.name, units });
    if (r.ok) applied.push(o.name);
    else problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((p) => ({ tab: `ORBAT ${o.name}`, row: (Number(/^units\[(\d+)\]/.exec(p.field)?.[1] ?? -1) + 2) || 0, column: p.field.replace(/^units\[\d+\]\.?/, ''), reason: p.reason })));
  }
  for (const m of plan.threatModels ?? []) { // threat models (D67): the formation, from its zones and units sheets
    const fail = (r) => problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((q) => ({ tab: `Threat model ${m.name}`, row: 0, column: q.field ?? '', reason: q.reason })));
    let model;
    if (m.id) {
      const got = await client.ask('threat-model.get', { modelId: m.id });
      if (!got.ok) { fail(got); continue; }
      model = got.value;
      if (m.metaChanged) { const r = await client.send('threat-model.update', { modelId: m.id, expectedRevision: model.revision, name: m.name, description: m.description }); if (!r.ok) { fail(r); continue; } model = r.value; }
    } else {
      const r = await client.send('threat-model.create', { name: m.name, ...(m.description ? { description: m.description } : {}) });
      if (!r.ok) { fail(r); continue; }
      model = r.value;
    }
    if (m.template) { const r = await client.send('threat-model.set-template', { modelId: model.id, expectedRevision: model.revision, target: 'formation', template: m.template }); if (!r.ok) { fail(r); continue; } }
    applied.push(`threat model ${m.name}`);
  }
  // Threat COAs (D70): the statement, then the phases (their units, zones and lanes by name, as the formation now is).
  if (plan.threatCoas || plan.phases) {
    const fail = (tab, row, column, reason) => problems.push({ tab, row, column, reason });
    const failed = (tab, row, name, r) => problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((q) => ({ tab, row, column: q.field ?? '', reason: `${name}: ${q.reason}` })));
    const modelNamed = async (name) => {
      const listed = await client.ask('threat-model.list');
      const hit = (listed.ok ? listed.value : []).find((m) => m.name.toLowerCase() === name.toLowerCase());
      return hit ? client.ask('threat-model.get', { modelId: hit.id }) : { ok: false, error: { message: `"${name}" is not a threat model in this workbook (see the Threats sheet)` } };
    };
    for (const x of plan.threatCoas?.changed ?? []) {
      const got = await client.ask('threat-model.get', { modelId: x.modelId });
      const r = got.ok ? await client.send('threat-coa.update', { modelId: x.modelId, expectedRevision: got.value.revision, coaId: x.coaId, ...x.fields }) : got;
      if (r.ok) applied.push(`threat COA ${x.name}`); else failed('Threat COAs', x.line, x.name, r);
    }
    for (const x of plan.threatCoas?.added ?? []) {
      const got = await modelNamed(x.model);
      if (!got.ok) { fail('Threat COAs', x.line, 'model', got.error.message); continue; }
      const { rank, name: _n, ...rest } = x.fields;
      let r = await client.send('threat-coa.add', { modelId: got.value.id, expectedRevision: got.value.revision, name: x.name, ...(rank ? { rank } : {}) });
      if (r.ok && Object.keys(rest).length) r = await client.send('threat-coa.update', { modelId: r.value.id, expectedRevision: r.value.revision, coaId: r.value.coas.at(-1).id, ...rest });
      if (r.ok) applied.push(`threat COA ${x.name}`); else failed('Threat COAs', x.line, x.name, r);
    }
    for (const x of plan.phases ?? []) {
      const row = x.phases[0]?.rows[0]?.line ?? 0;
      const got = await modelNamed(x.model);
      if (!got.ok) { fail('Phases', row, 'model', got.error.message); continue; }
      const model = got.value;
      const coa = model.coas.find((c) => c.name.toLowerCase() === x.coa.toLowerCase());
      if (!coa) { fail('Phases', row, 'coa', `"${x.coa}" is not a threat COA of ${model.name} (see the Threat COAs sheet)`); continue; }
      const grid = model.formation.grid;
      const leafOf = (axis, text) => {
        const list = grid ? grid[axis].flatMap((b) => (b.parts?.length ? b.parts.map((part) => ({ id: part.id, names: [`${b.name} / ${part.name}`, part.name] })) : [{ id: b.id, names: [b.name] }])) : [];
        const hits = list.filter((l) => l.names.some((n) => n.toLowerCase() === text.toLowerCase()));
        return hits.length === 1 ? hits[0].id : null;
      };
      const before = problems.length;
      const phases = x.phases.map((ph) => ({
        ...(coa.phases?.find((k) => k.name.toLowerCase() === ph.name.toLowerCase()) ? { id: coa.phases.find((k) => k.name.toLowerCase() === ph.name.toLowerCase()).id } : {}),
        name: ph.name, ...(ph.time ? { time: ph.time } : {}),
        units: ph.rows.map((e) => {
          const units = model.formation.units.filter((u) => u.label.toLowerCase() === e.unit.toLowerCase());
          if (units.length !== 1) { fail('Phases', e.line, 'unit', units.length ? `"${e.unit}" is the name of ${units.length} units of ${model.name}: names must differ to be told apart here` : `"${e.unit}" is not a unit of ${model.name} (see its units sheet)`); return null; }
          const out = { unit: units[0].id, ...(e.task ? { task: e.task } : {}), ...(e.purpose ? { purpose: e.purpose } : {}), ...(e.out ? { out: true } : {}) };
          if (e.zone || e.lane) {
            const zone = leafOf('zones', e.zone); const lane = leafOf('lanes', e.lane);
            if (!zone || !lane) { fail('Phases', e.line, zone ? 'lane' : 'zone', `"${zone ? e.lane : e.zone}" is not one ${zone ? 'lane' : 'zone'} of ${model.name}`); return null; }
            out.cell = { zone, lane };
          } else if ('x' in e) { out.x = e.x; out.y = e.y; }
          return out;
        }),
      }));
      if (problems.length > before) continue;
      const r = await client.send('threat-coa.set-phases', { modelId: model.id, expectedRevision: model.revision, coaId: coa.id, phases });
      if (r.ok) applied.push(`${x.coa} by phase`);
      else problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((q) => { const m = /^phases\[(\d+)\](?:\.units\[(\d+)\])?\.?(.*)$/.exec(q.field ?? ''); return { tab: 'Phases', row: m ? (x.phases[Number(m[1])]?.rows[Number(m[2] ?? 0)]?.line ?? row) : row, column: m?.[3] ?? '', reason: q.reason }; }));
    }
  }
  // Situation templates (D68), after the threat models they are laid from.
  const sittempFail = (name, r, column = '') => problems.push(...(r.error.details?.problems ?? [{ field: column, reason: r.error.message }]).map((q) => ({ tab: 'COAs', row: 0, column: q.field ?? column, reason: `${name}: ${q.reason}` })));
  for (const c of followers(plan)) {
    const got = await client.ask('coa.get', { coaId: c.id });
    const r = got.ok ? await client.send('coa.update-from-template', { coaId: c.id, expectedRevision: got.value.revision }) : got;
    if (r.ok) applied.push(`${c.name} (from its threat model)`); else sittempFail(c.name, r);
  }
  for (const x of plan.replaces ?? []) {
    const got = await client.ask('coa.get', { coaId: x.id });
    const { phaseName, ...georef } = x.georef;
    if (got.ok && phaseName) { // another phase of its COA (D70), by name
      const model = await client.ask('threat-model.get', { modelId: got.value.source?.threatModelId ?? '' });
      const phase = model.ok ? model.value.coas.find((c) => c.id === got.value.source.play)?.phases?.find((ph) => ph.name.toLowerCase() === phaseName.toLowerCase()) : null;
      if (!phase) { problems.push({ tab: 'COAs', row: 0, column: 'phase', reason: `${x.name}: "${phaseName}" is not a phase of its threat COA (see the Phases sheet)` }); continue; }
      georef.phase = phase.id;
    }
    const r = got.ok ? await client.send('coa.re-place', { coaId: x.id, expectedRevision: got.value.revision, ...georef }) : got;
    if (r.ok) applied.push(`${x.name} (moved)`); else sittempFail(x.name, r);
  }
  if (plan.placements?.length) {
    const listed = await client.ask('threat-model.list');
    for (const x of plan.placements) {
      const where = { tab: 'COAs', row: x.line ?? 0 };
      const summary = (listed.ok ? listed.value : []).find((m) => m.name.toLowerCase() === x.model.toLowerCase());
      if (!summary) { problems.push({ ...where, column: 'threat model', reason: `"${x.model}" is not a threat model in this workbook (see the Threats sheet)` }); continue; }
      let play = 'formation'; let phase;
      if (x.play.toLowerCase() !== 'formation') {
        const model = await client.ask('threat-model.get', { modelId: summary.id });
        const coa = model.ok ? model.value.coas.find((k) => k.name.toLowerCase() === x.play.toLowerCase()) : null;
        if (!coa) { problems.push({ ...where, column: 'play', reason: `"${x.play}" is not a threat COA of ${summary.name} (or leave it empty for the formation)` }); continue; }
        play = coa.id;
        if (x.phaseName) {
          phase = coa.phases?.find((ph) => ph.name.toLowerCase() === x.phaseName.toLowerCase())?.id;
          if (!phase) { problems.push({ ...where, column: 'phase', reason: `"${x.phaseName}" is not a phase of ${coa.name} (see the Phases sheet)` }); continue; }
        }
      }
      const r = await client.send('threat-coa.place', { modelId: summary.id, play, ...(phase ? { phase } : {}), anchor: x.anchor, bearing: x.bearing, positions: x.positions, name: x.name });
      if (r.ok) applied.push(`${x.name} (placed)`); else sittempFail(x.name, r);
    }
  }
  if (plan.gaps) { // the gaps (D75)
    const got = await client.ask('gaps.get');
    const r = got.ok ? await client.send('gaps.set', { expectedRevision: got.value.revision, rows: plan.gaps.rows }) : got;
    if (r.ok) applied.push('the gaps');
    else problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((q) => ({ tab: 'Gaps', row: (Number(/^rows\[(\d+)\]/.exec(q.field)?.[1] ?? -1) + 2) || 0, column: q.field.replace(/^rows\[\d+\]\.?/, ''), reason: q.reason })));
  }
  if (plan.events) { // the event matrix (D69)
    const got = await client.ask('event-matrix.get');
    const r = got.ok ? await client.send('event-matrix.set', { expectedRevision: got.value.revision, rows: plan.events.rows }) : got;
    if (r.ok) applied.push('the event matrix');
    else problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((q) => ({ tab: 'Events', row: (Number(/^rows\[(\d+)\]/.exec(q.field)?.[1] ?? -1) + 2) || 0, column: q.field.replace(/^rows\[\d+\]\.?/, ''), reason: q.reason })));
  }
  for (const f of plan.forecasts) {
    let forecast;
    if (f.id) {
      const got = await client.ask('weather.get', { forecastId: f.id });
      if (!got.ok) { problems.push({ tab: 'Forecast', row: 0, column: '', reason: `${f.name}: ${got.error.message}` }); continue; }
      forecast = got.value;
    } else {
      const made = await client.send('weather.create', { name: f.name });
      if (!made.ok) { problems.push({ tab: 'Forecast', row: f.lines.periods?.[0] ?? f.lines.light?.[0] ?? 0, column: 'forecast', reason: `${f.name}: ${made.error.details?.problems?.[0]?.reason ?? made.error.message}` }); continue; }
      forecast = made.value;
    }
    // Replace both lists: the edited one from the tab, the other as it is.
    const r = await client.send('weather.import', { forecastId: forecast.id, expectedRevision: forecast.revision, mode: 'replace', periods: f.periods ?? forecast.periods, light: f.light ?? forecast.light });
    if (r.ok) { applied.push(f.name); continue; }
    for (const p of r.error.details?.problems ?? [{ field: '', reason: r.error.message }]) {
      const m = /^(periods|light)\[(\d+)\](?:\.(\w+))?/.exec(p.field);
      problems.push({ tab: m?.[1] === 'light' ? 'Light' : 'Forecast', row: m ? f.lines[m[1]]?.[Number(m[2])] ?? 0 : 0, column: m?.[3] ?? '', reason: `${f.name}: ${p.reason}` });
    }
  }
  if (plan.ao) {
    const settings = await client.ask('settings.get');
    const r = settings.ok ? await client.send('settings.update', { expectedRevision: settings.value?.revision ?? 0, ao: plan.ao.value }) : settings;
    if (r.ok) applied.push('the area of operations');
    else problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((p) => ({ tab: 'AO', row: 0, column: '', reason: `${p.field.replace(/^ao\.?/, '')} ${p.reason}`.trim() })));
  }
  return { ok: problems.length === 0, applied, problems };
}

/** The open project as a workbook. */
export async function workbookBytes(client, { savedAt, look = {} }) {
  const project = await client.ask('project.export');
  if (!project.ok) throw new Error(project.error.message);
  return writeXlsx(workbookSheets(project.value, { savedAt, look }));
}
