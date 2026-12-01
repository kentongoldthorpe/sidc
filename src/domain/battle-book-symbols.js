// What the labels of a battle book's organisation charts are (D64), by chart: the symbol each label
// takes ("4|CA-Bn": the 4th company of a CA-Bn) and the equipment page that lists its equipment.
// Seeded from the 21 MECH APC BDE built by hand from the Olvana battle book (docs/orbats); labels
// a chart has that are not here are asked for once in the import, and remembered in this browser.
const SS = (e) => `1006100${'0'}${e}0000000000+T:SS`;
const MECH = '10061000151211005851';
const ARMD_AT = '10061000151204005851';
export const BATTLE_BOOK_SYMBOLS = Object.freeze({
  'Medium CA-Bde': {
    'Medium|CA-Bde': { sidc: '10061000181211005851' },
    'SSB|CA-Bde': { sidc: SS('16') }, 'CA-Bn|CA-Bde': { sidc: '10061000161211005851' }, 'REC-Bn|CA-Bde': { sidc: '10061000161213005851' },
    'FA-Bn|CA-Bde': { sidc: '10061000161303000000' }, 'AD-Bn|CA-Bde': { sidc: '10061000161301020000' }, 'OSB|CA-Bde': { sidc: '10061000160000000000+T:OS' },
    'HQ|CA-Bde': { sidc: '10061000151100009800' },
    'SPLY|SSB': { sidc: '10061000151634000000' }, 'MNT|SSB': { sidc: '10061000151611000000' }, 'MED|SSB': { sidc: '10061000151613000000' }, 'UAS|SSB': { sidc: '10061000151219000000' },
    '1|CA-Bn': { sidc: MECH, toe: 'Rifle Company (Medium)' }, '2|CA-Bn': { sidc: MECH, toe: 'Rifle Company (Medium)' }, '3|CA-Bn': { sidc: MECH, toe: 'Rifle Company (Medium)' },
    '4|CA-Bn': { sidc: ARMD_AT, toe: 'Anti-armor, Wheeled (Medium)' },
    '5|CA-Bn': { sidc: '10061000151303000000+C:120400+C:130100', toe: 'Firepower Company (Medium)' },
    'REC|CA-Bn': { sidc: '10061000141213005851' }, 'SSC|CA-Bn': { sidc: SS('15') },
    '1|REC-Bn': { sidc: '10061000151213005851' }, '2|REC-Bn': { sidc: '10061000151213005851' }, '3|REC-Bn': { sidc: '10061000151510005000' },
    '4|REC-Bn': { sidc: '10061000151219000000' }, 'SSC|REC-Bn': { sidc: SS('15') },
    '1|FA-Bn': { sidc: '10061000151303000051', toe: 'SPG, PLL-09 (122mm)' }, '2|FA-Bn': { sidc: '10061000151303000051', toe: 'SPG, PLL-09 (122mm)' }, '3|FA-Bn': { sidc: '10061000151303000051', toe: 'SPG, PLL-09 (122mm)' },
    '4|FA-Bn': { sidc: '10061000151303004151', toe: 'MRL, Type 90B (122mm)' }, '5|FA-Bn': { sidc: ARMD_AT, toe: 'Anti-armor, Wheeled (FA Bde) (2)' },
    'UAS|FA-Bn': { sidc: '10061000151219000000' }, 'SSC|FA-Bn': { sidc: SS('15') }, 'TAP|FA-Bn': { sidc: '10061000141303006700' },
    '1|AD-Bn': { sidc: '10061000151301010051', toe: 'AA, ZBL-08 (35mm)' }, '2|AD-Bn': { sidc: '10061000151301010051', toe: 'AA, ZBL-08 (35mm)' }, '3|AD-Bn': { sidc: '10061000151301010051', toe: 'AA, ZBL-08 (35mm)' },
    '4|AD-Bn': { sidc: '10061000151301020051', toe: 'SHORAD, HQ-17A' }, 'SSC|AD-Bn': { sidc: SS('15') },
    'EN|OSB': { sidc: '10061000151407000900' }, 'EW|OSB': { sidc: '10061000151505000000', toe: 'Electronic Warfare Company' },
    'CML|OSB': { sidc: '10061000151401000700' }, 'C&C|OSB': { sidc: '10061000151110000000' }, 'SEC|OSB': { sidc: '10061000151417000000' }, 'SSC|OSB': { sidc: SS('15') },
  },
});

/** A chart's dictionary: its own entries, then (to check) any other chart's for the same label. */
export function dictionaryFor(chartType, saved = {}) {
  const base = { ...(BATTLE_BOOK_SYMBOLS[chartType] ?? {}), ...(saved[chartType] ?? {}) };
  const guesses = {};
  for (const [type, entries] of Object.entries({ ...BATTLE_BOOK_SYMBOLS, ...saved })) {
    if (type === chartType) continue;
    for (const [k, v] of Object.entries(entries)) if (!(k in base) && !(k in guesses)) guesses[k] = { ...v, guess: type };
  }
  return { ...guesses, ...base };
}
