# Data dictionary

Every record COA Builder keeps, with its fields, types and units, and the files that carry it to
other systems (Epic 5). Automated tests check each table below against the fields the code
accepts, so this page cannot drift from the app.

**Conventions everywhere**

- **Positions** on the map are WGS 84 decimal degrees `{ lat, lng }` (−90…90, −180…<180). In
  GeoJSON they are `[longitude, latitude]` (RFC 7946). Wherever a position goes **in** (messages,
  JSON and CSV imports, the editors), an MGRS grid may be given instead, `{ mgrs: "18S UJ 2348 0648" }`:
  it is stored as the centre of the square it names, and shown back as typed. Exports add `mgrs`
  beside the coordinates (CSV column, GeoJSON/KML/NVG field, TAK remarks).
- **Template positions** are metres `{ x, y }` from the template's reference point; `+y` is the
  direction of attack and `+x` is to its right. They have no place on the earth until a play is
  placed (D30), so they travel in JSON, not GeoJSON or KML.
- **Bearings and facings** are degrees clockwise from true north (on the map) or from the direction
  of attack (in a template), 0 to <360.
- **Distances and ranges** are metres; weather uses the units named in its field names
  (`windSpeedKt`, `visibilityKm`, `ceilingFt`).
- **Times** are ISO 8601 UTC (`2026-11-24T21:05:00.000Z`); weather dates are `YYYY-MM-DD` with
  periods `0000-1200` / `1200-2400`, light times `HHMM`; slides and headers also give the DTG
  (`242105ZNOV26`).
- **Symbol codes** (`sidc`) are MIL-STD-2525D/E or APP-6D/E (20 or 30 digits) or 2525C (15
  characters). After a 20- or 30-digit code, the app's extension may follow (D54): `+M1:` or `+M2:` and a land unit icon code (a custom modifier, drawn small), `+C:` and an icon code (combined at full size, at most twice), `+T:` and up to 4 characters (text in the icon), e.g. `10061000151303000000+C:120400+C:130100`.
  Exports for other systems (CoT, NVG, GeoJSON, KML) carry the standard code; GeoJSON and KML add
  `sidc_app` with the extension.
- **Ids** are text, unique within their collection; `revision` counts saved changes (optimistic
  concurrency).
- **Every exported file carries a header** (below) with the classification marking.

## Export header

Written into every data file the app exports: JSON and GeoJSON as a `header` object, CSV as its
first line (`# MARKING // project // exported DTG // application // format vN`). Importers accept
it and do not store it.

| Field | Type | Notes |
|---|---|---|
| `classification` | text | The project's classification marking, as on slides |
| `classificationColor` | `#rrggbb` | The marking's banner colour |
| `project` | text | The project the data came from |
| `exportedAt` | ISO time | When the file was written |
| `dtg` | text | The same moment as a DTG |
| `application` | text | `COA Builder <version>` |
| `format` | text | The file format, e.g. `coa-builder/import`, `geojson`, `csv` |
| `formatVersion` | integer | The version of that format |
| `versions` | list | Optional: `{ coa, fingerprint }` for each COA in the file: the version it was made from (E6-3). CSV writes them as `# version <COA>: <fingerprint>` lines |

## Project

Carried in: the project file (`docs/PROJECT-FORMAT.md`).

| Field | Type | Notes |
|---|---|---|
| `id` | text | `default`, or `p` and up to 11 lower-case letters or digits |
| `name` | text | 1–120 characters |
| `revision` | integer | 0 for the Default project until it is renamed |
| `createdAt` | ISO time | |
| `updatedAt` | ISO time | |

## Settings

One per project. Carried in: the project file.

