// Syncing the selected COA with other copies (Epic 7 S-4, D49; docs/SYNC.md).
// Make sync package: what changed since the version the others last had, as a compact file, text to
// paste, or JSON. Apply sync package… (a file or pasted text): a preview of the three-way merge, item
// by item, with a choice for each conflict (keep mine or take theirs), applied as one revision that
// undo puts back.
import { el, describeError } from './dom.js';
import { readSyncFile, writeSyncFile, SYNC_FORMS } from '../../files/sync-file.js';
import { formatDtg, slideFileName } from '../../export/slide-layout.js';
import { mgrsOf } from '../../../domain/mgrs.js';

const KIND = Object.freeze({ unit: 'Unit', line: 'Line', coa: 'COA' });
const ORIGIN = Object.freeze({ shared: 'shared in a project file', sent: 'sent in a package', received: 'received in a package', merged: 'merged here' });
const FIELD_NAMES = Object.freeze({ position: 'grid', sidc: 'symbol', label: 'name', modifiers: 'text', facing: 'facing', hvt: 'HVT', weapons: 'weapons', details: 'details', points: 'points', center: 'centre', radius: 'radius', annotation: 'text above', side: 'side', kind: 'kind', color: 'colour', bearing: 'bearing', arc: 'arc', minRadius: 'minimum range', link: 'link', name: 'name', description: 'description', frame: 'slide frame' });
/** A tree root shown short, like a fingerprint: "3f9a-c210". */
export const shortRoot = (root) => (root ? `${root.slice(0, 4)}-${root.slice(4, 8)}` : '—');

