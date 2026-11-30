// Opening and saving the workbook file (D51). Where the browser lets a page write a file the person
// chose (Chrome and Edge, also from file://: the File System Access API), Save writes over the
// workbook that was opened, after asking once. Elsewhere (Firefox, Safari) Open uses a file input and
// Save downloads a copy, named with the date-time group so the newest is plain to see.
const TYPES = [{ description: 'Excel workbook', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }];
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * @param {{ win: Window, download: (blob: Blob, name: string) => Promise<void>|void, dtg: () => string }} options
 */
export function createFileAccess({ win, download, dtg }) {
  const pickers = typeof win.showOpenFilePicker === 'function' && typeof win.showSaveFilePicker === 'function';
  const cancelled = (e) => e?.name === 'AbortError';
  return {
    /** Save writes over the opened file (true), or downloads a copy (false). */
    inPlace: pickers,
    /** @returns {Promise<{ bytes: Uint8Array, name: string, handle: object } | null>} null: cancelled, or no picker (use a file input) */
    async pickOpen() {
      if (!pickers) return null;
      try {
        const [handle] = await win.showOpenFilePicker({ types: TYPES, excludeAcceptAllOption: false, multiple: false });
        const file = await handle.getFile();
        return { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name, handle };
      } catch (e) { if (cancelled(e)) return null; throw e; }
    },
    /**
     * @param {Uint8Array} bytes @param {{ fileName: string, handle?: object|null, as?: boolean }} options
     * @returns {Promise<{ fileName: string, handle: object|null, how: 'written'|'downloaded' } | null>} null: cancelled
     */
    async save(bytes, { fileName, handle = null, as = false }) {
      const blob = new Blob([bytes], { type: XLSX_MIME });
      if (!pickers) {
        const name = `${fileName.replace(/\.xlsx$/i, '').replace(/_\d{6}Z[A-Z]{3}\d{2}$/, '')}_${dtg()}.xlsx`;
        await download(blob, name);
        return { fileName: name, handle: null, how: 'downloaded' };
      }
      try {
        let target = as ? null : handle;
        if (target && typeof target.queryPermission === 'function' && (await target.queryPermission({ mode: 'readwrite' })) !== 'granted'
          && (await target.requestPermission({ mode: 'readwrite' })) !== 'granted') target = null;
        if (!target) target = await win.showSaveFilePicker({ suggestedName: fileName, types: TYPES });
        const writable = await target.createWritable();
        await writable.write(blob);
        await writable.close();
        return { fileName: target.name ?? fileName, handle: target, how: 'written' };
      } catch (e) { if (cancelled(e)) return null; throw e; }
    },
  };
}
