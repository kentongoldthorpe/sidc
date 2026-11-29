// Sync package files (Epic 7 S-4, D49; docs/SYNC.md), in three forms of the same package:
//   compact  .coasync  the compact encoding (CBOR), its body deflated when that makes it smaller
//                      (a whole COA: repeats across units), the smallest file
//   text     .txt      the compact form as base64url text after "COASYNC1:", to paste into a chat or
//                      a form (a third larger than the file)
//   json     .json     readable JSON, the largest
// readSyncFile takes any of them, as bytes or pasted text, and gives back the package. Both are async:
// deflating uses the platform's CompressionStream (browsers and Node).
import { encodeCompact, decodeCompact, isCompact, toBase64Url, fromBase64Url, CompactError, COMPACT_MAGIC } from '../exchange/compact.js';

export const SYNC_TEXT_PREFIX = 'COASYNC1:';
export const SYNC_FORMS = Object.freeze({
  compact: { extension: 'coasync', mimeType: 'application/octet-stream', label: 'Compact file (.coasync)' },
  text: { extension: 'txt', mimeType: 'text/plain', label: 'Text to paste (COASYNC1:…)' },
  json: { extension: 'json', mimeType: 'application/json', label: 'Readable JSON (.json)' },
});

// A deflated compact package: D9 D9 F7, tag 40007 (D9 9C 47), then a byte string of the deflated
// compact encoding (raw deflate, RFC 1951).
const DEFLATED = Object.freeze([...COMPACT_MAGIC, 0xd9, 0x9c, 0x47]);
const MAX_INFLATED = 16 * 1024 * 1024;

async function through(bytes, stream, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new CompactError('not a compact sync package: it inflates to more than 16 MB'); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** CBOR byte-string head for n bytes. */
function bytesHead(n) {
  if (n < 24) return [0x40 | n];
  if (n < 0x100) return [0x58, n];
  if (n < 0x10000) return [0x59, n >> 8, n & 0xff];
  return [0x5a, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

/** The compact form: the encoding, deflated when that is smaller. */
export async function compactBytes(pkg) {
  const plain = encodeCompact(pkg);
  const deflated = await through(plain, new CompressionStream('deflate-raw'));
  const head = [...DEFLATED, ...bytesHead(deflated.length)];
  if (head.length + deflated.length >= plain.length) return plain;
  const out = new Uint8Array(head.length + deflated.length);
  out.set(head, 0);
  out.set(deflated, head.length);
  return out;
}

const isDeflated = (bytes) => bytes.length > DEFLATED.length && DEFLATED.every((b, i) => bytes[i] === b);

async function readCompact(bytes) {
  if (!isDeflated(bytes)) return decodeCompact(bytes);
  const at = DEFLATED.length;
  const first = bytes[at];
  const sizes = { 0x58: 1, 0x59: 2, 0x5a: 4 };
  let n; let start;
  if (first >= 0x40 && first < 0x58) { n = first - 0x40; start = at + 1; }
  else if (sizes[first]) { n = 0; for (let i = 1; i <= sizes[first]; i++) n = n * 256 + (bytes[at + i] ?? 0); start = at + 1 + sizes[first]; }
  else throw new CompactError('not a compact sync package: the deflated body is not a byte string');
  if (start + n !== bytes.length) throw new CompactError('not a compact sync package: the deflated body is cut short or has data after it');
  let inflated;
  try { inflated = await through(bytes.subarray(start), new DecompressionStream('deflate-raw'), MAX_INFLATED); } catch (e) {
    if (e instanceof CompactError) throw e;
    throw new CompactError('not a compact sync package: the deflated body is damaged');
  }
  if (isDeflated(inflated)) throw new CompactError('not a compact sync package: it is deflated twice');
  return decodeCompact(inflated);
}

/** @returns {Promise<Uint8Array | string>} the package in `form` */
export async function writeSyncFile(pkg, form = 'compact') {
  if (form === 'json') return `${JSON.stringify(pkg, null, 2)}\n`;
  const bytes = await compactBytes(pkg);
  return form === 'text' ? `${SYNC_TEXT_PREFIX}${toBase64Url(bytes)}\n` : bytes;
}

/**
 * @param {Uint8Array | string} input a file's bytes, or pasted text
 * @returns {Promise<{ ok: true, value: object, form: string } | { ok: false, reason: string }>}
 */
export async function readSyncFile(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  try {
    if (isCompact(bytes)) return { ok: true, value: await readCompact(bytes), form: 'compact' };
    const text = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '').trim();
    if (text.startsWith(SYNC_TEXT_PREFIX)) return { ok: true, value: await readCompact(fromBase64Url(text.slice(SYNC_TEXT_PREFIX.length))), form: 'text' };
    if (text.startsWith('{')) {
      let value;
      try { value = JSON.parse(text); } catch { return { ok: false, reason: 'it is not valid JSON' }; }
      return { ok: true, value, form: 'json' };
    }
    return { ok: false, reason: 'it is not a sync package (a .coasync file, COASYNC1: text, or JSON)' };
  } catch (e) {
    if (e instanceof CompactError) return { ok: false, reason: e.message };
    throw e;
  }
}
