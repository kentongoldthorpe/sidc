// Drawing the app's symbol extension (D54; domain/sidc.js) with milsymbol: custom modifiers (a land
// unit icon drawn small in the modifier 1 or 2 place), icons combined at full size, and text in the
// icon. milsymbol builds an icon table per symbol set and style; ms.addSIDCicons adds to it. Each
// combination the app draws gets a private entity code (99xxxx, unused by the standard) whose icon is
// the entity's own plus the extras; the symbol is drawn with that code in place of the entity.
// Nothing private is stored or exported: the code a unit keeps is the standard one plus its extension.
import { standardSidc, sidcExtras, hasExtras } from '../../domain/sidc.js';

const SMALL = 0.45;       // a custom modifier's size, against a full icon
const SHIFT = 30;         // and how far up (modifier 1) or down (modifier 2) from the middle
const PRIVATE_FIRST = 990000;
const PRIVATE_LAST = 999999;
const LAND_UNIT = '10';
const TEXT_SIZES = Object.freeze({ 1: 45, 2: 45, 3: 39, 4: 33 }); // as milsymbol's own text icons (EW, SEC, SUST)
const TEXT_MODEL = '150500'; // EW: a text icon, to copy (its colour follows the style)

const installed = new WeakMap(); // ms → its drawer

/** The drawer for this milsymbol instance (one per instance, however many renderers share it). */
export function customIconDrawer(ms) {
  if (!installed.has(ms)) installed.set(ms, createDrawer(ms));
  return installed.get(ms);
}

function createDrawer(ms) {
  const builtins = ms._iconSIDC.number.slice(); // the library's own tables, before ours
  const landTables = new WeakMap();             // icon parts (per style) → the land unit icon table
  const landIcons = (parts, std, edition) => {
    if (!landTables.has(parts)) {
      const icons = {};
      for (const f of builtins) f.call(ms, icons, {}, {}, {}, LAND_UNIT, parts, std, edition);
      landTables.set(parts, icons);
    }
    return landTables.get(parts);
  };
  // The land unit icon codes there are (to say when an extension names one that is not).
  const known = (() => {
    const probe = new Proxy({}, { get: (_, key) => (typeof key === 'string' ? key : undefined) });
    const icons = {};
    for (const f of builtins) { try { f.call(ms, icons, {}, {}, {}, LAND_UNIT, probe, true, 0); } catch { /* a table that needs real parts */ } }
    return new Set(Object.keys(icons).filter((code) => code !== '000000' && /^\d{6}$/.test(code)));
  })();

  const combos = new Map(); // "set|entity|extension" → private code
  const entries = new Map(); // private code → { set, entity, extras }
  let next = PRIVATE_FIRST;

  ms.addSIDCicons(function addCustomIcons(icons, m1, m2, bbox, set, parts, std, edition) {
    for (const [code, { set: forSet, entity, extras }] of entries) {
      if (forSet !== set) continue;
      const land = set === LAND_UNIT ? icons : landIcons(parts, std, edition);
      const small = (c, dy) => ms._translate(0, dy, ms._scale(SMALL, land[c] ?? []));
      const text = extras.text && land[TEXT_MODEL]?.[0]
        ? [{ ...land[TEXT_MODEL][0], text: extras.text, fontsize: TEXT_SIZES[extras.text.length] }] : [];
      icons[code] = [
        ...(icons[entity] ?? []),
        ...extras.combine.flatMap((c) => land[c] ?? []),
        ...text,
        ...(extras.modifier1 ? [small(extras.modifier1, -SHIFT)] : []),
        ...(extras.modifier2 ? [small(extras.modifier2, SHIFT)] : []),
      ];
      if (bbox[entity]) bbox[code] = bbox[entity];
    }
  }, 'number');

  return {
    /** Problems with the extension's icon codes, as warnings. */
    warnings(sidc) {
      const extras = sidcExtras(sidc);
      if (!extras) return ['Custom modifiers not recognised'];
      const unknown = (code, what) => (known.has(code) ? [] : [`${what} ${code} is not a land unit icon`]);
      return [
        ...(extras.modifier1 ? unknown(extras.modifier1, 'Custom modifier 1') : []),
        ...(extras.modifier2 ? unknown(extras.modifier2, 'Custom modifier 2') : []),
        ...extras.combine.flatMap((c) => unknown(c, 'Combined icon')),
      ];
    },
    /** The code milsymbol draws: a private entity for an extended code, the code itself otherwise. */
    drawable(sidc) {
      const text = String(sidc);
      if (!hasExtras(text)) return text;
      const standard = standardSidc(text);
      const extras = sidcExtras(text);
      if (!extras || !/^\d{20}(\d{10})?$/.test(standard)) return standard;
      const set = standard.slice(4, 6);
      const entity = standard.slice(10, 16);
      const key = `${set}|${entity}|${text.slice(standard.length)}`;
      if (!combos.has(key)) {
        if (next > PRIVATE_LAST) return standard; // drawn without its extras (a million combinations later)
        const code = String(next++);
        combos.set(key, code);
        entries.set(code, { set, entity, extras });
        ms._iconCache = {}; // milsymbol builds its tables again, with this one
      }
      return standard.slice(0, 10) + combos.get(key) + standard.slice(16);
    },
  };
}
