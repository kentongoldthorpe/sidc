// A unit's task and purpose (D126), kept as D68 wrote them when a threat model is placed: one line
// at the head of the unit's notes, "Task: … . Purpose: … .". Pure text: nothing new is stored, so
// every file and exchange format that carries notes carries them.
//
//   taskPurposeOf(notes)                    → { task, purpose }   ('' where none)
//   withTaskPurpose(notes, { task, purpose }) → the notes with that line set (or taken out)

const LINE = /^(?:Task: (.+?)\.)?\s*(?:Purpose: (.+)\.)?$/;
const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
const headOf = (notes) => {
  const [first = '', ...rest] = String(notes ?? '').split('\n');
  const m = first.trim() ? LINE.exec(first.trim()) : null;
  return m && (m[1] || m[2]) ? { task: m[1] ?? '', purpose: m[2] ?? '', rest: rest.join('\n') } : { task: '', purpose: '', rest: String(notes ?? '') };
};

/** @returns {{ task: string, purpose: string }} */
export function taskPurposeOf(notes) {
  const { task, purpose } = headOf(notes);
  return { task, purpose };
}

/** The one line: "Task: X. Purpose: Y." ('' when neither). */
export const taskPurposeLine = ({ task = '', purpose = '' }) => [clean(task) ? `Task: ${clean(task)}.` : '', clean(purpose) ? `Purpose: ${clean(purpose)}.` : ''].filter(Boolean).join(' ');

/** @returns {string} the notes with the task and purpose line first (replacing the one there), the rest kept */
export function withTaskPurpose(notes, { task = '', purpose = '' }) {
  return [taskPurposeLine({ task, purpose }), headOf(notes).rest].filter((x) => x !== '').join('\n');
}
