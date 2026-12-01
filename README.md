# COA Builder

Build Courses of Action (COAs): named collections of military unit symbols (SIDC, MIL-STD-2525 / APP-6)
placed on a map. Plain HTML, CSS and JavaScript with no build step and no dependencies. Leaflet and
milsymbol are vendored in `vendor/`.

> **Status:** usable end to end in the browser, with every tool in one left panel (COAs, Units, Map
> sections; collapse what you don't need; COAs show the active one, recent ones, or all): create, rename, duplicate and delete COAs; add units
> from a symbol picker over the MIL-STD-2525D tables (identity, symbol set, entity, echelon, HQ, modifiers 1 and 2; and custom modifiers, combined icons and text for symbols the standard lacks) or a typed SIDC with live preview; place them by
> typing coordinates or "Pick on map"; edit, drag and delete them; tick several to copy them (within the
> COA or to another) or delete them together. Export PNG slides from the Export section (classification bars, title, DTG, map, legend; 16:9, 4:3 or 5:4). Draw phase lines, boundaries, axes,
> routes, objectives and other areas, and range rings in **Lines & areas**. Save COAs as JSON, GeoJSON or CSV
> (Export → Data file) and bring them back, or files from other systems, with **Import COAs…**.
> **Back up all COAs** (COAs section) saves everything in one file; if saving ever fails, a banner says so.
> **Undo / Redo** (header, Ctrl+Z / Ctrl+Shift+Z) work per COA; a deleted COA can be brought back with Undo.
> Keyboard: **Delete** removes the selected unit or line, **arrow keys** nudge it (Shift: further), **Esc** closes the editor;
> lines and rings can also be added from typed coordinates (Lines & areas → Or type the points).
> **Snap** (on the map and the template canvas) puts points on existing points, on the grid, or at 15°/45°/90°
> from the last point; hold **Alt** to place freely. On the canvas it also sets the grid spacing (50 m to 10 km).
> **Map → MGRS grid** draws the Military Grid Reference System (100 km down to 100 m lines as you zoom) and shows the
> MGRS reference under the pointer; grid snapping then uses it. Positions can be typed as MGRS grids anywhere
> (unit editor, Or type the points, imports with an `mgrs` column or field).

## Where your work is saved

**In a workbook (`.xlsx`) that you save** (D51, [`docs/WORKBOOK.md`](docs/WORKBOOK.md)). The app itself
keeps nothing: open a workbook (**Workbook → Open workbook…**), work, and save it (**Save**, Ctrl+S). The
header shows the file and **● Changes not saved** until it is saved. The workbook opens in Excel too, and
edits made there are shown before they are applied. Its sheets are named by a convention (`ORBAT_21_APC`, `COA_1_units`,
`EVENT_TEMP_polygon`…): build an order of battle in the app, copy its rows into a COA's sheet in Excel, fill in the grids.

The browser keeps a **recovery copy** of the last workbook (in case the tab closes or the file is lost),
and the app carries on from it when it starts. It is a safety net, not the record.

Work saved in the browser (or by `serve.ps1` in `data/`) before workbooks is listed in the Workbook section
under **Saved before workbooks**: bring it in, then save it as a workbook.

## Run it

**No server: open `coa-builder.html`.** Double-click it in the app's folder (it needs the `vendor`
and `css` folders beside it). Nothing to install, and no PowerShell or Python. Your work is in the
workbook you save.

A server works the same way, if you prefer one:

| You have | Run | Then open |
|---|---|---|
| **Windows (PowerShell only)** | double-click `serve.cmd`, or `powershell -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1` | http://localhost:8080/ |
| PowerShell 7 (`pwsh`), any OS | `pwsh -File ./serve.ps1` | http://localhost:8080/ |
| Python 3 (macOS, Linux) | `python3 serve.py` | http://localhost:8080/ |

Opened from the file:

