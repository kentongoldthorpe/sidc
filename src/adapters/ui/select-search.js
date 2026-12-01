// Search in every dropdown (D57). Installed once on the document: a click on a <select>, or typing
// while one has focus, opens a list with a search box instead of the browser's own; typing narrows it
// by fuzzy matching (fuzzy-match.js) on each option's text, then its group and value. The <select>
// stays the source of truth: choosing sets its value and fires its input and change events, so every
// view works as before. Arrow keys on a closed select still step through it; a select marked
// data-native-select (or multiple, or with a size) keeps the browser's own list.
//
//   const uninstall = installSelectSearch(document)
import { fuzzyFilter } from './fuzzy-match.js';

const ROW_LIMIT = 400; // rows shown at once (a search narrows a longer list)
let nextId = 0;

const eligible = (s) => s instanceof s.ownerDocument.defaultView.HTMLSelectElement
  && !s.disabled && !s.multiple && !(s.size > 1) && !('nativeSelect' in s.dataset) && s.options.length > 0;

/** The select's options: { value, text, group, disabled, selected }. */
function optionsOf(select) {
  return [...select.options].filter((o) => !o.hidden).map((o) => ({
    value: o.value, text: o.textContent.trim(), group: o.parentElement?.tagName === 'OPTGROUP' ? o.parentElement.label : '',
    disabled: o.disabled || o.parentElement?.disabled === true, selected: o.selected,
  }));
}

