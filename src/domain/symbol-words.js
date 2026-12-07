// A unit's symbol in plain words (D125): "hostile armor platoon", "friendly mech infantry company hq".
// Nobody types a 20-digit symbol code from memory, and a table cell has no picker. The words are a
// short fixed list, not a guess: a word that is not on it is named, never passed over.
//
//   symbolFromWords(text) → { ok: true, sidc } | { ok: false, reason }
//   SYMBOL_WORDS          → the lists, for a hint or a choice list
//
// Side (one): friendly, hostile (enemy), neutral, unknown. Size (optional): team … division.
// Kind (optional; none: a plain frame): infantry, mech infantry, armor, recon, antitank, artillery,
// sp artillery, rocket artillery, mortar, air defense, engineer, aviation, signal, medical,
// maintenance, supply. "hq" marks a headquarters. Codes are MIL-STD-2525D land units (symbol set 10).

const SIDES = Object.freeze({ friendly: '3', friend: '3', blue: '3', hostile: '6', enemy: '6', red: '6', neutral: '4', unknown: '1' });
const SIZES = Object.freeze({
  team: '11', crew: '11', squad: '12', section: '13', platoon: '14', plt: '14', detachment: '14',
  company: '15', coy: '15', battery: '15', btry: '15', troop: '15', battalion: '16', bn: '16', squadron: '16',
  regiment: '17', regt: '17', group: '17', brigade: '18', bde: '18', division: '21', div: '21',
});
/** Kind phrase → [entity (6 digits), modifier 1 (2 digits)]. Longer phrases are tried first. */
const KINDS = Object.freeze({
  'mechanized infantry': ['121102', '00'], 'mech infantry': ['121102', '00'], 'mech': ['121102', '00'], 'motorized infantry': ['121104', '00'], 'motorized rifle': ['121104', '00'],
  infantry: ['121100', '00'], rifle: ['121100', '00'],
  armor: ['120500', '00'], armour: ['120500', '00'], armored: ['120500', '00'], tank: ['120500', '00'],
  reconnaissance: ['121300', '00'], recon: ['121300', '00'], scout: ['121300', '00'], cavalry: ['121300', '00'],
  antitank: ['120400', '00'], 'anti-tank': ['120400', '00'], 'anti tank': ['120400', '00'], antiarmor: ['120400', '00'],
  'sp artillery': ['130301', '00'], 'self-propelled artillery': ['130301', '00'], 'self propelled artillery': ['130301', '00'],
  'rocket artillery': ['130300', '41'], mlrs: ['130300', '41'], rocket: ['130300', '41'],
  'field artillery': ['130300', '00'], artillery: ['130300', '00'], arty: ['130300', '00'],
  mortar: ['130800', '00'], 'air defense': ['130100', '00'], 'air defence': ['130100', '00'], ada: ['130100', '00'],
  engineer: ['140700', '00'], engr: ['140700', '00'], aviation: ['120600', '00'], helicopter: ['120600', '00'],
  signal: ['111000', '00'], medical: ['161300', '00'], maintenance: ['161100', '00'], supply: ['163400', '00'],
});
const HQ = Object.freeze(['hq', 'headquarters']);
const KIND_PHRASES = Object.keys(KINDS).sort((a, b) => b.split(' ').length - a.split(' ').length || b.length - a.length);

export const SYMBOL_WORDS = Object.freeze({
  sides: Object.freeze(['friendly', 'hostile', 'neutral', 'unknown']),
  sizes: Object.freeze(['team', 'squad', 'section', 'platoon', 'company', 'battalion', 'regiment', 'brigade', 'division']),
  kinds: Object.freeze(['infantry', 'mech infantry', 'motorized infantry', 'armor', 'recon', 'antitank', 'artillery', 'sp artillery', 'rocket artillery', 'mortar', 'air defense', 'engineer', 'aviation', 'signal', 'medical', 'maintenance', 'supply']),
});
const HINT = `write a side (${SYMBOL_WORDS.sides.join(', ')}), a kind (${SYMBOL_WORDS.kinds.join(', ')}), a size (${SYMBOL_WORDS.sizes.join(', ')}) and hq if it is one: "hostile armor platoon"; or a 20-digit code`;

/** Does this look like words for a symbol (not a code)? */
export const isSymbolWords = (text) => /^[a-z]/i.test(String(text ?? '').trim());

/** @returns {{ ok: true, sidc: string } | { ok: false, reason: string }} */
export function symbolFromWords(text) {
  let rest = ` ${String(text ?? '').toLowerCase().replace(/[,/]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  let kind = null;
  for (const phrase of KIND_PHRASES) {
    if (!rest.includes(` ${phrase} `)) continue;
    if (kind) return { ok: false, reason: `names two kinds ("${kind}" and "${phrase}"): ${HINT}` };
    kind = phrase;
    rest = rest.replace(` ${phrase} `, ' ');
  }
  let side = null;
  let size = null;
  let hq = false;
  for (const word of rest.trim().split(' ').filter(Boolean)) {
    if (word in SIDES) { if (side && SIDES[side] !== SIDES[word]) return { ok: false, reason: `names two sides ("${side}" and "${word}")` }; side = word; }
    else if (word in SIZES) { if (size && SIZES[size] !== SIZES[word]) return { ok: false, reason: `names two sizes ("${size}" and "${word}")` }; size = word; }
    else if (HQ.includes(word)) hq = true;
    else return { ok: false, reason: `"${word}" is not a word for a symbol: ${HINT}` };
  }
  if (!side) return { ok: false, reason: `does not say whose it is: ${HINT}` };
  const [entity, modifier1] = kind ? KINDS[kind] : ['000000', '00'];
  return { ok: true, sidc: `100${SIDES[side]}100${hq ? '2' : '0'}${size ? SIZES[size] : '00'}${entity}${modifier1}00` };
}
