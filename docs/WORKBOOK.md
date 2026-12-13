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

## The sheets

Sheets are named by a convention (D52), so the name says what a sheet holds, and a sheet added in
Excel by that name adds what it names when the workbook is opened.

| Sheet | Holds | Edit in Excel? |
|---|---|---|
| `README` | What the file is, the marking, when it was saved, the convention | No |
| `COAs` | The index: every COA and layer: `name`, `sheet` (its sheet name), `type` (COA or layer), `slides` (a layer: on slides and overlays, yes or no), `description`, `version` (the fingerprint, as on paper), counts, then for a situation template `threat model`, `play`, `phase`, `anchor`, `bearing`, `positions` (D68, D70), `id` | Name, description, type, slides; anchor, bearing, positions; a new row adds a COA or layer, or places a situation template |
| `AO` | The area of operations: one row per corner: `name`, `point`, `mgrs`, `lat`, `lng` | Yes; no rows: no AO |
| `Types` | Unit types (D66): `name`, `sidc`, `equipment`, `hvt`, `id`. A unit of an order of battle naming one in its `type` column has its equipment | Yes; a new row adds a type, a deleted row removes it |
| `ORBAT_<NAME>` | An order of battle, e.g. `ORBAT_21_APC`: units with no position: `label`, `sidc`, `higherFormation`, `additionalInformation`, `staffComments`, `quantity`, `hvt`, `type`, `equipment` (the unit's own: `ZBL-08 IFV x14; QW-18 x6`), `id` | Yes |
| `Threats` | Threat models (D67): `name`, `sheet`, `description`, `facing` (degrees: 0 the front faces up, 90 right), `units`, `id` | Name, description, facing; a new row adds one |
| `TM_<NAME>_zones` | A threat model's zones, front to back, then its lanes, left to right: `axis` (zone or lane), `name`, `size` (metres), `part of` (the zone or lane a part belongs to), `id` | Yes |
| `TM_<NAME>_units` | Its units: `label`, `sidc`, `zone`, `lane`, `task`, `purpose`, `hvt`, `higherFormation` (the unit it is under; another unit's name attaches it there), `x`, `y` (metres, for a unit in no zone), `id` | Yes |
| `Threat COAs` | Each threat model's COAs (D70): `model`, `name`, `rank` (most likely, most dangerous, other), `who`, `what`, `when`, `where`, `why`, `how`, `end state`, `id` | Yes; a new row adds one (removing one is done in the app) |
| `Phases` | A threat COA by phase: one row per change: `model`, `coa`, `phase`, `time`, `unit`, `zone`, `lane`, `x`, `y`, `task`, `purpose`, `out` | Yes |
| `<NAME>_units` | A COA's (or a layer's) units: **the ORBAT columns, in the same order**, then `task`, `purpose` (D126: kept as the first line of the unit's notes; a short task is also written beside the symbol), `mgrs`, `lat`, `lng`, `facing`, `direction`, `dtg`, `id` | Yes |
| `<NAME>_line` | Lines: `label`, `kind` (PL BDY AXIS RTE LN, AOA avenue of approach, MC mobility corridor: its two points are the width across the gap, and `annotation` may carry a size typed by hand: XX, X, II, I or `...`; tactical tasks SCR screen, GRD guard, COV cover, BLK block, FIX fix, DSR disrupt, DLY delay, WDR withdraw, CATK counterattack, ABF attack by fire, SBF support by fire, AMB ambush, BP battle position (left flank then right flank as the defender faces his front; `annotation` I, II, X, XX or `...` marks its unit's size on the front edge): the first point is the unit or one flank, the last where the task takes effect or the other flank), `side` (F H N U), `color`, `annotation`, `points` (grids separated by `;`), `id` | Yes |
| `<NAME>_polygon` | Areas: kind OBJ AA EA AREA NAI TAI; the same columns without `annotation` | Yes |
| `<NAME>_point` | Points: kind CP (checkpoint) DP (decision point) KT (key terrain) CTP (contact point) PT; `mgrs` or `lat` and `lng` | Yes |
| `<NAME>_ring` | Range rings and sectors: `center` (a grid), `radius` in metres; sectors `bearing`, `arc`, `minRadius` | Yes |
| `Gaps` | Gaps and assumptions (D75): `gap`, `why`, `assumption`, `status`, `id` | Yes |
| `Events` | The event matrix (D69): `nai`, `indicator`, `earliest`, `latest`, `coa`, `dp`, `notes`, `id` | Yes |
| `Weapons` | The weapons of each unit | No: edit them in the app |
| `Forecast`, `Light` | Weather, by `forecast`, in the weather CSV columns (`docs/WEATHER-IMPORT.md`) | Yes |
| `Critical values` | What the weather is rated against: one row per rule (`name`, `group`, `factor`, `amber`, `red`); rows with the same `name` are one set. Values are in the factor's own unit (°C, kt, km, ft, mm, %); for `precipitation`, the types with a comma between. A new name adds a set; a set with no rows left is removed (D139) | Yes |
| `_data` (hidden) | The project file itself, in chunks, and a hash of each sheet as written | **No** |

`<NAME>` is the COA's or layer's name in capitals with `_` for spaces (the `COAs` sheet shows each
one's): a COA's starts `COA_` (`COA_1_units`, `COA_1_ENVELOPMENT_line`), anything else is a **layer**,
the project's own graphics drawn under every COA (`EVENT_TEMP_polygon`, `EVENT_TEMP_point`,
`OBSTACLES_line`). Excel allows 31 characters in a sheet name, so a long name is shortened. A COA
always has a `_units` sheet (to paste into) and, since D124, `_line`, `_polygon` and `_point` sheets (to type control measures into); the other sheets are written when there is something on
them, and you can add them.

A threat COA's own drawn play, a threat template's lines and areas, critical values and slide settings (and a unit type's weapons and other details) travel in `_data`: edit them in the
app. Every sheet is printed with the marking at the top and bottom of each page.

### Symbols the standard has no code for

A `sidc` cell may carry the app's extension after the 20 digits (D54): `+M1:` or `+M2:` and a land
unit icon code (a custom modifier 1 or 2, drawn small), `+C:` and an icon code (drawn full size with
the unit's own, at most twice), `+T:` and up to 4 letters (text in the icon). For example
`10061000151303000000+C:120400+C:130100` is artillery combined with anti-tank and air defence, and
`10061000151100000000+T:SS` a frame with SS in it. The symbol picker writes these; you can type
them. Other systems (TAK, NVG, GeoJSON) get the code without the extension.

### From a battle book (D64)

**Orders of battle › Import from battle book (PDF)…** reads the book (about a second for 160 pages),
lists its organisation charts, and builds the order of battle of the one you pick: battalions
numbered left to right (`2-21 CA BN`), their units after them (`4/2-21`), the HQ under the brigade,
each unit's echelon from the chart. Check each kind of unit's symbol and equipment page (filled in
from before; a kind it has not seen needs a symbol once), give it a name and number, and import.

### Importing orders of battle (D56)

**Orders of battle › Import ORBAT…** adds orders of battle to the open workbook without opening
another project: pick a workbook (`.xlsx`) and every `ORBAT_<NAME>` sheet in it is read (from a
workbook saved by the app, each unit's details come too; edits made in its sheets count), or a CSV
file in the ORBAT columns (one order of battle, named after the file: `ORBAT_9_TK_BN.csv` is
`9 TK BN`). The app lists what it will do, each one **new** or **replaces** the order of battle of the
same name here, and imports on **Import**. Nothing else in the file is taken; problems are named by
sheet, row and column and nothing is imported.

### Unit types (D66)

Say what a kind of unit is once, in the `Types` sheet: a name, its symbol, its equipment
(`IFV, ZBL-08 x14; MANPAD, QW-18 x6`). In an order of battle, put that name in a unit's `type` column
and leave its `equipment` empty: the unit **is one of that type**. Its equipment is looked up from the
type whenever it is shown, added up or drawn, never copied, so:

- change the type's row and every unit of it, in every order of battle, on every COA and template, follows;
- a unit that differs (9 vehicles, not 14) gets its own `equipment`: that unit keeps it, the others follow the type;
- a blank `sidc` on a new row takes the type's symbol.

Range rings follow too, through the systems catalogue (D63). **Import ORBAT…** from another workbook
brings the types its units name with them (a type of the same name here is made the same): keep the
types and orders of battle that rarely change in one library workbook and import from it. The battle
book import (D64) makes one type per equipment page. In the app they are under **Unit types**. A sheet
saved before D66 calls the column `template`: it is read the same.

### Threat models (D67)

A threat model's laydown is typed, not drawn. In `TM_<NAME>_units`, each row is a unit and the
**zone** and **lane** it is in (their names, as in `TM_<NAME>_zones`; a part is `Zone / part`), its
**task** and its **purpose**:

| label | sidc | zone | lane | task | purpose |
|---|---|---|---|---|---|
| 6-21 REC BN | | Deep area | Lane 2 | Screen | Early warning of the main effort |
| 1/2-21 | | Frontier defense zone | Lane 1 | Block | Deny the northern approach |

- On a new row, `label` names a unit of an order of battle and `sidc` is left empty: the unit's
  symbol and higher formation are filled in. Its equipment and range rings come from the order of
  battle and its unit type by that name (D66).
- The app lays the units out in their cells; rows of the same zone and lane are placed in row order.
  Change a zone or lane cell to move a unit. No zone and lane: `x` and `y`, metres from the centre.
- `TM_<NAME>_zones` lists the zones front to back, then the lanes left to right, each with its size
  in metres. Rows that share a `part of` name are parts of that zone. Resize, rename, reorder, add.
- New sheets `TM_ATTACK_zones` and `TM_ATTACK_units` add a threat model ATTACK; so does a row in `Threats`.

### Situation templates (D68)

A situation template is a threat model laid on the map. In the `COAs` sheet it is one row:

| name | threat model | play | anchor | bearing | positions |
|---|---|---|---|---|---|
| SITTEMP 1 | Area defense | formation | 18S UJ 2500 0900 | 270 | start |

- **Place one**: add a row (no `id`) with a name, the threat model's name and the `anchor`, the grid
  its centre goes on. `bearing` is the way its front faces, in degrees from north (default 0);
  `play` is `formation` or a threat COA's name; `positions` is `start`, `end` or `endWithMoves`.
- **Move or turn it whole**: change `anchor` or `bearing`. Every unit and zone follows.
- **Fit a unit to the ground**: type its grid in the situation template's units sheet. That unit
  stays there when the template is moved, turned or changed; the others follow the template.
- **Change the threat model** (a unit's zone, its task, a zone's size, in its `TM_…` sheets): the
  situation templates laid from it follow when the workbook is opened; the list of changes says so.
- A unit's task is shown beside its symbol; its task and purpose are in its notes.

Other cells of a linked unit's row (its name, its symbol) are the template's: change them in the
threat model or the order of battle, or the next update puts them back. To take a unit out of a
situation template for good, remove it in the app (a row deleted here comes back with the next update).

### The event matrix (D69)

The `Events` sheet is the event matrix that goes with the event template (the NAIs and decision
points drawn in a layer). One row per indicator:

| nai | indicator | earliest | latest | coa | dp |
|---|---|---|---|---|---|
| NAI 1 | Engineers emplacing obstacle belts | H-48 | H+2 | Area defense | DP 1 |
| NAI 2 | Reserve moves forward | H+6 | | Mobile defense | |

- `nai` and `dp` are the labels on the map (`NAI 1` or just `1`). `coa` is the threat COA the
  indicator points to; put `;` between several.
- Times are from H-hour: `H`, `H+5`, `H-24`.
- The app keeps the rows as typed and, in **Event matrix**, lists what does not line up: an NAI or
  decision point that is not drawn, an NAI with no indicator, a COA that is not there or that no
  indicator points to, a latest before its earliest, and an NAI whose indicators point to every COA
  alike (it does not tell them apart).

### Threat COAs by phase (D70)

A threat COA is the threat model's formation with changes, phase by phase. In `Phases`, one row is
one change in one phase:

| model | coa | phase | time | unit | zone | lane | task | purpose | out |
|---|---|---|---|---|---|---|---|---|---|
| Olvana | Mobile defense | Disrupt | H-6 | 2/2-21 | Disruption zone | South | Screen | | |
| Olvana | Mobile defense | Counterattack | H+4 | RES | Battle zone | South | Counterattack | Destroy the penetration | |
| Olvana | Mobile defense | Counterattack | | 2/2-21 | | | | | X |

- A phase lists only what changes in it. It starts from the phase before; the first starts from the
  formation (the model's `TM_…_units` sheet). Units not listed stay where they were.
- `unit` is the unit's name in the threat model; `zone` and `lane` are where it goes (or `x`, `y` in
  metres); `task` and `purpose` are what it does there; `X` in `out` means it is no longer there.
- `time` is from H-hour, on any one row of the phase. Phases are in the order they first appear.
- The COA must be in `Threat COAs` (add a row there for a new one), which also holds its statement.
- Change the formation and every phase of every COA follows it.
- A situation template has a `phase` (its name, in the `COAs` sheet): change it to move the same
  units on the map to that phase. With `positions` `endWithMoves`, a unit that moved gets an arrow
  from where it was in the phase before.

### Equipment and the roll-up (D55)

An order of battle is a tree: a unit's `higherFormation` names its parent (a unit of the same order
of battle). Each unit's `equipment` is **its own only**: a battalion's is its headquarters' and
anything not in a company; each company's is its own. The app adds them up:

- In **Orders of battle**, each unit shows its total with every unit under it (the master view).
- On a COA, a unit stands for itself **and every unit under it that is not on that COA**. Put the
  battalion alone: it counts all its companies. Put one of its companies on the COA too: the
  battalion's total drops by that company's. The unit editor says what a unit's total includes.
- Exports for other systems (GeoJSON, KML, KMZ, NVG, CoT/TAK) carry those totals; the app's own files
  keep each unit's own equipment.

A COA unit counts as an order-of-battle unit when it was placed from it (**Place** remembers which, D62: renaming it keeps the link) or, for rows pasted in Excel, when it has the same name (as for **placed**).

### Task organisation: (-), (+) and headquarters (D60)

What a placed unit stands for is worked out from what is placed on that COA, so it is never out of
date:

- a battalion with **one of its companies placed on its own** is shown **(-)** (reduced): the companies
  not placed are still inside it, in its totals; you need not place them;
- a battalion with **every unit directly under it placed** is shown as its **headquarters** (the flag
  staff);
- a unit placed with a **different higher formation** (`higherFormation` on the COA, or in its units
  sheet) is **attached** to that unit for this COA: it is (+) there, and its own parent is (-).

**Orders of battle** lists each unit for the selected COA as ✓ placed, *in* the placed unit it is
inside, or ✗ missing (neither it nor any unit above it is placed). The same accounting shows in a
threat template's zone grid panel.

### Orders of battle into COAs

The first nine columns of an `ORBAT_…` sheet are the first nine of every `…_units` sheet. So: build
the order of battle in the app (its symbol picker makes the codes, modifiers included), save, then in Excel select the
ORBAT's rows (columns A to I), paste them into a COA's units sheet, and type the grids in the `mgrs`
column. Open the workbook: the new units are shown, then added. A unit's `type` names a unit
type in the project; in a COA's units sheet it fills in the symbol (when `sidc` is blank) and copies the weapons and
details.

In the app, **Orders of battle** shows the selected COA's progress: "9 of 12 placed in COA 1; not yet:
…". A COA unit with an ORBAT unit's name counts as that unit; names are unique within an order of
battle. **Place** puts an ORBAT unit on the selected COA with one click on the map.

### Editing the sheets in the app (D103)

Without Excel, use the **Sheets** workspace (beside Map, Threat models and Weather):

- Pick a sheet. Click a cell and type; **Enter** goes down, **Tab** right, **Escape** gives up the edit, **Delete** empties the cell, **Ctrl+Z** (or *Undo*) takes back the last edit.
- Type in the last row (marked **+**) or use *Add row* for a new row; leave its `id` empty. *Delete row* removes the selected row. *Move up* and *Move down* (**Alt+Up**, **Alt+Down**) change its place.
- Rows copied from a spreadsheet (or tab-separated text) paste at the selected cell; rows are added as needed.
- Changed cells are yellow, and an edited sheet has ● before its name. *Discard edits* puts the shown sheet back.
- Nothing changes until **Check and apply…**. Mistakes are listed by sheet, row and column (click one to go to the cell, marked red) and nothing is applied. Otherwise the changes are listed, as when an edited workbook is opened; *Apply* makes them. Then save the workbook (Ctrl+S).
- The `id` columns and the Weapons sheet are to read. The rules below are the same here.

### Editing the sheets

- **Change a cell**: only the cells you change are applied. A unit whose name you change keeps its
  exact position, weapons and details. A grid you type is placed at the centre of its square, as
  anywhere in the app.
- **Add a row**: leave its `id` empty. A unit needs `sidc` (or a `type`) and a grid (`mgrs`) or
  `lat` and `lng`.
- **Delete a row**: the item is removed. A sheet you delete is left alone (its items are kept).
- **Add a sheet** named by the convention: `COA_3_units` adds COA 3, `MCOO_polygon` a layer MCOO,
  `ORBAT_3_MRB` an order of battle 3 MRB.
- Move an item to another COA or layer by moving its row, id and all, to that one's sheet.
- A grid or position cell takes what the app's typed points take: `18S UJ 2348 0648`, `38.89, -77.04`,
  `38.89N 77.04W`, degrees-minutes-seconds.
- Do not change `id`s, or edit `_data`.

On opening, every edited sheet is compared with what the app wrote, and the changes are listed COA by
COA and layer by layer (grids before and after, items added and removed), order of battle by order of
battle, and forecast by forecast. **Open and apply** applies them: each COA and layer as one revision
with a record of it (`kind: edit`, the file name, the version before and after, counts), which undo
puts back; each order of battle and edited forecast replaced by its rows. **Open without these edits**
opens the workbook as the app last saved it. Every problem is named by sheet, row and column
(`COA_1_units, row 7, column mgrs: …`), and a workbook with problems opens nothing. Sheets whose names
do not follow the convention are listed and left alone.

A workbook saved again by Excel or LibreOffice without changes opens with no edits: numbers are
compared at the 15 significant digits spreadsheets keep. A workbook saved before the convention
(version 1, with `Units` and `Lines` tabs) opens with all its data; edits in its old tabs are not read.

### A workbook made by hand

A workbook with no `_data` sheet (made in Excel, or by another system) is read as all new: its sheets
named by the convention become COAs, layers and orders of battle in one go, with `Forecast`, `Light`
and `AO`. Save it from the app to get the full workbook.

## A symbol in words

A `sidc` cell takes the 20-digit symbol code, or plain words (D125): a side (`friendly`, `hostile`, `neutral`, `unknown`), a kind (`infantry`, `mech infantry`, `motorized infantry`, `armor`, `recon`, `antitank`, `artillery`, `sp artillery`, `rocket artillery`, `mortar`, `air defense`, `engineer`, `aviation`, `signal`, `medical`, `maintenance`, `supply`), a size (`team`, `squad`, `section`, `platoon`, `company`, `battalion`, `regiment`, `brigade`, `division`) and `hq` for a headquarters, in any order: `hostile armor platoon`. Only the side is required. The app stores the code and writes the code back on save.

## Systems

`Systems` is the equipment catalogue: `name`, `role` (direct, indirect, airDefence, sensor, other), `maxRange` and `minRange` in metres (or typed as `18 km`), `arc` in degrees (360: all round), `id`. A unit whose equipment names a system gets its range rings. A row without an id adds a system; a changed row changes it; a row removed deletes it (D120).

## Config

`Config` has one setting per row: `setting`, `value`, `what it does`. `classification` and `classification colour` are the marking on every slide. The other rows are the look (symbol size, labels, task letters and names, base map, shaded relief, base map opacity, MGRS grid, and the slide grid, background, legend, north arrow): written from the browser on save and taken up on open. An empty value, or a row removed, leaves that setting as the browser has it (D121).

## Field desk: as a folder of files (CSV)

In the app this is the *Field desk* group of the Workbook section. Saving writes only the files that changed and adds a row for each to `LOG.csv` (when, file, new or changed, rows before and after, rows added and removed); the app never reads the log (D119).

A workbook can also be a folder, one file per sheet (D76). Use it where there is no Excel, or to keep
a finished piece (the AO, an order of battle) as its own file.

- **Open folder…** (Workbook section) reads every `.csv` and `.xlsx` directly in the folder.
  `Gaps.csv` is the `Gaps` sheet; `ORBAT_21_BDE.csv` an order of battle; `EVENT_TEMP_polygon.csv`
  the areas of a layer EVENT TEMP: the same names and columns as the sheets above.
- An `.xlsx` in the folder brings all of its sheets. A CSV beside it is read **in place of** the
  sheet of the same name. Keep one COA Builder workbook per folder.
- What changes is shown first, and applied only when you say, as for a workbook.
- **Save as folder…** writes one CSV per sheet, and `_do not edit (app data).csv` (the project itself; a desk saved before D122 has it as `_data.csv`, read the same: do not edit
  it; with it, an edited CSV is told from what was written). Chrome and Edge write into the folder,
  and **Save** keeps writing there; other browsers download one zip to unzip.
- CSV files with no app data file and no workbook start a new project: everything in them is added.

A CSV in Notepad: the first line is the column names, then one line per row, commas between cells;
put a cell in double quotes when it contains a comma (`"IFV, ZBL-08 x14"`). Leave the `id` column
empty (or out) for a new row. Save as UTF-8.

```
gap,why,assumption,status
No times in the order,Event matrix,Leave blank until a timeline exists,RFI
"No grids for EA 1, EA 3",Situation template,Placed by eye,open
```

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
- `src/adapters/files/workbook.js` maps a project file to the sheets and back (`workbookSheets`,
  `planWorkbook`, `sheetCodes`, `readSheetName`); `workbook-apply.js` applies a plan through the app's messages (`coa.restore` with
  a transfer, `weather.import`).
- `src/adapters/ui/workbook-session.js` holds the open workbook (file, unsaved changes, the recovery
  copy) and starts each workbook in a fresh engine: the application over memory (`main.js`).
- `src/adapters/files/sheet-edits.js` holds the grid's row edits (type, insert, delete, paste), pure;
  `src/adapters/ui/views/sheets-view.js` is the Sheets workspace, over the session's `sheets()`,
  `planSheets()` and `applySheets()`.
- The application core is unchanged: it still sees one storage port, now memory, filled from the
  workbook.