| Field | Type | Notes |
|---|---|---|
| `revision` | integer | |
| `frame` | object or null | The shared slide frame `{ aspect: 16:9 \| 4:3 \| 5:4, center: { lat, lng }, width (degrees of longitude), rotation? (true bearing at the top of the slide, more than 0 and less than 360; absent is north up, D110) }` |
| `legend` | object, optional | The slide legend as customised (D113): `{ hidden: text[] (rows left out, by their text), added: [{ text, color (#rrggbb), mark: line \| dashed \| area \| point }] }`. Absent when nothing is customised |
| `marking` | object | `{ text (≤ 80), color: #rrggbb }`: the classification banner |
| `ao` | object | Optional: the area of operations (E6-6) `{ name (≤ 60), points: 3–200 positions }`, a polygon; items outside it are flagged, never refused |

## COA

A course of action on the map, including situation templates placed from a threat play.
Carried in: COA JSON (`docs/IMPORT-FORMAT.md`), GeoJSON v2 (`docs/GEOJSON-EXPORT.md`), KML and KMZ
(`docs/KML-EXPORT.md`), TAK data packages and NVG (`docs/TAK-AND-NVG-EXPORT.md`), CSV (units), the weapons CSV, PNG slides, storage files (GeoJSON schema
v4), the project file.

| Field | Type | Notes |
|---|---|---|
| `id` | text | |
| `name` | text | 1–120 characters |
| `description` | text | ≤ 2000 characters; a placed SITTEMP holds the COA statement here |
| `createdAt` | ISO time | |
| `updatedAt` | ISO time | |
| `revision` | integer | |
| `frame` | object | Optional: this COA's own slide frame |
| `layer` | object | Only on a layer (Epic 8, D52): `{ slides }`. A layer holds the project's own graphics (an event template, obstacles) and is drawn under every COA; `slides: false` keeps it off slides and printed overlays |
| `source` | object | Only on a placed COA: `{ threatModelId, play, anchor: { lat, lng }, bearing, positions: start \| end \| endWithMoves, modelRevision, excluded: [link keys] }` (D30) |
| `transfers` | list | Optional: up to 50 records of updates from files (E6-3): `{ at, file?, basedOn?, from, to, added, changed, removed, enteredBy?, checkedBy? }`, `from` and `to` being version fingerprints; a sync (Epic 7) adds `kind: sync`, `base`, `head` (tree roots) and `conflicts`; edits from a workbook's tabs (D51) are `kind: edit` with the workbook's file name |
| `symbols` | list | Units (below) |
| `graphics` | list | Lines, areas, rings and sectors (below) |

## Unit

A unit on a map COA (also called a symbol). Carried in: COA JSON, GeoJSON v2 (a Point with flat
fields: `weapon1_name` …), KML/KMZ, a CoT marker in a TAK package, an NVG point, CSV (one row; weapons and details need JSON or GeoJSON), the weapons CSV
(one row per weapon), storage, slides.

| Field | Type | Notes |
|---|---|---|
| `id` | text | |
| `sidc` | text | Symbol code |
| `position` | `{ lat, lng }` | |
| `label` | text | ≤ 30 characters, the unique designation |
| `modifiers` | object | Text modifiers (below) |
| `facing` | degrees | Optional: the way the unit faces; its weapons' arcs point this way |
| `hvt` | boolean | Optional: high-value target (D23) |
| `weapons` | list | Optional: up to 20 weapons (below), drawn as range rings or sectors (D28) |
| `details` | object | Optional: reference details (below) |
| `orbatRef` | text | Optional: the id of the order-of-battle unit it is (set by **Place**, D62): it stays that unit when renamed; a unit without one is matched by its label |
| `link` | object | Only on a placed unit: `{ key: "unit:<template unit id>", moved?: true }` (D30) |

### Modifiers

| Field | Type | Notes |
|---|---|---|
| `higherFormation` | text | ≤ 50 |
| `additionalInformation` | text | ≤ 50 |
| `staffComments` | text | ≤ 50 |
| `dtg` | text | ≤ 50, shown as written |
| `quantity` | text | up to 9 digits |
| `reinforcedReduced` | text | `(+)`, `(-)` or `(±)`: reinforced, reduced, both (2525 field F). Usually not stored: worked out on each COA from what is placed (D60) |
| `direction` | degrees | direction of movement, 0 to <360 |

