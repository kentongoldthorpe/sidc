# Open source C2, military planning, staff-product and wargaming tools (excluding ORBAT Mapper and the TAK family)

Research date: 2026-12-02. Method notes that apply to every section:

- **Verified from source** means I read the repository itself (shallow clone of the default branch on 2026-12-02) or the rendered GitHub page. Cited as GitHub URLs.
- **Search snippet only** means the page could not be opened from this environment and I only saw a search-engine summary. Marked each time.
- **Unreachable hosts from this environment** (DNS blocked by the session's network allowlist): `odin.syncpoint.io`, `www.map.army`, `nbschultz97.github.io`. Also not opened: `kadas-albireo.github.io`, `plugins.qgis.org`, `maps.plan-ops.fr`, `hawg-ops.com`, `vassalengine.org`, `panopticon-ai.com` (not attempted after the first DNS failures; GitHub was used instead). `github.com/syncpoint/ODIN` (ODIN v1) returned 404 on the web and asked for credentials on git, so nothing about v1 is verified here.
- GitHub star counts are from the GitHub search API or rendered pages on 2026-12-02.

Tools covered, in one line each (details in the sections below):

| Tool | What it is | Viewer / editor | Licence | State at 2026-12-02 |
|---|---|---|---|---|
| ODINv2 (Syncpoint) | Desktop C2IS (Electron), 2525C symbols on layers, Matrix replication | Both | AGPL-3.0 | Active; v3.3.0, last commit 2026-10-21 |
| KADAS Albireo 2 | QGIS-based map application of the Swiss Armed Forces, MilX symbols through an optional proprietary interface | Both | GPL-2.0 (MilX library proprietary) | Active; last commit 2026-11-25 |
| qgis-app6d-plugin (INTELLIGEO) | QGIS 3 plugin: APP-6(D) catalogue, ORBAT manager, temporal filter | Editor inside QGIS | GPL-2.0 | Active; v0.2.1 on 2026-11-27 |
| qgis-milstd2525-plugin (Planet Federal/Boundless) | QGIS renderer for a SIDC attribute | Renderer only | GPL-2.0 | Dormant since 2020 |
| QGIS-Military-Symbols (nwroyer) | QGIS symbol-layer type for 2525E / APP-6E, SIDC or natural-language name | Renderer only | MIT | Last push 2025-04 |
| Esri Military Tools / military-planner / military-symbology | ArcGIS toolboxes, add-ins and a planner prototype | Both (inside ArcGIS) | Apache-2.0 | All archived 2024-08 |
| Arma3TacMap / Plan-Ops maps | Browser tactical map for Arma 3 mission planning, with ORBAT, phases and message templates | Both | MIT | Active; last commit 2026-11-21 |
| Hawg Ops | Web CAS/CSAR scenario planner (9-line, 15-line generators) | Both | App closed; public repo is an issue tracker | v4 released 2023-10-26; an open issue "HAWG OPS DOWN" from 2025-10 |
| VASSAL | Board-wargame engine; modules are zip + XML | Both | LGPL | Active; tag 3.8.4 exists |
| Panopticon AI | Web military simulation, Gym-compatible | Both | Apache-2.0 | Last push 2025-09 |
| Snow Globe (IQT Labs) | LLM-played open-ended text wargames | Runner | Apache-2.0 | Last commit 2025-11-17 |
| COA-Forge (snehaislamm) | Python proof of concept: generate COAs, Monte Carlo war-game, decision brief | Generator | MIT | 2 commits, 2026-11 |
| co2milxly | Converter: Command Ops 2 KML export to MilX for map.army | Converter | none stated | Pushed 2026-11-07 |
| map.army (closed, context only) | Web 2525 overlay editor with MilX layers | Both | Closed, free tier | Docs describe formats |

---

## 1. For each tool: who is it for, what workflow does it support, headline features, viewer or editor?

### Takeaway
The open tools split into three groups: situation-map editors that stop at "symbols on layers" (ODINv2, KADAS, the QGIS plugins, map.army), hobby and training planners that add phases, ORBATs and message forms on top of a map (Arma3TacMap, Hawg Ops, Esri's archived Military Planner prototype), and research code that generates or war-games COAs without a real map editor. None of the open tools found models doctrinal threat templates, situation templates, event matrices or NAI/indicator tables as structured data; that area is unoccupied.

### Cited Findings

**ODINv2 (Syncpoint GmbH, Austria)**
- Describes itself as an "Open Source Command and Control Information System (C2IS)"; successor of ODINv1, "completely rewritten", adding "layer-level links and styles, searchable `#tag`s for features, layers, symbols". — [ODINv2 README](https://github.com/syncpoint/ODINv2/blob/main/README.md)
- The German concepts tutorial states its purpose as situation display on digital maps with military and civil symbols to NATO standard (APP-6). — [tutorial-grundkonzepte.de.md](https://github.com/syncpoint/ODINv2/blob/main/docs/tutorial-grundkonzepte.de.md)
- It is an editor and viewer. Workflow as documented: create or open a project in the project manager; create layers (a default layer is created implicitly when the first feature is drawn and none exists); pick a symbol from the palette by double click to start drawing; tag layers and features; hide, lock, share layers; export a layer or print the map. — [CHANGELOG.txt](https://github.com/syncpoint/ODINv2/blob/main/CHANGELOG.txt), [tutorial](https://github.com/syncpoint/ODINv2/blob/main/docs/tutorial-grundkonzepte.de.md), [replication guide](https://github.com/syncpoint/ODINv2/blob/main/docs/replication/ODIN%20Replication.md)
- Headline features in the current README: real-time collaboration over Matrix with optional end-to-end encryption; member roles (Owner, Administrator, Contributor); elevation readout and an elevation profile tool; NIDO WebSocket API for external systems; live data sources (read-only tracks); place search through Nominatim; self-update. — [README](https://github.com/syncpoint/ODINv2/blob/main/README.md)
- Other features visible in the changelog and code: distance and area measurement, layer styles, tile-layer min/max zoom, markers, bookmarks, multiple coordinate formats, WGS84 graticule, lock for layers and features, command palette, a print mode producing PDF. — [CHANGELOG.txt](https://github.com/syncpoint/ODINv2/blob/main/CHANGELOG.txt), [print component](https://github.com/syncpoint/ODINv2/tree/main/src/renderer/components/print)
- Feature properties use 15-character letter SIDCs in the API examples (`"sidc": "SFGPUCI----D---"`), that is the 2525C / APP-6 letter-code form, with text modifiers as `t`, `t1`. — [docs/NIDO.md](https://github.com/syncpoint/ODINv2/blob/main/docs/NIDO.md)

**KADAS Albireo 2**
- "A mapping application based on QGIS and targeted at non-specialized users, providing enhanced functionalities in areas such as drawing, measuring, terrain analysis". — [README](https://github.com/kadas-albireo/kadas-albireo2/blob/main/README.md)
- The repository's `publiccode.yml` lists "usedBy: Swiss Armed Forces", organisation "Groupement Défense", and says it is "primarily used by the Swiss Armed Forces to access geoservices, create operational plans, analyze the terrain and the environment efficiently", "maintained and advanced with the support of swisstopo". — [publiccode.yml](https://github.com/kadas-albireo/kadas-albireo2/blob/main/publiccode.yml)
- README feature list: streamlined (ribbon-style) interface; annotations (geometries, pins, georeferenced pictures, symbols); geodetic measurement; terrain analysis (slope, hillshade, viewshed, line of sight); numeric input for all drawing; GPS and GPX waypoint/route editor; multiple map views; 3D globe; UTM/MGRS and guide grids; search; geodata catalogue; online/offline detection with online/offline project templates; printing; KML and GPKG import/export; support for the MSS-MilX symbol library from gs-soft. — [README](https://github.com/kadas-albireo/kadas-albireo2/blob/main/README.md)
- Workflow: a project is created automatically at start from an online or an offline template depending on whether the computer is on the network; the user adds data from the catalogue, draws, analyses, then prints or exports. — [docs/en/map.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/map.md)
- The "MSS" ribbon tab holds the "situation report" functions (draw and edit MSS symbols, manage MilX layers) and "is inactive if the KADAS MSS-MilX interface is not installed". — [docs/en/mss.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/mss.md)
- Draw tab also offers "SymTaZ symbols", "Guide grid" and "Bullseye"; Analysis tab offers measuring, height profile and line of sight, slope and hillshade, viewshed, min/max and ephemeris. — [docs/en/draw.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/draw.md), [docs/en/analysis.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/analysis.md)

**QGIS plugins**
- qgis-app6d-plugin: "a full military symbol library following the NATO APP-6(D) standard, an ORBAT manager, and temporal layer filtering via the QGIS Temporal Controller". Toolbar buttons: Symbol Catalog, Symbol Editor, ORBAT Manager, Layer Manager, Settings. Symbols are dragged from the catalogue to the canvas; double click opens the editor. Symbols render through a built-in local HTTP server running milsymbol.js. — [README](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/README.md)
- qgis-milstd2525-plugin (Planet Federal, formerly Boundless): provides "custom renderer for rendering a layer with SIDC codes in one of its attributes" and a "custom editor widget, for entering SIDC codes ... with an icon preview". Nothing else. — [README](https://github.com/planetfederal/qgis-milstd2525-plugin/blob/master/README.md)
- QGIS-Military-Symbols (nwroyer): a symbol-layer type "military symbol" for MIL-STD-2525E / APP-6E; the SIDC field can instead be read as a natural-language description such as "friendly mechanized infantry platoon"; options for style (light, medium, dark, unfilled) and halo. — [README](https://github.com/nwroyer/QGIS-Military-Symbols/blob/main/README.md)

**Esri open source military repositories**
- Military Tools geoprocessing toolbox contents: Conversion (Convert Coordinates; Table To 2-Point Line, Ellipse, Line Of Bearing, Point, Polygon, Polyline), Distance and Direction (Range Rings from Interval, from Minimum Maximum, from Minimum Maximum Table), GRG (Create GRG from Area, from Point, Reference System GRG from Area, Number Features), Visibility (Linear Line Of Sight, Radial Line Of Sight, Find Local Peaks, Highest Points, Lowest Point). — [Contents.md](https://github.com/Esri/military-tools-geoprocessing-toolbox/blob/dev/Contents.md)
- The README states that "starting with ArcGIS Pro 2.6, this functionality is installed with ArcGIS Pro" and the repository "is no longer maintained"; archived 2024-08-28. — [repository page](https://github.com/Esri/military-tools-geoprocessing-toolbox)
- Military Planner Application (C#): "an Esri ArcGIS Runtime for .NET Application Prototype Template that can be used for demonstrating military operations planning". Features: "Time enabled layers, grouped by Courses of Action and Phases of the Operation", "Order of Battle Widget customizable for individual units", WYSIWYG editing of symbols and control measures, symbol search, MIL-STD-2525C. — [README](https://github.com/Esri/military-planner-application-csharp/blob/master/README.md)
- Other Esri repositories found by search (descriptions from the GitHub API): `joint-military-symbology-xml` ("data encapsulation of MIL-STD-2525D and APP-6(D)", 191 stars, archived), `military-symbology` ("add-in for searching, creating, and editing military symbols in ArcGIS Pro", archived), `military-features-data` ("source data for Esri defense and intelligence feature templates", archived), `military-tools-desktop-addins` (archived), `solutions-grg-widget` (gridded reference graphic widget, archived). — [GitHub search, org:Esri military](https://github.com/search?q=org%3AEsri+military&type=repositories)

**Arma3TacMap (Plan-Ops maps, maps.plan-ops.fr)**
- "Tool to plan Arma3 missions -- Arma3 Tactical map in the browser"; live deployment is maps.plan-ops.fr; MIT; Leaflet; C# ASP.NET solution. — [repository page](https://github.com/jetelain/Arma3TacMap)
- The web app has controllers for tactical maps, ORBATs and ORBAT units, a symbol page, an atlas, and message templates (types: Generic, Medical Evacuation, Artillery, Air Support), plus a SignalR hub for live shared editing. — [Controllers](https://github.com/jetelain/Arma3TacMap/tree/main/Arma3TacMapWebApp/Controllers), [MessageTemplateType.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Entities/MessageTemplateType.cs), [Hubs](https://github.com/jetelain/Arma3TacMap/tree/main/Arma3TacMapWebApp/Hubs)

**Hawg Ops**
- "A place to mission plan using open source information. Instructors across multiple career fields such as Intel, Pilot, TACP ... can use HawgOps to generate scenario products for sorties." Features: MIL-STD-2525D markers with attributes; threat markers with "unclassified values for threats"; bullseyes; kinetic points; custom uploaded markers; coordinate conversion (lat/lng, MGRS, UTM, ICAO); measure; airspace; "Generate CAS 9-line and CSAR 15-line briefs"; "Generate IPOR coordination cards"; marker list with filter; print map; MGRS, lat/lng and GARS grids; routes with distance/time/fuel. — [hawgops-public README](https://github.com/hawgops/hawgops-public/blob/main/README.md)

**VASSAL**
- Search snippet only: a module is a zip archive with a `.vmod` extension whose minimum content is a buildfile and an images directory; the buildfile is XML that "includes the definitions of the Components and Pieces"; renamed `buildFile.xml` from 3.5.0; engine is LGPL. — [VASSAL Reference Manual, Concepts](https://vassalengine.org/doc/latest/ReferenceManual/Concepts.html)

**Research and prototype COA tools**
- COA-Forge (snehaislamm): generates candidate COAs for a YAML scenario, war-games each in a stochastic simulator (Lanchester square-law, Monte Carlo), optimises with NSGA-II plus a random-forest surrogate, and writes `brief.md` with three Pareto-optimal options, a weighted decision matrix and a per-COA synchronization matrix. Author calls it a proof of concept on a fictional scenario. — [repository](https://github.com/snehaislamm/coa-forge)
- COA Forge (emmanuel00111, different project): React app; user enters a scenario (objective, terrain, friendly/enemy forces, constraints, timeframe), an LLM returns 3 candidate COAs, the app re-ranks them live against a weighted decision matrix and runs a client-side Monte Carlo sensitivity check on the top COA. — [README](https://github.com/emmanuel00111/coa-forge)
- COA-Wargame (ashketh21): hex wargame sandbox "modelled on the Canadian Armed Forces Operational Planning Process"; turn phases Air/JISR Fusion, Indirect Fires, Ground Maneuver, Direct Contact, Mission Check; a Monte Carlo evaluator runs 100 headless rollouts over 5 turns to estimate hold probability, attrition and breach heat maps before a turn is committed; React + Leaflet + milsymbol front end, FastAPI back end. — [repository](https://github.com/ashketh21/COA-Wargame)
- ai-wargaming-system (Trooper504): single Python module claiming SITREP parsing, Bayesian threat assessment, doctrine-grounded COA generation and Monte Carlo wargaming with a Gradio dashboard; one commit, README still has template placeholders. — [repository](https://github.com/Trooper504/ai-wargaming-system)
- COA-GPT (Goecks and Waytowich, US Army Research Laboratory, arXiv 2402.01786, 2024): LLM with in-context doctrine generates COAs from mission inputs, evaluated in a militarised StarCraft II scenario; the paper links demo videos, and I found no code repository. — [arXiv 2402.01786](https://arxiv.org/abs/2402.01786)
- Park, Shim and Kim (arXiv 2604.20862, 2026) propose an architecture for AI-based automated COA generation and note that "as these systems are military-related, their details are not publicly disclosed". — [arXiv 2604.20862](https://arxiv.org/pdf/2604.20862.pdf)
- Snow Globe (IQT Labs): "uses large language models (LLMs) for automated play of 'open-ended' text-based wargames, such as seminar games and political wargames"; installable as `llm-snowglobe`; Apache-2.0. — [README](https://github.com/IQTLabs/snowglobe)
- Panopticon AI: "a web-based military simulation platform compatible with OpenAI Gym", open source for "military modeling and simulation researchers"; Apache-2.0. — [README](https://github.com/Panopticon-AI-team/panopticon)
- IPB (HishanIndrajith): a Sri Lankan student-style project described as a tool for Intelligence Preparation of the Battlefield with graphical results; `IPBBackEnd` and `IPBFrontEnd` folders, 93 commits, last push 2021-02, no licence shown. The page gives no detail on which IPB steps or products it implements. — [repository](https://github.com/HishanIndrajith/IPB)

### Inferences
- The closest structural relatives to COA Builder are Esri's archived Military Planner prototype (COA → phases → time-enabled symbols, plus an ORBAT widget) and Arma3TacMap (map → layers with a phase number, linked friendly and hostile ORBATs). Both treat a COA or phase as a filter over map graphics, not as a doctrinal product with its own table.
- "Viewer or editor" is rarely a split in this field: every map tool found is an editor that doubles as a viewer through read-only modes (KADAS "Approved" layers, Arma3TacMap read-only token, ODIN roles and locks).
- The research COA tools use abstract grids or hex maps and their own toy scenario schemas. None consumes or emits a standard overlay format, so they are sources of table layouts and scoring ideas, not of data formats.

### Gaps
- No open source tool was found under the names OpenCPX or FreeCOP, nor any open "Sandtable"-style planning app (GitHub search for "sandtable" returns kinetic-art sand tables and a model checker). I could not confirm these exist as open projects.
- Nothing verifiable was found for community planners for Combat Mission or Steel Beasts beyond the Command Ops 2 converter listed above.
- "Athena" (Arma) was not found by the searches run; not verified.
- GitHub searches for "MDMP", "synchronization matrix military", "decision support matrix military", "wargame orbat" and "tactical decision game" returned no relevant open tools (MDMP hits are all Windows minidump or device-management projects).
- From general recollection, not verified here: earlier research lines on COA sketching and analysis (for example the nuSketch Battlespace work and DARPA's Deep Green programme) exist in the literature, but I did not locate published code and did not check sources in this session.
- ODIN v1 feature set could not be checked (repository not reachable).

---

## 2. Data structures: layers, features, units, hierarchy, time or phases, plans/COAs; on-disk and wire formats; reference versus scenario data; versioning and sync

### Takeaway
The common model is a flat list of layers, each holding GeoJSON-like features keyed by a symbol code; hierarchy, time and COAs are bolted on in different ways (ODIN: tags and links instead of folders; Arma3TacMap: integer phase and order on a layer plus a parent map; Esri planner: phases with time extents and per-phase control points; qgis-app6d: separate ORBAT tree linked to map symbols by id). Only two tools keep an ORBAT as a separate object from the map graphics, and none found separates a reference library of unit types and equipment from scenario data the way COA Builder intends.

### Cited Findings

**ODINv2**
- Storage is LevelDB: dependencies `classic-level` and `abstract-level`; there is a `docs/level-migration.md` and a "project database" with full-text search mentioned in the changelog ("project database: improved schema and data organization", "improved FTS efficiency"). Search uses `minisearch` and `fuse.js`. — [package.json](https://github.com/syncpoint/ODINv2/blob/main/package.json), [CHANGELOG.txt](https://github.com/syncpoint/ODINv2/blob/main/CHANGELOG.txt)
- Everything is a key-value entry whose key carries its type and parentage: scopes `project:`, `layer:`, `feature:`, `marker:`, `bookmark:`, `view:`, `symbol:`, `place:`, `tile-service:`, `tile-preset:`, `tile-layer:`, `sse-service:`, `measure:`, `los:`, `aos:`. A feature key is `feature:{layer-uuid}/{feature-uuid}`, so layer membership is in the key. — [src/renderer/ids.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/ids.js), [docs/NIDO.md](https://github.com/syncpoint/ODINv2/blob/main/docs/NIDO.md)
- State that is about an object but not part of it lives in sibling keys with a prefix: `link+`, `style+`, `locked+`, `restricted+`, `hidden+`, `default+`, `tags+`, `shared+`, `role+`, `sticky+`, `invited+` followed by the object's id (for example `tags+layer:{uuid}`, `hidden+feature:...`). — [src/renderer/ids.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/ids.js)
- A feature value is a GeoJSON Feature with an optional top-level `name`, geometry (Point, LineString, Polygon, MultiPoint, GeometryCollection) and `properties` holding `sidc` and text modifiers. Internally geometries are stored in EPSG:3857 and reprojected to EPSG:4326 for export and for the API. — [docs/NIDO.md](https://github.com/syncpoint/ODINv2/blob/main/docs/NIDO.md), [LayerCommands.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/model/commands/LayerCommands.js)
- No folder hierarchy by design. The tutorial says ODIN "deliberately uses no hierarchical folder structure for layers" because a layer for one battalion belongs at once to a brigade, a branch, a region and "phase 2 of the operation"; tags give multiple membership. Tags are at most 16 characters, alphanumeric with `-` and `/`, upper-cased; search `#TAG` filters, `-#TAG` excludes; system tags (visible, locked, default, shared) are icons. — [tutorial-grundkonzepte.de.md](https://github.com/syncpoint/ODINv2/blob/main/docs/tutorial-grundkonzepte.de.md)
- Tag search filters only the sidebar, not the map: to hide a group you filter, select all, then toggle visibility. The tutorial says this separation is deliberate so that a search cannot hide things by accident. — [tutorial-grundkonzepte.de.md](https://github.com/syncpoint/ODINv2/blob/main/docs/tutorial-grundkonzepte.de.md)
- Links attach documents to layers and features (web links and local files; "Links (ex. references) - Drag'n drop for layers and features"). — [CHANGELOG.txt](https://github.com/syncpoint/ODINv2/blob/main/CHANGELOG.txt), [docs/NIDO.md](https://github.com/syncpoint/ODINv2/blob/main/docs/NIDO.md)
- There is no unit hierarchy, ORBAT, time, phase or COA object in the id scheme; phases would be expressed with tags or layers. — [src/renderer/ids.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/ids.js)
- Sync: layers are "local-first and must be shared on purpose". A project is shared, members are invited, then each layer is shared individually and other members choose to join it. Visibility, lock state and the default tag are strictly local and not replicated. Deleting a shared layer deletes only the local copy. — [ODIN Replication.md](https://github.com/syncpoint/ODINv2/blob/main/docs/replication/ODIN%20Replication.md)
- The older replication guide (Q4/2023 text) says every member could change everything and encryption was not handled; the current README describes roles enforced by Matrix power levels and end-to-end encryption with historical key sharing, deliberately giving up forward secrecy so that a late joiner sees the whole picture. The two documents conflict because the guide is older. — [ODIN Replication.md](https://github.com/syncpoint/ODINv2/blob/main/docs/replication/ODIN%20Replication.md); contradicted by [README](https://github.com/syncpoint/ODINv2/blob/main/README.md)
- Wire format for integration (NIDO): JSON messages over WebSocket of types command, query and view, with responses and `batch` change notifications; commands are `put`/delete on the same keys used on disk. — [docs/NIDO.md](https://github.com/syncpoint/ODINv2/blob/main/docs/NIDO.md)

**KADAS Albireo**
- Projects use the QGIS project format (`*.qgz`), created from templates. — [docs/en/map.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/map.md)
- Military symbols live in dedicated "MilX layers" in the layer tree; several independent MilX layers can exist; the symbol gallery chooses the target layer. A layer can be marked "Approved": approved layers cannot be edited and "most symbols are drawn black and white". — [docs/en/mss.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/mss.md)
- One-point symbols may be displayed at an offset from their anchor with a leader line; multi-point symbols have node points (yellow) and control points (red) for things like arrow width. Symbol size, line width, work mode and leader line settings are global with per-layer overrides. — [docs/en/mss.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/mss.md)
- Exchange container is the "KADAS GeoPackage (GPKG) ... a SQLite based file format, which packs both local geodata contained in a project and the project itself into one file"; on export the user picks which geodata to embed and whether to update or replace an existing GPKG. — [docs/en/map.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/map.md)
- No ORBAT, time, phase or COA concept appears in the user documentation headings (Map, View, Draw, Analysis, GPS, MSS, Settings). — [docs/en](https://github.com/kadas-albireo/kadas-albireo2/tree/main/docs/en)

**MilX (map.army / gs-soft), search snippets only**
- MilX is an XML-based exchange format for military symbology and tactical graphics; `.milxlyz` is the zip-compressed form of `.milxly` with the same XML payload; default coordinates WGS84; the full schema "is not published on this documentation site". — [map.army MilX format](https://www.map.army/doc/en/about/milx-format/)
- A map.army team member stated that documentation of the MilX format is not openly available. — [militarymap Google Group thread](https://groups.google.com/g/militarymap/c/ygbJGskLx4E)
- map.army "MilX-Share" links have read-only and edit modes, and saving "creates a new version of the existing MilX-Share". — [militarymap Google Group thread](https://groups.google.com/g/militarymap/c/mhhrFJ3idIs)

**qgis-app6d-plugin**
- Data classes: `MilSymbol` (uuid `id`, 20-character `sidc`, `designation`, `higher_formation`, `comment`, `quantity`, `staff_comments`, `additional_information`, `evaluation_rating`, `combat_effectiveness`, `dtg`, `type_str`, `speed`, `altitude_depth`, `direction`, `longitude`, `latitude`, `temporal` start/end, `orbat_unit_id`); `OrbatUnit` (`id`, `sidc`, `name`, `short_name`, `parent_id`, `temporal`, optional `longitude`/`latitude`, `map_symbol_id`); `Orbat` (`name`, `units` list); `SymbolLayer` (`id`, `name`, `visible`, `symbols`); `MilSymbProject` (`layers`, `orbats`). — [qgis_app6d/core/models.py](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/qgis_app6d/core/models.py)
- So the ORBAT is a flat list with `parent_id` pointers, kept apart from map symbols, with a two-way optional link (`orbat_unit_id` on the symbol, `map_symbol_id` on the unit). ORBATs import and export as `.orbat.json`; the whole plugin state saves to an "APP-6D JSON file", and edits made directly on the vector layer can be saved to a GeoPackage. — [README](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/README.md)
- Time: each symbol and each ORBAT unit carries a start and end DTG; the QGIS Temporal Controller shows or hides symbols by that extent. — [README](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/README.md)

**Esri Military Planner prototype**
- `Mission` has a `Name`, a `PhaseList` of `MissionPhase` and a list of `TimeAwareMilitaryMessage`; saved and loaded with .NET XML serialisation. `MissionPhase` has `Name`, `ID` and `VisibleTimeExtent`. — [Models/Mission.cs](https://github.com/Esri/military-planner-application-csharp/blob/master/source/MilitaryPlanner/Models/Mission.cs)
- Each symbol ("message") has its own `VisibleTimeExtent` and a `PhaseControlPointsDictionary` keyed by phase id, so one symbol keeps a different geometry per phase instead of being copied per phase. — [Helpers/TimeAwareMessageLayer.cs](https://github.com/Esri/military-planner-application-csharp/blob/master/source/MilitaryPlanner/Helpers/TimeAwareMessageLayer.cs)
- The UI has an Order of Battle view, an Edit Mission Phases view and a Mission Time Line view. — [source tree](https://github.com/Esri/military-planner-application-csharp/tree/master/source/MilitaryPlanner)

**Arma3TacMap**
- Server database through Entity Framework (SQLite or SQL Server). `TacMap`: id, owner, created, label, `ReadOnlyToken`, `ReadWriteToken`, `WorldName` (map background), `GameName`, `ParentTacMapID`, `FriendlyOrbatID`, `HostileOrbatID`, `Phase` (nullable int), `Order`. A layer is itself a `TacMap` row with a parent; `StoredLayer` exposes `Id`, `Label`, `Phase`, `Order`. A migration named `PhasesAndOrder` is dated 2024-12-19. — [Entities/TacMap.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Entities/TacMap.cs), [Maps/StoredLayer.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Maps/StoredLayer.cs), [Migrations](https://github.com/jetelain/Arma3TacMap/tree/main/Arma3TacMapWebApp/Migrations)
- `TacMapMarker`: id, map id, user id, `MarkerData` (one string blob per marker), `LastUpdate`. — [Entities/TacMapMarker.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Entities/TacMapMarker.cs)
- `Orbat`: owner, label, visibility, token, list of units. `OrbatUnit`: `ParentOrbatUnitID`, `Name`, `UniqueDesignation`, `NatoSymbolSet`, `NatoSymbolIcon`, `NatoSymbolMod1`, `NatoSymbolMod2`, `NatoSymbolSize`, `NatoSymbolHQ`, cached base64 images for friendly, hostile and assumed-hostile renderings, and `Position` (sibling order). The affiliation is not stored on the unit: `GetNatoSymbol(c, e)` builds the 2525D/APP-6D code from an identity character passed in, so the same ORBAT can be attached to a map as friendly or as hostile. — [Entities/OrbatUnit.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Entities/OrbatUnit.cs), [Entities/Orbat.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Entities/Orbat.cs)
- Message templates are data: `MessageTemplate` (title, description, type, country code, visibility, token) → `MessageLineTemplate` → `MessageFieldTemplate` with a field type; there is a JSON exporter for templates. — [Entities](https://github.com/jetelain/Arma3TacMap/tree/main/Arma3TacMapWebApp/Entities)
- Sharing is by secret link tokens (read-only and read-write) per map, and live editing through a SignalR hub; no version history entity exists. — [Entities/TacMap.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Entities/TacMap.cs), [Hubs/MapHub.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Hubs/MapHub.cs)

**COA research code**
- COA-Forge scenario YAML: objectives (id, name, position, value, critical flag), blue units (id, position, strength, firepower, speed), red `defenders` and a `reserve`, and params (`t_max`, `p_detect`, `reserve_reaction`). A COA is three parallel arrays indexed by blue unit: `target` (objective index or HOLD), `approach` (named approach) and `delay` (H-hour offset). — [repository](https://github.com/snehaislamm/coa-forge), [coaforge/brief.py](https://github.com/snehaislamm/coa-forge/blob/main/coaforge/brief.py)
- COA-Wargame uses Pydantic schemas for hex tiles, units, orders, game status and Monte Carlo COA reports, mirrored as TypeScript interfaces. — [repository](https://github.com/ashketh21/COA-Wargame)

### Inferences
- ODIN's "sidecar key" pattern (tags, style, hidden, locked stored beside the object, not in it) is what lets it replicate content while keeping view state local. COA Builder's workbook could apply the same rule: per-user view state must never be written into rows that are shared or exported.
- Arma3TacMap's choice to store an ORBAT without affiliation and apply friendly or hostile at the point of use is directly relevant to threat models: one master ORBAT can be rendered as enemy in one project and as own force in another.
- Esri's per-phase control points on one symbol and Arma3TacMap's per-phase layers are the two available patterns for "threat COA by phase": (a) one unit object with a position per phase, (b) one layer per phase holding separate copies. Pattern (a) keeps identity across phases and suits a workbook (one row per unit per phase); pattern (b) is simpler to draw and print.
- qgis-app6d's flat `units` list with `parent_id` and `Position`-style ordering (Arma3TacMap) maps cleanly onto a spreadsheet tab; nested JSON trees do not.
- None of the tools separates reference data (unit type catalogue, equipment tables) from scenario data. The only "reference data" is the symbol catalogue built into each tool.

### Gaps
- The exact JSON schema of ODIN's native layer export (`application/json;vnd=odin`, a list of `[key, value]` entries) was seen in code but no written specification was found.
- KADAS's internal representation of a MilX symbol (the XML string handed to the gs-soft library) was not examined; the MilX schema is unpublished according to map.army's own documentation (snippet only).
- VASSAL's piece and "trait" model was not read from primary documentation (host not opened); only the module container is noted.
- Panopticon's scenario JSON schema was not examined.
- Hawg Ops's save format ("HawgOps text file") is undocumented in the public repository.

---

## 3. Ingest: what does each tool import and how; offline base maps and elevation

### Takeaway
Drag-and-drop of GeoJSON plus configurable tile services (WMS, WMTS, XYZ, TileJSON) is the baseline; the QGIS-based tools inherit every GDAL format. Offline maps are solved outside the application in every case (a local tile server with MBTiles for ODIN, pre-packaged offline project templates and local geodata for KADAS), and elevation is either Terrain-RGB tiles decoded in the client (ODIN) or a raster layer flagged as the height model (KADAS).

### Cited Findings
- ODINv2 drag and drop handles `.json` and `.geojson`: a native ODIN file (content type `application/json;vnd=odin`) is treated like a paste and its ids are rewritten; any GeoJSON FeatureCollection becomes a new layer named after the collection `name` or the file name; `name` or `title` properties become the feature name; `layerId`, `locked`, `hidden` properties are dropped; geometry is reprojected from EPSG:4326 to EPSG:3857. — [src/renderer/DragAndDrop.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/DragAndDrop.js), [src/renderer/model/Import.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/model/Import.js)
- On import ODIN assigns features whose layer is not part of the import to the default layer, creating a "Default Layer" if none exists. — [src/renderer/model/Import.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/model/Import.js)
- ODINv1 projects migrate automatically on first start and v1 layer files (`*.json`) can be dropped onto the map. — [README](https://github.com/syncpoint/ODINv2/blob/main/README.md)
- ODIN tile service adapters: WMTS and WMS (from capabilities documents), XYZ, OSM, TileJSON and "TileJSON Discovery" (an endpoint listing several tilesets, used like a WMS layer list). The service type is detected from the URL response. — [src/renderer/store/tileServiceAdapters.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/store/tileServiceAdapters.js), [docs/elevation-data.md](https://github.com/syncpoint/ODINv2/blob/main/docs/elevation-data.md)
- ODIN offline maps: "Just fire up mbtileserver, provide a mbtile file that contains all your map tiles and you are done"; offline place search needs a self-hosted Nominatim set through `NOMINATIM_URL`. — [README](https://github.com/syncpoint/ODINv2/blob/main/README.md)
- ODIN elevation: RGB-encoded terrain tiles (Mapbox Terrain-RGB) from an XYZ, TileJSON or TileJSON Discovery source that the user marks with a checkbox "RGB-encoded terrain data"; the terrain layer is "active but invisible"; gives elevation at the cursor and an elevation profile sampled "directly from terrain tiles" independent of the viewport. — [docs/elevation-data.md](https://github.com/syncpoint/ODINv2/blob/main/docs/elevation-data.md), [README](https://github.com/syncpoint/ODINv2/blob/main/README.md)
- ODIN live data sources are a second, non-persistent ingest path for external tracks (server-sent events; id scope `sse-service`). — [README](https://github.com/syncpoint/ODINv2/blob/main/README.md), [src/renderer/ids.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/ids.js)
- KADAS imports KML/KMZ, GPKG and MILXLY/MILXLYZ; on MilX import "if the MSS file contains symbol definitions according to an older standard, these are automatically converted. Possible conversion losses or errors are communicated to the user". — [docs/en/map.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/map.md), [docs/en/mss.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/mss.md)
- KADAS also adds georeferenced pictures (EXIF position) and raster or vector images as annotations, and edits GPX waypoints and routes. — [README](https://github.com/kadas-albireo/kadas-albireo2/blob/main/README.md), [docs/en/draw.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/draw.md)
- KADAS offline: an online or offline project template is chosen automatically at start; `publiccode.yml` says it "supports offline use when data is available". — [docs/en/map.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/map.md), [publiccode.yml](https://github.com/kadas-albireo/kadas-albireo2/blob/main/publiccode.yml)
- KADAS elevation: "To be able to use the terrain analysis functions, a heightmap needs to be defined in the project. The portable build contains a sample project which references a 1km resolution SRTM model. You can use any other model by adding the corresponding layer to the project, and marking it as heightmap from its context menu in the layer tree." — [README](https://github.com/kadas-albireo/kadas-albireo2/blob/main/README.md)
- Esri Military Tools ingest tabular data to geometry: Table To Point, 2-Point Line, Line Of Bearing, Ellipse, Polygon, Polyline, and coordinate conversion between notations. — [Contents.md](https://github.com/Esri/military-tools-geoprocessing-toolbox/blob/dev/Contents.md)
- Arma3TacMap imports a layer from a GeoJSON file (`.geojson`, `.json`) through an "Import a layer from a GeoJSON file" form with a label field. Base maps are game terrains, not real-world tiles. — [Views/TacMaps/ImportLayer.cshtml](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Views/TacMaps/ImportLayer.cshtml)
- Hawg Ops accepts custom markers "via file or URL" and loads saved scenarios and templates. — [hawgops-public README](https://github.com/hawgops/hawgops-public/blob/main/README.md)
- map.army (search snippet only): imports NVG versions 2.0.0 and 2.0.2; imports KML but "does not preserve" custom icon references so each feature renders with a generic base symbol; an imported vector layer can be converted to a MilX layer in the layer settings dialog. — [map.army NVG](https://www.map.army/doc/en/data-exchange/nvg/), [map.army import layer](https://www.map.army/doc/en/layers/import_layer/)
- co2milxly converts Command Ops 2 KML (from the game's `GameStateExporter.exe`) to MilX for map.army. It georeferences by pairing two game (x, y) points with two real (lat, lon) points and interpolating, and maps unit types to symbol codes through a small text rule set (`co2milx.txt`) that users extend when a unit is not recognised. — [README](https://github.com/Serpent03/co2milxly)

### Inferences
- Nobody in this set imports CSV or XLSX as scenario data. The nearest are Esri's table-to-geometry tools and Hawg Ops's CSV export. A workbook-first tool is unusual here, which is an advantage for staff users and means there is no convention to copy.
- ODIN's rule of stripping view-state properties (`hidden`, `locked`, `layerId`) on GeoJSON import and re-issuing ids is a sound defensive import policy.
- co2milxly's two-point georeferencing and editable type-to-symbol rule file are a small-scale version of what a photo underlay and an import mapping table need.

### Gaps
- Whether ODINv2 imports KML, GPX, shapefile or images: no handler for those extensions was seen in `DragAndDrop.js` (only `.json` and `.geojson` handlers were found by a text search), but I did not read the whole file, so absence is likely, not proven.
- ODIN does not appear to read MilX or NVG; no reference found in the files searched. Not exhaustively checked.
- map.army details are from snippets; the site was unreachable.

---

## 4. Export: what does each tool export to, and for which other applications

### Takeaway
Exports cluster around four targets: GeoJSON for other GIS tools, KML/KMZ for Google Earth (explicitly called lossy by KADAS), PDF or print layouts for paper, and a native container for like-to-like exchange (ODIN layer JSON, MILXLY(Z), KADAS GPKG). No open tool found exports PowerPoint slides or NVG/MSDL; map.army's documentation says it has no NVG export in the free version.

### Cited Findings
- ODINv2 exports a single layer either "as ODIN" (native JSON) or "as GeoJSON" (pretty-printed FeatureCollection in WGS84 with `name` set to the layer name and each feature's name merged into `properties`); the default file name is layer name plus a military date-time stamp. — [src/main/export.js](https://github.com/syncpoint/ODINv2/blob/main/src/main/export.js), [LayerCommands.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/model/commands/LayerCommands.js)
- ODINv2 print mode builds a PDF with `jspdf`: paper sizes A4 to A0 in portrait and landscape, scale choices 1:1,000 to 1:250,000 (values 1, 2.5, 5, 10, 25, 50, 100, 250 in thousands), one quality setting of 192 dpi. An open issue asks that "printing shall support MGRS projection" (#78, 2026-02-06). — [print component](https://github.com/syncpoint/ODINv2/tree/main/src/renderer/components/print), [ODINv2 issues](https://github.com/syncpoint/ODINv2/issues)
- ODIN's NIDO API is the route to other C2 systems: an external program subscribes to changes and can mirror or write project data. — [docs/NIDO.md](https://github.com/syncpoint/ODINv2/blob/main/docs/NIDO.md)
- KADAS printing "is based on layouts. By default, layouts for A0 through A6 are available in both landscape and portrait modes, as well as a Custom layout." Choosing a layout draws a blue semi-transparent rectangle on the main map showing the print extent, sized from paper size and scale, which the user drags into place. Grid, map cartouche, legend and scale bar can be switched on or off; positions are defined by the layout. Layouts can be imported, exported and removed in a Print Layout Manager, and "Advanced" opens the full QGIS layout editor. — [docs/en/map.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/map.md)
- KADAS also offers "Copy map / Save map" (image of the current view). — [docs/en/map.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/map.md)
- KADAS KML/KMZ export: "Images, raster layers as well as MSS symbols are only exported in the KMZ format", and "KMZ and KML are lossy export formats, and therefore not suitable for exchange between KADAS users. The native *.qgs project format should be used for this." — [docs/en/map.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/map.md)
- KADAS MILXLY(Z) export lets the user choose which MilX layers to export and "in which version the file should be created", and whether to include the map cartouche defined in the print dialog. MILXLY "contains only MSS symbols of the situation report, and no further objects like annotations, pins or camera pictures". — [docs/en/mss.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/mss.md)
- map.army (search snippet only): exports MilX layers as KML or KMZ through a "Google Earth Export" for Google Earth or Esri Earth; has "no built-in NVG export" in the hosted free version and recommends exporting MilX and converting downstream; can write older MilX versions but always reads the current one, so "round-tripping through an older format may drop attributes"; image overlays and online-source vector layers are not serialised into a `.milxlyz`. — [map.army export layer](https://www.map.army/doc/en/layers/export_layer/), [map.army NVG](https://www.map.army/doc/en/data-exchange/nvg/), [map.army MilX layer](https://www.map.army/doc/en/layers/milx-layer/)
- Arma3TacMap exports: an SQF script of markers for pasting into Arma 3 (optionally only selected layers, with a chat channel choice), selected layers as one GeoJSON FeatureCollection file (`layers-{ids}.geojson`), and a rendered texture image in a chosen size and format for in-game map boards; it depends on PuppeteerSharp (headless browser) and ImageSharp for server-side rendering. — [Controllers/TacMapsController.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Controllers/TacMapsController.cs), [Arma3TacMapWebApp.csproj](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Arma3TacMapWebApp.csproj)
- Hawg Ops save and share: templates "allowing you to granularly decide what is saved", "Scenario as HawgOps text file", "Scenario as comma separated value (CSV) list for use with Excel analysis", and map printing. An open request (#4, 2024-03) asks for "Export scenario to ATAK". — [hawgops-public README](https://github.com/hawgops/hawgops-public/blob/main/README.md), [hawgops-public issues](https://github.com/hawgops/hawgops-public/issues)
- qgis-app6d-plugin exports ORBATs to `.orbat.json`, layers to JSON, and can save the vector layer to a GeoPackage; everything else (print layouts, other formats) is left to QGIS. — [README](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/README.md)
- Esri Military Tools output GRGs (gridded reference graphics) as feature classes and layer files for printing through ArcGIS layouts. — [Contents.md](https://github.com/Esri/military-tools-geoprocessing-toolbox/blob/dev/Contents.md)
- COA-Forge writes a Markdown decision brief with tables and PNG figures (maps, Pareto front). — [repository](https://github.com/snehaislamm/coa-forge)
- Open libraries exist for the exchange formats the tools themselves skip: `spatialillusions/nvg` (JavaScript NATO Vector Graphics library, MIT, last push 2025-02), `gisfromscratch/NVGViewer` (Apache-2.0), `orbat-mapper/msdllib` and `msdl-editor` (MSDL, MIT). — [GitHub search results](https://github.com/search?q=NVG+nato+vector+graphics&type=repositories)

### Inferences
- KADAS's on-map print rectangle (paper size + scale → movable frame) is the best documented model for "printed overlay at map scale" and matches how staff think about a 1:50,000 sheet.
- KADAS including the cartouche (title block) in the MilX export shows the marginal information is treated as part of the overlay, not just of the printout.
- Slides are a gap across the whole field: every tool expects users to screenshot or print to PDF and paste into PowerPoint. Direct slide output is a differentiator for COA Builder.
- Stating plainly which exports are lossy, as KADAS does for KML, sets user expectations and is cheap to do.

### Gaps
- Publicly documented import/export formats of Systematic SitaWare and CPCE: the one search run returned nothing specific, and I did not find vendor documentation. From general recollection (unverified in this session), SitaWare products are commonly described as supporting NVG, KML and shapefile exchange; do not rely on this without a source.
- Whether ODIN's PDF carries marginal information (title, classification, scale bar) was not read in detail.
- VASSAL, Panopticon and Snow Globe exports were not examined.

---

## 5. Ownership: what each tool does itself and what it leaves to other tools

### Takeaway
The durable projects are narrow and lean on existing infrastructure: ODIN delegates sync, identity and permissions to Matrix and tiles to any standard server; KADAS delegates GIS to QGIS and military symbology to a separate proprietary library; the QGIS plugins delegate rendering to milsymbol or a Python symbol module and everything cartographic to QGIS. Esri eventually folded its open military tools into the core product and archived the repositories.

### Cited Findings
- ODIN's README gives the reasoning for Matrix: federation ("each organisation can run its own server"), open standard, "leverage existing server implementations like Synapse or Tuwunel instead of building and maintaining a custom sync protocol", offline-first with "full sync on reconnect". Role changes are "enforced server-side through Matrix power levels". — [README](https://github.com/syncpoint/ODINv2/blob/main/README.md)
- ODIN leaves map serving to external servers (mbtileserver recommended; "GeoWebServer is way to big"), geocoding to Nominatim, and integration with other systems to the NIDO API; symbology comes from Syncpoint's own `@syncpoint/signs` package and the map from OpenLayers (`ol`). — [README](https://github.com/syncpoint/ODINv2/blob/main/README.md), [package.json](https://github.com/syncpoint/ODINv2/blob/main/package.json)
- ODIN does a small amount of terrain work itself (cursor elevation, elevation profile; id scopes `los` and `aos` also exist) but has no slope, viewshed or mobility analysis in the README. — [README](https://github.com/syncpoint/ODINv2/blob/main/README.md), [src/renderer/ids.js](https://github.com/syncpoint/ODINv2/blob/main/src/renderer/ids.js)
- KADAS is QGIS with a simplified interface; MSS symbols depend on the "KADAS MSS-MilX interface" being installed, a library from gs-soft, and the MSS tab is inactive without it. — [docs/en/mss.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/mss.md), [README](https://github.com/kadas-albireo/kadas-albireo2/blob/main/README.md)
- KADAS does terrain analysis itself (slope, hillshade, viewshed, line of sight, height profile, min/max) on whatever raster is flagged as the height model. — [docs/en/analysis.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/analysis.md), [README](https://github.com/kadas-albireo/kadas-albireo2/blob/main/README.md)
- KADAS is "commercially supported by OPENGIS.ch". — [repository page](https://github.com/kadas-albireo/kadas-albireo2)
- qgis-app6d-plugin: "Built-in SVG/PNG rendering server — local HTTP server renders symbols on the fly via milsymbol.js"; "No additional Python packages required at runtime"; time filtering is handed to the QGIS Temporal Controller; an architecture decision record says "The plugin does not override the host application's global colors or style". It credits milsymbol, ORBAT Mapper ("a reference for ORBAT data modelling and UX") and the Planet Federal plugin. — [README](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/README.md), [ARCHITECTURE_DECISIONS.md](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/ARCHITECTURE_DECISIONS.md)
- QGIS-Military-Symbols depends on the separate `military_symbol` Python module and warns that guessing symbols from names "may be imprecise due to the limitations of the underlying" library. — [README](https://github.com/nwroyer/QGIS-Military-Symbols/blob/main/README.md)
- Arma3TacMap uses the author's `Pmad.Milsymbol` .NET packages for symbols, Steam OpenID for sign-in, and API keys/JWT for a REST API (`ApiTacMaps`) so other community tools can create and patch maps. — [Arma3TacMapWebApp.csproj](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Arma3TacMapWebApp.csproj), [Arma3TacMapLibrary/TacMaps](https://github.com/jetelain/Arma3TacMap/tree/main/Arma3TacMapLibrary/TacMaps)
- Esri: the geoprocessing toolbox functionality "is installed with ArcGIS Pro" from version 2.6, after which the open repository was retired. — [repository page](https://github.com/Esri/military-tools-geoprocessing-toolbox)
- map.army (snippet only) points users to gs-soft's MssDraw application for MilX-to-KMZ conversion in older forum answers. — [militarymap Google Group thread](https://groups.google.com/g/militarymap/c/wZNtzHDnJFI)

### Inferences
- The pattern that survives is "own the planning model and the editing experience; borrow rendering, base maps, sync and heavy analysis". COA Builder's plan (Excel as state, a symbol library for rendering, slides and exchange files as outputs) fits that pattern; drafting a terrain overlay from elevation is the one place it does analysis itself, comparable in scope to ODIN's elevation profile, not to KADAS's analysis suite.
- Dependence on a closed symbol library (KADAS and MilX) makes the open application incomplete for outsiders; using an open renderer avoids that.
- A local API (ODIN's NIDO) is a cheaper interoperability route than implementing each foreign format; a documented JSON message set serves the same purpose for a browser tool.

### Gaps
- No tool was found that delegates collaboration to Git; the sync approaches seen are Matrix (ODIN), server tokens with SignalR (Arma3TacMap), share links with versions (map.army, snippet only), and file exchange (KADAS).
- I did not confirm how SymTaZ symbols in KADAS are provided (built in or separate package).

---

## 6. Staff-product generators: synchronization matrices, decision support templates/matrices, event templates/matrices, target lists, collection plans

### Takeaway
No open source tool was found that generates event templates, event matrices, decision support matrices, collection plans or target lists from structured data. The only generated staff tables located are in small prototypes: per-COA "synchronization matrix" and weighted COA comparison matrix in COA-Forge, and fill-in message forms (9-line, 15-line, MEDEVAC, fires) in Hawg Ops and Arma3TacMap.

### Cited Findings
- COA-Forge's synchronization matrix is one row per friendly unit with columns Unit, Task, Objective, Approach, Start (H+n), ETA (H+n.n) and Route exposure; a unit held back is written as "Reserve (hold)" with dashes. It is unit-by-row, not the doctrinal time-by-column layout. — [coaforge/brief.py](https://github.com/snehaislamm/coa-forge/blob/main/coaforge/brief.py)
- COA-Forge's comparison matrix has COAs as columns and criteria as rows: mission success score, objective value held, P(critical objective held), blue combat power lost, tempo, and a weighted score; values are means with 95% confidence intervals over Monte Carlo runs, and the weights are printed under the table. It adds a per-objective table of probability of holding each objective, and a sensitivity table across three levels of enemy detection probability. — [coaforge/brief.py](https://github.com/snehaislamm/coa-forge/blob/main/coaforge/brief.py)
- emmanuel00111's COA Forge re-ranks three COAs "live against a weighted decision matrix", so the user changes weights and sees the order change. — [README](https://github.com/emmanuel00111/coa-forge)
- Arma3TacMap models message forms as data: a template has ordered lines, each line has fields with a type, and templates carry a type (Generic, Medical Evacuation, Artillery, Air Support), a country code and a visibility; templates can be exported as JSON. — [Entities/MessageTemplate.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Entities/MessageTemplate.cs), [Entities/MessageTemplateType.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Entities/MessageTemplateType.cs)
- Hawg Ops generates CAS 9-line and CSAR 15-line briefs and "IPOR coordination cards" from markers placed on the map. — [hawgops-public README](https://github.com/hawgops/hawgops-public/blob/main/README.md)
- COA-Wargame's staff outputs are a Monte Carlo COA report (corridor hold probability, expected attrition, breach heat map), an order advisor and an adjudication log; its page mentions no synchronization matrix, decision support matrix, collection plan or NAI table. — [repository](https://github.com/ashketh21/COA-Wargame)
- Esri's GRG tools generate a gridded reference graphic from an area or point and number its cells, the nearest thing in that toolbox to a generated staff overlay. — [Contents.md](https://github.com/Esri/military-tools-geoprocessing-toolbox/blob/dev/Contents.md)
- A web search for open synchronization matrix, decision support matrix or event template generators returned only unrelated "synchronization" software. — [search result example (unrelated)](https://github.com/jlizier/linsync/blob/main/README.md)

### Inferences
- An event matrix (NAI × indicator × time window × threat COA indicated) and a decision support matrix tied to map objects would be new in the open source space, so their table structure should be taken from doctrine publications, not from existing software.
- Arma3TacMap's line/field template model is a reusable idea for any fixed-format staff product: define the form as data (lines, fields, field types), then fill it from map objects.
- Live re-ranking against editable weights and showing the weights beside the table are both worth copying if COA comparison is ever added.

### Gaps
- No open tool found for target lists (HPTL, TSS, AGM) or collection plans. This is a negative finding from GitHub and web searches with a handful of phrasings, not an exhaustive survey.
- Doctrinal table layouts themselves (for example the event matrix and synchronization matrix formats in ATP 2-01.3 and FM 5-0) were outside what I fetched; they need a doctrine source.

---

## 7. Licence and activity as of 2026

### Takeaway
ODINv2, KADAS, Arma3TacMap and the new INTELLIGEO QGIS plugin are actively developed in late 2026; all of Esri's open military repositories are archived; the COA-generation repositories are days to months old with no community.

### Cited Findings
- ODINv2: AGPL-3.0 ("Licensed under the GNU Affero GPL v3 License", copyright Syncpoint GmbH); `package.json` version 3.3.0; tags run v2.8.x, v3.0.0–v3.0.2, v3.1.0, v3.2.0, v3.3.0; last commit on main 2026-10-21; Electron 42, OpenLayers 10.9, React 18; 98 stars, 19 forks, 21 open issues; distributed also through the Snap Store. Newest open issues: "Replication with Synapse v1.166.0 not working" (#127, 2026-11-27), a request for Chinese translation (#126, 2026-11-26), arm64 builds (#121, 2026-05-24). — [README](https://github.com/syncpoint/ODINv2/blob/main/README.md), [package.json](https://github.com/syncpoint/ODINv2/blob/main/package.json), [issues](https://github.com/syncpoint/ODINv2/issues)
- KADAS Albireo 2: GPL-2.0; `publiccode.yml` gives softwareVersion 2.3.18, releaseDate 2025-12-11, developmentStatus stable, platform Windows; git tags reach v2.3.23 and v3.0.0-alpha1; last commit 2026-11-25; 2,393 commits, 98 stars, 20 forks; issue numbers reach #590 (2026-11-18). — [publiccode.yml](https://github.com/kadas-albireo/kadas-albireo2/blob/main/publiccode.yml), [repository page](https://github.com/kadas-albireo/kadas-albireo2)
- qgis-app6d-plugin: GPL-2.0, © 2026 INTELLIGEO.ch; version 0.2.1 dated 2026-11-27; QGIS 3.16 through 3.x, tested with 3.44.11, "QGIS 4 and Qt6 support is in progress"; 6 stars. — [README](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/README.md), [CHANGELOG.md](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/CHANGELOG.md)
- qgis-milstd2525-plugin: GPL-2.0, 22 stars, last push 2020-07-15. QGIS-Military-Symbols: MIT, 1 star, last push 2025-04-11. — [GitHub search](https://github.com/search?q=qgis+military+symbols&type=repositories)
- Esri: Apache-2.0 throughout. `military-tools-geoprocessing-toolbox` archived 2024-08-28 ("no longer maintained"); `military-planner-application-csharp` last commit 2024-08-20, "This repo is no longer maintained", built on ArcGIS Runtime SDK for .NET 10.2.7; `joint-military-symbology-xml`, `military-symbology`, `military-features-data`, `military-tools-desktop-addins` all archived. — [toolbox repository](https://github.com/Esri/military-tools-geoprocessing-toolbox), [planner README](https://github.com/Esri/military-planner-application-csharp/blob/master/README.md), [GitHub search](https://github.com/search?q=org%3AEsri+military&type=repositories)
- Arma3TacMap: MIT; 179 commits, 24 stars, 11 forks, 14 open issues; last commit 2026-11-21; .NET 8 packages. — [repository page](https://github.com/jetelain/Arma3TacMap)
- Hawg Ops: the public repository holds only a README and issue templates (no source, no licence); README badge says version v4 released 26 Oct 2023; an issue titled "HAWG OPS DOWN" was opened 2025-10-09 and is still open. An older MIT-licensed fork-era repository `cbrech/hawgops` exists (last push 2020-03). — [hawgops-public](https://github.com/hawgops/hawgops-public), [issues](https://github.com/hawgops/hawgops-public/issues)
- VASSAL: LGPL (search snippet); a git tag `3.8.4` exists in `vassalengine/vassal` (verified with `git ls-remote` on 2026-12-02). A search snippet of Wikipedia gave "3.8.2 / November 17, 2026" as the stable release; the two do not agree and I could not check release dates. — [vassalengine/vassal](https://github.com/vassalengine/vassal); conflicting figure from [Wikipedia, Vassal (game engine)](https://en.wikipedia.org/wiki/Vassal_(game_engine))
- Panopticon: Apache-2.0, 125 stars, last push 2025-09-09. Snow Globe: Apache-2.0, last commit 2025-11-17. — [Panopticon](https://github.com/Panopticon-AI-team/panopticon), [Snow Globe](https://github.com/IQTLabs/snowglobe)
- COA prototypes: snehaislamm/coa-forge MIT, 0 stars, 2 commits, pushed 2026-11-17; emmanuel00111/coa-forge no licence listed, pushed 2026-07-08; ashketh21/COA-Wargame no licence stated, pushed 2026-11-24; Trooper504/ai-wargaming-system MIT, one commit, 2025-10-27; ansunsujoe/wargaming MIT, pushed 2026-02-10 (not examined). — [GitHub search, COA wargaming](https://github.com/search?q=COA+wargaming&type=repositories)
- co2milxly: 5 stars, no licence listed, pushed 2026-11-07. — [repository](https://github.com/Serpent03/co2milxly)
- MilX symbol library and map.army are closed; map.army has a free hosted version and "Pro project deployments" (search snippet). — [map.army NVG](https://www.map.army/doc/en/data-exchange/nvg/)

### Inferences
- AGPL (ODIN) and GPL (KADAS, QGIS plugins) code cannot be copied into a differently licensed tool; MIT and Apache projects (Arma3TacMap, Esri archives, nvg, msdllib) can be reused with attribution. Ideas and data-model patterns are free to borrow in all cases.
- The cluster of COA-generation repositories created during 2026 shows interest but no mature shared codebase; none is a dependency candidate.
- Star counts are small everywhere (under 200), so community size is not a useful quality signal in this niche; commit recency and documentation are better indicators.

### Gaps
- Release dates for ODINv2 tags were not retrieved (shallow clone; releases page rendered empty in the fetch).
- Download or user numbers for any tool are unknown.
- Licence of the IPB repository and of the Hawg Ops application could not be determined.

---

## 8. Design ideas worth borrowing and known pain points users report

### Takeaway
The most transferable ideas are ODIN's tags-instead-of-folders with local-only view state, KADAS's approved (frozen) layers and on-map print frame, Arma3TacMap's affiliation-free ORBATs attached to a map as friendly or hostile, and Esri's per-phase geometry on one symbol. Reported pain points are mostly about exchange fidelity (lossy KML, incomplete marker export, version round-trips), fragile sync and installs, and missing print options.

### Cited Findings

**Ideas**
- Tags as a "virtual hierarchy" with multi-membership, `#TAG` and `-#TAG` search, and a deliberate two-step (filter the list, then act on the selection) so a search never hides map content by accident. — [ODIN tutorial](https://github.com/syncpoint/ODINv2/blob/main/docs/tutorial-grundkonzepte.de.md)
- Local-first layers that are shared on purpose, with visibility, lock and default-layer state never replicated. — [ODIN Replication.md](https://github.com/syncpoint/ODINv2/blob/main/docs/replication/ODIN%20Replication.md)
- A default layer that is created implicitly on first draw, so a new user is never blocked by "no layer selected". — [ODIN CHANGELOG.txt](https://github.com/syncpoint/ODINv2/blob/main/CHANGELOG.txt)
- Keyboard-driven command palette and symbol palette (double click a symbol to start drawing, Escape cancels, F2 renames). — [ODIN CHANGELOG.txt](https://github.com/syncpoint/ODINv2/blob/main/CHANGELOG.txt)
- Links from layers and features to documents and web pages, added by drag and drop. — [ODIN CHANGELOG.txt](https://github.com/syncpoint/ODINv2/blob/main/CHANGELOG.txt)
- "Approved" layers: read-only and drawn mostly black and white, a visible sign that an overlay is released. — [KADAS mss.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/mss.md)
- Symbol offset with a leader line to de-clutter stacked units, removable from the context menu; ODIN users have asked for the same ("Symbol: Offset-Location", #55, open since 2024-08). — [KADAS mss.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/mss.md), [ODINv2 issues](https://github.com/syncpoint/ODINv2/issues)
- "Copy to..." and "Move to..." buttons that name the target layer explicitly. — [KADAS mss.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/mss.md)
- Numeric input for every drawing operation, guide grids and bullseye as first-class drawing aids. — [KADAS README](https://github.com/kadas-albireo/kadas-albireo2/blob/main/README.md), [KADAS draw.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/draw.md)
- Online and offline project templates selected automatically from network state. — [KADAS map.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/map.md)
- Import that converts older symbol standards and reports "possible conversion losses or errors" to the user. — [KADAS mss.md](https://github.com/kadas-albireo/kadas-albireo2/blob/main/docs/en/mss.md)
- One ORBAT reused as friendly or hostile, with cached symbol images per affiliation. — [Arma3TacMap OrbatUnit.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Entities/OrbatUnit.cs)
- Per-map read-only and read-write secret links, and partial export of chosen layers only. — [Arma3TacMap TacMap.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Entities/TacMap.cs), [TacMapsController.cs](https://github.com/jetelain/Arma3TacMap/blob/main/Arma3TacMapWebApp/Controllers/TacMapsController.cs)
- Templates that let the user "granularly decide what is saved". — [hawgops-public README](https://github.com/hawgops/hawgops-public/blob/main/README.md)
- Start and end DTG on each symbol and ORBAT unit, driven by a single time slider. — [qgis-app6d README](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/README.md)
- On disabling the plugin, a prompt to save or discard unsaved symbols and ORBAT data, and removal of only its own layers. — [qgis-app6d README](https://github.com/intelligeo/qgis-app6d-plugin/blob/main/README.md)
- An editable text rule file mapping foreign unit types to symbol codes, extended by users when an import misses. — [co2milxly README](https://github.com/Serpent03/co2milxly)

**Pain points**
- ODINv2 open issues: replication breaking against a new Synapse server version (#127, 2026-11); "Zoom dependent layers" (#47); "printing shall support MGRS projection" (#78); "Styling: allow larger symbol sizes and line widths" (#57); "Symbol: Info fields are sometimes truncated" (#52); "Search Index: Add different feature properties to search index" (#53); "Sidebar: Reveal selection in sidebar" (#54); "port missing symbols from ODINv1" (#3, open since 2022-12); properties panel closing when a replication batch arrives (#56); "remote projects are not shown if there is no local project" (#14); a search-index error when a shared feature is deleted remotely (#21). A closed request for "Text boxes" (#80, 2026-02) drew comments. — [ODINv2 issues](https://github.com/syncpoint/ODINv2/issues)
- ODIN replication limits stated in its own guide: the same account cannot be used on two devices for one project at the same time; there is "no way you can re-join a shared layer yet"; sharing and joining "may take a while". The README adds a known limitation where content can be temporarily undecryptable after key rotation if no existing member is online. — [ODIN Replication.md](https://github.com/syncpoint/ODINv2/blob/main/docs/replication/ODIN%20Replication.md), [README](https://github.com/syncpoint/ODINv2/blob/main/README.md)
- KADAS most-commented issues are installation and start-up failures on Windows ("Can't find procedure on installation" #29, "Windows program not working" #154, "Entry point not found error" #32), mixed coordinate systems giving no result (#9), "KML generated by KADAS fails validation against the specified xmlns" (#11), and a still-open 2020 issue "Can't copy/paste or export redlining layers" (#2); "Display earth curvature in profile function" (#19) is an open request. — [kadas-albireo2 issues](https://github.com/kadas-albireo/kadas-albireo2/issues)
- Arma3TacMap issues centre on export fidelity and data safety: "Metis Marker export incomplete" (#31, open), "Copying maps does not keep layer structure" (#32), "All markers on all maps have disappeared" (#39, 2024-10), "milstd library outdated and not maintained" (#29, which preceded the move to the author's own milsymbol packages), plus requests for moving a marker to another layer (#19), measuring in view-only mode (#28) and text block markers (#26). — [Arma3TacMap issues](https://github.com/jetelain/Arma3TacMap/issues)
- Hawg Ops issues: browser freeze with the map turning white (#2, open), requests for a persistent session (#3) and export to ATAK (#4), and the site being down (#8, 2025-10). — [hawgops-public issues](https://github.com/hawgops/hawgops-public/issues)
- map.army (search snippets only): KML import loses custom icons; saving in an older MilX version can drop attributes; image and online vector layers are not saved in a `.milxlyz`; the MilX schema is unpublished, which users have asked about. — [map.army import layer](https://www.map.army/doc/en/layers/import_layer/), [map.army MilX layer](https://www.map.army/doc/en/layers/milx-layer/), [militarymap Google Group thread](https://groups.google.com/g/militarymap/c/ygbJGskLx4E)
- co2milxly's README admits its type-to-symbol rule set "is quite small right now, you might face errors". — [README](https://github.com/Serpent03/co2milxly)

### Inferences
- Requests recur across tools for free text boxes on the map, symbol offset with leader lines, larger symbol and line sizes for print and projection, and an MGRS-aware printout. These are low-cost features with demonstrated demand.
- Export fidelity is the most common source of user-visible bugs. A round-trip test for each exchange format, and a visible note of what each format drops, addresses the failure class seen in KADAS KML, Arma3TacMap Metis export and MilX version downgrades.
- Sync that depends on a third-party server (ODIN on Synapse) breaks when that server changes. File-based exchange with explicit merge avoids that class of failure at the cost of real-time editing, which suits a workbook-centred tool.
- Hosted-only tools (Hawg Ops, map.army shares) fail completely when the site is down; a tool that runs from local files does not.

### Gaps
- No user reviews or forum threads describing how military staff (as opposed to hobby communities) plan with these tools were retrieved; the pain points above come from issue trackers and vendor documentation only.
- KADAS user feedback from inside the Swiss Armed Forces is not public in the sources reached.
- Wargaming community practice (VASSAL modules that model orders of battle, Command Ops and Steel Beasts planners) was not investigated beyond the items cited; the relevant forums were not opened.
