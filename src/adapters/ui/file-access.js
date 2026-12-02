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
  const folders = typeof win.showDirectoryPicker === 'function';
  const cancelled = (e) => e?.name === 'AbortError';
  return {
    /** Save writes over the opened file (true), or downloads a copy (false). */
    inPlace: pickers,
    /** A folder can be picked and written to (Chrome, Edge); elsewhere its files are chosen with a file input and saved as one zip. */
    folders,
    /** The files of a folder the person picks (D76). @returns {Promise<{ files: { name, bytes }[], name: string, handle: object } | null>} null: cancelled, or no picker */
    async pickFolder() {
      if (!folders) return null;
      try {
        const handle = await win.showDirectoryPicker({ mode: 'readwrite' });
        const files = [];
        for await (const entry of handle.values()) {
          if (entry.kind !== 'file' || !/\.(csv|xlsx)$/i.test(entry.name) || /^(~\$|\.)/.test(entry.name)) continue;
          const file = await entry.getFile();
          files.push({ name: entry.name, bytes: new Uint8Array(await file.arrayBuffer()) });
        }
        return { files, name: handle.name, handle };
      } catch (e) { if (cancelled(e)) return null; throw e; }
    },
    /**
     * Write a workbook's sheets as files into a folder (the one opened, or one picked); where a folder
     * cannot be written, download them as one zip.
     * @param {{ name: string, text: string }[]} sheetFiles @param {{ name: string, handle?: object|null, zip: (files) => Promise<Uint8Array> }} options
     * @returns {Promise<{ folder: string, handle: object|null, how: 'written'|'downloaded', count: number, fileName: string } | null>} null: cancelled
     */
    async saveFolder(sheetFiles, { name, handle = null, zip }) {
      if (!folders) {
        const fileName = `${name}_${dtg()}.zip`;
        await download(new Blob([await zip(sheetFiles)], { type: 'application/zip' }), fileName);
        return { folder: name, handle: null, how: 'downloaded', count: sheetFiles.length, fileName };
      }
      try {
        let target = handle;
        if (target && typeof target.queryPermission === 'function' && (await target.queryPermission({ mode: 'readwrite' })) !== 'granted'
          && (await target.requestPermission({ mode: 'readwrite' })) !== 'granted') target = null;
        if (!target) target = await win.showDirectoryPicker({ mode: 'readwrite' });
        for (const f of sheetFiles) {
          const writable = await (await target.getFileHandle(f.name, { create: true })).createWritable();
          await writable.write(new Blob([f.text], { type: 'text/csv' }));
          await writable.close();
        }
        return { folder: target.name ?? name, handle: target, how: 'written', count: sheetFiles.length, fileName: target.name ?? name };
      } catch (e) { if (cancelled(e)) return null; throw e; }
    },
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
