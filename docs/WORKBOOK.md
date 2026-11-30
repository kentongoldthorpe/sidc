# The workbook

Decision D51. **The app is the engine; the workbook is the work.** Everything a project holds (COAs
with their units and lines, threat models, unit templates, weather, critical values, the marking, the
area of operations, slide settings, transfer records, and the versions sync needs) is kept in one
Excel workbook (`.xlsx`). The app keeps nothing of its own: open the workbook, work, save it. Carry
it on a USB stick, mail it, back it up, open it in Excel. Any copy of the app, from a file, a server
or the command line, opens it the same way.

## In the app

The header shows the open workbook's file name, and **● Changes not saved** until it is saved.

**Workbook** section:

| | |
|---|---|
| **Save** (Ctrl+S) | Writes the workbook. In Chrome and Edge, over the file that was opened (the browser asks once for permission). In Firefox and Safari, which do not let a page write files, it downloads a copy named with the DTG (`IRON_301742ZNOV26.xlsx`): keep the newest. |
| **Save as…** | Writes it under another name or place. |
| **Open workbook…** | Opens a workbook. If its tabs were edited outside the app, the edits are listed first (below). |
| **New workbook** | Starts an empty one. |
| **Rename** | The project's name (the workbook's title). |
| **Export project file / Open project file…** | The same project as plain JSON (`docs/PROJECT-FORMAT.md`), for other systems and the command line. |

Before anything replaces unsaved changes (Open, New, closing the tab), the app asks.

### The recovery copy

This browser keeps a copy of the last workbook worked on, updated within a second of every change and
after every save. When the app starts it carries on from that copy, saying so ("Resumed from this
browser's recovery copy"). So a closed tab, a crash, or a workbook deleted by mistake loses nothing.
It is a safety net, not the record: it is one copy per browser (the last workbook), and it is lost if
the browser's data is cleared. If the browser's storage is blocked or full, the Workbook section says
so: save often.

One recovery copy is kept per browser: with two tabs open, it is the one changed last. Work in one
tab at a time, or save both.

Browser storage belongs to the browser *and* to how the app was opened: `coa-builder.html` opened from
a file and the app at `http://localhost:8080/` keep separate recovery copies. The workbook is what moves
between them.

### Work saved before workbooks

Earlier versions kept COAs in the browser's storage (or, with `serve.ps1`, as files in `data/`). That
work is not lost: the Workbook section lists it under **Saved before workbooks**, project by project;
**Bring in** opens one as a workbook to save. The earlier copy is left as it was. It is listed only
where it was saved: open the app the same way as before (the same address, or `serve.ps1`).

## The tabs

| Tab | Holds | Edit in Excel? |
|---|---|---|
| `README` | What the file is, the marking, when it was saved, how to use it | No |
| `COAs` | One row per COA: `coa` (name), `description`, `version` (the fingerprint, as on paper), counts, `id` | Name and description; a row without an id is a new COA |
| `Units` | One row per unit: `coa`, `sidc`, `lat`, `lng`, `mgrs`, `label`, the text modifiers, `facing`, `hvt` (X), `id` | Yes |
| `Lines` | One row per line, area, ring or sector: `coa`, `label`, `kind` (PL BDY AXIS RTE LN OBJ AA EA AREA RING SECT), `side` (F H N U), `color`, `annotation`, `points` (grids separated by `;`; a ring or sector: its centre), `radius`, `minRadius`, `bearing`, `arc`, `id` | Yes |
| `Weapons` | The weapons of each unit | No: edit them in the app |
| `Forecast` | Weather periods, by `forecast`, in the weather CSV columns (`docs/WEATHER-IMPORT.md`) | Yes |
| `Light` | Light data, by `forecast` | Yes |
| `AO` | The area of operations: one row per corner, in order: `name`, `point`, `mgrs`, `lat`, `lng` | Yes: a corner's grid (or lat and lng), add or delete corners; no rows: no AO |
| `_data` (hidden) | The project file itself, in chunks, and a hash of each tab as written | **No** |

Threat models, unit templates, critical values and slide settings travel in `_data`: edit them in the
app. Every tab is printed with the marking at the top and bottom of each page.

### Editing the tabs

- **Change a cell**: only the cells you change are applied. A unit whose name you change keeps its
  exact position, weapons and details. A grid you type is placed at the centre of its square, as
  anywhere in the app.
- **Add a row**: leave its `id` empty. A unit needs `sidc` and a grid (`mgrs`) or `lat` and `lng`. A
  row naming a COA that is not there yet adds that COA.
- **Delete a row**: the item is removed.
- Move a unit to another COA by changing its `coa`.
- A grid or position cell takes what the app's typed points take: `18S UJ 2348 0648`, `38.89, -77.04`,
  `38.89N 77.04W`, degrees-minutes-seconds.
- Do not change `id`s, rename the tabs or their columns, or edit `_data`.

On opening, every edited tab is compared with what the app wrote, and the changes are listed COA by
COA (grids before and after, items added and removed) and forecast by forecast. **Open and apply**
applies them: each COA as one revision with a record of it (`kind: edit`, the file name, the version
before and after, counts), which undo puts back; each edited forecast replaced by its rows. **Open
without these edits** opens the workbook as the app last saved it. Every problem is named by tab, row
and column (`Units, row 7, column mgrs: …`), and a workbook with problems opens nothing.

A workbook saved again by Excel or LibreOffice without changes opens with no edits: numbers are
compared at the 15 significant digits spreadsheets keep.

### A workbook made by hand

A workbook with no `_data` tab (made in Excel, or from another system) is read as all new: its
`Units`, `Lines`, `COAs`, `Forecast`, `Light` and `AO` tabs, with the columns above, become a project in
one go. Save it from the app to get the full workbook.

## On the command line

`tools/coa-cli.mjs` takes a workbook wherever it takes a project file, with the edits in its tabs
applied, and writes one when the output name ends `.xlsx`:

```bash
node tools/coa-cli.mjs convert IRON.xlsx IRON.json
node tools/coa-cli.mjs list IRON.xlsx
node tools/coa-cli.mjs apply IRON.xlsx coa1.coasync --out IRON.xlsx
```

## How it is built

- `src/adapters/files/xlsx.js` reads and writes `.xlsx` with no dependencies (the zip and XML here;
  deflate by the platform's CompressionStream). Checked against files written by openpyxl and saved
  by LibreOffice.
- `src/adapters/files/workbook.js` maps a project file to the tabs and back (`workbookSheets`,
  `planWorkbook`); `workbook-apply.js` applies a plan through the app's messages (`coa.restore` with
  a transfer, `weather.import`).
- `src/adapters/ui/workbook-session.js` holds the open workbook (file, unsaved changes, the recovery
  copy) and starts each workbook in a fresh engine: the application over memory (`main.js`).
- The application core is unchanged: it still sees one storage port, now memory, filled from the
  workbook.