- The recovery copy belongs to the browser *and* to how the app was opened (`coa-builder.html` and
  http://localhost:8080/ each have their own). The workbook is what carries the work. Work saved in
  the browser before workbooks is offered only where it was saved: open the app the same way as before
  to bring it in.
- `coa-builder.html` and `coa-builder.js` are generated from `index.html` and `src/` (browsers do not
  load ES modules from `file://`, so `coa-builder.js` is all of `src/` as one classic script). After
  changing `src/`, run `npm run build:file`; the tests fail until it is done. A `git pull` brings them
  up to date.
- Checked in Chromium (Chrome, Edge). The map tiles need the internet, as always.

Prefer `serve.ps1` or `serve.py` over `python3 -m http.server`: they tell the browser not to cache, so
after a `git pull` a normal reload always runs the new code. (`http.server` lets the browser keep old files,
which can mix old and new code until a hard reload, Cmd/Ctrl+Shift+R.)

`serve.ps1` options: `-Port 8081` uses another port, and `-Root <folder>` serves another folder. It listens on
`localhost` only, never serves dot-files (such as `.git`) or anything outside its folder, and stops with
Ctrl+C.

**Scripting from the console:** the app client is available as `coaBuilder.client`, e.g.
`await coaBuilder.client.ask('coa.list')`. Every message is listed in `docs/ARCHITECTURE.md`.

## Test it

| What | How |
|---|---|
| Core, adapters, architecture rules | `npm test` (or `node --test`): Node 20+, no install |
| `serve.ps1` | Included in `npm test` when PowerShell is available (`pwsh` on PATH, or set `PWSH=<path>`); skipped otherwise |
| UI (in a real browser) | Start a server, then open http://localhost:8080/tests/browser/ |
| UI (headless) | `npm run test:browser`: serves the repo itself and uses Playwright's Chromium if Playwright is installed; otherwise it says how to run the specs in a browser |

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): ports & adapters, UML diagrams, and every message at every boundary.
- [`CHANGELOG.md`](CHANGELOG.md) and [`docs/RELEASE-CHECKLIST.md`](docs/RELEASE-CHECKLIST.md): what changed, and how to test and package a release (`npm run package` → a zip for an offline machine).
- [`docs/UI-STYLE.md`](docs/UI-STYLE.md): the panel's building blocks (groups, segmented choices, buttons, hints) and their rules.
- [`docs/IMPORT-FORMAT.md`](docs/IMPORT-FORMAT.md): the import file format for systems that produce COAs, with a JSON Schema and examples in [`docs/import/`](docs/import/).
- [`docs/WORKBOOK.md`](docs/WORKBOOK.md): the workbook (`.xlsx`) that holds the work: its tabs, editing them in Excel, the recovery copy.
- [`docs/SYNC.md`](docs/SYNC.md): syncing copies of a COA with small packages (a file, or text to paste), merged with every clash shown; and `tools/coa-cli.mjs` to do it from a terminal.
- [`docs/PHOTO-UNDERLAY.md`](docs/PHOTO-UNDERLAY.md): tracing a photo or scan placed under the map by its grids.
- [`docs/OVERLAYS.md`](docs/OVERLAYS.md): printing a COA at map scale (1:25 000 to 1:100 000) to lay over the paper map.
- [`docs/WORKSHEETS.md`](docs/WORKSHEETS.md): printable unit, line and change worksheets, and typing them back in.
- [`docs/CHANGE-SHEETS.md`](docs/CHANGE-SHEETS.md): version fingerprints, change sheets, and updating a COA from a file with a preview.
- [`docs/ANALOG-DIGITAL-WORKFLOW.md`](docs/ANALOG-DIGITAL-WORKFLOW.md): how planning moves between paper and the app with the least re-entry and no loss of data (worksheets, transfer points, read-back).
- [`docs/EPIC-COA-BUILDER.md`](docs/EPIC-COA-BUILDER.md): the plan, stories, decisions and risks.
- [`vendor/README.md`](vendor/README.md): vendored library versions and licenses.
