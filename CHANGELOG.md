# Changelog

## Unreleased

- **Attach a unit in a threat model's table** (D85): the `TM_<NAME>_units` sheet has a `higherFormation` column. Type another unit's name there and the unit is attached to it for the model: that unit shows (+), its own parent (-).
- **Range rings on and off by type of fires** (D84): checkboxes for air defence, indirect fires, direct fires, and sensors and other, in the Layers section and at the bottom left of the threat-model canvas. One choice for both, remembered per browser; nothing is removed.
- **Range rings by colour, with a caption** (D83): air defence is blue, indirect fires red, direct fires orange. Each ring says what it is from and how far it reaches (`1/7-21 · PLL-09 (122mm) · 18 km`) in small subdued text of its own colour; direct fires fainter still. On the map, the threat-model canvas and slides.
- The 21 MECH APC BDE order of battle goes **down to platoon** (180 units): the combat, reconnaissance, fires and air defence companies have their platoons, so a battalion's threat model can place platoons and a brigade's can split a company (the UAS company's two platoons). The battle book gives equipment by company, so each split is an assumption, said in the platoon's notes; every company, battalion and brigade total is unchanged (`docs/orbats/README.md`).
- **Hide the labels on the map, layer by layer** (D82): in the Layers section each layer has a *Labels* checkbox, one more covers the selected COA's own units and graphics, and one the name on the area of operations. Off, units are drawn as the symbol alone and graphics without their names; nothing is removed.
- **Strength of an order of battle** (D81): type a percentage in the Orders of battle panel and every unit's equipment is reduced evenly: each count rounded to the nearest whole number, never below 1. The panel says what it came to. The units keep their full numbers, so the strength can be changed or cleared.
- **Type the forecast in from the weather page, row for row** (D80): the Weather board has a grid with the page's rows in the page's order and a day per pair of columns (0600, 1800). Each cell is typed as it reads on the page (`W 2 kt`, `3 - 17 kt`, `16407.03 m`, `27.41 in/Hg`, `58°F | 44°F`, a dash for no ceiling); the weather picture is a choice. A cell that cannot be read is marked and named. What is kept reads back the same way.
- **A forecast typed as the weather page shows it** (D79): the forecast CSV (and the workbook's Forecast sheet) now reads a unit after the number (`17045.08 m`, `93%`, `26.99 in/Hg`), a gust range (`4 - 15 kt`: 15), `Trace`, a compass wind (`NW`), and `0600` / `1800` as the two periods of a day. New values: **dew point** (`dew_f` / `dew_c`) and **pressure** (`pressure_inhg`, or hPa / mb). The board and slide show the wind as `NW 315`.
- **Temperatures in °F** (D78): the weather board has a °F / °C switch (°F unless changed, remembered per browser). The forecast table, the period form, the critical values (shown and typed), the reasons on the effects matrix and the weather slide all follow it. The data is still kept in °C, so files do not change; a forecast CSV may give `temp_max_f` and `temp_min_f` columns as before.
- **Area of interest by rule of thumb** (D77): Map › Area of interest drafts the AOI as the area of operations pushed out by a distance, suggested from the longest enemy indirect-fire system in the orders of battle (its range from the systems catalogue, with the unit that holds it named). It is drawn as an outline labelled AOI in a layer `AOI`; change the distance and draft again, or redraw it by hand.
- **A workbook as a folder of files** (D76): **Open folder…** reads a folder where each file is one sheet: `Gaps.csv` is the Gaps sheet, `ORBAT_21_BDE.csv` an order of battle, `EVENT_TEMP_polygon.csv` a layer's areas; an `.xlsx` in the folder brings all its sheets, and a CSV beside it is read in place of the sheet of the same name. A CSV can be made and edited in Notepad, with no Excel. Changes are shown before they are applied, as for a workbook. **Save as folder…** writes one CSV per sheet (Chrome and Edge write into the folder, and Save keeps writing there; other browsers download one zip).
- **Process** (D75): a new section at the top of the panel lists the four steps of IPOE (ATP 2-01.3) as a checklist read from the project itself: an item is done when its data exists (the AO drawn, terrain drafted, the ORBAT loaded, each threat COA with its statement, phases and situation template, NAIs with indicators that tell the COAs apart). It names the one thing to do next, with **Go there**. **Gaps and assumptions** are kept in the same section and in the workbook's new `Gaps` sheet: what the order does not say, why it matters, the assumption used meanwhile, and a status.
- The 21 MECH APC BDE order of battle has a tank battalion (`4-21 TANK BN`, 44 Type-96B, as the battle book's heavy tank CA-Bn) in place of its fourth combined-arms battalion, for DESERT VICTORY; the systems catalogue has the Type-96B.
- **TAK data package, tightened** against how ATAK itself reads and writes packages: the project's layers that go on slides (the MCOO, an event template) are now sent with the COAs (in KML, KMZ, GeoJSON and NVG too), each item is its own folder in the package, the symbol code travels in both `__milsym` and `__milicon`, and drafted terrain is named by its class without a label on the map. `docs/TAK-AND-NVG-EXPORT.md` says how to load it and what does not survive the trip.
- **Zoom and framing**: *Zoom to it* for the area of operations, *Zoom* on each layer, and *Frame the area of operations* in Export, which centres the shared slide frame on the AO. The terrain legend on the map can be turned off (Terrain › Show the legend on the map).
- **Relief shading** in Terrain (D73): the loaded elevation drawn as a shaded picture under the map's lines and units, to find your way offline. **USGS topo** and **Imagery** base maps (United States, need the internet) beside the grid and OpenStreetMap.
- Terrain drafts can be held to the area of operations' outline (**Only inside the area of operations**), and local roads are drafted only from a length you set (2 km by default), joined through their junctions so a road is one line.
- **Terrain: water and roads** (D72): load USGS topo map vector sheets (one small zip per 7.5-minute sheet); the Terrain section lists the sheets your area still needs, and drafts streams, water bodies, dry lakes and roads into the MCOO layer in their own colours. The terrain legend is now on slides and printed overlays too.
- **Terrain: a draft MCOO from elevation** (D71): load a USGS 1 arc-second DEM (GeoTIFF) for an area; the ground is classed by slope for mechanized and armored forces (ATP 2-01.3: restricted from 30 %, severely restricted from 45 %), shown over the map, and drafted into a layer MCOO as areas to correct by hand. Slope only: water, vegetation and built-up areas are yours to add.
- **Threat COAs by phase** (D70): a threat COA can be the formation with exceptions, phase by phase, typed in the workbook's new `Phases` sheet (unit, zone, lane, task, purpose, or out), with its statement in `Threat COAs`. It follows the formation; a situation template has a `phase` and moving it to the next phase moves the same units, with arrows from where they were. The Threat COAs section lists a COA's phases and shows the one chosen.
- **Event matrix** (D69): one row per indicator (NAI, what would be seen, earliest and latest from H-hour, the threat COA it points to, a decision point), in the new Event matrix section or the workbook's `Events` sheet. It is listed in time order and checked against the map: NAIs and decision points named but not drawn, NAIs with no indicator, COAs nothing points to, and NAIs that do not tell the COAs apart.
- **Situation templates in the workbook** (D68): the `COAs` sheet shows what each is laid from (`threat model`, `play`), where (`anchor`) and which way (`bearing`). Add a row with a threat model and an anchor to place one; change the anchor or bearing to move or turn it whole; type a grid for one of its units and it stays there. A threat model changed in its sheets is followed by its situation templates when the workbook is opened. Placed units carry their task beside the symbol and their task and purpose in their notes.
- **Threat models in the workbook** (D67): a `Threats` index, and for each model its zones and lanes (`TM_<NAME>_zones`) and its units (`TM_<NAME>_units`) by the zone and lane they are in, with a **task** and **purpose** each. Type a zone and lane and the app lays the unit out; name an order-of-battle unit on a new row and its symbol is filled in. Task and purpose can also be typed beside each unit in the zone grid panel.
- **Unit types** (D66): say what a kind of unit is once (name, symbol, equipment) in the new `Types` sheet or under Unit types; an order-of-battle unit that names it in its `type` column has that equipment, looked up, not copied: change the type and every unit, total and range ring follows, and a unit's own equipment is an override. Importing orders of battle from another workbook brings their types; the battle-book import makes one type per equipment page. (The ORBAT column `template` is now `type`; old sheets are read the same.)
- **Coverage on the zone grid** (D65): the panel names units outside air defence and key points (key terrain, DPs, objectives, NAIs/TAIs) out of fires range, offers each air defence and fires unit the cell where it covers the most (*Move there*), or places them all at once (*Place all for coverage*), never uncovering more than it covers.
- **Import from a battle book (PDF)** (D64) in Orders of battle: pick the PDF, pick one of its organisation charts (all 58 in the Olvana book), name it; each kind of unit gets its symbol and its equipment page (filled in for the medium CA brigade, set once for others and remembered), and the whole order of battle is imported in a second.
- **Systems (equipment catalogue)** (D63): each system's role and range gives range rings to every unit whose equipment names it, on the map, the threat canvas, slides and overlays, with no weapons typed in; a battalion standing for its companies shows their systems' rings. Import the battle book's catalogue from `docs/orbats/olvana-systems.csv`; the panel names equipment it does not cover yet.
- A unit placed from an order of battle remembers which unit it is (D62): rename it on the COA and it still counts as placed, with its roll-up and (-)/(+). Units pasted in Excel are matched by name as before; a name used in two orders of battle is flagged.
- **Task organisation** (D60): a unit with some of its units placed on their own is drawn (-), with all of them its headquarters; a unit given another higher formation on a COA is attached there, (+). Orders of battle tracks every unit as placed, inside a placed unit, or missing; the unit editor and the zone grid panel say the same. Drawn on the map, slides, overlays and the threat canvas, and sent to other systems.
- **Resizable tools panel** (D61), remembered per workspace (the threat workspace starts wider); the zone grid panel shows a line per zone or lane, with collapsible groups.
- **Zone grid for threat models** (D59): lay a template out as zones front to back (ATP 7-100.3's five defensive zones by default) crossed by lanes; rename, resize, split, reorder and turn them; put order-of-battle units (with the units under them) in a cell, arranged on the cell's own grid. Build it facing the way it will lie; placed on the map it lands centred on your point, its zones as areas and its lanes as boundaries.
- The 21 MECH APC BDE order of battle (`docs/orbats`) checked symbol by symbol against the battle book's chart: the HQ (with its top bar) is directly under the brigade, supply is the plain bar, AD guns and missiles and CML's C as drawn there. The picker lists Supply (163400, D58).
- **Search in every dropdown** (D57): click a dropdown or start typing in it, and a search box narrows the list by fuzzy matching ("air def", initials like "fa", a group like "fires", or a code like "121100"); arrow keys and Enter choose.
- **Import ORBAT…** (D56) in Orders of battle: adds the orders of battle from any workbook (its `ORBAT_` sheets) or a CSV to the open project, each shown as new or replacing the one of the same name.
- **Equipment roll-up** (D55): each unit holds only its own equipment (an `equipment` column in ORBAT and units sheets, `ZBL-08 IFV x14; QW-18 x6`, and a field in the unit and ORBAT editors). Orders of battle show each unit's total with the units under it; on a COA a unit counts the units under it that are not placed themselves, so placing a company takes it off its battalion. Exports to other systems carry the totals.
- **Custom modifiers and combined icons** (D54): for symbols the standard has no code for, any unit icon can be a custom modifier 1 or 2 (drawn small), up to two icons can be combined at full size (artillery with anti-tank and air defence), and up to 4 letters drawn in the icon (SS, OS). Written into the symbol code (`…+C:120400+C:130100`), so they travel with it into the workbook and orders of battle; other systems get the standard code.
- **Symbol picker** (D53): every part of a symbol code from lists, in the unit, unit template, threat model and order-of-battle editors: identity, symbol set, echelon or mobility, HQ / task force / dummy, the entity (with a search), **modifiers 1 and 2** by category, standard, context and status. The lists come from the MIL-STD-2525D tables. A code can still be typed or pasted.
- **Layers, orders of battle, points** (Epic 8, D52): layers of the project's own graphics (an event template, obstacles) drawn under every COA; checkpoints, decision points, key terrain, NAIs and TAIs; orders of battle placed on COAs with a "placed" check. The workbook's sheets are named by convention (`ORBAT_21_APC`, `COA_1_units`, `EVENT_TEMP_polygon`…): copy ORBAT rows into a COA's sheet and fill in the grids; add a sheet to add a COA, layer or ORBAT.
- The area of operations takes points pasted as people copy them (one line with `;`, N/S/E/W, degrees-minutes-seconds, GeoJSON or WKT from a GIS), as typed lines and areas do; the workbook has an `AO` tab.
- **The workbook holds the work** (D51): open, save and carry one `.xlsx`; the app keeps nothing but a recovery copy. Its tabs (COAs, Units, Lines, Forecast, Light) can be edited in Excel; the edits are shown before they are applied. Work saved in the browser before is offered for bringing in. The command-line tool reads and writes workbooks.
- **Opens from a file:** double-click `coa-builder.html`; no server needed (D50).
- Sync between copies of a COA: small packages merged with every clash shown; `tools/coa-cli.mjs` (Epic 7, D49).

## 0.2.0 — 2026-11-23

First packaged release (`npm run package`).

**COAs and units**
- Create, rename, duplicate and delete COAs; the list shows the active COA, recent ones, or all.
- Units from presets (affiliation, unit type, echelon, HQ) or a typed SIDC with a live preview;
  place by typing coordinates, Pick on map, or dragging; modifiers; copy and delete several at once;
  50% transparent units.

**Lines, areas and range rings**
- Phase lines, boundaries, axes of advance, routes and lines; objectives, assembly and engagement
  areas and areas; range rings. Colour by side with an optional own colour; hostile dashed.
- Draw by clicking, or type the points; edit by dragging, inserting and removing points.

**Export and import**
- PNG slides (16:9, 4:3, 5:4) with classification banners, title, DTG, legend and full-bleed map;
  one shared frame with per-COA overrides; export all COAs.
- Data files: JSON (complete), GeoJSON (GIS), CSV (spreadsheets). Import COAs from any of them, or
  from the documented import format (`docs/IMPORT-FORMAT.md`) other systems can write.

**Safety and convenience**
- Undo / Redo per COA (Ctrl+Z, Ctrl+Shift+Z); a deleted COA can be brought back.
- Windows of the same app stay in step; a banner says when a change could not be saved;
  Back up all COAs.
- Keyboard: Delete, arrow-key nudges, Esc. Accessibility and contrast checks in the tests.
- Content-Security-Policy; labels from files are always shown as text.
- Large COAs (1000 units, 200 lines) stay quick.

**Storage**
- GeoJSON files through `serve.ps1` (PowerShell only), or browser storage. Storage format version 2
  (older files are upgraded when read).

## 0.1.0

Development snapshots before the first package.