### Weapon

A value copied into each unit (and template unit, and unit template), not a reference.

| Field | Type | Notes |
|---|---|---|
| `name` | text | 1–60 |
| `role` | text | `direct`, `indirect`, `airDefence`, `sensor` or `other`; sets the colour |
| `maxRange` | metres | > 0, ≤ 5 000 000 |
| `minRange` | metres | optional, < `maxRange` |
| `arc` | degrees | > 0, ≤ 360 (360 = all round), centred on the unit's facing |

### Details

| Field | Type | Notes |
|---|---|---|
| `strength` | text | ≤ 50 |
| `equipment` | list | up to 50 `{ name (1–60), count (0–100 000) }`: the unit's **own** (D55); totals with the units under it are computed (`orbat.strength`). In the workbook: `NAME xN; …` |
| `reference` | text | ≤ 200: where the data came from; respect its markings |
| `notes` | text | ≤ 1000 |

## Graphic

A line, area, range ring or sector on a map COA. Carried in: COA JSON, GeoJSON v2 (LineString or
Polygon; rings and sectors as geodesic polygons with their parameters), KML/KMZ, TAK drawings, NVG,
storage, slides.

| Field | Type | Notes |
|---|---|---|
| `id` | text | |
| `kind` | text | lines `phaseLine`, `boundary`, `axisOfAdvance`, `route`, `line`, `avenueOfApproach`, `mobilityCorridor` (D87), the tactical tasks `screen`, `guard`, `cover`, `block`, `fix`, `disrupt`, `delay`, `withdraw`, `counterattack`, `attackByFire`, `supportByFire`, `ambush`, `turn`, `canalize`, `contain`, `breach`, `bypass`, `clear`, `penetrate`, `isolate`, `secure`, `occupy`, `retain`, `seize` (D115), `battlePosition` (D91: left flank then right flank; `annotation` may carry its unit's size) (D88: first point the unit or one flank, last point where the task takes effect or the other flank); areas `objective`, `assemblyArea`, `engagementArea`, `area`, `nai`, `tai`; points `checkpoint`, `decisionPoint`, `keyTerrain`, `contactPoint`, `point` (one point); `rangeRing`; `sector`; obstacles (D112, green whatever the side, never dashed): lines `wireObstacle`, `concertina`, area `minefield`, point `mine` |
| `side` | text | `friendly`, `hostile`, `neutral`, `unknown`: the colour |
| `label` | text | ≤ 40 |
| `annotation` | text | lines only, optional, ≤ 40: a second line of text above the line, e.g. a time or `H+2` |
| `color` | `#rrggbb` | optional, overrides the side's colour |
| `points` | list of `{ lat, lng }` | lines (2–500) and areas (3–500) |
| `center` | `{ lat, lng }` | rings and sectors |
| `radius` | metres | rings and sectors |
| `minRadius` | metres | sectors, optional |
| `bearing` | degrees | sectors: the centre line |
| `arc` | degrees | sectors: the width |
| `link` | object | only on a placed drawing: `{ key: "graphic:<id>" \| "move:<unit id>" }` |

## Threat model

A threat's doctrinal template and its COAs (IPB step 3–4). Carried in: the threat model file
(`docs/THREAT-MODEL-FORMAT.md`), the project file, template slides (PNG); a play placed on the map
is a COA and goes out as one.

| Field | Type | Notes |
|---|---|---|
| `id` | text | |
| `revision` | integer | |
| `name` | text | ≤ 120 |
| `description` | text | ≤ 4000: doctrine and tactics |
| `createdAt` | ISO time | |
| `updatedAt` | ISO time | |
| `formation` | template | `{ units: [template unit], graphics: [template graphic], grid?: zone grid }` in metres |
| `coas` | list | Threat COAs (below) |

### Threat COA

| Field | Type | Notes |
|---|---|---|
| `id` | text | |
| `name` | text | ≤ 120 |
| `rank` | text | `mostLikely`, `mostDangerous` or `other` (one of each of the first two) |
| `statement` | object | `{ who, what, when, where, why, how }`, each ≤ 1000 |
| `endState` | text | ≤ 1000 |
| `template` | template | the COA's play, in metres |

### Template unit

| Field | Type | Notes |
|---|---|---|
| `id` | text | |
| `sidc` | text | |
| `label` | text | ≤ 30 |
| `x` | metres | across the direction of attack |
| `y` | metres | along the direction of attack |
| `facing` | degrees | from the direction of attack |
| `weapons` | list | as for a unit |
| `systems` | list of ids | read only, from before M10-3: copied in as weapons |
| `hvt` | boolean | |
| `details` | object | as for a unit |
| `end` | `{ x, y }` | in a COA's play: where the unit moves to (D26) |
| `modifiers` | object | as a unit's (Modifiers above); its `higherFormation` says which unit it is under, so a unit can be attached elsewhere (D60) |
| `cell` | `{ zone, lane, slot }` | in a zone grid's cell (D59): leaf zone and lane ids, its order in the cell; `x`, `y` and `facing` then come from the grid |
| `task` | text ≤ 60 | what it does there (D67): block, screen, defend…; the workbook's `TM_<NAME>_units` sheet has it as a column |
| `purpose` | text ≤ 160 | why (D67) |

### Zone grid

A template's zones front to back crossed by lanes (D59, `src/domain/zone-grid.js`), centred on the
reference point.

| Field | Type | Notes |
|---|---|---|
| `facing` | degrees | the way its front faces in the template, clockwise from up (0 front up, 90 right); 180 more reverses it |
| `zones` | list of bands | front to back, 1 to 12 (default ATP 7-100.3: Deep area, Frontal blocking, Frontier defense, Depth defense, Rear defense) |
| `lanes` | list of bands | left to right as seen facing the front, 1 to 12 |
| `cells` | object | optional: `"<zone id>\|<lane id>": { rows, cols }` (1 to 12) a cell's own arrangement; a cell not listed is arranged to fit |

A **band** is `{ id, name (≤ 40), size }` (metres, 10 to 100 000) or `{ id, name, parts: [band] }`
(at most 8 parts, not split again; its size is theirs together). A cell is a leaf zone × a leaf lane.

## Unit template

A ready-made unit (D29), and a **unit type** (D66): an order-of-battle unit naming it is one of it (see its `template`). Carried in: the workbook's `Types` sheet (name, symbol, equipment, HVT), the unit template file (`docs/UNIT-TEMPLATES.md`), the
project file.

| Field | Type | Notes |
|---|---|---|
| `id` | text | not in the template file |
| `revision` | integer | not in the template file |
| `name` | text | 1–60 |
| `sidc` | text | |
| `label` | text | ≤ 30 |
| `facing` | degrees | optional |
| `hvt` | boolean | optional |
| `weapons` | list | optional |
| `details` | object | optional |

## Forecast

Weather for the project's area of operations (Epic 4). Carried in: the project file; the weather
CSV files, in and out (`docs/WEATHER-IMPORT.md`); the weather JSON (`coa-builder/weather`).

| Field | Type | Notes |
|---|---|---|
| `id` | text | |
| `revision` | integer | |
| `name` | text | ≤ 80 |
| `area` | text | ≤ 120 |
| `timeZone` | text | default `Z` |
| `createdAt` | ISO time | |
| `updatedAt` | ISO time | |
| `periods` | list | Periods (below), in date and period order |
| `light` | list | Light data (below), by date |

### Period

| Field | Type | Notes |
|---|---|---|
| `date` | `YYYY-MM-DD` | |
| `half` | text | `0000-1200` or `1200-2400` |
| `temperatureMaxC` | °C | |
| `temperatureMinC` | °C | not above the maximum |
| `windSpeedKt` | knots | |
| `windGustKt` | knots | not below the wind speed |
| `windDirectionDeg` | degrees | the direction the wind comes from |
| `visibilityKm` | km | |
| `ceilingFt` | feet | 100 000 means no ceiling (UNL) |
| `cloudCoverPct` | % | |
| `precipitation` | text | `none`, `drizzle`, `rain`, `snow`, `sleet`, `freezingRain`, `hail`, `thunderstorm` |
| `precipitationMm` | mm | in the period |
| `humidityPct` | % | |
| `dewPointC` | °C | shown in °F or °C as temperatures are (D78) |
| `pressureInHg` | inHg | station pressure, as US weather pages give it |
| `notes` | text | ≤ 200 |

### Light data

| Field | Type | Notes |
|---|---|---|
| `date` | `YYYY-MM-DD` | |
| `bmnt` | `HHMM` | begin morning nautical twilight |
| `sunrise` | `HHMM` | |
| `sunset` | `HHMM` | |
| `eent` | `HHMM` | end evening nautical twilight |
| `moonrise` | `HHMM` | |
| `moonset` | `HHMM` | |
| `illuminationPct` | % | moon illumination |

## Critical values

The values at which weather becomes marginal (amber) or unfavourable (red) for an operation or
system (D36). Carried in: the project file; the weather JSON, with the effects matrix they give
(also as a CSV).
In the workbook: the `Critical values` sheet, one row per rule (D139).

| Field | Type | Notes |
|---|---|---|
| `id` | text | |
| `revision` | integer | |
| `name` | text | ≤ 60 |
| `group` | text | ≤ 40 |
| `example` | boolean | from the starter set and not yet edited |
| `rules` | list | up to 20 rules (below) |

### Rule

| Field | Type | Notes |
|---|---|---|
| `factor` | text | a period factor with a worse direction, `illuminationPct`, or `precipitation` |
| `amber` | number or list | at or below (visibility, ceiling, minimum temperature, illumination) or at or above (others); a list of precipitation types for `precipitation` |
| `red` | number or list | as amber, at least as bad |

## Known versions

Per COA, in the project's `coa-snapshots` collection (Epic 7, D49; docs/SYNC.md): the last few
versions of the COA this copy shares with others, kept as the bases of three-way merges. Kept in
this browser only: not in the project file (importing a project file records each COA in it as
`shared`).

| Field | Type | Notes |
|---|---|---|
| `id` | text | the COA's id |
| `revision` | integer | |
| `snapshots` | list | up to 12, oldest first (below) |

### Snapshot

| Field | Type | Notes |
|---|---|---|
| `root` | text | the version's tree root: 16 hex digits, a hash of every unit, line and the heading |
| `at` | ISO time | when it was recorded |
| `origin` | text | `shared` (a project file, or marked shared), `sent` (in a sync package), `received` (rebuilt from one) or `merged` (the result of applying one) |
| `content` | object | the COA's content then: `{ name, description, frame?, symbols, graphics }` |

## Sync package

What `sync.pack` makes and `sync.apply` takes: the changes to one COA since a version both copies
know (Epic 7, D49; docs/SYNC.md). JSON, or the compact encoding.

| Field | Type | Notes |
|---|---|---|
| `format` | text | `coa-builder/sync` |
| `version` | integer | 1 |
| `header` | object | the export header (marking, project, when, application) with the COA's version fingerprint |
| `coa` | object | `{ id, name }` |
| `base` | text or null | the tree root of the version the changes are against; null: everything |
| `head` | text | the tree root of the sender's version |
| `meta` | object or null | the heading (`name`, `description`, `frame`) `{ base, theirs }`, when it changed |
| `changes` | list | each item added `{ kind: unit \| line, id, theirs }` (whole), changed `{ kind, id, was, fields: { field: { base?, theirs? } } }` (only the fields that changed: before and after, a missing one meaning no such field) or removed `{ kind, id, was }`; `was` is the item's hash in the base version |

## Order of battle

A project's force, friendly or threat, as units with no position (Epic 8, D52): built once, placed
on COAs. Placing copies a unit; a COA unit with the same name is that unit (names are unique within
an order of battle). Carried in: the project file (`orbats`); the workbook (an `ORBAT_<name>` sheet).

| Field | Type | Notes |
|---|---|---|
| `id` | text | |
| `revision` | integer | |
| `name` | text | ≤ 60, e.g. 21 APC |
| `strength` | integer | Optional, 1–99 percent (D81); none is full strength. The units keep their full-strength equipment; shown and worked-out counts are each rounded to the nearest whole number and never below 1. Set in the app; kept in the workbook's `_data` sheet |
| `createdAt` | ISO time | |
| `updatedAt` | ISO time | |
| `units` | list | up to 500 (below) |

### ORBAT unit

| Field | Type | Notes |
|---|---|---|
| `id` | text | |
| `sidc` | text | the symbol code |
| `label` | text | its name (unique in the order of battle) |
| `modifiers` | object | higher formation, quantity, staff comments… as on a unit |
| `hvt` | boolean | a high-value target |
| `weapons` | list | as on a unit |
| `details` | object | as on a unit |
| `template` | text | its unit type (a unit template's name), if any (D66): the unit is one of that type, and has the type's `details` (equipment…) and `weapons` where it gives none itself, looked up when shown, not copied. The workbook column is `type` |

## Gaps

What the order or the data does not say (D75). One list per project. Carried in: the project file
(`gaps`, its rows), the workbook's `Gaps` sheet. The Process section counts the open ones.

| Field | Type | Meaning |
|---|---|---|
| `id` | text | the row's id (empty in the sheet for a new row) |
| `gap` | text, required, ≤ 400 | what is missing or does not agree |
| `why` | text, ≤ 300 | what it holds up |
| `assumption` | text, ≤ 500 | what is used until it is answered |
| `status` | text, ≤ 60 | as typed; the gap is open until it starts with decided, answered, closed, done or resolved |

## Event matrix

The table that goes with the event template (D69). One per project. Carried in: the project file
(`eventMatrix`, its rows), the workbook's `Events` sheet.

| Field | Type | Notes |
|---|---|---|
| `id` | text | the row's id |
| `nai` | text ≤ 40 | required: the named area of interest, as labelled on the map (`NAI 1` or `1`) |
| `indicator` | text ≤ 300 | required: what would be seen there |
| `earliest`, `latest` | text | from H-hour: `H`, `H+5`, `H-24` |
| `coa` | text ≤ 120 | the threat COA(s) it points to, `;` between |
| `dp` | text ≤ 40 | a decision point, as labelled on the map |
| `notes` | text ≤ 300 | |

## Threat COA phase

A threat COA by phase (D70): `ThreatCoa.phases`, a list. A COA with phases is the formation with
these changes; one without is its own drawn play (`template`). Carried in: the project file, the
threat model file, the workbook's `Phases` sheet.

| Field | Type | Notes |
|---|---|---|
| `id` | text | the phase's id (a situation template names it in `source.phase`) |
| `name` | text ≤ 60 | required; differs from the COA's other phases |
| `time` | text | from H-hour: `H`, `H+4`, `H-6` |
| `units` | list | the changes in this phase, each `{ unit, cell? \| x?, y?, task?, purpose?, out? }`: `unit` a formation unit's id; `cell: { zone, lane }` where it goes (leaf ids), or `x`, `y` in metres; `task` and `purpose` there; `out: true` when it is no longer there |
