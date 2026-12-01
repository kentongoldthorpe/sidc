// Fuzzy matching for the dropdown search (D57). Pure: no DOM.
//
// A query is words; each word must be found in the text, as it is (best) or with letters in order and
// gaps between ("arm ar" finds "Armor/Armored", "adb" finds "Air Defense Battalion"). Matches at the
// start of a word, initials ("fa": Field Artillery) and letters next to each other score higher. A
// word not in the text may be in the option's group or code (searched after the text, scoring less):
// "fires mortar", "121100".

const isWordStart = (text, i) => i === 0 || /[^a-z0-9]/.test(text[i - 1]);

/** One word against one text: { score, marks } or null. */
function matchWord(word, text) {
  const at = text.indexOf(word);
  if (at >= 0) {
    // At the start of a word: best. Inside a word ("fa" in "infantry"): less than initials ("Field Artillery").
    const start = isWordStart(text, at);
    return { score: (start ? 140 : 40) + word.length * 4 + (at === 0 ? 20 : 0) - Math.min(at, 40) * 0.25, marks: [...word].map((_, k) => at + k) };
  }
  // Letters in order: prefer each letter at the start of a word, else the next one along.
  const marks = [];
  let from = 0;
  let score = 0;
  for (const ch of word) {
    let i = -1;
    for (let j = from; j < text.length; j += 1) {
      if (text[j] !== ch) continue;
      if (i < 0) i = j;
      if (isWordStart(text, j) && (marks.length === 0 || j > marks.at(-1))) { i = j; break; }
      if (marks.length && j === marks.at(-1) + 1) { i = j; break; }
    }
    if (i < 0) return null;
    score += (marks.length && i === marks.at(-1) + 1 ? 6 : 0) + (isWordStart(text, i) ? 10 : 0) - Math.min(i - from, 20) * 0.5;
    marks.push(i);
    from = i + 1;
  }
  const initials = marks.every((m) => isWordStart(text, m)); // "fa" → Field Artillery
  return { score: 10 + score + (initials ? 60 : 0), marks };
}

/**
 * @param {string} query @param {string} text @param {string} [extra] the group and code, searched after the text
 * @returns {{ score: number, marks: number[] } | null} marks: positions in `text` to highlight
 */
export function fuzzyMatch(query, text, extra = '') {
  const words = String(query ?? '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { score: 0, marks: [] };
  const t = String(text ?? '').toLowerCase();
  const x = String(extra ?? '').toLowerCase();
  let score = 0;
  const marks = new Set();
  for (const word of words) {
    const inText = matchWord(word, t);
    if (inText) { score += inText.score; inText.marks.forEach((m) => marks.add(m)); continue; }
    const inExtra = x ? matchWord(word, x) : null;
    if (!inExtra) return null;
    score += inExtra.score / 3;
  }
  return { score, marks: [...marks].sort((a, b) => a - b) };
}

/** When the best match is a strong one (a word found as typed), weaker ones under this share of it are noise. */
const STRONG = 100;
const KEEP_SHARE = 0.25;

/**
 * Items that match, best first (equal scores keep their order). With no query, all of them as they are.
 * When something matches strongly, matches far weaker than it (letters scattered through a long name)
 * are left out.
 * @template T @param {string} query @param {T[]} items @param {(item: T) => [string, string?]} fields text, extra
 * @returns {{ item: T, marks: number[] }[]}
 */
export function fuzzyFilter(query, items, fields) {
  if (!String(query ?? '').trim()) return items.map((item) => ({ item, marks: [] }));
  const found = items
    .map((item, i) => { const [text, extra] = fields(item); const m = fuzzyMatch(query, text, extra); return m && { item, marks: m.marks, score: m.score, i }; })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const best = found[0]?.score ?? 0;
  const floor = best >= STRONG ? best * KEEP_SHARE : -Infinity;
  return found.filter((f) => f.score >= floor).map(({ item, marks }) => ({ item, marks }));
}
