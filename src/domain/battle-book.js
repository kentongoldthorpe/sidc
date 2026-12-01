// Reading a battle book (D64): the text of its pages, with positions (PDF.js, adapters/files/pdf-text.js),
// as organisation charts and equipment tables. Pure: works on { s, x, y, size } items (PDF points, y up).
//
// An organisation chart labels each symbol with two lines, its name over its parent's type ("REC" over
// "CA-Bn"), and an echelon mark above and to the left ("•••"). That mark is what tells a label from body
// text. An equipment table has "Equipment" and "Personnel" headings; each row is a name and a count.
//
//   parseOrgChart(items)  → { title, top, units: [{ name, parent, echelon, x, y }] } | null
//   parseToePage(items)   → { title, equipment: [{ name, count }], personnel } | null
//   buildOrbat(chart, { name, number, dictionary, toes }) → { units, types, unknown }

export const ECHELON_MARKS = Object.freeze({ XX: 'div', X: 'bde', '|||': 'rgt', '||': 'bn', '|': 'coy', '•••': 'plt', '••': 'sec', '•': 'sqd', Ø: 'team' });
export const ECHELON_CODES = Object.freeze({ team: '11', sqd: '12', sec: '13', plt: '14', coy: '15', bn: '16', rgt: '17', bde: '18', div: '21' });
const NOISE = /^(UNCLASSIFIED|POC:.*)$/;
// The marking, the POC line and the page number (a number at the foot of the page).
const clean = (items) => items.map((i) => ({ ...i, s: String(i.s).trim() })).filter((i) => i.s && !NOISE.test(i.s) && !(i.y < 25 && /^\d{1,3}$/.test(i.s)));

/** The page's title: its largest text (the slide title). */
export function pageTitle(items) {
  const list = clean(items);
  const max = Math.max(0, ...list.map((i) => i.size ?? 0));
  return list.filter((i) => (i.size ?? 0) === max).sort((a, b) => b.y - a.y || a.x - b.x).map((i) => i.s).join(' ').replace(/\s+-\s+/g, '-').replace(/\s+/g, ' ').trim();
}

/** An organisation chart: two-line labels with an echelon mark; the topmost is the unit the chart is of. */
export function parseOrgChart(items) {
  const list = clean(items);
  const marks = list.filter((i) => i.s in ECHELON_MARKS);
  const words = list.filter((i) => !(i.s in ECHELON_MARKS) && (i.size ?? 10) < 14);
  const used = new Set();
  const units = [];
  for (const name of [...words].sort((a, b) => b.y - a.y || a.x - b.x)) {
    if (used.has(name)) continue;
    const parent = words.find((p) => !used.has(p) && p !== name && Math.abs(p.x - name.x) <= 3 && name.y - p.y >= 6 && name.y - p.y <= 12);
    if (!parent) continue;
    const mark = marks.find((m) => m.y - name.y >= 8 && m.y - name.y <= 22 && name.x - m.x >= 0 && name.x - m.x <= 30);
    if (!mark) continue; // body text, not a chart label
    used.add(name); used.add(parent);
    units.push({ name: name.s, parent: parent.s, echelon: ECHELON_MARKS[mark.s], x: name.x, y: name.y });
  }
  if (units.length < 3) return null;
  const top = [...units].sort((a, b) => b.y - a.y)[0];
  return { title: pageTitle(items), top, units };
}

/** An equipment table: the rows under "Equipment", up to the "Personnel" column; the personnel TOTAL. */
export function parseToePage(items) {
  const list = clean(items);
  const eq = list.find((i) => i.s === 'Equipment');
  const pers = list.find((i) => i.s === 'Personnel' && Math.abs(i.y - (eq?.y ?? -99)) <= 3);
  if (!eq || !pers) return null;
  const left = eq.x - 70;
  const split = pers.x - 50;
  const rows = new Map();
  for (const i of list) {
    if (i.y >= eq.y - 2 || i.x < left || i.x >= split) continue;
    const row = Math.round(i.y);
    const key = [...rows.keys()].find((y) => Math.abs(y - row) <= 2) ?? row;
    rows.set(key, [...(rows.get(key) ?? []), i]);
  }
  const equipment = [];
  for (const [, cells] of [...rows].sort((a, b) => b[0] - a[0])) {
    const sorted = cells.sort((a, b) => a.x - b.x);
    const count = sorted.at(-1);
    const name = sorted.slice(0, -1).map((c) => c.s).join(' ').trim();
    if (name && /^\d+$/.test(count.s) && name.toUpperCase() !== 'TOTAL') equipment.push({ name, count: Number(count.s) });
  }
  const total = list.find((i) => i.s === 'TOTAL' && i.x >= split);
  const totalCount = total ? list.find((i) => Math.abs(i.y - total.y) <= 2 && i.x > total.x && /^\d+$/.test(i.s)) : null;
  return { title: pageTitle(items), equipment, personnel: totalCount ? Number(totalCount.s) : null };
}

