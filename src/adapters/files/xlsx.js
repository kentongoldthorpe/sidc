// A small reader and writer for Excel workbooks (.xlsx, Office Open XML SpreadsheetML), enough for the
// app's workbook (docs/WORKBOOK.md): sheets of text, numbers and booleans. No dependencies: the zip is
// read and written here, deflate uses the platform's CompressionStream / DecompressionStream (browsers
// and Node), and the XML is read by the small parser below. Works in Node (tests, the CLI) and the
// browser, from a file or a server.
//
//   writeXlsx([{ name, rows, hidden?, header?, widths?, textColumns? }]) → Promise<Uint8Array>
//     rows: arrays of cells (string, number, boolean, null); header: text printed at the top of every
//     page (the marking); textColumns: column indexes kept as text when typed into (dates, grids)
//   readXlsx(bytes) → Promise<{ sheets: [{ name, hidden, rows }] }>   throws XlsxError
//     rows as they are in the file: strings, numbers and booleans; empty cells are ''; a formula's
//     last value; trailing empty cells and rows dropped.
import { crc32 } from '../exchange/zip.js';

export class XlsxError extends Error {}

const MAX_ENTRY = 64 * 1024 * 1024; // inflated size of any one part
const encoder = new TextEncoder();

// ---- deflate ----

async function through(bytes, stream, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new XlsxError('not a workbook this app can read: a part is larger than 64 MB'); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

// ---- zip ----

export async function writeZip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBytes = encoder.encode(name);
    const packed = await through(data, new CompressionStream('deflate-raw'));
    const [method, body] = packed.length < data.length ? [8, packed] : [0, data];
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, method, true);
    local.setUint16(10, 0, true); local.setUint16(12, 0x21, true); local.setUint32(14, crc, true);
    local.setUint32(18, body.length, true); local.setUint32(22, data.length, true); local.setUint16(26, nameBytes.length, true);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true); dir.setUint16(4, 20, true); dir.setUint16(6, 20, true); dir.setUint16(8, 0x0800, true);
    dir.setUint16(10, method, true); dir.setUint16(12, 0, true); dir.setUint16(14, 0x21, true); dir.setUint32(16, crc, true);
    dir.setUint32(20, body.length, true); dir.setUint32(24, data.length, true); dir.setUint16(28, nameBytes.length, true);
    dir.setUint32(42, offset, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, body);
    central.push(new Uint8Array(dir.buffer), nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const dirSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, dirSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

/** The zip's entries by name: { name: () => Promise<Uint8Array> }. */
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new XlsxError('not a workbook: it is not a zip file (an .xlsx is one)');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries = new Map();
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new XlsxError('not a workbook: its zip directory is damaged');
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extra + comment;
    entries.set(name, async () => {
      if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw new XlsxError(`not a workbook: the part ${name} is damaged`);
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const body = bytes.subarray(start, start + size);
      if (body.length !== size) throw new XlsxError(`not a workbook: the part ${name} is cut short`);
      if (method === 0) return body;
      if (method !== 8) throw new XlsxError(`not a workbook this app can read: the part ${name} uses compression ${method}`);
      try { return await through(body, new DecompressionStream('deflate-raw'), MAX_ENTRY); } catch (e) {
        if (e instanceof XlsxError) throw e;
        throw new XlsxError(`not a workbook: the part ${name} is damaged`);
      }
    });
  }
  return entries;
}

