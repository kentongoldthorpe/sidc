// The recovery copy (D51): the open workbook's latest state, kept in this browser's storage after
// every change and after every save, so a closed tab, a crash or a deleted file loses nothing. It is a
// safety net, never the record: the workbook file is. One copy (the last workbook worked on).
//
//   read() → { fileName, projectName, savedAt, changedAt, dirty, project } | null
//   write(entry) → { ok: true } | { ok: false, reason }      clear()
export const RECOVERY_KEY = 'coa-builder-recovery-v1';

/** @param {() => Storage|null|undefined} getStorage a function: reading localStorage can throw */
export function createRecoveryStore(getStorage) {
  const storage = () => { try { return getStorage() ?? null; } catch { return null; } };
  return {
    read() {
      try {
        const raw = storage()?.getItem(RECOVERY_KEY);
        if (!raw) return null;
        const entry = JSON.parse(raw);
        return entry && typeof entry === 'object' && entry.project?.format === 'coa-builder/project' ? entry : null;
      } catch { return null; }
    },
    write(entry) {
      const s = storage();
      if (!s) return { ok: false, reason: 'this browser\'s storage is blocked, so no recovery copy is kept: save often' };
      try { s.setItem(RECOVERY_KEY, JSON.stringify(entry)); return { ok: true }; } catch {
        return { ok: false, reason: 'this browser\'s storage is full, so the recovery copy is out of date: save now' };
      }
    },
    clear() { try { storage()?.removeItem(RECOVERY_KEY); } catch { /* nothing kept anyway */ } },
    /** Keep a recovery copy that cannot be opened (under RECOVERY_KEY-unopened), rather than lose it. */
    setAside() { try { const s = storage(); const raw = s?.getItem(RECOVERY_KEY); if (raw) { s.setItem(`${RECOVERY_KEY}-unopened`, raw); s.removeItem(RECOVERY_KEY); } } catch { /* nothing to keep */ } },
  };
}
