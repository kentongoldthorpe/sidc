// SIDC value object: structural rules only. Whether a well-formed SIDC names a real
// symbol is the SymbolRenderer port's job (INVALID_SIDC, COA-1.11).
//
//   2525D/E, APP-6D/E: 20 or 30 digits
//   2525C:             15 characters of A–Z, 0–9, '-' and '*'
//
// The app's own extension (D54), after a 2525D/E code only, for symbols the standard has no code for:
//   +M1:dddddd   a land unit icon (entity code), drawn small in the modifier 1 place (top)
//   +M2:dddddd   the same in the modifier 2 place (bottom)
//   +C:dddddd    a land unit icon drawn full size with the entity's (combined), at most twice
//   +T:text      up to 4 letters, digits or & / - . drawn in the icon (like EW, SEC)
// e.g. 10061000151303000000+C:120400+C:130100 (artillery with anti-tank and air defence).
// Other systems get the standard code (standardSidc); the app's files keep the extension.

const NUMERIC = /^(?:\d{20}|\d{30})$/;
const LETTER_FORM = /^[A-Z0-9*-]{15}$/;
const TOKEN = /^(M1|M2|C):(\d{6})$|^T:([A-Z0-9&/.-]{1,4})$/;
export const COMBINE_MAX = 2;

/** The standard code without the app's extension. */
export const standardSidc = (sidc) => String(sidc ?? '').split('+')[0];

/** The extension's parts: { modifier1, modifier2, combine: [], text } ('' when not set), or null if malformed. */
export function sidcExtras(sidc) {
  const [, ...tokens] = String(sidc ?? '').trim().toUpperCase().split('+');
  const extras = { modifier1: '', modifier2: '', combine: [], text: '' };
  for (const token of tokens) {
    const m = TOKEN.exec(token);
    if (!m) return null;
    if (m[3] !== undefined) { if (extras.text) return null; extras.text = m[3]; continue; }
    if (m[1] === 'C') { if (extras.combine.length >= COMBINE_MAX) return null; extras.combine.push(m[2]); continue; }
    const key = m[1] === 'M1' ? 'modifier1' : 'modifier2';
    if (extras[key]) return null;
    extras[key] = m[2];
  }
  return extras;
}

/** True when the code has an extension. */
export const hasExtras = (sidc) => String(sidc ?? '').includes('+');

/** The code with its extension in the canonical order: M1, M2, C…, T. */
export function joinSidcExtras(standard, { modifier1 = '', modifier2 = '', combine = [], text = '' } = {}) {
  return standard
    + (modifier1 ? `+M1:${modifier1}` : '') + (modifier2 ? `+M2:${modifier2}` : '')
    + combine.filter(Boolean).map((c) => `+C:${c}`).join('') + (text ? `+T:${text}` : '');
}

/** @returns {{ value: string } | { problems: {field:string, reason:string}[] }} trimmed, upper-cased, extension in canonical order */
export function parseSidc(raw, field = 'sidc') {
  if (typeof raw !== 'string') return { problems: [{ field, reason: 'must be a string' }] };
  const sidc = raw.trim().toUpperCase();
  if (sidc === '') return { problems: [{ field, reason: 'must not be blank' }] };
  const standard = standardSidc(sidc);
  if (!NUMERIC.test(standard) && !LETTER_FORM.test(standard)) {
    return { problems: [{ field, reason: 'must be 20 or 30 digits (2525D/E) or 15 characters A-Z 0-9 - * (2525C)' }] };
  }
  if (!hasExtras(sidc)) return { value: sidc };
  if (!NUMERIC.test(standard)) return { problems: [{ field, reason: 'custom modifiers (+M1, +M2, +C, +T) go only after a 20- or 30-digit code' }] };
  const extras = sidcExtras(sidc);
  if (!extras) {
    return { problems: [{ field, reason: `has an extension that is not +M1:, +M2: or +C: with a 6-digit icon code, or +T: with up to 4 letters; M1, M2 and T at most once, C at most ${COMBINE_MAX} times` }] };
  }
  if (extras.modifier1 && standard.slice(16, 18) !== '00') return { problems: [{ field, reason: 'sets modifier 1 twice: digits 17-18 and +M1 (set the digits to 00)' }] };
  if (extras.modifier2 && standard.slice(18, 20) !== '00') return { problems: [{ field, reason: 'sets modifier 2 twice: digits 19-20 and +M2 (set the digits to 00)' }] };
  return { value: joinSidcExtras(standard, extras) };
}