// ---- XML ----

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (s) => s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, e) => {
  if (e[0] === '#') { const c = e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return Number.isFinite(c) && c <= 0x10ffff ? String.fromCodePoint(c) : m; }
  return ENTITIES[e] ?? m;
});
// Characters XML 1.0 cannot hold (control characters other than tab and line breaks) are left out.
const escapeXml = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/[&<>"]/g, (c) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[c]};`);

/** A tree of { name (no namespace prefix), attrs, children (nodes and strings) }. */
export function parseXml(text) {
  const root = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  let at = 0;
  while ((m = re.exec(text))) {
    if (m.index !== at) throw new XlsxError('not a workbook: an XML part is damaged');
    at = re.lastIndex;
    const top = stack.at(-1);
    if (m[1] !== undefined) top.children.push(m[1]);
    else if (m[2] !== undefined) {
      const name = m[2].replace(/^.*:/, '');
      if (stack.length < 2 || top.name !== name) throw new XlsxError('not a workbook: an XML part is damaged');
      stack.pop();
    } else if (m[3] !== undefined) {
      const attrs = {};
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1].replace(/^.*:/, '')] = unescapeXml(a[2] ?? a[3]);
      const node = { name: m[3].replace(/^.*:/, ''), attrs, children: [] };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6] !== undefined) top.children.push(unescapeXml(m[6]));
  }
  if (at !== text.length || stack.length !== 1) throw new XlsxError('not a workbook: an XML part is damaged');
  return root;
}
const kids = (node, name) => node.children.filter((c) => typeof c === 'object' && c.name === name);
const kid = (node, name) => kids(node, name)[0];
const textOf = (node) => node.children.map((c) => (typeof c === 'string' ? c : '')).join('');
/** The text of a shared or inline string: its <t>, or its runs' <t> (phonetic runs left out). */
const stringOf = (node) => (kid(node, 't') ? textOf(kid(node, 't')) : kids(node, 'r').map((r) => (kid(r, 't') ? textOf(kid(r, 't')) : '')).join(''));

// ---- reading ----

const colIndex = (ref) => {
  const letters = /^[A-Z]+/.exec(ref)?.[0];
  if (!letters) return null;
  let n = 0;
  for (const c of letters) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
};
const resolve = (base, target) => {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const p of target.split('/')) { if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); }
  return parts.join('/');
};

export async function readXlsx(bytes) {
  const zip = readZip(bytes);
  const xml = async (name) => {
    const get = zip.get(name);
    if (!get) return null;
    return parseXml(new TextDecoder().decode(await get()));
  };
  const rels = async (name) => {
    const doc = await xml(`${name.split('/').slice(0, -1).join('/')}/_rels/${name.split('/').at(-1)}.rels`);
    return new Map((doc ? kids(kid(doc, 'Relationships') ?? doc, 'Relationship') : []).map((r) => [r.attrs.Id, { target: resolve(name, r.attrs.Target), type: r.attrs.Type ?? '' }]));
  };
  const root = await rels('');
  const workbookPath = [...root.values()].find((r) => r.type.endsWith('/officeDocument'))?.target ?? 'xl/workbook.xml';
  const workbook = await xml(workbookPath);
  if (!workbook) throw new XlsxError('not a workbook: it has no workbook part (is it an .xlsx?)');
  const wbRels = await rels(workbookPath);
  const sharedPath = [...wbRels.values()].find((r) => r.type.endsWith('/sharedStrings'))?.target;
  const sharedDoc = sharedPath ? await xml(sharedPath) : null;
  const shared = sharedDoc ? kids(kid(sharedDoc, 'sst'), 'si').map(stringOf) : [];
  const sheetsNode = kid(kid(workbook, 'workbook'), 'sheets');
  const sheets = [];
  for (const s of sheetsNode ? kids(sheetsNode, 'sheet') : []) {
    const path = wbRels.get(s.attrs.id)?.target;
    const doc = path ? await xml(path) : null;
    if (!doc) throw new XlsxError(`not a workbook: the sheet ${s.attrs.name} is missing`);
    const data = kid(kid(doc, 'worksheet'), 'sheetData');
    const rows = [];
    let nextRow = 0;
    for (const r of data ? kids(data, 'row') : []) {
      const index = r.attrs.r ? Number(r.attrs.r) - 1 : nextRow;
      nextRow = index + 1;
      if (!Number.isInteger(index) || index < 0 || index > 1_048_575) throw new XlsxError(`not a workbook: sheet ${s.attrs.name} has a bad row number`);
      const row = [];
      let nextCol = 0;
      for (const c of kids(r, 'c')) {
        const col = c.attrs.r ? colIndex(c.attrs.r) : nextCol;
        if (col === null || col > 16383) throw new XlsxError(`not a workbook: sheet ${s.attrs.name} has a bad cell reference`);
        nextCol = col + 1;
        const v = kid(c, 'v');
        const t = c.attrs.t ?? 'n';
        let value = '';
        if (t === 's') value = shared[Number(v ? textOf(v) : NaN)] ?? '';
        else if (t === 'inlineStr') value = kid(c, 'is') ? stringOf(kid(c, 'is')) : '';
        else if (t === 'str' || t === 'e') value = v ? textOf(v) : '';
        else if (t === 'b') value = v ? textOf(v).trim() === '1' : '';
        else if (v) { const n = Number(textOf(v)); value = Number.isFinite(n) ? n : textOf(v); }
        while (row.length < col) row.push('');
        row[col] = value;
      }
      while (row.length && row.at(-1) === '') row.pop();
      while (rows.length < index) rows.push([]);
      rows[index] = row;
    }
    while (rows.length && rows.at(-1).length === 0) rows.pop();
    sheets.push({ name: s.attrs.name ?? '', hidden: s.attrs.state === 'hidden' || s.attrs.state === 'veryHidden', rows });
  }
  return { sheets };
}

