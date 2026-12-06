// The compact encoding of sync packages (Epic 7 S-3, D49; docs/SYNC.md): CBOR (RFC 8949) with three
// lossless shortcuts, so a package fits a slow or small link (a radio data burst, a QR code, a USB
// stick passed by hand) and decodes to exactly the JSON it came from:
//
//   - known keys are small integers, from a fixed dictionary (KEYS: append only; never reorder);
//   - a position { lat, lng } is tag 40001 [lat × 10⁷, lng × 10⁷] as integers: positions travel at
//     10⁻⁷° (about 1 cm), the precision the tree hashes compare at, so hashes are unchanged;
//   - a 16-hex-digit text (a tree root or item hash) is tag 40002 with its 8 bytes;
//   - a common text value (VALUES: unit, line, a line kind, a side, the marking…) is tag 40003 and its number;
//   - an ISO time as the app writes it (2026-11-29T18:58:20.422Z) is tag 40004 and its milliseconds;
//   - a text value of 4 or more characters seen before (a SIDC, a label, an id) is tag 40005 and the
//     number of its first appearance among such texts;
//   - an id "<prefix>-<uuid>" (as the app makes them) is tag 40006 [prefix (a number from ID_PREFIXES,
//     or text), the uuid's 16 bytes], and
//     counts as a text seen (so a repeat is tag 40005).
//
// So decoding gives back the same package, with positions at 10⁻⁷°; everything else exactly.
//
// It starts with the CBOR self-describe tag (D9 D9 F7) and then tag 40000 with the dictionary
// version, so a file can be told from JSON by its first bytes. Only definite lengths are written or read.
//
//   encodeCompact(value) → Uint8Array      decodeCompact(bytes) → value (throws CompactError)
//   toBase64Url(bytes) / fromBase64Url(text)  for pasting into a chat or a form

