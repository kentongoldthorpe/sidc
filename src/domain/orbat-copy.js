// Copying units within an order of battle (D101): one unit, or a unit with everything under it,
// renamed by replacing a piece of text in the names. "2-21" → "6-21" turns 2-21 CA BN, 1/2-21 and
// 1/1/2-21 into 6-21 CA BN, 1/6-21 and 1/1/6-21. Units are matched by name everywhere (placing,
// roll-ups, task organisation), so a copy must not share a name with a unit already there.

const key = (s) => String(s ?? '').trim().toLowerCase();

/** The unit and every unit under it (by higher formation), in the list's order. */
export function unitWithSubordinates(units, unitId) {
  const top = units.find((u) => u.id === unitId);
  if (!top) return [];
  const names = new Set([key(top.label)]);
  const picked = new Set([top.id]);
  // A unit joins when its higher formation is already in: repeat until nothing more joins (order in the list is free).
  for (let grew = true; grew;) {
    grew = false;
    for (const u of units) {
      if (picked.has(u.id) || !u.label || !names.has(key(u.modifiers?.higherFormation))) continue;
      picked.add(u.id); names.add(key(u.label)); grew = true;
    }
  }
  return units.filter((u) => picked.has(u.id));
}

/** The piece of a unit's name most likely to change in a copy: "2-21" of "2-21 CA BN", all of "1/2-21". */
export const copyFindGuess = (label) => String(label ?? '').trim().split(/\s+/)[0] ?? '';

/**
 * @param {object[]} units the order of battle's units
 * @param {string} unitId the unit to copy
 * @param {{ find: string, replace: string, withSubordinates?: boolean }} how  the text to replace in the names
 * @returns {{ ok: true, units: object[], copies: object[] } | { ok: false, problems: string[] }}
 *   units: the list with the copies after the last unit copied. A copy has no id (it gets one when saved).
 */
export function copyOrbatUnits(units, unitId, { find, replace, withSubordinates = true }) {
  const top = units.find((u) => u.id === unitId);
  if (!top) return { ok: false, problems: ['That unit is no longer in the order of battle.'] };
  const from = String(find ?? '');
  const to = String(replace ?? '').trim();
  if (!from.trim() || !to) return { ok: false, problems: ['Say what to replace in the names, and with what.'] };
  const rename = (s) => String(s ?? '').split(from).join(to);
  const originals = withSubordinates ? unitWithSubordinates(units, unitId) : [top];
  const inSet = new Set(originals.map((u) => key(u.label)));
  const copies = originals.map(({ id: _id, ...u }) => {
    const modifiers = { ...(u.modifiers ?? {}) };
    // The top copy stays under the same higher formation; below it, the copies hang from the copies.
    if (u !== undefined && _id !== top.id && inSet.has(key(modifiers.higherFormation))) modifiers.higherFormation = rename(modifiers.higherFormation);
    return { ...u, label: rename(u.label), modifiers };
  });
  const problems = [];
  const same = originals.filter((u, i) => key(copies[i].label) === key(u.label)).map((u) => u.label || '(no name)');
  if (same.length) problems.push(`"${from}" is not in the name of: ${same.slice(0, 6).join(', ')}${same.length > 6 ? ` and ${same.length - 6} more` : ''}. Their copies would have the same name.`);
  const taken = new Set(units.map((u) => key(u.label)));
  const clash = copies.filter((c, i) => key(c.label) !== key(originals[i].label) && taken.has(key(c.label))).map((c) => c.label);
  if (clash.length) problems.push(`Already in the order of battle: ${clash.slice(0, 6).join(', ')}${clash.length > 6 ? ` and ${clash.length - 6} more` : ''}.`);
  const seen = new Set();
  const twice = copies.filter((c) => (seen.has(key(c.label)) ? true : (seen.add(key(c.label)), false))).map((c) => c.label);
  if (twice.length) problems.push(`Two copies would be called the same: ${[...new Set(twice)].slice(0, 6).join(', ')}.`);
  if (problems.length) return { ok: false, problems };
  const last = Math.max(...originals.map((u) => units.indexOf(u)));
  return { ok: true, units: [...units.slice(0, last + 1), ...copies, ...units.slice(last + 1)], copies };
}