// ---- writing ----

const colName = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
export const SHEET_NAME_MAX = 31;
export const CELL_TEXT_MAX = 32767;

function sheetXml({ rows, header, widths = [], textColumns = [], freeze = 0 }) {
  const cols = Math.max(widths.length, ...rows.map((r) => r.length), 1);
  const colXml = Array.from({ length: cols }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${widths[i] ?? 14}"${textColumns.includes(i) ? ' style="1"' : ''} customWidth="1"/>`).join('');
  const rowXml = rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => {
    if (v === null || v === undefined || v === '') return '';
    const ref = `${colName(c)}${r + 1}`;
    const style = r < freeze ? ' s="2"' : textColumns.includes(c) ? ' s="1"' : '';
    if (typeof v === 'number') { if (!Number.isFinite(v)) throw new XlsxError('a number is not finite'); return `<c r="${ref}"${style}><v>${v}</v></c>`; }
    if (typeof v === 'boolean') return `<c r="${ref}" t="b"${style}><v>${v ? 1 : 0}</v></c>`;
    const s = String(v);
    if (s.length > CELL_TEXT_MAX) throw new XlsxError(`a cell holds more than ${CELL_TEXT_MAX} characters`);
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${escapeXml(s)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const pane = freeze ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${freeze}" topLeftCell="A${freeze + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : '';
  const head = header ? `<headerFooter><oddHeader>${escapeXml(`&C${header.replace(/&/g, '&&')}`)}</oddHeader><oddFooter>${escapeXml(`&C${header.replace(/&/g, '&&')}&RPage &P of &N`)}</oddFooter></headerFooter>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}<cols>${colXml}</cols><sheetData>${rowXml}</sheetData>${head}</worksheet>`;
}

const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
  + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/></cellXfs>'
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

/**
 * @param {{ name: string, rows: (string|number|boolean|null)[][], hidden?: boolean, header?: string, widths?: number[], textColumns?: number[], freeze?: number }[]} sheets
 * @returns {Promise<Uint8Array>}
 */
export async function writeXlsx(sheets) {
  if (!sheets.length) throw new XlsxError('a workbook needs a sheet');
  const names = new Set();
  for (const s of sheets) {
    if (!s.name || s.name.length > SHEET_NAME_MAX || /[\\/?*[\]:]/.test(s.name) || names.has(s.name.toLowerCase())) throw new XlsxError(`"${s.name}" is not a sheet name Excel takes`);
    names.add(s.name.toLowerCase());
  }
  const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
    + '</Types>';
  const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const firstVisible = Math.max(0, sheets.findIndex((s) => !s.hidden));
  const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + `<bookViews><workbookView activeTab="${firstVisible}" firstSheet="${firstVisible}"/></bookViews><sheets>`
    + sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')
    + '</sheets></workbook>';
  const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
    + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  return writeZip([
    { name: '[Content_Types].xml', data: encoder.encode(ct) },
    { name: '_rels/.rels', data: encoder.encode(rootRels) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(wbRels) },
    { name: 'xl/styles.xml', data: encoder.encode(STYLES) },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: encoder.encode(sheetXml(s)) })),
  ]);
}