/** A value in a conflict, in words. */
export function describeValue(field, v) {
  if (v === null || v === undefined) return field === null ? 'removed' : '(none)';
  if (field === null) return v.label || v.name ? `kept (${v.label || v.name})` : 'kept';
  if (field === 'position' && Number.isFinite(v.lat)) return mgrsOf(v);
  if (typeof v === 'string') return v || '(blank)';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const text = JSON.stringify(v);
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

/**
 * @param {{ client: object, root: HTMLElement, activeCoa: object, saveFile: Function, now?: () => string }} options
 */
export function mountCoaSyncView({ client, root, activeCoa, saveFile, now = () => new Date().toISOString() }) {
  let destroyed = false;
  let session = null; // { source, pkg, preview, resolutions }

  const line = el('p', { class: 'hint', dataset: { syncStatus: '' } });
  const form = el('select', { attrs: { name: 'sync-form', 'aria-label': 'Sync package form' } }, ...Object.entries(SYNC_FORMS).map(([v, f]) => el('option', { attrs: { value: v }, text: f.label })));
  const status = el('p', { class: 'status', attrs: { role: 'status' }, dataset: { syncResult: '' } });
  const fileInput = el('input', { attrs: { type: 'file', hidden: true, accept: '.coasync,.txt,.json,application/octet-stream,text/plain,application/json', 'aria-label': 'Apply a sync package to the selected COA', tabindex: '-1' }, on: { change: onFile } });
  const makeRow = el('div', { class: 'actions' }, form, el('button', { attrs: { type: 'button' }, dataset: { makeSync: '' }, text: 'Make sync package', on: { click: onMake } }));
  const box = el('div', { class: 'coa-sync-box', dataset: { coaSync: '' } },
    el('h3', { class: 'subheading', text: 'Sync with other copies' }), line, makeRow,
    el('div', { class: 'actions' },
      el('button', { class: 'link', attrs: { type: 'button' }, dataset: { applySync: '' }, text: 'Apply sync package…', on: { click: () => fileInput.click() } }), fileInput,
      el('button', { class: 'link', attrs: { type: 'button' }, dataset: { pasteSync: '' }, text: 'Paste sync text…', on: { click: openPaste } })),
    status);

  // The paste dialog.
  const pasteArea = el('textarea', { attrs: { name: 'sync-text', rows: 6, spellcheck: 'false', placeholder: 'COASYNC1:…', 'aria-label': 'Sync text' } });
  const pasteNote = el('p', { class: 'hint' });
  const pasteDialog = el('dialog', { class: 'update-dialog', attrs: { 'aria-label': 'Paste sync text' } },
    el('div', { class: 'stack' }, el('h3', { class: 'subheading', text: 'Paste sync text' }), pasteArea, pasteNote,
      el('div', { class: 'actions' },
        el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Preview', on: { click: async () => { const r = await readSyncFile(pasteArea.value); if (!r.ok) { pasteNote.textContent = `This text cannot be read: ${r.reason}.`; return; } pasteDialog.close(); start('the pasted text', r.value); } } }),
        el('button', { attrs: { type: 'button' }, text: 'Cancel', on: { click: () => pasteDialog.close() } }))));

  // The preview dialog.
  const title = el('h3', { class: 'subheading' });
  const note = el('p', { dataset: { syncNote: '' } });
  const counts = el('p', { dataset: { syncCounts: '' } });
  const table = el('table', { class: 'change-table', dataset: { syncChanges: '' } });
  const conflictHead = el('h4', { class: 'subheading', text: 'Changed on both sides: choose' });
  const conflicts = el('table', { class: 'change-table', dataset: { syncConflicts: '' } });
  const problems = el('ul', { class: 'import-problems' });
  const enteredBy = el('input', { attrs: { name: 'sync-entered-by', autocomplete: 'off', maxlength: 120, placeholder: 'e.g. SGT Smith' } });
  const applyButton = el('button', { class: 'primary', attrs: { type: 'button' }, text: 'Apply', on: { click: onApply } });
  const dialog = el('dialog', { class: 'update-dialog', attrs: { 'aria-label': 'Apply sync package' } },
    el('div', { class: 'stack' }, title, note, counts, table, conflictHead, conflicts, problems,
      el('label', { class: 'field' }, el('span', { text: 'Entered by (optional)' }), enteredBy),
      el('div', { class: 'actions' }, applyButton, el('button', { attrs: { type: 'button' }, text: 'Cancel', on: { click: close } }))));
  root.replaceChildren(box);
  root.ownerDocument.body.append(pasteDialog, dialog);

  async function render(coa) {
    makeRow.hidden = !coa;
    if (!coa) { line.textContent = 'Select a COA to make a sync package. Applying one adds its COA when this project does not have it.'; return; }
    const s = await client.ask('sync.status', { coaId: coa.id });
    if (destroyed || activeCoa.get()?.id !== coa.id) return;
    if (!s.ok) { line.textContent = describeError(s.error); return; }
    const known = [...s.value.versions].reverse().find((v) => v.origin !== 'merged');
    line.textContent = `Tree version ${shortRoot(s.value.root)}. ${known ? `Last ${ORIGIN[known.origin]}: ${shortRoot(known.root)}${known.current ? ' (this version)' : ''}, so a package holds the changes since then.` : 'Not shared yet: a package holds the whole COA.'}`;
  }

  async function onMake() {
    const coa = activeCoa.get();
    if (!coa) return;
    const result = await client.send('sync.pack', { coaId: coa.id });
    if (destroyed) return;
    if (!result.ok) { status.textContent = describeError(result.error); return; }
    const pkg = result.value;
    const f = SYNC_FORMS[form.value];
    const body = await writeSyncFile(pkg, form.value);
    await saveFile(new Blob([body], { type: f.mimeType }), slideFileName(`${coa.name} sync`, formatDtg(now()), f.extension));
    const size = typeof body === 'string' ? new TextEncoder().encode(body).length : body.length;
    status.textContent = `${pkg.base ? `${pkg.changes.length} change${pkg.changes.length === 1 ? '' : 's'} since ${shortRoot(pkg.base)}${pkg.meta ? ' and the heading' : ''}` : 'The whole COA'}: ${size.toLocaleString('en')} bytes.`;
    render(activeCoa.get());
  }

  async function onFile() {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    const r = await readSyncFile(new Uint8Array(await file.arrayBuffer()));
    if (!r.ok) { status.textContent = `${file.name} cannot be read: ${r.reason}.`; return; }
    await start(file.name, r.value);
  }

  function openPaste() { pasteArea.value = ''; pasteNote.textContent = ''; pasteDialog.showModal(); }

  async function start(source, pkg) {
    session = { source, pkg, resolutions: {} }; // the package names its COA (by id)
    enteredBy.value = '';
    status.textContent = '';
    await preview();
    if (!destroyed && session && !dialog.open) dialog.showModal();
  }

  async function preview() {
    if (!session) return;
    const result = await client.ask('sync.preview', { package: session.pkg, resolutions: session.resolutions });
    if (destroyed || !session) return;
    session.preview = result.ok ? result.value : null;
    problems.replaceChildren();
    table.replaceChildren();
    conflicts.replaceChildren();
    conflictHead.hidden = true;
    if (!result.ok) {
      title.textContent = `Apply ${session.source}`;
      note.className = 'alert';
      note.textContent = `It cannot be applied: ${describeError(result.error)}`;
      const list = result.error.details?.problems ?? [];
      problems.replaceChildren(...list.slice(0, 20).map((p) => el('li', { text: `${p.field}: ${p.reason}` })));
      counts.textContent = '';
      applyButton.disabled = true;
      return;
    }
    const p = result.value;
    title.textContent = `${p.exists ? 'Sync' : 'Add'} ${p.name} from ${session.source}`;
    note.className = p.exists && p.baseKnown === false ? 'alert' : 'hint';
    note.textContent = !p.exists ? 'This project does not have this COA: it is added, with the same id, so later packages sync with it.'
      : p.upToDate ? 'This COA already is at the sender\'s version.'
        : p.base === null ? 'The package holds the whole COA (it was not shared before): items in both are compared directly.'
          : p.baseKnown ? `Changes since version ${shortRoot(p.base)}, which this copy knows. ✓`
            : `Changes since version ${shortRoot(p.base)}, which this copy does not know: check each change.`;
    const n = (a) => p.applied.filter((x) => x.action === a).length;
    counts.textContent = p.applied.length || p.conflicts.length
      ? `${n('add')} to add, ${n('change')} to change, ${n('remove')} to remove${p.conflicts.length ? `; ${p.conflicts.length} changed on both sides` : ''}${p.unchanged ? `; ${p.unchanged} already the same` : ''}.`
      : 'Nothing to change.';
    if (p.applied.length) {
      table.replaceChildren(
        el('thead', {}, el('tr', {}, ...['', 'Item', 'Change'].map((t) => el('th', { attrs: { scope: 'col' }, text: t })))),
        el('tbody', {}, ...p.applied.map((c) => el('tr', { class: `change-${c.action}`, dataset: { change: c.action } },
          el('td', { class: 'change-action', text: { add: 'Add', change: 'Change', remove: 'Remove' }[c.action] }),
          el('td', { text: `${KIND[c.kind]} ${c.name || '(no name)'}` }),
          el('td', { text: c.action === 'change' ? c.fields.map((f) => FIELD_NAMES[f] ?? f).join(', ') : c.action === 'add' ? 'new' : 'removed' })))));
    }
    if (p.conflicts.length) {
      conflictHead.hidden = false;
      conflicts.replaceChildren(
        el('thead', {}, el('tr', {}, ...['Item', 'What', 'Mine', 'Theirs'].map((t) => el('th', { attrs: { scope: 'col' }, text: t })))),
        el('tbody', {}, ...p.conflicts.map((c) => {
          const choice = (side) => {
            const input = el('input', { attrs: { type: 'radio', name: `conflict-${c.key}`, value: side, 'aria-label': `${side === 'mine' ? 'Keep mine' : 'Take theirs'}: ${c.name || c.kind} ${c.field ?? 'kept or removed'}` } });
            input.checked = c.resolved === side;
            input.addEventListener('change', () => { session.resolutions[c.key] = side; preview(); });
            return el('label', { class: 'check' }, input, el('span', { text: describeValue(c.field, c[side]) }));
          };
          return el('tr', { class: 'needs-check', dataset: { conflict: c.key } },
            el('td', { text: `${KIND[c.kind]} ${c.name || '(no name)'}` }),
            el('td', { text: c.field === null ? 'kept or removed' : (FIELD_NAMES[c.field] ?? c.field) }),
            el('td', {}, choice('mine')), el('td', {}, choice('theirs')));
        })));
    }
    const any = p.applied.length > 0 || !p.exists;
    applyButton.textContent = any ? `Apply${p.applied.length ? ` ${p.applied.length} change${p.applied.length === 1 ? '' : 's'}` : ''}` : 'Apply';
    applyButton.disabled = !any && p.exists && p.upToDate;
  }

  async function onApply() {
    const p = session?.preview;
    if (!p) return;
    applyButton.disabled = true;
    const result = await client.send('sync.apply', {
      package: session.pkg, resolutions: session.resolutions, ...(p.exists ? { expectedRevision: p.revision } : {}),
      transfer: { file: session.source.slice(0, 120), enteredBy: enteredBy.value },
    });
    if (destroyed) return;
    if (!result.ok) {
      counts.textContent = result.error.code === 'CONFLICT' ? 'The COA changed while you were looking: check again.' : describeError(result.error);
      await preview();
      return;
    }
    const t = result.value.coa.transfers?.at(-1);
    status.textContent = `${p.exists ? 'Synced' : 'Added'} ${result.value.coa.name} from ${session.source}${t ? `: ${t.added} added, ${t.changed} changed, ${t.removed} removed${t.conflicts ? `, ${t.conflicts} chosen` : ''}` : ''}. Undo puts it back.`;
    close();
    render(activeCoa.get());
  }

  function close() { session = null; if (dialog.open) dialog.close(); }

  const off = activeCoa.subscribe((coa) => render(coa));
  render(activeCoa.get());
  return { destroy() { destroyed = true; off(); close(); dialog.remove(); pasteDialog.remove(); } };
}
