# COA Builder — Architecture reference

The living reference for how the program is put together and **which messages cross each
boundary**. Diagrams are [Mermaid](https://mermaid.js.org/) (GitHub renders them inline).

**Status legend:** ✅ implemented and tested · ⏳ designed, not built yet

> The message catalogue (§6) is checked by `tests/docs.test.js`. Every ✅ command or query row
> must match a message the application registers (same kind and version), and every registered
> message must have a ✅ row. Update this file in the same commit as the code.

---

## 1. The hexagon

```mermaid
flowchart TB
  subgraph driving["Driving adapters: call the app"]
    direction LR
    SHELL["App shell + AppClient ✅"]
    LIST["CoaListView (DOM) ✅"]
    EDITOR["SymbolEditor (DOM) ✅"]
    MAP["LeafletMapView (Leaflet) ✅"]
    GFX["Lines & areas: GraphicsLayer + DrawTool (Leaflet), GraphicsView (DOM) ✅"]
    IMPORT["Import COAs… (File API → readImportFile: JSON, GeoJSON, CSV) ✅"]
    EXPORTV["Export section: PNG slides + data files (coa.get → file download) ✅"]
    WATCH["StorageWatcher (storage event) ⏳"]
  end

  subgraph core["Application core"]
    direction LR
    API{{"Application API ✅<br/>dispatch · query · publish<br/>subscribe · use"}}
    BUS["MessageBus ✅<br/>validate → middleware → route"]
    HANDLERS["Handlers ✅<br/>one message definition each"]
    DOMAIN["Domain<br/>Coa · MapSymbol · Sidc · LatLng"]
    API --> BUS --> HANDLERS --> DOMAIN
  end

  subgraph driven["Driven adapters: called by the app"]
    direction LR
    REPO["DocumentRepository (D31)<br/>COAs, settings, systems, threat models<br/>files via serve.ps1 ✅ · browser ✅ · memory ✅"]
    RENDER["SymbolRenderer<br/>Milsymbol ✅ · Stub ✅ (tests)"]
    FILES["FileGateway<br/>BrowserFile ⏳"]
    SYS["Clock · IdGenerator<br/>System/Crypto ✅ · Fixed/Sequence ✅ (tests)"]
  end

  driving == "commands · queries · published events" ==> API
  API -. "replies · subscribed events" .-> driving
  HANDLERS == "port calls → Results" ==> driven
```

`src/main.js` is the **composition root**. It is the only module that creates concrete adapters,
reads browser and vendor globals (`window`, `localStorage`, `L`, `ms`), and passes them into
`createApplication()`.

## 2. Layers and the dependency rule

```mermaid
flowchart RL
  ADAPTERS["adapters/ + main.js"] --> APPLICATION["application/"] --> DOMAIN["domain/"] --> SHARED["shared/"]
  ADAPTERS --> DOMAIN
  ADAPTERS --> SHARED
  APPLICATION --> SHARED
```

The rule is enforced by `tests/architecture.test.js` ✅. The core (`shared`, `domain`,
`application`) may only import inward. It may not import adapters, `vendor/` or `tests/`. It may not
use bare, `node:` or URL imports. It may not use host globals (`window`, `document`, `localStorage`,
`fetch`, `Date`, `crypto`, `setTimeout`, `L.`, `ms.`, …). Time and ids come through the Clock and
IdGenerator ports.

## 3. Envelopes and results

```mermaid
classDiagram
  direction LR
  class Envelope {
    +kind: "command" | "query" | "event" | "reply"
    +type: string  «dotted lower-case, replies end .reply»
    +v: int ≥ 1  «payload schema version»
    +id: string
    +correlationId: string  «root message of the chain»
    +causationId: string | null  «direct cause»
    +at: string  «ISO-8601 UTC, toISOString form»
    +payload: JSON object
    +meta: Meta
  }
  class Meta {
    +source: string
    +actor?: string
  }
  class Result {
    <<union>>
    +ok: true, value: JSON
    +ok: false, error: AppError
  }
  class AppError {
    +code: ErrorCode
    +message: string  «safe to show in the UI»
    +details: JSON object
  }
  Envelope *-- Meta
  Envelope ..> Result : reply payload
  Result *-- AppError
```

| Builder (`src/shared/envelope.js`) | Produces | Ids |
|---|---|---|
| `createEnvelope(input, {id, now})` | root command, query or event | `correlationId = id`, `causationId = null` |
| `deriveEnvelope(parent, input, {id, now})` | a message caused by `parent` (the bus uses this for events) | keeps `correlationId`, `causationId = parent.id` |
| `createReply(request, result, {id, now})` | reply to a command or query | `type = request.type + ".reply"`, `causationId = request.id` |
| `createReplyToInvalid(raw, error, {id, now})` | reply to something that isn't a valid envelope | links to the request when possible, else `causationId = "unknown"` |
| `validateEnvelope(x)` | `Result`. On failure: `INVALID_ENVELOPE { problems: [{field, reason}] }` | — |

All envelopes are deep-frozen copies of plain JSON. A JSON round-trip leaves them unchanged.

## 4. Domain model

```mermaid
classDiagram
  direction LR
  class Coa {
    <<aggregate root>>
    +id: string
    +name: string  «1–120 chars, trimmed»
    +description: string  «≤ 2000 chars»
    +createdAt: string
    +updatedAt: string
    +revision: int  «+1 per change»
    +symbols: MapSymbol[]
  }
  class MapSymbol {
    <<entity>>
    +id: string  «unique within its COA»
    +sidc: Sidc
    +position: LatLng
    +label: string  «≤ 30 chars»
    +modifiers: Modifiers
  }
  class Sidc {
    <<value object>> ✅
    20 or 30 digits (2525D/E, APP-6D/E)
    or 15 chars (2525C letter form)
  }
  class LatLng {
    <<value object>> ✅
    +lat: −90..90
    +lng: −180..<180, normalised
  }
  class Modifiers {
    <<value object>> ✅
    higherFormation, additionalInformation,
    staffComments, dtg (text ≤ 50),
    quantity (≤ 9 digits), direction [0, 360)
  }
  Coa "1" *-- "0..*" MapSymbol
  MapSymbol *-- Sidc
  MapSymbol *-- LatLng
  MapSymbol *-- Modifiers
```

The domain is pure functions, `(state, input, {now}) → Result<{coa, events}>`. Ids and time are
passed in. `createCoa` ✅, `updateCoa` ✅, `duplicateCoa` ✅, `addSymbol` ✅, `updateSymbol` ✅, `moveSymbol` ✅,
`removeSymbol` ✅. Commands that change an existing COA share one path (`application/commands/mutate-coa.js`): load → stale-revision check → domain change → save only if something changed → emit.

## 5. Message flows

### 5.1 Command, success: `coa.create` ✅

```mermaid
sequenceDiagram
  autonumber
  participant UI as CoaListView (driving adapter)
  participant App as Application API / MessageBus
  participant H as coa.create handler
  participant D as Domain (createCoa)
  participant R as DocumentRepository (driven port)
  participant S as Subscribers

  UI->>App: dispatch(command coa.create v1 {name, description?})
  App->>App: validateEnvelope · middleware · check v + payload fields
  App->>H: handle(payload, ctx)
  H->>D: createCoa({id: ids.next("coa"), name, description}, {now: clock.now()})
  D-->>H: ok({coa, events: [coa.created]})
  H->>R: save(coa, {expectedRevision: 0})
  R-->>H: ok()
  H->>App: ctx.emit(coa.created {coa})
  H-->>App: ok(coa)
  App->>S: event coa.created (correlationId = command id, causationId = command id)
  App-->>UI: reply coa.create.reply {ok: true, value: Coa}
```

Events are published **only after** the handler returns `ok`, in emit order, and **before**
`dispatch()` resolves.

### 5.2 Command, failure: nothing is published

```mermaid
sequenceDiagram
  participant UI as Driving adapter
  participant App as MessageBus
  participant H as Handler
  participant R as DocumentRepository

  UI->>App: dispatch(command symbol.move {coaId, expectedRevision: 3, …})
  App->>H: handle
  H->>R: get(coaId)
  R-->>H: ok(coa revision 4)
  H-->>App: err(CONFLICT {coaId, expectedRevision: 3, actualRevision: 4})
  Note over App: emitted events are discarded
  App-->>UI: reply {ok: false, error: CONFLICT}
  Note over UI: e.g. the map snaps the marker back and shows a message
```

### 5.3 Query: `coa.list` / `coa.get` ✅

```mermaid
sequenceDiagram
  participant UI as Driving adapter
  participant App as MessageBus
  participant Q as Query handler
  participant R as DocumentRepository

  UI->>App: query(query coa.get v1 {coaId})
  App->>Q: handle (ctx.emit is not allowed for queries)
  Q->>R: get(coaId)
  R-->>Q: ok(Coa) | err(NOT_FOUND)
  App-->>UI: reply coa.get.reply {ok, value | error}
```

### 5.4 Anything invalid still gets a reply ✅

```mermaid
sequenceDiagram
  participant UI as Driving adapter
  participant App as MessageBus
  UI->>App: dispatch(null / bad envelope / query instead of command)
  App-->>UI: reply {ok: false, error: INVALID_ENVELOPE {problems}}
  Note over App: dispatch() and query() never reject.<br/>Handler throws, a non-Result return or a non-JSON value → UNEXPECTED
```

### 5.5 Change from outside the app: another browser tab ⏳

```mermaid
sequenceDiagram
  participant W as StorageWatcher (driving adapter)
  participant App as MessageBus
  participant V as Views
  W->>App: publish(event coa.externally-changed {coaId})
  App->>V: event coa.externally-changed
  V->>App: query coa.get {coaId}   (re-read, offer reload)
```

## 6. Boundary message catalogue

### 6.0 App client: how views call the app ✅

Views never build envelopes. They use the app client (`src/adapters/ui/app-client.js`):

| Call | Does |
|---|---|
| `send(type, payload, {source?})` | Builds a command envelope and resolves with the reply's `Result`. Commands carrying a `coaId` run **one at a time per COA**. `expectedRevision` is filled in when the command runs, from the newest revision the client has seen; if it has seen none, it asks `coa.get` first. |
| `ask(type, payload, {source?})` | Builds a query envelope and resolves with the `Result`. |
| `subscribe(pattern, fn)` | Passes through to the app. |
| `revisionOf(coaId)` | The newest revision learned from replies and events. A `CONFLICT` never updates it; the user must reload. |
| `close()` | Stops listening to app events. |

**The active COA store** (`src/adapters/ui/active-coa.js`) is the one read model the views share. It loads the selected COA with `coa.get` once per change (on a new selection, or a burst of `coa.*`, `symbol.*` or `graphic.*` events for that COA) and notifies every view: `subscribe(fn(coa | null, { switched, error }))`. Views never fetch the active COA themselves; a test checks that one change causes one read. Exports still read COAs fresh at the moment of export.

**Other windows** (`src/adapters/ui/cross-window-sync.js`): each window announces its own changes on a `BroadcastChannel`; the others reload through the active-COA store, the COA list and the settings. The `storage` event and window focus also reload. This is single-user sync (D20); the core is unchanged.

**Threat models workspace** (Epic 3): `threat-model-store.js` (the selected model and the systems, loaded once per change), `template-canvas.js` (Leaflet `CRS.Simple`: template (x, y) metres is latlng [y, x], so the draw tool and markers work unchanged), `threat-models-view.js` and `template-editor-view.js`. Template edits replace the formation through `threat-model.set-template`. `zone-grid-view.js` edits the zone grid (D59; the rules and layout in `src/domain/zone-grid.js`), sharing the selected cell with the canvas, and shows its coverage checks and cell suggestions (D65, `src/domain/coverage.js`). Pure template maths (sectors, coverage, frontage and depth) is in `src/domain/template-geometry.js`, and placement on the map (T-5) is in `src/domain/placement.js`. `placement-preview.js` draws a play on the main map from that same `placePlay`, with a drag anchor and a rotate handle, then sends `threat-coa.place`.

**Undo history** (`src/adapters/ui/undo-history.js`) is UI state: a per-COA stack of earlier content, recorded from the active-COA store and put back with `coa.restore`. The core stores no history.

**Snapping** (Epic 3 backlog B-2, D42): the rule is domain code (`src/domain/snap.js`: `snapPoint` takes a cursor, targets, the previous point, an angle step and a grid function in one plane and says where it lands; `gridSpacing` gives a metric grid's snap, drawn and labelled spacings). `src/adapters/ui/snapper.js` holds the per-browser settings (`createSnapSettings`) and applies the rule on a Leaflet map in container pixels (`createSnapper`, with `coaSnapTargets`, `templateSnapTargets`, `latLngGrid`); the draw tool, the graphic handles, unit markers and click-to-place on the map and the template canvas call it, and `views/snap-control.js` is the Snap control.

**Measuring** (D86): the numbers are domain code (`src/domain/measure.js`: `measure(points)` gives the legs and the total on the sphere of `geodesy.js`; `distanceText`, `azimuthText` and `legText` write them). The tool is a driving adapter on the Leaflet map (`views/measure-tool.js`): it keeps its points itself, sends no message and stores nothing; it shares the snapper, and steps aside for the picker and the drawer.

**Avenues of approach and mobility corridors** (D87): two line kinds whose picture is not their points. `src/domain/mobility.js` works both out on a flat plane and gives lat/lng lines back: `avenueOutline(points)` (the hollow arrow) and `corridorSymbol(points, override)` (shafts, chevrons, the size's strokes or dots), with `corridorSize(metres, override)` from the `CORRIDOR_SIZES` table. Adapters draw those lines: `drawing.js` (`symbolLayers`, where the space is the ground: `MAP_SPACE.symbols`), used by the graphics layer and the project layers, and `slide-layout.js`. The graphic's own points stay the thing that is stored, selected and dragged; nothing about the symbol is stored.

**Tactical tasks** (D88): twelve more line kinds whose picture is not their points. `src/domain/tactical-task.js` holds the table (`TASKS`: letter, workbook code, name, what the two points mean), `taskText(graphic)` (letter, then name) and `taskSymbol(kind, points)` → `{ lines, dashed, hollow, textAt }` in lat/lng, each shape described in a frame along the first-to-last line. `drawing.js` (`symbolLayers`, `addLabel`) and `slide-layout.js` (role `graphic-task`) draw what it returns; `graphic.js` adds the kinds, `worksheets.js` their codes, `graphics-view.js` their own group in the kind list and a hint saying where the points go.

**MGRS** (G-1, D43): `src/domain/mgrs.js` converts between WGS 84, UTM and MGRS and works out the grid for a view (`mgrsGridLines`: zone boundaries, easting and northing lines cut at each zone's edges, 100 km squares); `src/adapters/ui/views/mgrs-layer.js` draws it on the map with its labels and pointer readout, and gives the snapper the nearest grid crossing (`snap`) while it is shown.

**Exchange features** (Epic 5 X-2, D39): `src/adapters/exchange/features.js` turns COAs into GeoJSON features with flat properties (`weapon1_name` …), real polygons for rings, sectors and weapon ranges (the parameters kept), and simplestyle colours; the GeoJSON export and the KML writer (`exchange/kml.js`, X-3) are written from it; `exchange/kmz.js` zips the KML with PNG symbol icons (`exchange/zip.js`, a stored ZIP writer), drawn in the browser by `paint-slide.js`'s `svgToPng`. `fromExchangeFeature` turns those features back into what the GeoJSON importer reads. X-5 (D40) adds `exchange/cot.js` (Cursor-on-Target events and the TAK data package, zipped by `zip.js`) and `exchange/nvg.js` (NATO Vector Graphics 2.0), both from the same features.

**Exports carry a header** (Epic 5, D38): the `export.header` query (`src/application/queries/export-header.js`, `src/domain/export-header.js`) gives the open project's classification marking and name, the time and DTG, the application and the format; project and unit-template exports include it themselves, and the adapters' writers (`files/coa-data.js`, the backup) put it in JSON and GeoJSON as `header` and in CSV as the first line, which `readCsv` skips. The field-level reference is `docs/DATA-DICTIONARY.md`, checked against the code by `tests/data-dictionary.test.js`.

**Weather** (Epic 4, D35–D37): `src/domain/weather.js` holds forecasts (periods 0000–1200 and 1200–2400 per day, light data per day), critical values and the rating rules (`ratePeriod`, `effectsMatrix`: the worst rule wins, missing data is unknown). `weather-commands.js` stores them in the project's `weather-forecasts` and `weather-criteria` collections. CSV files are read by `src/adapters/files/weather-csv.js` (units in the column names, converted there) into the rows `weather.import` takes; `docs/WEATHER-IMPORT.md` is the format. The Weather workspace: `weather-forecasts-view.js`, `weather-criteria-view.js` and `weather-board.js` (tables and forms). The board's grid typed from the weather page (D80) is `weather-page-entry.js`; its cells are read and written by `src/adapters/files/weather-page.js` and saved through `weather.import`.

**Weather from a location** (D134): `src/domain/light.js` (pure, no clock: `lightForDay`, `lightForDays`, `sunAltitude`, `moonAltitude`, `moonIlluminationPct`) works out a day's light data for a latitude, longitude, date and UTC offset. `src/adapters/weather/noaa.js` reads api.weather.gov: `readPoints` and `readGridData` are pure (units converted by the `uom` each series names; an unknown unit is left out), `fetchNoaaForecast({ fetch, lat, lng })` makes the two requests with the fetch it is given. `views/weather-forecasts-view.js` has the controls (`fetchFn`, `aoStore`, `offsetHours` injected) and sends the rows through `weather.import`.

**Weather strips** (D135): `src/adapters/files/weather-picture.js` (pure: `weatherDays(forecast)` gives each day's light in minutes, the night to the next sunrise with the moon's spans, and the periods in words; `forecastFromSheets(sheets, name)` reads one forecast out of the Forecast and Light sheets cell by cell). `views/weather-strip.js` draws a day as SVG (`weatherStrips(days, { current })`); used by `sheet-preview-view.js` (`weather(days, title, current)`) and `weather-board.js`.

**Template slide** (T-7): `src/adapters/export/template-slide.js` lays out a play as the same display list map slides use (`slideChrome` from `slide-layout.js` gives both the banners and title strip; `paint-slide.js` paints both, with an optional image `alpha` for faded starts). Pure, and tested in Node.

**Order of battle chart** (D94): `src/adapters/export/orbat-chart.js` turns an order of battle into the same display list. `orbatChartPlan({ orbat, start, levels, aspect })` reads the tree from `orbatTree` (`domain/equipment.js`), lays each unit's subordinates in a row under a bar, stacks the lowest level shown as a ladder under its unit, and shrinks the whole to fit the slide; `orbatChartSlide(plan, { marking, dtg, symbols })` adds the banners, lines, a white plate and the name under each symbol. Both are pure and tested in Node. `orbat-chart-export.js` asks `symbol.preview` for each unit and paints the PNG; the controls are in the Orders of battle section (`orbat-view.js`). No new messages.

**Parts of a layer** (D95): `src/domain/layer-parts.js` groups a layer's or COA's graphics by what they are (`partOf(graphic)` → `draft:<class>` for what the terrain draft made, `grid` for a placed zone grid, else `kind:<kind>`; `layerParts(graphics)` lists them with counts). Nothing is stored: the parts are worked out from the graphics. The layers store keeps which parts this browser hides (`partShown`, `setPartShown`, pref `hiddenParts`) and whether the selected COA's units are drawn (`coaUnits`); `visibleGraphics(doc, store)` is the one rule for what of a layer or COA is drawn, used by the map (`mountLayersOnMap`, `graphics-layer.js`), the terrain legend and `asShownOnMap` (so slides follow). The panel has one **Map layers** section: the selected COA, the project layers with their parts, then the area of operations, the base map and the photo underlay (the old Map section's regions moved into it).

**One drawing renderer** (M10-4b): the map's graphics layer, the template canvas and the placement preview draw through `src/adapters/ui/views/drawing.js`: a *space* (`MAP_SPACE` lat/lng, `TEMPLATE_SPACE` metres on Leaflet `CRS.Simple`) turns points into Leaflet positions and outlines sectors; `shapeLayer`, `addLabel`, `weaponRanges` and `createIconCache` are shared, so a weapon, a line or a unit looks the same everywhere. Slides use the same domain geometry (`coverageGraphics`, `sectorOutlineGeo`) on a canvas.

**Terrain** (D71): `adapters/files/geotiff.js` reads an elevation GeoTIFF for an area (classic TIFF, one band, strips or tiles, none / LZW / Deflate, floats or 16-bit integers, in latitude and longitude); `src/domain/terrain.js` is pure: slope per post, mobility classes (ATP 2-01.3 table B-2), blocks, connected areas and their simplified outlines. `terrain-view.js` shows the classes as an image overlay and writes the draft into the layer MCOO with `coa.restore` (one revision; its earlier drafted areas replaced, the rest kept). Water and roads (D72): `adapters/files/shapefile.js` reads a topo map vector zip (lines and areas with their attributes), `src/domain/map-features.js` classes, cuts, joins and thins them. `DRAFT_CLASSES` (terrain.js) is the one table of what is drafted and in which colour; `terrainLegend(graphics)` gives the legend for the map, slides (`slide-layout.js`) and overlays (`overlay.js`). No new messages: the draft is ordinary areas in an ordinary layer.

**Linked SITTEMPs** (D30, M10-4a): a COA placed from a threat play stays linked to it instead of being a copy that drifts. Each placed unit and drawing carries `link: { key }` (`unit:<id>`, `graphic:<id>`, `move:<unit id>`), and `source` is the georeference (`anchor`, `bearing`, `positions`) plus the `modelRevision` it last followed and the keys the user deleted (`excluded`). The play is the source of truth: `coa.update-from-template` and `coa.re-place` place it again (`placePlay`) and merge (`mergePlacement` in `domain/placement.js`). Rules: moving a linked unit marks it `moved` (fitted to the ground: its position is kept; `symbol.snap-to-template` undoes that); any other edit to a linked unit or drawing makes it the user's own (the link goes); duplicates and copies are never linked. Storage schema v4 adds the links.

**Rich units** (D28, M10-3a): a unit, on a map COA or in a template, carries its own `weapons` (`src/domain/weapon.js`: name, role, ranges in metres, arc), an `hvt` tag, a `facing` and checked `details`. They are values, so they travel with export, import, undo and placement. Ranges are not stored as graphics: `coverageGraphics(unit)` turns a map unit's weapons into range rings and sectors (along its facing, coloured by its side) for the map's graphics layer, the placement preview and slides; `coverageOf(unit)` does the same in template metres. **Unit templates** (M10-3b, D29) are ready-made units in each project's `unit-templates` collection (`src/domain/unit-template.js`); the unit editors start a unit from one and copy weapons from them, and `docs/UNIT-TEMPLATES.md` is their file format. The systems list (`system.*`) has no panel any more: it is kept so old threat models read, and `unit-template.from-systems` turns it into templates. Templates stored before M10-3 named systems by id; they are read with those systems copied in. Storage schema v3 adds the four unit properties.

**Units to place** (D106): `views/unit-tray-view.js` (panel section `unit-tray`, Threat models workspace) lists an order of battle; a clicked unit is placed by the next canvas click (`canvas.picker`), into the cell found by `cellAt(grid, point)` in `src/domain/zone-grid.js` or at the point, via `store.saveTemplate`; then the next unplaced unit is armed.

**Systems and Config sheets** (D120, D121): `workbook.js` writes and plans both (`plan.systems`, `plan.config`, `plan.look`); `workbook-apply.js` previews and applies systems and the marking; `config-sheet.js` holds the list of look settings and their preference keys; `workbook-session.js` (given `prefs`) writes the look on save and takes `plan.look` into the preferences in `open`, before the restart.

**Start screen and the desk's data file** (D122, D123): `sheet-folder.js` `DATA_FILE` names the `_data` sheet's file in a folder (the old `_data.csv` is still read). `main.js` passes `welcome` through `mountUi` to `workbook-view.js`, which shows the `Start` dialog.

**Symbols in words** (D125): `src/domain/symbol-words.js` (pure) turns `hostile armor platoon` into a symbol code; `workbook.js` `readSheet` applies it to every `sidc` column.

**Task and purpose** (D126): `src/domain/task-purpose.js` (pure) reads and sets the `Task: … . Purpose: … .` line at the head of a unit's notes; `workbook.js` shows it as the `task` and `purpose` columns of a COA's units sheet.

**Entry form** (D127): `src/adapters/files/sheet-form.js` (pure) describes each column of a sheet for the form; `sheets-view.js` draws the form above the grid and adds a row that `session.planSheets` finds no problem in.

**Four panes and the terminal** (D128): `src/adapters/files/sheet-command.js` (pure) reads a typed line into a command (`parseCommand`), writes the form as its command (`commandFor`) and finishes a word (`completeCommand`); `src/adapters/files/sheet-preview.js` (pure) says what to draw for a row (`previewOf`: symbol, shape, place, ring or cells); `src/adapters/ui/views/sheet-preview-view.js` draws it, asking the application for the symbol (`symbol.preview`). `sheets-view.js` lays the panes out and runs commands through the same functions the buttons call; nothing reaches the project except through `session.planSheets` and `session.applySheets`, as before. The layouts are CSS container queries on the Sheets board, so they follow the board's width, not the window's.

**Form and command as one; screens** (D131): `sheet-command.js` also holds the screens (`VIEWS`, `viewAfter`), reads words cut short, and answers `?` (`whatNext`). `sheets-view.js` writes the form's command into the command line on every form input and reads a typed `add`/`set` line into the form on every keystroke; both go through the same `commandFor` and `parseCommand` the buttons and Enter use. The map screen is not drawn by the Sheets view: it calls `openMap` (given by `mount-ui.js`, which also listens for the screen keys while the map is shown).

**Rows from the command line** (D146): `parseCommand` also gives `show`, `no ROW` and `set` with a `row`; a row may be written without `=` (`wordFields`). The pure helpers `findRow`, `sheetChanges` and `rowsAsText` are in `sheet-edits.js`; the view changes rows through the same `edit()` the grid uses, so drafts, undo and checking are one path.

**Vim keys** (D129): `src/adapters/files/sheet-vim.js` (pure) reads keys into actions (`vimKey`, with what was pressed before for pairs and counts) and searches the rows (`findCell`). `sheets-view.js` asks it only when vim is on, and does each action through the same functions the buttons and arrows use.

**Tutorial** (D130): `src/adapters/files/tutorial.js` (pure) checks a tutorial's data (`readTutorial`), says whether a step is done from the sheets (`stepDone`) and moves through the steps. `src/adapters/ui/tutorial-loader.js` finds the folder by loading `tutorial/tutorial.js` as a script. `src/adapters/ui/views/tutorial-view.js` is the bar; `sheets-view.js` gives it the state of the sheets and the commands run, and nothing else. The lessons themselves are not part of the app: `tutorial/` is content, packaged beside it.

**Field desk log** (D119): `adapters/files/desk-log.js` (`logRows`, `logFile`) makes `LOG.csv`; `file-access.js` `saveFolder` writes only files that differ and calls the `log` it is given with the changes; `workbook-session.js` supplies it.

**Sheet validation** (D118): `adapters/files/sheet-choices.js` (`columnChoices`) says what a column takes; `sheets-view.js` offers it in a `datalist` on the cell editor and re-reads the drafts with `session.planSheets` 350 ms after an edit, marking problems in their cells.

**Shaded relief and base map opacity** (D117): `basemaps.js` (`RELIEF`, `BASE_OPACITIES`, `backgroundOf`); `map-view.js` adds the relief tile layer under the base and sets the base tile layers' opacity (prefs `reliefUnder`, `baseOpacity`); `export-view.js` builds the slide's `basemap` with `backgroundOf`, and `slide-layout.js` emits `basemap-relief` tiles under `basemap` tiles carrying `alpha`.

**Slide grid** (D116): `slide-layout.js` takes `grid` (`SLIDE_GRIDS`: `latlng`, `mgrs`, `none`); `mgrsGridItems` turns `domain/mgrs.js`'s `mgrsGridLines` into `grid-mgrs` paths, `grid-label` numbers and `grid-square` names. `export-view.js` holds the choice (pref `slidesGrid`, select `slides-grid`).

**Task letters** (D115): `layers-store.js` holds `taskLetters` and `taskNames` (prefs) and answers `labelOn(graphic)` (anything written?) and `asLabelled(graphic)` (the graphic without its name, or marked `noLetter`; never stored); `graphics-layer.js` and the layer drawing in `layers-view.js` ask it before `addLabel`, and `asShownOnMap` marks such graphics `noLabel` for slides. `hasTaskLabel(kind)` in `tactical-task.js` says which kinds it covers.

**Folding groups** (D114): `collapsible-groups.js`, mounted once on the panel by `mount-ui.js`, makes every `fieldset > legend` a fold toggle. It watches the panel (child list and text; it writes only attributes, so it cannot loop), so views need no change and a redrawn group is folded as it was left. State: pref `foldedGroups` (`section:legend text` → folded); `GROUPS_FOLDED_AT_START` lists the groups folded until first opened. Folding is CSS only (`fieldset[data-folded="true"] > :not(legend)` hidden).

**Symbol size** (D107): `layers-store.js` holds `symbolScale` (pref, `SYMBOL_SCALES`); set from `layers-view.js` or the `template-canvas.js` bar; read by `map-view.js`, `template-canvas.js` (through `createIconCache`'s `look.scale` in `drawing.js`), `export-view.js` and `template-slide-export.js`.

**Obstacles** (D112): `src/domain/obstacle.js` (`OBSTACLES`, `obstacleMarks` in flat metres, `obstacleSymbol` on the ground); drawn by `symbolLayers` in `drawing.js` for the map and the threat model canvas, and as `graphic-obstacle` paths by `slide-layout.js` and `template-slide.js`.

**Slide options** (D108 to D110): `frame.rotation` (`src/domain/frame.js`) is the bearing at the top of the slide; `layoutSlide` turns the map about the frame centre and adds a north arrow (`northArrow: false` leaves it off); `frameCorners` in `export-view.js` gives the turned outline; its handles move and size the frame (`frameMovedTo`, `frameSizedTo`, `frameScaled`, D111). `layoutSlide` takes `legend: false`, `legendOptions` (`settings.legend`, D113: rows hidden by text, rows added) and `basemap` (an entry of `BASEMAPS`, `src/adapters/export/basemaps.js`, which also gives the map its tile layers). Tiles are `image` items with `href`; `paint-slide.js` loads them cross-origin and reports misses in `canvas.dataset.missingTiles`.

**Attaching equipment** (D105): `moveEquipment` in `src/domain/equipment.js` moves a count of one equipment item from one unit to another (pure; units are anything with `id` and `details.equipment`). The threat model unit editor lists a unit's equipment with the range ring each item brings and calls it through `store.saveTemplate`.

**PowerPoint export** (D104): `src/adapters/export/pptx.js` `slidePptx(slide, { pngOf })` writes a slide display list as a one-slide `.pptx` of separate objects (pictures holding SVG with a PNG fallback, text boxes, lines, freeforms). Pure apart from the `pngOf` callback, which the view supplies (`svgToPng` on a canvas). Used by `views/orbat-chart-export.js` (`format: 'pptx'`).

**Modes** (D133): `root.dataset.workspace` is one of `sheets, mcoo, weather, threat, map, export`. A panel section or region lists the modes it belongs to in `data-workspace` (space-separated; none = every mode); `css/app.css` hides what does not name the current mode. `map`, `mcoo` and `export` share the Leaflet map (`MAP_MODES` in `mount-ui.js`). Tools (`.panel-toggle`) opens a menu of the mode's sections plus hide/show; the panel is docked beside a canvas and floats over Sheets (D132). `ipoeProcess` items carry `sheet` and/or `mode` + `section`; `goTo(item)` in `mount-ui.js` calls `sheetsView.go(name)` (exact name, or prefix when it ends in `_`) and falls back to `openSection(section, mode)`.

**One screen** (D136): with a session, `mount-ui.js` sets `root.dataset.home = 'sheets'` and passes the boards to the Sheets view as `visuals: [{ name, label, element }]`; the view moves them into `.sheet-visual` in the Picture pane and shows folder tabs (`[data-visual-tabs]`, `[data-expand-picture]`). `onVisual(name)` calls `setWorkspace` (`row` is `sheets`), and `sheetsView.visual(name)` sets the tab from outside. A `ResizeObserver` on the boards keeps Leaflet's size right. CSS under `.app[data-home="sheets"]` hides the mode switch, floats the panel and lowers the bars. `VIEWS` ends with `picture` (the Picture pane alone).

**Tools as tabs** (D137): `mount-ui.js` gives the Sheets view `tools: { element: panel, list(), open(name) }`; the view moves the panel into `.sheet-tool` in the Form pane and draws `[data-tool-tabs]` (`Row` + `list()`), refreshed by `visual()`. `open(name)` is `openSection`, which marks the section `.is-tool` (CSS shows only that one, without its heading) and calls `sheetsView.tool(name)`. The Workbook section is moved into `.workbook-pop` under `[data-workbook-menu]`, and `sheetsView.bar` into `.app-header`. All of it is undone on destroy.

**The loop** (D141): with a workbook, `mount-ui.js` gives the Sheets view `pictureOf`, `onVisual(name, sheet, sheets)`, `onView`, `onDraft` and `side` (the Map layers section). The view calls `onVisual` whenever the sheet shown changes; the host sets the workspace, narrows the map with `layers.setFocus` and `selection.set`, and fits it. `TOOL_SHEETS` replaces the mode test for which sections are tabs. `editable()` on `mountMapView` and `mountGraphicsLayer` makes the map view-only but for a situation template.

**Slides of sheets** (D142): a slide is a display list (`slide-layout.js`). One list has three outputs: `paintSlide` (canvas: the preview and the PNG) and `slidePptx` (PowerPoint objects) today, HTML pages later. `sheet-slide-view.js` picks the list for the sheet shown; `table-slide.js` is the list for a plain table.

**Third painter and the site** (D143): `svg-slide.js` (`slideSvg`) paints a display list as SVG text, beside `paintSlide` and `slidePptx`. `site.js` (`siteFiles`) turns pages of SVG slides into `index.html` plus a page each: plain HTML and CSS, no script. The slide view asks `exportView.slideFor` for a COA's or layer's map slide (through the `mapSlide` option), so map slides and sheet slides share the Export tab, the three painters and the site. Both new files are export adapters with no DOM.

**Sheets workspace** (D103): the workbook's tables edited in the app. `src/adapters/files/sheet-edits.js` (pure) lists the sheets to edit (`editableSheets`: not README or `_data`; Weapons read-only) and edits rows (`setCell`, `insertRow`, `deleteRow`, `pasteCells`, `cellsChanged`). `src/adapters/ui/views/sheets-view.js` shows a sheet as a grid, keeps edits as drafts, and on *Check and apply* swaps the drafts into `session.sheets()` and passes them to `session.planSheets()` (`planWorkbook` + `previewPlan`) and `session.applySheets()` (`applyPlan` on the open engine). `views/plan-preview.js` draws the change table for this and for opening a workbook. No new application messages.

**Projects** (D27, M10-2; since D51 a workbook is one project, opened in a fresh engine, see `docs/WORKBOOK.md`): the app runs inside **one project**, given to `createApplication({ projectId })` by the composition root (`main.js` remembers the last one; switching projects reloads the page, as opening another `.aprx` would). `src/application/stores/project-scope.js` gives handlers only that project's documents: the collections `coas`, `settings`, `systems` and `threat-models` become `<collection>--<projectId>`, and the Default project uses the plain names, so data saved before projects is the Default project with nothing moved and `serve.ps1` unchanged (frozen). Projects themselves are in the shared `projects` collection; the project messages also get `allDocuments`. A project's COAs other than the Default project's are kept as plain JSON documents (`serve.ps1` stores them as `data/coas--<projectId>/<id>.json`).

**Storage** (D31): the application has **one** storage port. Handlers reach COAs and the settings through `src/application/stores/coa-store.js`: `coaStore` (collection `coas`: summaries for `coa.list`, and errors re-worded with `{ coaId }` as the message catalogue states) and `settingsStore` (collection `settings`, the one document `settings`; `get()` is `null` before the first save). Two collections keep the places and formats they had before the port was unified (`src/adapters/persistence/stored-collections.js`): `coas` are GeoJSON (`data/<id>.geojson` through `/api/coas`, browser key `<prefix>:coa:<id>`) and `settings` is `data/settings.json` through `/api/settings` (browser key `<prefix>:settings`). The contracts `coa-store.contract.js` and `settings-store.contract.js` run through every adapter, including the real `serve.ps1`.

**Documents** (Epic 3): the `DocumentRepository` port (`src/application/ports/document-repository.js`) stores collections of plain JSON documents `{ id, revision, … }` with the same optimistic concurrency as COAs: in memory, in browser storage (`<prefix>:doc:<collection>:<id>`), or as `data/<collection>/<id>.json` through `serve.ps1`'s `/api/docs/<collection>/<id>`. One contract (`tests/contracts/document-repository.contract.js`) runs against all of them, including the real `serve.ps1`. The first collection is `systems`.

**Storage health** (`src/adapters/ui/storage-health.js`) wraps the app client that every view uses. Any reply with `STORAGE_UNAVAILABLE`, `STORAGE_QUOTA_EXCEEDED` or `UNEXPECTED` raises the storage banner; a background `coa.list` every 5 s, or the next successful save, clears it. Views still get the failed `Result` and handle it as before.

**Content-Security-Policy**: `script-src 'self'` (no inline or injected scripts), `connect-src 'self' https://api.weather.gov` (the NOAA forecast, only when asked for, D134), and images only from the app, `data:`, `blob:` and OpenStreetMap tiles. It is the same in `index.html`, `serve.ps1` and `serve.py` (`tests/csp.test.js`), and the browser specs run under it.

**UI state shared between views** (not domain state, never sent to the app): `selection` (the active COA), `symbolSelection` (the unit being edited; clicking a marker or a list row sets it), `graphicSelection` (the selected line, area or ring), `picker` ("Pick on map": the editor asks, the next map click answers) and `drawer` ("Draw on map", answered by the draw tool). Picking and drawing cancel each other. **Per-viewer preferences** (`adapters/ui/prefs.js`, browser storage, harmless to lose): collapsed panel sections, the COA list level and recently-used history, and the base-map choice.

### 6.1 Application API: the driving port ✅

| Method | Input | Output | Notes |
|---|---|---|---|
| `dispatch(envelope)` | command envelope | `Promise<reply envelope>` | never rejects |
| `query(envelope)` | query envelope | `Promise<reply envelope>` | never rejects; cannot emit events |
| `publish(envelope)` | event envelope from an adapter | `Promise<Result<void>>` | `INVALID_ENVELOPE` if not a valid event |
| `subscribe(pattern, fn)` | `"coa.created"` · `"symbol.*"` · `"*"` | `unsubscribe()` | in-order delivery; a failing subscriber is isolated and reported to `onError` |
| `use(middleware)` | `(envelope, next) => Result` | — | runs in registration order, after envelope validation |

Every command and query reply may also be `INVALID_ENVELOPE`, `UNKNOWN_MESSAGE_TYPE`,
`UNSUPPORTED_VERSION` (`{type, v, supported}`), `VALIDATION_FAILED` for unknown or missing payload
fields, or `UNEXPECTED`. These are not repeated in the tables below.

### 6.2 Commands: driving adapters → core

`VALIDATION_FAILED` details are always `{ problems: [{ field, reason }] }`, with fields named as in the payload.

| Type | Kind | v | Status | Payload | Reply value | Errors | Events published |
|---|---|---|---|---|---|---|---|
| `coa.create` | command | 1 | ✅ | `{ name, description?, layer?: { slides? } }` (`layer`: a layer of the project's own graphics, drawn under every COA, Epic 8 D52) | `Coa` | `VALIDATION_FAILED` (name, description), `STORAGE_*` | `coa.created` |
| `coa.update` | command | 1 | ✅ | `{ coaId, expectedRevision, name?, description?, frame?: Frame | null, layer?: { slides } | null }`. `frame` sets the COA's own export frame; `null` returns it to the shared frame. `layer` makes it (or keeps it) a layer, `slides: false` keeping it off slides and overlays; `null` makes it a COA. | `Coa`. A no-op (no field actually changes) returns the COA unchanged, with no write and no event. | `VALIDATION_FAILED` (coaId, expectedRevision, name, description), `NOT_FOUND`, `CONFLICT` (checked before the no-op test) | `coa.updated` |
| `coa.duplicate` | command | 1 | ✅ | `{ coaId, name? }` | `Coa` (the copy): new id, revision 1, symbols in order with new ids. The default name is `"<name> (copy)"`, shortened to fit 120 characters. | `VALIDATION_FAILED` (coaId, name), `NOT_FOUND`, `STORAGE_*` | `coa.duplicated` |
| `coa.delete` | command | 1 | ✅ | `{ coaId, expectedRevision }` | `{ coaId }` | `VALIDATION_FAILED` (coaId, expectedRevision), `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `coa.deleted` |
| `symbol.add` | command | 1 | ✅ | `{ coaId, expectedRevision, sidc, position: {lat, lng}, label?, modifiers?, facing? (° true), hvt?, weapons?: [{ name, role, maxRange (m), minRange?, arc? }] (≤ 20), details?: { strength?, equipment?: [{ name, count }], reference?, notes? } }` (unit extras, D28; empty ones are left out) | `{ coaId, revision, symbol }`. The SIDC is trimmed and upper-cased, lng is wrapped into [-180, 180), label defaults to `""`, modifiers default to `{}`, and empty modifiers are dropped. | `VALIDATION_FAILED` (coaId, expectedRevision, sidc, position.lat/lng, label, modifiers.*), `INVALID_SIDC {sidc, warnings}` (well-formed but unknown to the renderer; checked after payload validation and before lookup), `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `symbol.added` |
| `symbol.update` | command | 1 | ✅ | `{ coaId, expectedRevision, symbolId, sidc?, label?, modifiers?, facing?, hvt?, weapons?, details? }`. An empty extra (`null`, `false`, `[]`, `{}`) removes it. `modifiers` replaces the whole set; position changes use `symbol.move`. | `{ coaId, revision, symbol }`. A no-op returns the current symbol with no write and no event. | `VALIDATION_FAILED`, `INVALID_SIDC` (only when `sidc` is being changed), `NOT_FOUND {coaId, symbolId?}`, `CONFLICT` (checked first), `STORAGE_*` | `symbol.updated` |
| `symbol.move` | command | 1 | ✅ | `{ coaId, expectedRevision, symbolId, position }` | `{ coaId, revision, symbol }`. If the position is unchanged after wrapping, it's a no-op. | `VALIDATION_FAILED`, `NOT_FOUND {coaId, symbolId?}`, `CONFLICT` (checked first), `STORAGE_*` | `symbol.moved` |
| `symbol.remove` | command | 1 | ✅ | `{ coaId, expectedRevision, symbolId }` | `{ coaId, revision, symbolId }` | `VALIDATION_FAILED`, `NOT_FOUND {coaId, symbolId?}`, `CONFLICT` (checked first), `STORAGE_*` | `symbol.removed` |
| `symbol.copy` | command | 1 | ✅ | `{ coaId, expectedRevision, fromCoaId, symbolIds: string[], offset?: {lat, lng} }`. `coaId` is the target (it may equal `fromCoaId`). `offset` is in degrees (`|lat|`, `|lng|` ≤ 180), applied to every copy. | `{ coaId, revision, symbols }`: the copies, with fresh ids, in `symbolIds` order. All or nothing, in one revision of the target. | `VALIDATION_FAILED` (symbolIds, fromCoaId, offset.*; `offset.lat` also if a copy's latitude would leave −90..90), `NOT_FOUND {coaId}` / `{coaId, symbolId}`, `CONFLICT` (target), `STORAGE_*` | `symbol.added` per copy |
| `symbol.remove-many` | command | 1 | ✅ | `{ coaId, expectedRevision, symbolIds: string[] }` | `{ coaId, revision, symbolIds }`. All or nothing, in one revision. | `VALIDATION_FAILED`, `NOT_FOUND {coaId, symbolId}`, `CONFLICT`, `STORAGE_*` | `symbol.removed` per unit |
| `graphic.add` | command | 1 | ✅ | `{ coaId, expectedRevision, kind, side?, color?, label?, annotation? (lines: text above the line, ≤ 40), points? \| center?, radius? }`. Kinds: lines `phaseLine`, `boundary`, `axisOfAdvance`, `route`, `line` (points ≥ 2); areas `objective`, `assemblyArea`, `engagementArea`, `area`, `nai`, `tai` (points ≥ 3); points `checkpoint`, `decisionPoint`, `keyTerrain`, `contactPoint`, `point` (points: exactly 1); `rangeRing` (center, radius in metres); `sector` (center, radius, bearing ° true, arc °, minRadius?). `side` friendly (default) \| hostile \| neutral \| unknown sets the colour; `color` `#rrggbb` overrides it. | `{ coaId, revision, graphic }` | `VALIDATION_FAILED` (kind, points[i].lat, center, radius, side, color, label), `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `graphic.added` |
| `graphic.update` | command | 1 | ✅ | `{ coaId, expectedRevision, graphicId, kind?, side?, color? (null: side colour), label?, annotation? (null or blank removes it), points? \| center?, radius? }`. The kind can only change within its shape. | `{ coaId, revision, graphic, changed }`; a no-op returns `changed: []`, no event | `VALIDATION_FAILED`, `NOT_FOUND {coaId, graphicId}`, `CONFLICT`, `STORAGE_*` | `graphic.updated` |
| `graphic.remove` | command | 1 | ✅ | `{ coaId, expectedRevision, graphicId }` | `{ coaId, revision, graphicId }` | `VALIDATION_FAILED`, `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `graphic.removed` |
| `coa.import` | command | 1 | ✅ | `{ document }`: a `coa-builder/import` v1 document (see `docs/IMPORT-FORMAT.md` and `docs/import/coa-import.schema.json`). Other files (GeoJSON, CSV, our storage files) are converted to it by the file-import adapter, which also maps problem paths back to rows/features. | `{ coas: Coa[] }`: always new COAs with fresh ids, never overwriting. | `IMPORT_INVALID { problems: [{ field: "coas[0].units[3].sidc", reason }] }` (all problems at once; nothing imported), `UNSUPPORTED_VERSION { found, supported }`, `STORAGE_*` | `coa.imported` (one per COA) |
| `coa.restore` | command | 1 | ✅ | `{ coaId, expectedRevision, content: { name, description, frame?, symbols, graphics }, transfer?: { file?, enteredBy?, checkedBy? } }`, with ids. Used by undo/redo, and to apply a workbook's edited tabs (D51; with `transfer`, a record `{ at, kind: edit, file, from, to, added, changed, removed }` is added to `coa.transfers`). `expectedRevision: 0` brings back a deleted COA under the same id (or adds a new one). | `Coa` (a new revision; the same COA, no event, when the content already matches) | `VALIDATION_FAILED` (`content.symbols[i].sidc`, `content.graphics[i].points`, duplicate ids, …), `CONFLICT` (changed since, or recreating one that exists), `NOT_FOUND`, `STORAGE_*` | `coa.restored` |
| `coa.diff` | query | 1 | ✅ | `{ coaId, document, mode?: merge \| replace, basedOn? }` (E6-3): `document` is an import document (CSV, GeoJSON or JSON read for import) whose items may have `action` (add \| change \| remove) and `newLabel`, and give only the fields that change | `{ coaId, name, revision, fingerprint, basedOn, versionMatches: true \| false \| null, mode, changes: [{ kind: unit \| line, action, name, newName?, fields?, movedMetres?, check?, before?, after?, notInFile? }], unchanged, kept }`: the preview; items matched by name | `NOT_FOUND`, `IMPORT_INVALID` (every problem by path), `UNSUPPORTED_VERSION`, `VALIDATION_FAILED`, `STORAGE_*` |
| `coa.update-from-file` | command | 1 | ✅ | `{ coaId, expectedRevision, document, mode?, basedOn?, acceptVersionMismatch?, transfer?: { file?, enteredBy?, checkedBy? } }` (E6-3) | `{ coa, transfer }`: one new revision; the transfer record (when, file, basedOn, from and to fingerprints, counts, who) is added to `coa.transfers` | `VERSION_MISMATCH` (the file was made from another version, and acceptVersionMismatch is not true), `IMPORT_INVALID`, `CONFLICT`, `NOT_FOUND`, `VALIDATION_FAILED`, `STORAGE_*` | `coa.changes-applied` |
| `sync.mark-shared` | command | 1 | ✅ | `{ coaIds }` (Epic 7 S-2, D49): these COAs, as they are now, are known to the other copies (the UI sends it when a project file is exported) | `{ roots: { coaId: root } }`: a `shared` known version of each is kept in `coa-snapshots` | `NOT_FOUND`, `VALIDATION_FAILED`, `STORAGE_*` | — |
| `sync.status` | query | 1 | ✅ | `{ coaId }` (Epic 7 S-2) | `{ coaId, root, versions: [{ root, at, origin: shared \| sent \| received \| merged, current }] }`: the COA's tree root and its known versions, oldest first (at most 12) | `NOT_FOUND`, `VALIDATION_FAILED`, `STORAGE_*` | — |
| `sync.pack` | command | 1 | ✅ | `{ coaId, base?: root \| null }` (Epic 7 S-2): base left out: the newest version known to the others (shared, sent or received); null: everything | `{ format: coa-builder/sync, version: 1, header, coa: { id, name }, base, head, meta: { base, theirs } \| null, changes: [{ kind: unit \| line, id, theirs } (added) \| { kind, id, was, fields: { field: { base?, theirs? } } } (changed) \| { kind, id, was } (removed)] }`: what changed since base, only the changed fields of a changed item (docs/SYNC.md); records a `sent` known version | `NOT_FOUND`, `VALIDATION_FAILED` (unknown base), `STORAGE_*` | — |
| `sync.preview` | query | 1 | ✅ | `{ package, coaId?, resolutions?: { conflictKey: mine \| theirs } }` (Epic 7 S-2) | `{ coaId, name, exists, revision, root, base, head, baseKnown, upToDate, applied: [{ kind, id, name, action, fields? }], conflicts: [{ key, kind, id, name, field, base, mine, theirs, resolved }], unchanged, resultRoot }`: the three-way merge, nothing saved | `IMPORT_INVALID` (every problem by path; or changes only, to a COA this project lacks), `UNSUPPORTED_VERSION`, `VALIDATION_FAILED`, `STORAGE_*` | — |
| `sync.apply` | command | 1 | ✅ | `{ package, coaId?, expectedRevision? (required when the COA exists), resolutions?, transfer?: { file?, enteredBy?, checkedBy? } }` (Epic 7 S-2) | `{ coa, summary }`: the merge as one new revision with a `sync` transfer record (or the COA created, keeping its id; or unchanged when already up to date); keeps `received` and `merged` known versions | `CONFLICT`, `IMPORT_INVALID`, `UNSUPPORTED_VERSION`, `VALIDATION_FAILED`, `STORAGE_*` | `coa.changes-applied` |
| `system.create` | command | 1 | ✅ | (Superseded by unit templates, D29; kept for data saved before M10-3b, no panel.) `{ name, role: direct \| indirect \| airDefence \| sensor \| other, maxRange (m), minRange? (m), arc? (°, default 360) }` (systems list, D22) | `System` `{ id, revision, name, role, maxRange, minRange?, arc }` | `VALIDATION_FAILED`, `STORAGE_*` | `system.created` |
| `system.update` | command | 1 | ✅ | `{ systemId, expectedRevision, name?, role?, maxRange?, minRange? (null removes), arc? }` | `System` (unchanged, no event, for a no-op) | `VALIDATION_FAILED`, `NOT_FOUND { systemId }`, `CONFLICT { systemId, expectedRevision, actualRevision }`, `STORAGE_*` | `system.updated` |
| `system.delete` | command | 1 | ✅ | `{ systemId, expectedRevision }` | `{ systemId }` | `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `system.deleted` |
| `threat-model.create` | command | 1 | ✅ | `{ name, description? }` (Epic 3: a threat's doctrinal template, IPB step 3) | `ThreatModel` `{ id, revision, name, description, createdAt, updatedAt, formation: { units: [], graphics: [] }, coas: [] }` | `VALIDATION_FAILED`, `STORAGE_*` | `threat-model.created` |
| `threat-model.update` | command | 1 | ✅ | `{ modelId, expectedRevision, name?, description? }` | `ThreatModel` | `VALIDATION_FAILED`, `NOT_FOUND { modelId }`, `CONFLICT`, `STORAGE_*` | `threat-model.updated` |
| `threat-model.set-template` | command | 1 | ✅ | `{ modelId, expectedRevision, target: "formation" \| <threat COA id>, template: { units: [{ id?, sidc, label?, x, y (m), facing?, weapons?: [Weapon], details?, hvt?, end?: { x, y }, systems?: [systemId] (copied in as weapons, D29), cell?: { zone, lane, slot } (D59), task?, purpose? (D67) }], graphics: [{ id?, kind, side? (default hostile), label?, color?, points: [{ x, y }] \| center, radius }], grid?: zone grid (D59) } }`. Replaces the whole template; units in a zone grid's cells are laid out by it (their `x`, `y`, `facing` derived); template space is metres, (0, 0) the reference point, +y the direction of attack. | `ThreatModel` (no event for a no-op) | `VALIDATION_FAILED` (`template.units[i].sidc`, `…x`, `…weapons[j].maxRange`, `…systems[j]` (unknown), …), `NOT_FOUND { modelId, coaId }` for an unknown target, `CONFLICT`, `STORAGE_*` | `threat-model.updated` |
| `threat-model.delete` | command | 1 | ✅ | `{ modelId, expectedRevision }` | `{ modelId }` | `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `threat-model.deleted` |
| `threat-model.export` | query | 1 | ✅ | `{ modelId }` (Epic 5 X-4) | `{ format: coa-builder/threat-model, version: 1, header, model: { name, description, formation, coas } }`: one threat model as a file (docs/THREAT-MODEL-FORMAT.md) | `NOT_FOUND`, `STORAGE_*` | — |
| `threat-model.import` | command | 1 | ✅ | `{ document }`: a threat model file | the new model; a name already used gets "(2)" | `IMPORT_INVALID` (every problem by path), `UNSUPPORTED_VERSION`, `STORAGE_*` | `threat-model.created` |
| `threat-coa.add` | command | 1 | ✅ | `{ modelId, expectedRevision, name, rank?: mostLikely \| mostDangerous \| other (default) }` (IPB step 4). Its play starts as a copy of the formation, with the same unit ids. Only one COA may be most likely, and one most dangerous. | `ThreatModel` | `VALIDATION_FAILED` (name, rank naming the COA that holds it), `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `threat-model.updated { changed: ["coas"] }` |
| `threat-coa.update` | command | 1 | ✅ | `{ modelId, expectedRevision, coaId, name?, rank?, statement?: { who?, what?, when?, where?, why?, how? } (parts given are replaced; ≤ 1000 characters each), endState? }`. The play is set with `threat-model.set-template`, target = coaId; units may have `end: { x, y }` (D26). | `ThreatModel` (no event for a no-op) | `VALIDATION_FAILED` (`statement.<part>`), `NOT_FOUND { modelId, coaId }`, `CONFLICT`, `STORAGE_*` | `threat-model.updated` |
| `threat-coa.remove` | command | 1 | ✅ | `{ modelId, expectedRevision, coaId }` | `ThreatModel` | `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `threat-model.updated` |
| `threat-coa.set-phases` | command | 1 | ✅ | `{ modelId, expectedRevision, coaId, phases: [{ id?, name, time? (H+4), units: [{ unit (a formation unit's id), cell?: { zone, lane } \| x?, y?, task?, purpose?, out?: true }] }] }` (D70): the COA by phase; each phase lists only what changes in it, starting from the phase before (the first from the formation). `[]` makes it a plain play again. A COA with phases is laid from the formation, not from its own play. | `ThreatModel` | `VALIDATION_FAILED` (`phases[i].name`, `…time`, `…units[j].unit` (not in the formation), `…cell`), `NOT_FOUND { modelId, coaId }`, `CONFLICT`, `STORAGE_*` | `threat-model.updated` |
| `threat-coa.place` | command | 1 | ✅ | `{ modelId, play: "formation" \| <threat COA id>, anchor: { lat, lng }, bearing (° true: the direction of attack), phase? (a phase id of a COA by phase, D70; the first when left out), positions: start \| end \| endWithMoves, name? }`. Template point (x, y) goes to the geodesic destination `hypot(x, y)` from the anchor along `bearing + atan2(x, y)` (`domain/placement.js`). Each unit keeps its weapons, HVT tag and details, and its facing becomes a true bearing (bearing + facing); its ranges are drawn from the unit, not stored as graphics. With endWithMoves each move becomes an axis arrow. | `Coa`, a new SITTEMP with `source: { threatModelId, play, anchor, bearing, positions }`, which is kept through changes and undo but not copied by duplicate | `VALIDATION_FAILED` (anchor, bearing, positions, or placed units and graphics that do not fit), `NOT_FOUND { modelId[, coaId] }`, `STORAGE_*` | `coa.placed` |
| `coa.update-from-template` | command | 1 | ✅ | `{ coaId, expectedRevision }` (M10-4a, D30): a COA placed from a threat play takes the play as it is now. Linked units follow its symbols, labels, weapons, HVT tags and details; new units and drawings appear and removed ones go; ids are kept. A unit moved on the map keeps its position; items the user edited (now their own) or deleted (`source.excluded`) are left alone. | `Coa` with `source.modelRevision` updated | `VALIDATION_FAILED` (coaId: not placed), `NOT_FOUND { coaId, modelId[, play] }` (the model or play is gone), `CONFLICT`, `STORAGE_*` | `coa.synced` |
| `coa.re-place` | command | 1 | ✅ | `{ coaId, expectedRevision, anchor?, bearing?, positions?, phase? (D70: shows another phase of its COA; the same units move) }`: moves or turns a placed COA as one piece (its georeference); also takes the play as it is now. Units moved on the map stay where they were put. | `Coa` | as for `coa.update-from-template`, plus `anchor.*`, `bearing`, `positions` | `coa.synced` |
| `symbol.snap-to-template` | command | 1 | ✅ | `{ coaId, expectedRevision, symbolId }`: a linked unit moved on the map goes back to where the template places it. | `{ coaId, revision, symbolId, from, to }` | `VALIDATION_FAILED` (symbolId not linked), `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `symbol.moved` |
| `project.create` | command | 1 | ✅ | `{ name }` (≤ 120 characters; D27). The app stays in its open project. | `Project` `{ id ("p" + up to 11 lower-case letters or digits), name, revision, createdAt, updatedAt }` | `VALIDATION_FAILED`, `STORAGE_*` | `project.created` |
| `project.rename` | command | 1 | ✅ | `{ projectId, expectedRevision, name }`. The Default project starts at revision 0 and is stored from its first rename. | `Project` | `VALIDATION_FAILED`, `NOT_FOUND { projectId }`, `CONFLICT { projectId, expectedRevision, actualRevision }`, `STORAGE_*` | `project.renamed` |
| `project.delete` | command | 1 | ✅ | `{ projectId, expectedRevision }`: deletes the project and every COA, setting, system and threat model in it. Not the Default project, and not the open one. | `{}` | `VALIDATION_FAILED` (projectId), `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `project.deleted` |
| `project.import` | command | 1 | ✅ | `{ document }`: a `coa-builder/project` v1 document as `project.export` writes it. Creates a **new** project with the document's name ("<name> (2)" if that name is taken), settings, COAs, systems and threat models, keeping their ids (so references between them still work). COAs get revision 1; a placed COA's `source` link is not kept. All or nothing. | `Project` | `IMPORT_INVALID { problems: [{ field, reason }] }` (every problem, e.g. `coas[0].symbols[1].sidc`), `UNSUPPORTED_VERSION { found, supported }`, `STORAGE_*` | `project.imported` |
| `unit-template.create` | command | 1 | ✅ | `{ name (≤ 60), sidc, label?, facing?, hvt?, weapons?, details? }` (D29: a ready-made unit; units made from it get a copy) | `UnitTemplate` `{ id, revision, name, sidc, label, …extras }` | `VALIDATION_FAILED` (name, sidc not drawable, `weapons[i].…`, `details.…`), `STORAGE_*` | `unit-template.created` |
| `unit-template.update` | command | 1 | ✅ | `{ templateId, expectedRevision, name?, sidc?, label?, facing?, hvt?, weapons?, details? }` (an empty extra removes it) | `UnitTemplate` (no event for a no-op) | `VALIDATION_FAILED`, `NOT_FOUND { templateId }`, `CONFLICT { templateId, expectedRevision, actualRevision }`, `STORAGE_*` | `unit-template.updated` |
| `unit-template.delete` | command | 1 | ✅ | `{ templateId, expectedRevision }`. Units made from it are not changed. | `{ templateId }` | `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `unit-template.deleted` |
| `unit-template.import` | command | 1 | ✅ | `{ document }`: a `coa-builder/unit-templates` v1 document (`docs/UNIT-TEMPLATES.md`). Adds every template with new ids; all or nothing. | `{ templates }` | `IMPORT_INVALID { problems }` (e.g. `templates[2].weapons[0].maxRange`), `UNSUPPORTED_VERSION`, `STORAGE_*` | `unit-template.created` (each) |
| `unit-template.from-systems` | command | 1 | ✅ | `{}`: one template per system in the systems list, named after it and carrying it as its one weapon, with a plain hostile land-unit symbol to edit. Names already used are skipped; the systems list is not changed. | `{ templates }` | `STORAGE_*` | `unit-template.created` (each) |
| `weather.create` | command | 1 | ✅ | `{ name (≤ 80), area? (≤ 120), timeZone? (default "Z") }` (Epic 4, D35: a forecast for the project's AO) | `Forecast` `{ id, revision, name, area, timeZone, createdAt, updatedAt, periods: [], light: [] }` | `VALIDATION_FAILED`, `STORAGE_*` | `weather.created` |
| `weather.update` | command | 1 | ✅ | `{ forecastId, expectedRevision, name?, area?, timeZone? }` | `Forecast` | `VALIDATION_FAILED`, `NOT_FOUND { forecastId }`, `CONFLICT { forecastId, expectedRevision, actualRevision }`, `STORAGE_*` | `weather.updated` |
| `weather.set-period` | command | 1 | ✅ | `{ forecastId, expectedRevision, date: "YYYY-MM-DD", half: "0000-1200" \| "1200-2400", values: { temperatureMaxC?, temperatureMinC?, windSpeedKt?, windGustKt?, windDirectionDeg?, visibilityKm?, ceilingFt?, cloudCoverPct?, precipitation?: none \| drizzle \| rain \| snow \| sleet \| freezingRain \| hail \| thunderstorm, precipitationMm?, humidityPct?, notes? } }` (the form): merged into the period; `null` removes a value | `Forecast` (periods sorted) | `VALIDATION_FAILED`, `NOT_FOUND { forecastId }`, `CONFLICT { forecastId, expectedRevision, actualRevision }`, `STORAGE_*` (`values.*` with their limits) | `weather.updated` |
| `weather.remove-period` | command | 1 | ✅ | `{ forecastId, expectedRevision, date, half }` | `Forecast` | `NOT_FOUND { forecastId, date, half }`, `CONFLICT`, `STORAGE_*` | `weather.updated` |
| `weather.set-light` | command | 1 | ✅ | `{ forecastId, expectedRevision, date, values: { bmnt?, sunrise?, sunset?, eent?, moonrise?, moonset? ("HHMM"), illuminationPct? } }` | `Forecast` | `VALIDATION_FAILED`, `NOT_FOUND { forecastId }`, `CONFLICT { forecastId, expectedRevision, actualRevision }`, `STORAGE_*` | `weather.updated` |
| `weather.remove-light` | command | 1 | ✅ | `{ forecastId, expectedRevision, date }` | `Forecast` | `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `weather.updated` |
| `weather.import` | command | 1 | ✅ | `{ forecastId, expectedRevision, periods?: [{ date, half, ...values }], light?: [{ date, ...values }], mode?: merge (default) \| replace }`: many rows at once (the CSV import, D37). All or nothing | `Forecast` | `VALIDATION_FAILED` (every problem: `periods[i].…`, `light[i].…`, repeated periods), `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `weather.updated` |
| `weather.delete` | command | 1 | ✅ | `{ forecastId, expectedRevision }` | `{ forecastId }` | `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `weather.deleted` |
| `weather-criterion.create` | command | 1 | ✅ | `{ name (≤ 60), group? (≤ 40), rules?: [{ factor, amber?, red? }] }` (D36: critical values for an operation or system). Factors: the period's numbers that have a worse direction, `illuminationPct` and `precipitation` (lists of types). Lower is worse for visibility, ceiling, minimum temperature and illumination | `Criterion` `{ id, revision, name, group, example, rules }` | `VALIDATION_FAILED` (`rules[i].factor`, `rules[i].red` on the wrong side of amber, …), `STORAGE_*` | `weather-criterion.created` |
| `weather-criterion.update` | command | 1 | ✅ | `{ criterionId, expectedRevision, name?, group?, rules? }`; an edited example is no longer marked as one | `Criterion` | `VALIDATION_FAILED`, `NOT_FOUND { criterionId }`, `CONFLICT`, `STORAGE_*` | `weather-criterion.updated` |
| `weather-criterion.delete` | command | 1 | ✅ | `{ criterionId, expectedRevision }` | `{ criterionId }` | `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `weather-criterion.deleted` |
| `weather-criterion.add-examples` | command | 1 | ✅ | `{}`: adds the starter critical values, marked `example: true`, skipping names already used. Examples, not doctrine (D36) | `{ criteria }` | `STORAGE_*` | `weather-criterion.created` (each) |
| `settings.update` | command | 1 | ✅ | `{ expectedRevision, frame?: Frame \| null, marking?: { text, color }, ao?: { name?, points } \| null }` (ao: the area of operations, E6-6; null clears it). `Frame = { aspect: "16:9"\|"4:3"\|"5:4", center: {lat, lng}, width }`, where `width` is in degrees of longitude (0 < width ≤ 360). The marking has non-blank text of at most 80 characters, and a colour in `#rrggbb` form. | `Settings` `{ revision, frame, marking }`. An unchanged update is a no-op. | `VALIDATION_FAILED` (frame.*, marking.*), `CONFLICT {coaId: "settings", …}`, `STORAGE_*` | `settings.updated { settings, changed }` |

No `coa.export` command: export is a read and needs no change to the core. Slides include lines, areas and range rings (display item `path`). The Export section reads
COAs with `coa.get` and writes the file itself, for PNG slides (`src/adapters/export/slide-layout.js`,
`paint-slide.js`) and data files (`src/adapters/files/coa-data.js`: JSON, GeoJSON, CSV).

### 6.3 Queries: driving adapters → core

| Type | Kind | v | Status | Payload | Reply value | Errors |
|---|---|---|---|---|---|---|
| `coa.list` | query | 1 | ✅ | `{}` | `CoaSummary[]`, most recently updated first | `STORAGE_*` |
| `coa.get` | query | 1 | ✅ | `{ coaId }` | `Coa` | `VALIDATION_FAILED` (coaId), `NOT_FOUND` |
| `system.list` | query | 1 | ✅ | `{}` | `System[]` by name (natural order); stored documents that are not valid systems are skipped | `STORAGE_*` |
| `threat-model.list` | query | 1 | ✅ | `{}` | summaries `{ id, name, revision, updatedAt, unitCount, coaCount }` by name | `STORAGE_*` |
| `threat-model.get` | query | 1 | ✅ | `{ modelId }` | `ThreatModel` | `NOT_FOUND { modelId }` |
| `project.list` | query | 1 | ✅ | `{}` | `[{ id, name, revision, updatedAt, current }]`: the Default project first (always there), then by name; `current` marks the open one | `STORAGE_*` |
| `project.get` | query | 1 | ✅ | `{ projectId? }` (the open project when left out) | `Project` | `VALIDATION_FAILED`, `NOT_FOUND { projectId }` |
| `project.export` | query | 1 | ✅ | `{}` | The open project as one plain-JSON document: `{ format: "coa-builder/project", version: 1, header, name, exportedAt, settings: { frame, marking }, coas: Coa[], systems: System[], threatModels: ThreatModel[], unitTemplates: UnitTemplate[], weatherForecasts: Forecast[], weatherCriteria: Criterion[] }` | `STORAGE_*` |
| `unit-template.list` | query | 1 | ✅ | `{}` | `UnitTemplate[]` by name (natural order); stored documents that are not valid templates are skipped | `STORAGE_*` |
| `orbat.create` | command | 1 | ✅ | `{ name (≤ 60), strength? (1–100 percent, D81), units?: [{ id?, sidc, label?, modifiers?, hvt?, weapons?, details?, template? }] }` (Epic 8, D52): an order of battle, units with no position; names unique within it (placed units are matched by name) | `Orbat` `{ id, revision, name, createdAt, updatedAt, units }` (units given ids) | `VALIDATION_FAILED` (`units[i].sidc`, `units[i].label` twice…), `STORAGE_*` | `orbat.created` |
| `orbat.update` | command | 1 | ✅ | `{ orbatId, expectedRevision, name?, units?, strength? }`: `units` replaces the list (units without an id are new); `strength` is the force's strength in percent (1–100; `null` or 100: full, D81) | `Orbat` (unchanged, no event, for a no-op) | `VALIDATION_FAILED`, `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `orbat.updated` |
| `event-matrix.set` | command | 1 | ✅ | `{ expectedRevision (0 before the first), rows: [{ id?, nai, indicator, earliest?, latest?, coa?, dp?, notes? }] }` (D69): the whole matrix, as one revision; times are from H-hour (`H+5`, `H-24`), written one way; a row without an id is new. | `{ revision, rows }` (no event when nothing changed) | `VALIDATION_FAILED` (`rows[i].nai`, `…indicator`, `…earliest`), `CONFLICT`, `STORAGE_*` | `event-matrix.updated` |
| `gaps.set` | command | 1 | ✅ | `{ expectedRevision (0 before the first), rows: [{ id?, gap, why?, assumption?, status? }] }` (D75): the whole list, as one revision; a row without an id is new | `{ revision, rows }` | `VALIDATION_FAILED { problems }`, `CONFLICT` |
| `orbat.delete` | command | 1 | ✅ | `{ orbatId, expectedRevision }` | `{ orbatId }` | `NOT_FOUND`, `CONFLICT`, `STORAGE_*` | `orbat.deleted` |
| `orbat.list` | query | 1 | ✅ | `{ resolved? }`. With `resolved: true` each unit of a unit type (its `template`) has the type's details (equipment…) and weapons where it gives none itself (D66): for showing and working out; and each unit's own equipment is at the order of battle's `strength` (D81: each count rounded, never below 1). Without, the units as stored: for editing and saving. | `Orbat[]` by name | `STORAGE_*` | — |
| `orbat.get` | query | 1 | ✅ | `{ orbatId }` | `Orbat` | `NOT_FOUND`, `VALIDATION_FAILED`, `STORAGE_*` | — |
| `orbat.strength` | query | 1 | ✅ | `{ coaId }` | `{ coaId, units: [{ symbolId, label, own, total, includes, orbat, state, amplifier, detached, attached }], accounting: [{ orbat, rows: [{ label, status, inside }] }] }`: each unit's own equipment and its total with the units under it not on the COA (D55); its task-organisation state (whole, reduced, hq), amplifier ((-), (+), (±)), the units placed apart from it and attached to it; every order-of-battle unit placed, inside a placed unit, or missing (D60) | `NOT_FOUND`, `VALIDATION_FAILED`, `STORAGE_*` | — |
| `event-matrix.get` | query | 1 | ✅ | `{}` | `{ revision, rows, checks: { unknownNais, emptyNais, unknownDps, unknownCoas, backwards (row ids), sameForAll, silentCoas } }` (D69): the rows as typed, and what does not line up with the NAIs, TAIs and decision points drawn (any COA or layer) and the threat COAs, threat models and COAs by name | `STORAGE_*` | — |
| `gaps.get` | query | 1 | ✅ | `{}` | `{ revision, rows, counts: { total, open } }` (D75): a gap is open until its status starts with decided, answered, closed, done or resolved | |
| `process.get` | query | 1 | ✅ | `{}` | `{ steps: [{ n, title, items: [{ key, text, done, detail, section }] }], done, total, next: { step, key, text, detail, section } \| null }` (D75): the four steps of IPOE read from the project's data; an item is done when its data exists; `section` is the panel section where it is worked on | |
| `unit-template.export` | query | 1 | ✅ | `{}` | `{ format: "coa-builder/unit-templates", version: 1, templates: [...] }` without ids, ready for `unit-template.import` | `STORAGE_*` |
| `weather.list` | query | 1 | ✅ | `{}` | `[{ id, name, area, revision, periodCount, firstDate, lastDate }]` by name | `STORAGE_*` |
| `weather.get` | query | 1 | ✅ | `{ forecastId }` | `Forecast` | `NOT_FOUND { forecastId }` |
| `weather.matrix` | query | 1 | ✅ | `{ forecastId }` | `{ periods: [{ date, half }], rows: [{ criterionId, name, group, example, cells: [{ rating: green \| amber \| red \| unknown, reasons }] }] }`: the weather effects matrix; the worst rule wins, unknown only when no rule had data | `NOT_FOUND`, `STORAGE_*` |
| `weather.export` | query | 1 | ✅ | `{ forecastId }` (Epic 5 X-4) | `{ format: coa-builder/weather, version: 1, header, forecast, criteria, matrix }`: the forecast with the critical values and effects matrix, as one JSON document | `NOT_FOUND`, `STORAGE_*` |
| `weather-criterion.list` | query | 1 | ✅ | `{}` | `Criterion[]` by group, then name | `STORAGE_*` |
| `export.header` | query | 1 | ✅ | `{ format, formatVersion?, coaIds? }` (Epic 5 X-1; coaIds E6-3) | `{ classification, classificationColor, project, exportedAt, dtg, application, format, formatVersion, versions? }`; with coaIds, `versions: [{ coa, fingerprint }]`: the open project's marking and name for a file about to be written; every data export carries it | `VALIDATION_FAILED`, `STORAGE_*` |
| `settings.get` | query | 1 | ✅ | `{}` | `Settings`. Before the first save: `{ revision: 0, frame: null, marking: { text: "UNCLASSIFIED", color: "#007a33" } }` | `STORAGE_*` |
| `symbol.preview` | query | 1 | ✅ | `{ sidc, label?, modifiers?, size?, labelMask? }`. `sidc` can be any string; `size` is 10–200, default 40; `labelMask: true` puts a white box behind the label (D97). | `{ svg, valid, warnings[], anchor: {x, y}, width, height }`. A malformed SIDC is still drawn, but `valid` is false and a format warning comes first. | `VALIDATION_FAILED` (sidc not a string, label, modifiers.*, size) |

### 6.4 Events: core → subscribers (driving adapters)

All events have `kind: "event"` and `meta.source: "app"`, and carry the command's `meta.actor`
when it had one. `correlationId` and `causationId` point at the command that caused them.

| Type | v | Status | Payload | Typical subscribers |
|---|---|---|---|---|
| `coa.created` | 1 | ✅ | `{ coa }` | CoaListView |
| `coa.updated` | 1 | ✅ | `{ coa, changed: string[] }` | CoaListView |
| `coa.duplicated` | 1 | ✅ | `{ sourceCoaId, coa }` | CoaListView |
| `coa.deleted` | 1 | ✅ | `{ coaId }` | CoaListView, LeafletMapView, SymbolEditor |
| `coa.imported` | 1 | ✅ | `{ coa }` | CoaListView |
| `coa.restored` | 1 | ✅ | `{ coa }` | active-COA store (all views), CoaListView, undo history |
| `coa.changes-applied` | 1 | ✅ | `{ coa, transfer }` | active-COA store (all views), CoaListView, undo history |
| `coa.placed` | 1 | ✅ | `{ coa }` | active-COA store, CoaListView |
| `coa.synced` | 1 | ✅ | `{ coa, added, removed }`: a placed COA brought up to date with its play or moved as one piece | active-COA store, CoaListView |
| `system.created` | 1 | ✅ | `{ system }` | SystemsView |
| `system.updated` | 1 | ✅ | `{ system, changed }` | SystemsView |
| `system.deleted` | 1 | ✅ | `{ systemId }` | SystemsView |
| `threat-model.created` | 1 | ✅ | `{ model }` | Threat models workspace |
| `threat-model.updated` | 1 | ✅ | `{ model, changed }` | Threat models workspace |
| `threat-model.deleted` | 1 | ✅ | `{ modelId }` | Threat models workspace |
| `project.created` | 1 | ✅ | `{ project }` | Project section |
| `project.renamed` | 1 | ✅ | `{ project }` | Project section, header |
| `project.deleted` | 1 | ✅ | `{ projectId }` | Project section |
| `project.imported` | 1 | ✅ | `{ project, counts: { coas, systems, threatModels, unitTemplates, weatherForecasts } }` | Project section |
| `unit-template.created` | 1 | ✅ | `{ template }` | Unit templates section, unit editors |
| `unit-template.updated` | 1 | ✅ | `{ template, changed }` | Unit templates section, unit editors |
| `unit-template.deleted` | 1 | ✅ | `{ templateId }` | Unit templates section, unit editors |
| `orbat.created` | 1 | ✅ | `{ orbat }` | ORBAT section |
| `orbat.updated` | 1 | ✅ | `{ orbat }` | ORBAT section |
| `event-matrix.updated` | 1 | ✅ | `{ matrix }` | Event matrix section |
| `gaps.updated` | 1 | ✅ | `{ gaps }` | Process section |
| `orbat.deleted` | 1 | ✅ | `{ orbatId }` | ORBAT section |
| `weather.created` | 1 | ✅ | `{ forecast }` | Weather workspace |
| `weather.updated` | 1 | ✅ | `{ forecast, changed }` | Weather workspace |
| `weather.deleted` | 1 | ✅ | `{ forecastId }` | Weather workspace |
| `weather-criterion.created` | 1 | ✅ | `{ criterion }` | Weather workspace |
| `weather-criterion.updated` | 1 | ✅ | `{ criterion, changed }` | Weather workspace |
| `weather-criterion.deleted` | 1 | ✅ | `{ criterionId }` | Weather workspace |
| `coa.externally-changed` | 1 | ⏳ | `{ coaId }`. Published by the StorageWatcher adapter, not by a handler. | all views |
| `symbol.added` | 1 | ✅ | `{ coaId, revision, symbol }` | LeafletMapView, SymbolEditor, CoaListView |
| `symbol.updated` | 1 | ✅ | `{ coaId, revision, symbol, changed: ('sidc' \| 'label' \| 'modifiers' \| 'facing' \| 'hvt' \| 'weapons' \| 'details')[] }` | LeafletMapView, SymbolEditor |
| `symbol.moved` | 1 | ✅ | `{ coaId, revision, symbolId, from: LatLng, to: LatLng }` | LeafletMapView, SymbolEditor |
| `symbol.removed` | 1 | ✅ | `{ coaId, revision, symbolId }` | LeafletMapView, SymbolEditor, CoaListView |
| `graphic.added` | 1 | ✅ | `{ coaId, revision, graphic }` | LeafletMapView, GraphicsView |
| `graphic.updated` | 1 | ✅ | `{ coaId, revision, graphic, changed }` | LeafletMapView, GraphicsView |
| `graphic.removed` | 1 | ✅ | `{ coaId, revision, graphicId }` | LeafletMapView, GraphicsView |

### 6.5 Driven ports: core → driven adapters

| Port | Method | Returns | Errors | Adapters |
|---|---|---|---|---|
| `Clock` ✅ | `now()` | ISO-8601 UTC string, never goes backwards | — | `FixedClock` ✅ (tests), `SystemClock` ✅ |
| `IdGenerator` ✅ | `next(prefix?)` | unique non-blank id ≤ 128 chars, starts with prefix | — | `SequenceIdGenerator` ✅ (tests), `CryptoIdGenerator` ✅ (`randomUUID`, or `getRandomValues` in non-secure contexts) |
| `DocumentRepository` ✅ (D31, the one storage port) | `list(collection)` | `Promise<Result<Doc[]>>` sorted by id. Unreadable stored documents are skipped, not fatal. | `STORAGE_*` | `InMemoryDocumentRepository` ✅: the app's storage since D51, one per open workbook (the workbook file is the state; `src/adapters/ui/workbook-session.js`). `HttpFileDocumentRepository` ✅ (`serve.ps1`) and `LocalStorageDocumentRepository` ✅ (browser) are read at start-up (`pickStorage`) only to offer work saved before workbooks. |
| | `get(collection, id)` | `Promise<Result<Doc>>` | `NOT_FOUND {collection, id}` | |
| | `save(collection, doc, {expectedRevision})` | `Promise<Result<void>>`. `expectedRevision: 0` creates. | `CONFLICT {collection, id, expectedRevision, actualRevision}`, `NOT_FOUND`, `STORAGE_*` | |
| | `remove(collection, id, {expectedRevision})` | `Promise<Result<void>>` | `NOT_FOUND`, `CONFLICT` | |
| `SymbolRenderer` ✅ | `render(sidc, {label?, modifiers?, size?})` | `{ svg, valid, warnings[], anchor, width, height }`, plain JSON. Synchronous, and never throws. | — (invalid is reported with `valid: false`) | `MilsymbolRenderer` ✅ (an unknown symbol set counts as invalid; the app's SIDC extension, D54, is checked as its standard code and drawn by `custom-icons.js`), `StubRenderer` ✅ (tests) |
| `FileGateway` ⏳ | `saveJson(filename, data)` | `Promise<Result<void>>` | `UNEXPECTED` | `BrowserFileGateway` ⏳ |

Each driven port has a **contract suite** in `tests/contracts/`. Every adapter for the port, test
doubles included, must pass it.

### 6.6 Storage boundary: the COA file format and serve.ps1's file API ✅

**File format** (`src/adapters/persistence/geojson-coa.js`). Each COA is one GeoJSON `FeatureCollection`. The same format is used for files, browser storage, and later import/export:

```jsonc
{ "type": "FeatureCollection",
  "coa": { "schemaVersion": 2, "id": "coa-…", "name": "…", "description": "…", "revision": 3,
           "createdAt": "…Z", "updatedAt": "…Z", "frame"?: { … } },
  "features": [
    { "type": "Feature", "id": "sym-…",
      "geometry": { "type": "Point", "coordinates": [-116, 35] },            // [lng, lat]
      "properties": { "sidc": "10031000001211000000", "label": "A/1-5",
                      "higherFormation": "1-5 INF" } },                    // modifiers are flat columns
    { "type": "Feature", "id": "gfx-…",                                       // v2: lines, areas, range rings
      "geometry": { "type": "LineString", "coordinates": [[-118, 34], [-117.8, 34.2]] },
      "properties": { "kind": "phaseLine", "side": "friendly", "label": "PL GOLD" } } ] }
```

**Versions.** 1 = units only; 2 adds features with `properties.kind` (LineString / closed Polygon /
Point + `radius`). Reading migrates step by step (`MIGRATIONS[n]` turns version n into n + 1), so
every storage and import path accepts any supported version and writes the current one. A newer
version gives `UNSUPPORTED_VERSION { found, supported }` and nothing is changed.

Reading trusts nothing. Every field goes through the domain rules, and failures give `IMPORT_INVALID { problems: [{ field: "features[2].properties.sidc", … }] }`. A newer `schemaVersion` gives `UNSUPPORTED_VERSION`.

**File API** (in `serve.ps1`; the contract is `tests/contracts/file-api.contract.js`, run against the real script and its Node fake):

| Request | Responses |
|---|---|
| `GET /api/health` | `200 { storage: "files", dataDir }` |
| `GET /api/coas` | `200 { ids: [...] }`. The server never parses documents for the list; the client reads and validates each one, so a corrupt file can't break it. |
| `GET /api/coas/{id}` | `200` document with `ETag: "<revision>"` · `404` |
| `PUT /api/coas/{id}` + `If-None-Match: *` | `201` created · `409 { expectedRevision: 0, actualRevision }` |
| `PUT /api/coas/{id}` + `If-Match: "<rev>"` | `200` · `409 { expectedRevision, actualRevision }` · `404` |
| `DELETE /api/coas/{id}` + `If-Match: "<rev>"` | `204` · `409` · `404` |
| missing precondition · bad id or body · body > 10 MB · other methods | `428` · `400` · `413` · `405` |

Files are `<dataDir>/<id>.geojson` (default `<app folder>/data`, git-ignored), written to a temp file and then swapped in.

### 6.7 Error codes

| Code | Meaning | Typical `details` |
|---|---|---|
| `VALIDATION_FAILED` | payload or domain rule broken | `{ problems: [{field, reason}] }` |
| `INVALID_SIDC` | a well-formed SIDC that the SymbolRenderer doesn't recognise. A malformed SIDC is a `VALIDATION_FAILED` problem on `sidc`, so it can be reported together with other problems. | `{ sidc, warnings }` |
| `NOT_FOUND` | no such COA or symbol | `{ coaId }` / `{ coaId, symbolId }` |
| `CONFLICT` | stale `expectedRevision` | `{ coaId, expectedRevision, actualRevision }` |
| `UNKNOWN_MESSAGE_TYPE` | no handler for the type | `{ type }` |
| `INVALID_ENVELOPE` | not a valid envelope, or the wrong kind for the call | `{ problems }` |
| `UNSUPPORTED_VERSION` | payload `v` or stored schema version not supported | `{ type, v, supported }` |
| `STORAGE_UNAVAILABLE` / `STORAGE_QUOTA_EXCEEDED` | storage blocked or full | adapter-specific |
| `IMPORT_INVALID` | an imported file is not a COA document | `{ problems }` |
| `UNEXPECTED` | a bug: a handler, middleware or adapter threw | `{ type, cause }` |

## 7. Data shapes

```jsonc
// Coa (the reply value of coa.create / coa.get; payload.coa of coa.* events)
{ "id": "coa-…", "name": "Envelopment", "description": "", "revision": 1,
  "createdAt": "2026-11-22T20:40:00.000Z", "updatedAt": "2026-11-22T20:40:00.000Z",
  "symbols": [ /* MapSymbol */ ] }

// MapSymbol
{ "id": "sym-…", "sidc": "10031000001211000000", "position": { "lat": 34.05, "lng": -117.6 },
  "label": "A/1-5", "modifiers": { "higherFormation": "1-5 INF" } }

// CoaSummary (coa.list)
{ "id": "coa-…", "name": "Envelopment", "symbolCount": 3, "revision": 4, "updatedAt": "…" }
```

## 8. How the boundaries are tested

Tests send and receive **messages at the boundaries**. They do not call internal functions.

| Boundary | Tested by | What a test does |
|---|---|---|
| Application API (driving port) | `tests/application/*.test.js` using `tests/support/app-harness.js` | Sends command and query envelopes, then asserts on reply envelopes, published events, and later query results. Uses in-memory driven adapters. |
| Message bus mechanics | `tests/application/bus/message-bus.test.js` | Envelopes in and out, with throwaway handlers. |
| Envelope format (shared by every adapter) | `tests/shared/envelope.test.js` | Builds, validates and JSON round-trips envelopes. |
| Driven ports | `tests/contracts/*.contract.js`, run by `tests/adapters/**` and `tests/support/doubles.test.js` | Calls port methods and asserts on the returned Results. |
| Storage format | `tests/adapters/persistence/geojson-coa.test.js` (specific reason: the file format is itself a boundary, used by GIS tools, `serve.ps1` and imports) | Converts COA → document → COA and checks invalid documents. |
| Data files ✅ (export and re-import) | `tests/adapters/files/coa-data.test.js` (specific reason: the files are a boundary read by spreadsheets, GIS tools and other systems) | COAs from the real app → JSON/GeoJSON/CSV text → `readImportFile` → `coa.import`: round trips, CSV quoting/BOM/formula defence, problems by row/feature, and the CSV/GeoJSON examples. |
| Import format ✅ | `tests/application/coa-import.test.js` (through `coa.import`); `tests/adapters/files/import-file.test.js` (file text → document); `tests/adapters/rendering/import-examples.test.js` (specific reason: the published examples must render with the real milsymbol) | Documents in → replies and events out. The same file checks that `docs/import/coa-import.schema.json` lists exactly the accepted fields and that every example imports. |
| File API | `tests/contracts/file-api.contract.js` against the Node fake and the real `serve.ps1` | HTTP requests in → statuses, headers and bodies out. |
| App client ✅ | `tests/adapters/ui/app-client.test.js` (Node) | Client calls in → envelopes to a real or recording app; replies and events → Results and remembered revisions. |
| UI adapters ✅ (shell, COA list, map, symbol editor, export, lines & areas: graphics layer, draw tool, panel) | `tests/browser/*.spec.js` in the dependency-free runner `tests/browser/index.html`. Open it on the dev server, or run it headless. | DOM events in → state, envelopes or the app client out; published events → DOM out. Mounted on the real `index.html` markup. |
| `serve.ps1` (dev server; will host the file API in COA-3.2) | `tests/serve/serve-ps1.test.js` starts the real script when PowerShell is available | HTTP requests in → status, headers and bytes out. |
| Structure | `tests/architecture.test.js`, `tests/skeleton.test.js`, `tests/docs.test.js` | Fitness checks: the dependency rule, the project layout, and this catalogue matching the code. |