/** @param {Document} doc @returns {() => void} uninstall */
export function installSelectSearch(doc) {
  const win = doc.defaultView;
  let open = null; // { select, popup, input, list, rows, active }

  function close({ refocus = true } = {}) {
    if (!open) return;
    const { select, popup } = open;
    open = null;
    popup.remove();
    select.removeAttribute('aria-expanded');
    if (refocus) select.focus({ preventScroll: true });
  }

  function choose(row) {
    if (!open || !row || row.disabled) return;
    const { select } = open;
    close();
    if (select.value === row.value) return;
    select.value = row.value;
    select.dispatchEvent(new win.Event('input', { bubbles: true }));
    select.dispatchEvent(new win.Event('change', { bubbles: true }));
  }

  function place() {
    if (!open) return;
    const r = open.select.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 280), win.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, win.innerWidth - width - 8));
    const below = win.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const style = open.popup.style;
    style.left = `${left}px`;
    style.width = `${width}px`;
    if (below >= 220 || below >= above) { style.top = `${r.bottom + 2}px`; style.bottom = ''; style.maxHeight = `${Math.max(160, below)}px`; } else { style.bottom = `${win.innerHeight - r.top + 2}px`; style.top = ''; style.maxHeight = `${Math.max(160, above)}px`; }
  }

  /** The text with the matched letters marked. */
  function marked(text, marks) {
    if (!marks.length) return [doc.createTextNode(text)];
    const out = [];
    let i = 0;
    for (const m of marks) {
      if (m > i) out.push(doc.createTextNode(text.slice(i, m)));
      const b = doc.createElement('mark');
      b.textContent = text[m];
      out.push(b);
      i = m + 1;
    }
    if (i < text.length) out.push(doc.createTextNode(text.slice(i)));
    return out;
  }

  function render() {
    const { input, list, select } = open;
    const all = optionsOf(select);
    const query = input.value;
    const found = fuzzyFilter(query, all, (o) => [o.text, `${o.group} ${o.value}`]);
    open.rows = found.slice(0, ROW_LIMIT).map((f) => ({ ...f.item, marks: f.marks }));
    const items = [];
    let group = null;
    open.rows.forEach((row, i) => {
      if (!query.trim() && row.group !== group) { // in order: under its group's heading
        group = row.group;
        if (group) { const h = doc.createElement('li'); h.className = 'select-search-group'; h.setAttribute('role', 'presentation'); h.textContent = group; items.push(h); }
      }
      const li = doc.createElement('li');
      li.id = `${list.id}-${i}`;
      li.className = `select-search-option${row.disabled ? ' is-disabled' : ''}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(row.selected));
      if (row.disabled) li.setAttribute('aria-disabled', 'true');
      li.dataset.value = row.value;
      const text = doc.createElement('span');
      text.className = 'select-search-text';
      text.append(...marked(row.text || '\u00a0', row.marks));
      li.append(text);
      if (query.trim() && row.group) { const g = doc.createElement('span'); g.className = 'select-search-in'; g.textContent = row.group; li.append(g); }
      items.push(li);
    });
    if (!open.rows.length) { const li = doc.createElement('li'); li.className = 'select-search-none'; li.setAttribute('role', 'presentation'); li.textContent = `Nothing matches "${query.trim()}"`; items.push(li); }
    else if (found.length > ROW_LIMIT) { const li = doc.createElement('li'); li.className = 'select-search-none'; li.setAttribute('role', 'presentation'); li.textContent = `${found.length - ROW_LIMIT} more: type to narrow`; items.push(li); }
    list.replaceChildren(...items);
    const selectedAt = open.rows.findIndex((r) => r.selected);
    setActive(query.trim() ? open.rows.findIndex((r) => !r.disabled) : Math.max(0, selectedAt));
  }

  function setActive(i) {
    if (!open) return;
    const { list, input } = open;
    list.querySelector('.is-active')?.classList.remove('is-active');
    open.active = open.rows.length ? Math.max(0, Math.min(i, open.rows.length - 1)) : -1;
    const li = open.active >= 0 ? doc.getElementById(`${list.id}-${open.active}`) : null;
    if (li) { li.classList.add('is-active'); input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView?.({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  }

  function step(by) {
    if (!open?.rows.length) return;
    let i = open.active;
    for (let n = 0; n < open.rows.length; n += 1) { i = Math.max(0, Math.min(open.rows.length - 1, i + by)); if (!open.rows[i].disabled) break; }
    setActive(i);
  }

  function openFor(select, typed = '') {
    close({ refocus: false });
    const popup = doc.createElement('div');
    popup.className = 'select-search';
    popup.dataset.selectSearch = '';
    const input = doc.createElement('input');
    input.type = 'search';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = 'Type to search';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-label', `Search ${select.getAttribute('aria-label') || select.labels?.[0]?.textContent?.trim() || select.name || 'options'}`);
    const list = doc.createElement('ul');
    list.id = `select-search-${++nextId}`;
    list.className = 'select-search-list';
    list.setAttribute('role', 'listbox');
    input.setAttribute('aria-controls', list.id);
    popup.append(input, list);
    doc.body.append(popup);
    select.setAttribute('aria-expanded', 'true');
    open = { select, popup, input, list, rows: [], active: -1 };
    input.value = typed;
    place();
    render();
    input.focus({ preventScroll: true });

    input.addEventListener('input', render);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); step(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); } else if (e.key === 'PageDown') { e.preventDefault(); step(10); } else if (e.key === 'PageUp') { e.preventDefault(); step(-10); } else if (e.key === 'Enter') { e.preventDefault(); choose(open?.rows[open.active]); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'Tab') close({ refocus: false });
    });
    input.addEventListener('blur', () => win.setTimeout(() => { if (open?.input === input && doc.activeElement !== input) close({ refocus: false }); }, 0));
    list.addEventListener('mousedown', (e) => {
      e.preventDefault(); // keep the focus in the search box
      const li = e.target.closest?.('[role="option"]');
      if (li) choose(open.rows[Number(li.id.slice(list.id.length + 1))]);
    });
    list.addEventListener('mousemove', (e) => { const li = e.target.closest?.('[role="option"]'); if (li) setActive(Number(li.id.slice(list.id.length + 1))); });
  }

  const onMouseDown = (e) => {
    const select = e.target.closest?.('select');
    if (open && !open.popup.contains(e.target) && e.target !== open.select) close({ refocus: false });
    if (!select || e.button !== 0 || !eligible(select)) return;
    e.preventDefault(); // instead of the browser's own list
    if (open?.select === select) { close(); return; }
    select.focus({ preventScroll: true });
    openFor(select);
  };
  const onKeyDown = (e) => {
    const select = e.target;
    if (!(select instanceof win.HTMLSelectElement) || !eligible(select) || e.ctrlKey || e.metaKey) return;
    const opens = (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) || e.key === 'F4' || e.key === 'Enter' || e.key === ' ';
    const typed = !e.altKey && e.key.length === 1 && e.key !== ' ' ? e.key : '';
    if (!opens && !typed) return;
    e.preventDefault();
    openFor(select, typed);
  };
  const onScroll = (e) => { if (open && !open.popup.contains(e.target)) place(); };
  const onResize = () => place();

  doc.addEventListener('mousedown', onMouseDown, true);
  doc.addEventListener('keydown', onKeyDown, true);
  doc.addEventListener('scroll', onScroll, true);
  win.addEventListener('resize', onResize);
  return () => {
    close({ refocus: false });
    doc.removeEventListener('mousedown', onMouseDown, true);
    doc.removeEventListener('keydown', onKeyDown, true);
    doc.removeEventListener('scroll', onScroll, true);
    win.removeEventListener('resize', onResize);
  };
}