export const COMPACT_MAGIC = Object.freeze([0xd9, 0xd9, 0xf7]);
const TAG_PACKAGE = 40000;
const TAG_POSITION = 40001;
const TAG_ROOT = 40002;
const TAG_VALUE = 40003;
const TAG_TIME = 40004;
const TAG_AGAIN = 40005;
const AGAIN_MIN = 4;
const TAG_ID = 40006;
const UUID_ID = /^([a-z][a-z0-9]{0,15})-([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/;
const DICTIONARY_VERSION = 1;

/** Dictionary version 1. APPEND ONLY: an index, once given, means that key for ever. */
export const KEYS = Object.freeze([
  // packages
  'format', 'version', 'header', 'coa', 'base', 'head', 'has', 'meta', 'changes', 'kind', 'theirs',
  // header
  'classification', 'classificationColor', 'project', 'exportedAt', 'dtg', 'application', 'formatVersion', 'versions', 'fingerprint',
  // COA heading
  'id', 'name', 'description', 'frame', 'symbols', 'graphics', 'aspect', 'center', 'width',
  // units
  'sidc', 'position', 'label', 'modifiers', 'link', 'lat', 'lng', 'facing', 'hvt', 'weapons', 'details',
  'higherFormation', 'additionalInformation', 'staffComments', 'quantity', 'direction',
  'role', 'maxRange', 'minRange', 'arc', 'strength', 'equipment', 'reference', 'notes', 'count',
  // lines
  'side', 'color', 'annotation', 'points', 'radius', 'minRadius', 'bearing', 'from', 'to', 'key',
  // D60
  'reinforcedReduced',
  // D62
  'orbatRef',
  // D110
  'rotation',
]);
const INDEX = new Map(KEYS.map((k, i) => [k, i]));

/** Common text values, dictionary version 1. APPEND ONLY, like KEYS. */
export const VALUES = Object.freeze([
  'coa-builder/sync', 'unit', 'line', 'UNCLASSIFIED', '#007a33', 'CUI', 'SECRET', 'TOP SECRET', 'CONFIDENTIAL',
  'friendly', 'hostile', 'neutral', 'unknown',
  'phaseLine', 'boundary', 'axisOfAdvance', 'route', 'objective', 'assemblyArea', 'engagementArea', 'area', 'rangeRing', 'sector',
  'direct', 'indirect', 'airDefence', 'sensor', 'other', '16:9', '4:3', '',
  // Epic 8
  'nai', 'tai', 'checkpoint', 'decisionPoint', 'keyTerrain', 'contactPoint', 'point',
  // D87
  'avenueOfApproach', 'mobilityCorridor',
  // D88
  'screen', 'guard', 'cover', 'block', 'fix', 'disrupt', 'delay', 'withdraw', 'counterattack', 'attackByFire', 'supportByFire', 'ambush',
  // D91
  'battlePosition',
  // D112
  'wireObstacle', 'concertina', 'minefield', 'mine',
  'turn', 'canalize', 'contain', 'breach', 'bypass', 'clear', 'penetrate', 'isolate', 'secure', 'occupy', 'retain', 'seize', // D115
]);
const VALUE_INDEX = new Map(VALUES.map((v, i) => [v, i]));

/** The app's id prefixes (ids.next), dictionary version 1. APPEND ONLY. */
export const ID_PREFIXES = Object.freeze(['coa', 'sym', 'gfx', 'p', 'sys', 'tm', 'tc', 'ut', 'wx', 'wc', 'msg']);
const PREFIX_INDEX = new Map(ID_PREFIXES.map((v, i) => [v, i]));
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const isAppTime = (v) => ISO_TIME.test(v) && !Number.isNaN(Date.parse(v)) && new Date(Date.parse(v)).toISOString() === v;

export class CompactError extends Error {}

// ---- encoding ----

const isPosition = (v) => {
  const keys = Object.keys(v);
  return keys.length === 2 && Number.isFinite(v.lat) && Number.isFinite(v.lng) && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 360;
};
const ROOT = /^[0-9a-f]{16}$/;

export function encodeCompact(value) {
  const out = [];
  const head = (major, n) => {
    if (n < 24) out.push((major << 5) | n);
    else if (n < 0x100) out.push((major << 5) | 24, n);
    else if (n < 0x10000) out.push((major << 5) | 25, n >> 8, n & 0xff);
    else if (n < 0x100000000) out.push((major << 5) | 26, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
    else { const hi = Math.floor(n / 0x100000000); const lo = n >>> 0; out.push((major << 5) | 27, (hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff, (lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff); }
  };
  const int = (n) => (n >= 0 ? head(0, n) : head(1, -1 - n));
  const utf8 = new TextEncoder();
  const text = (s) => { const b = utf8.encode(s); head(3, b.length); for (const x of b) out.push(x); };
  const seen = new Map(); // text value → its number among the texts written whole
  const textValue = (s) => {
    if (seen.has(s)) { head(6, TAG_AGAIN); int(seen.get(s)); return; }
    if (s.length >= AGAIN_MIN) seen.set(s, seen.size);
    text(s);
  };
  const write = (v) => {
    if (v === null) out.push(0xf6);
    else if (v === false) out.push(0xf4);
    else if (v === true) out.push(0xf5);
    else if (typeof v === 'number') {
      if (!Number.isFinite(v)) throw new CompactError('cannot encode a number that is not finite');
      if (Number.isSafeInteger(v) && !Object.is(v, -0)) int(v);
      else if (Math.fround(v) === v) { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, v); out.push(0xfa, ...new Uint8Array(d.buffer)); }
      else { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, v); out.push(0xfb, ...new Uint8Array(d.buffer)); }
    } else if (typeof v === 'string') {
      const uuid = UUID_ID.exec(v);
      if (VALUE_INDEX.has(v)) { head(6, TAG_VALUE); int(VALUE_INDEX.get(v)); }
      else if (seen.has(v)) { head(6, TAG_AGAIN); int(seen.get(v)); }
      else if (uuid) { // seen again by its number, like a text
        head(6, TAG_ID); head(4, 2); if (PREFIX_INDEX.has(uuid[1])) int(PREFIX_INDEX.get(uuid[1])); else write(uuid[1]);
        const hexits = uuid.slice(2).join('');
        head(2, 16); for (let i = 0; i < 32; i += 2) out.push(parseInt(hexits.slice(i, i + 2), 16));
        seen.set(v, seen.size);
      } else if (ROOT.test(v)) { head(6, TAG_ROOT); head(2, 8); for (let i = 0; i < 16; i += 2) out.push(parseInt(v.slice(i, i + 2), 16)); }
      else if (isAppTime(v)) { head(6, TAG_TIME); int(Date.parse(v)); }
      else textValue(v);
    } else if (Array.isArray(v)) { head(4, v.length); v.forEach(write); }
    else if (typeof v === 'object') {
      if (isPosition(v)) { head(6, TAG_POSITION); head(4, 2); int(Math.round(v.lat * 1e7)); int(Math.round(v.lng * 1e7)); return; }
      const entries = Object.entries(v).filter(([, x]) => x !== undefined);
      head(5, entries.length);
      for (const [k, x] of entries) { if (INDEX.has(k)) int(INDEX.get(k)); else text(k); write(x); }
    } else throw new CompactError(`cannot encode a ${typeof v}`);
  };
  out.push(...COMPACT_MAGIC);
  head(6, TAG_PACKAGE);
  head(4, 2);
  int(DICTIONARY_VERSION);
  write(value);
  return Uint8Array.from(out);
}

// ---- decoding ----

/** Does this look like the compact encoding (rather than JSON text)? */
export const isCompact = (bytes) => bytes.length >= 3 && COMPACT_MAGIC.every((b, i) => bytes[i] === b);

export function decodeCompact(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  let at = 0;
  const fail = (why) => { throw new CompactError(`not a compact sync package: ${why} (at byte ${at})`); };
  const byte = () => (at < bytes.length ? bytes[at++] : fail('it ends too early'));
  const arg = (info) => {
    if (info < 24) return info;
    if (info === 24) return byte();
    if (info === 25) { const n = (byte() << 8) | byte(); return n; }
    if (info === 26) { let n = 0; for (let i = 0; i < 4; i++) n = n * 256 + byte(); return n; }
    if (info === 27) { let n = 0; for (let i = 0; i < 8; i++) n = n * 256 + byte(); if (!Number.isSafeInteger(n)) fail('a number is too large'); return n; }
    return fail('indefinite lengths are not used');
  };
  const take = (n) => { if (at + n > bytes.length) fail('it ends too early'); const b = bytes.subarray(at, at + n); at += n; return b; };
  let depth = 0;
  const texts = []; // the texts read whole, for tag 40005
  const read = (bytesAllowed = false, isKey = false) => {
    const first = byte();
    const major = first >> 5;
    const info = first & 31;
    if (major === 0) return arg(info);
    if (major === 1) return -1 - arg(info);
    if (major === 2) return bytesAllowed ? take(arg(info)) : fail('raw bytes are used only in a version');
    if (major === 3) {
      let t;
      try { t = utf8.decode(take(arg(info))); } catch (e) { if (e instanceof CompactError) throw e; return fail('a text is not UTF-8'); }
      if (!isKey && t.length >= AGAIN_MIN) texts.push(t);
      return t;
    }
    if (major === 4 || major === 5) {
      if (++depth > 64) fail('it is nested too deeply');
      const n = arg(info);
      if (n > bytes.length - at) fail('a list is longer than the data');
      let v;
      if (major === 4) { v = []; for (let i = 0; i < n; i++) v.push(read(bytesAllowed)); }
      else {
        v = {};
        for (let i = 0; i < n; i++) {
          const k = read(false, true);
          const key = typeof k === 'number' ? (KEYS[k] ?? fail(`key ${k} is not in the dictionary`)) : typeof k === 'string' ? k : fail('a key is neither text nor a dictionary number');
          if (key === '__proto__') fail('a key is not allowed');
          v[key] = read();
        }
      }
      depth -= 1;
      return v;
    }
    if (major === 6) {
      const tag = arg(info);
      const inner = read(tag === TAG_ROOT || tag === TAG_ID);
      if (tag === TAG_POSITION) {
        if (!Array.isArray(inner) || inner.length !== 2 || !inner.every(Number.isSafeInteger)) fail('a position must be two integers');
        return { lat: inner[0] / 1e7, lng: inner[1] / 1e7 };
      }
      if (tag === TAG_ROOT) {
        if (!(inner instanceof Uint8Array) || inner.length !== 8) fail('a version must be 8 bytes');
        return [...inner].map((b) => b.toString(16).padStart(2, '0')).join('');
      }
      if (tag === TAG_ID) {
        if (!Array.isArray(inner) || inner.length !== 2 || !(inner[1] instanceof Uint8Array) || inner[1].length !== 16) fail('an id must be a prefix and 16 bytes');
        const prefix = typeof inner[0] === 'number' ? (ID_PREFIXES[inner[0]] ?? fail(`id prefix ${inner[0]} is not in the dictionary`)) : typeof inner[0] === 'string' ? inner[0] : fail('an id prefix must be text or a number');
        const h = [...inner[1]].map((b) => b.toString(16).padStart(2, '0')).join('');
        const id = `${prefix}-${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
        texts.push(id);
        return id;
      }
      if (tag === TAG_AGAIN) return Number.isInteger(inner) && inner >= 0 && inner < texts.length ? texts[inner] : fail(`text ${inner} has not appeared yet`);
      if (tag === TAG_VALUE) return Number.isInteger(inner) && inner >= 0 && inner < VALUES.length ? VALUES[inner] : fail(`value ${inner} is not in the dictionary`);
      if (tag === TAG_TIME) return Number.isSafeInteger(inner) && Math.abs(inner) <= 8.64e15 ? new Date(inner).toISOString() : fail('a time is out of range');
      return fail(`tag ${tag} is not used`);
    }
    if (first === 0xf4) return false;
    if (first === 0xf5) return true;
    if (first === 0xf6) return null;
    if (first === 0xfa) { const v = view.getFloat32(at); take(4); return v; }
    if (first === 0xfb) { const v = view.getFloat64(at); take(8); return v; }
    return fail(`byte ${first} is not used`);
  };
  if (!isCompact(bytes)) fail('it does not start with D9 D9 F7');
  at = 3;
  const t = byte();
  if (t >> 5 !== 6 || arg(t & 31) !== TAG_PACKAGE) fail('it is not a COA Builder package');
  const outer = read();
  if (!Array.isArray(outer) || outer.length !== 2) fail('it is not a COA Builder package');
  if (outer[0] !== DICTIONARY_VERSION) fail(`its dictionary version ${outer[0]} is not supported`);
  if (at !== bytes.length) fail('there is data after the end');
  return outer[1];
}

// ---- text form ----

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function toBase64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = Math.min(4, Math.ceil(((bytes.length - i) * 8) / 6));
    for (let j = 0; j < chars; j++) s += B64[(n >> (18 - 6 * j)) & 63];
  }
  return s;
}
export function fromBase64Url(text) {
  const clean = text.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9_-]*$/.test(clean) || clean.length % 4 === 1) throw new CompactError('not a compact sync package: the text is not base64url');
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const part = clean.slice(i, i + 4);
    let n = 0;
    for (let j = 0; j < 4; j++) n = (n << 6) | (j < part.length ? B64.indexOf(part[j]) : 0);
    const count = Math.floor((part.length * 6) / 8);
    for (let j = 0; j < count; j++) out.push((n >> (16 - 8 * j)) & 0xff);
  }
  return Uint8Array.from(out);
}