/** The dictionary key of a chart unit: its name and its parent's type ("4|CA-Bn"). */
export const unitKey = (u) => `${u.name}|${u.parent}`;
const shortType = (t) => t.replace(/-/g, ' ').toUpperCase();

/**
 * An order of battle from a chart, named the way the staff names it: battalions numbered left to right
 * ("2-21 CA BN"), their units "<name>/<battalion>-<number>" ("4/2-21"), a unit whose parent is the
 * chart's own unit (the HQ) "<name>/<order of battle name>".
 * @param {{ name: string, number: string, dictionary: Record<string, { sidc?: string, toe?: string }>, toes?: Record<string, { equipment, personnel }> }} o
 * @returns {{ units: object[], types: object[], unknown: string[] }} types: the unit types its units name (one per equipment page, D66);
 *   unknown: dictionary keys with no symbol
 */
export function buildOrbat(chart, { name, number, dictionary = {}, toes = {} }) {
  const { top } = chart;
  const rest = chart.units.filter((u) => u !== top);
  const battalions = rest.filter((u) => u.parent === top.parent && u.echelon === childEchelon(chart)).sort((a, b) => a.x - b.x);
  const unknown = new Set();
  const symbolOf = (u) => {
    const sidc = dictionary[unitKey(u)]?.sidc;
    if (!sidc) { unknown.add(unitKey(u)); return null; }
    const code = ECHELON_CODES[u.echelon];
    return code && /^\d{20}/.test(sidc) ? `${sidc.slice(0, 8)}${code}${sidc.slice(10)}` : sidc;
  };
  // A kind of unit with an equipment page is a unit type (D66), named after the page: its units name
  // it and carry no equipment of their own, so correcting the page's table once corrects them all.
  const types = new Map();
  const typeOf = (u) => {
    const title = dictionary[unitKey(u)]?.toe ?? '';
    const toe = toes[title];
    const sidc = dictionary[unitKey(u)]?.sidc;
    if (!toe || !sidc) return {};
    const typeName = title.slice(0, 60);
    if (!types.has(typeName)) types.set(typeName, { name: typeName, sidc, details: { ...(toe.equipment.length ? { equipment: toe.equipment } : {}), ...(toe.personnel ? { strength: `${toe.personnel} pers` } : {}), reference: `Battle book p.${toe.page ?? '?'}: ${title}`.slice(0, 200) } });
    return { template: typeName };
  };
  const unit = (u, label, higher, info) => ({ label: label.slice(0, 30), sidc: symbolOf(u), modifiers: { ...(higher ? { higherFormation: higher } : {}), additionalInformation: info.slice(0, 50) }, ...typeOf(u) });
  const units = [unit(top, name, '', `${top.name} ${top.parent}`)];
  battalions.forEach((b, i) => {
    const bn = `${i + 1}-${number} ${shortType(b.name)}`;
    units.push(unit(b, bn, name, b.name));
    for (const c of rest) {
      if (c === b || battalions.includes(c) || c.parent === top.parent) continue;
      if (nearest(battalions, c) !== b) continue;
      units.push(unit(c, `${c.name}/${i + 1}-${number}`, bn, `${c.name} ${c.parent}`));
    }
  });
  // Units under the chart's own unit that are drawn in a column (the HQ under the brigade).
  for (const c of rest) if (c.parent === top.parent && !battalions.includes(c)) units.push(unit(c, `${c.name}/${name}`, name, `${c.name} ${c.parent}`));
  return { units, types: [...types.values()], unknown: [...unknown] };
}

/** The echelon of the chart's own units (one below the top's): the commonest among units naming the top's type. */
function childEchelon(chart) {
  const counts = new Map();
  for (const u of chart.units) if (u !== chart.top && u.parent === chart.top.parent) counts.set(u.echelon, (counts.get(u.echelon) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'bn';
}
const nearest = (columns, u) => columns.reduce((best, c) => (Math.abs(c.x - u.x) < Math.abs(best.x - u.x) ? c : best), columns[0]);

/**
 * A whole book: its organisation charts and its equipment pages (a title used twice gets " (2)").
 * @param {{ number: number, items: object[] }[]} pages
 * @returns {{ charts: { page: number, title: string, type: string, chart: object }[], toes: Record<string, { page: number, equipment, personnel }> }}
 */
export function readBook(pages) {
  const charts = [];
  const toes = {};
  for (const { number, items } of pages) {
    const toe = parseToePage(items);
    if (toe && toe.equipment.length) {
      let title = toe.title || `Page ${number}`;
      for (let n = 2; title in toes; n += 1) title = `${toe.title} (${n})`;
      toes[title] = { page: number, equipment: toe.equipment, personnel: toe.personnel };
      continue;
    }
    const chart = parseOrgChart(items);
    if (chart) charts.push({ page: number, title: chart.title, type: `${chart.top.name} ${chart.top.parent}`, chart });
  }
  return { charts, toes };
}
