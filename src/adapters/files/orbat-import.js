// Importing orders of battle into the open project (D56), from a workbook (.xlsx: every ORBAT_<NAME>
// sheet, with the edits made in it; one saved by the app also brings each unit's details from its
// _data) or a CSV file (one order of battle, named after the file, in the ORBAT sheet's columns).
// The rest of the file is ignored: this adds forces, it does not open a project. No DOM: the browser
// and the CLI both use it.
//
//   readOrbatFile(bytes, { fileName, newId })   → { orbats: [{ name, units }], problems, notes }
//   importPlan(orbats, existing)                → what each one does here: add, or replace by name
//   importOrbats(client, plan)                  → applies it (orbat.create / orbat.update)
import { readXlsx, XlsxError } from './xlsx.js';
import { readCsv, undefuse } from './csv.js';
import { planWorkbook } from './workbook.js';

const isOrbatTab = (tab) => /^orbat/i.test(String(tab ?? '')) || tab === '';
const nameOfFile = (fileName) => fileName.replace(/\.[^.]+$/, '').replace(/^orbat[_ ]/i, '').replace(/_/g, ' ').trim() || 'Imported ORBAT';

/** @returns {Promise<{ orbats: { name: string, units: object[] }[], problems: { tab, row, column, reason }[], notes: string[] }>} */
export async function readOrbatFile(bytes, { fileName = 'orbat.xlsx', newId }) {
  const fail = (reason) => ({ orbats: [], problems: [{ tab: '', row: 0, column: '', reason: `${fileName}: ${reason}` }], notes: [] });
  let sheets;
  if (/\.csv$/i.test(fileName)) {
    const read = readCsv(new TextDecoder().decode(bytes));
    if (!read.ok) return fail(`line ${read.line}: ${read.reason}`);
    if (!read.rows.length) return fail('is empty');
    const name = nameOfFile(fileName);
    sheets = [{ name: `ORBAT_${name.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`.slice(0, 31), rows: read.rows.map((r) => r.cells.map(undefuse)) }];
    const plan = planWorkbook(sheets, { newId, fileName });
    const problems = plan.problems.filter((p) => isOrbatTab(p.tab)).map((p) => ({ ...p, tab: fileName }));
    return { orbats: plan.orbats.map((o) => ({ name, units: o.after.units })), types: [], problems, notes: [] };
  }
  try { ({ sheets } = await readXlsx(bytes)); } catch (e) {
    if (e instanceof XlsxError) return fail(`is not a workbook (${e.message})`);
    throw e;
  }
  const plan = planWorkbook(sheets, { newId, fileName });
  const problems = plan.problems.filter((p) => isOrbatTab(p.tab));
  // An app workbook: its orders of battle from _data, with any edits made in their sheets; then new sheets.
  const edits = new Map(plan.orbats.filter((o) => o.id).map((o) => [o.id, o.after]));
  const orbats = [
    ...(plan.project?.orbats ?? []).map((o) => ({ name: o.name, units: edits.get(o.id)?.units ?? o.units })),
    ...plan.orbats.filter((o) => !o.id).map((o) => ({ name: o.after.name, units: o.after.units })),
  ];
  const notes = orbats.length ? [] : [`${fileName} has no order of battle: a sheet named ORBAT_<NAME> (or a CSV file in its columns).`];
  return { orbats, types: typesNamed(orbats, plan.typesAfter ?? []), problems, notes };
}

/** The unit types the orders of battle name, of those a file has (D66): what must come with them. */
export function typesNamed(orbats, types = []) {
  const named = new Set(orbats.flatMap((o) => o.units.map((u) => (u.template ?? '').trim().toLowerCase())).filter(Boolean));
  return types.filter((t) => named.has(t.name.trim().toLowerCase()));
}

/**
 * Bring unit types in by name: a new name is added, a known one is made the same (so every unit of it
 * here follows). @returns {Promise<{ added: string[], updated: string[], problems: object[] }>}
 */
export async function importTypes(client, types = []) {
  const out = { added: [], updated: [], problems: [] };
  if (!types.length) return out;
  const listed = await client.ask('unit-template.list');
  const here = new Map((listed.ok ? listed.value : []).map((t) => [t.name.trim().toLowerCase(), t]));
  for (const { id: _id, revision: _r, ...t } of types) {
    const known = here.get(t.name.trim().toLowerCase());
    const same = known && ['sidc', 'hvt', 'details', 'weapons'].every((k) => JSON.stringify(known[k] ?? null) === JSON.stringify(t[k] ?? null));
    if (same) continue;
    const r = known
      ? await client.send('unit-template.update', { templateId: known.id, expectedRevision: known.revision, sidc: t.sidc, details: t.details ?? {}, weapons: t.weapons ?? [], hvt: t.hvt === true })
      : await client.send('unit-template.create', t);
    if (r.ok) (known ? out.updated : out.added).push(t.name);
    else out.problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((p) => ({ tab: 'Types', row: 0, column: p.field, reason: `${t.name}: ${p.reason}` })));
  }
  return out;
}

/** What importing does here: each one added, or replacing the order of battle of the same name. */
export function importPlan(orbats, existing = []) {
  return orbats.map((o) => {
    const same = existing.find((x) => x.name.trim().toLowerCase() === o.name.trim().toLowerCase());
    return { ...o, replaces: same ? { id: same.id, units: same.units.length } : null };
  });
}

/** Apply an import plan. @returns {Promise<{ ok: boolean, imported: string[], problems: { tab, row, column, reason }[] }>} */
export async function importOrbats(client, plan) {
  const imported = [];
  const problems = [];
  // Units go in as new ones (their ids are another project's); names stay, so placed units still match.
  const fresh = (units) => units.map(({ id: _id, ...u }) => u);
  for (const o of plan) {
    let r;
    if (o.replaces) {
      const got = await client.ask('orbat.get', { orbatId: o.replaces.id });
      r = got.ok ? await client.send('orbat.update', { orbatId: o.replaces.id, expectedRevision: got.value.revision, units: fresh(o.units) }) : got;
    } else r = await client.send('orbat.create', { name: o.name, units: fresh(o.units) });
    if (r.ok) { imported.push(o.name); continue; }
    problems.push(...(r.error.details?.problems ?? [{ field: '', reason: r.error.message }]).map((p) => ({
      tab: o.name, row: (Number(/^units\[(\d+)\]/.exec(p.field)?.[1] ?? -1) + 2) || 0, column: p.field.replace(/^units\[\d+\]\.?/, ''), reason: p.reason,
    })));
  }
  return { ok: problems.length === 0, imported, problems };
}
