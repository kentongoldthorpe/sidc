# Open source libraries and open exchange formats for military symbology and scenario/overlay exchange

Research date: 2 December 2026. Reading rules for these notes:

- "Cited Findings" hold only what was read from a source in this session. Where the source was a search-result snippet rather than the fetched page, the bullet says "(snippet only)".
- Anything from general recollection that could not be confirmed is under "Gaps", marked "Unverified recollection". Treat those as leads to check, not as facts.
- Hosts that could NOT be reached from this environment (blocked by the session network allowlist, not necessarily down): `www.map.army`, `openc2sim.github.io`, `tno-mst.github.io`, `kadas-albireo.github.io`, `orbat-mapper-docs.pages.dev`, `www.sto.nato.int`, `dev.luciad.com`, `netlab.gmu.edu`, `c4i.gmu.edu`, `apps.dtic.mil`. The GitHub REST API was also not enabled, so licence and last-push dates come from the rendered github.com pages only, and most commit dates could not be read. The NVG, MSDL and C2SIM schema files themselves were not read. `tide.act.nato.int` and the SISO product pages were not attempted.

## 1. For each format (NVG, MSDL, C2SIM, C-BML, MilX, JMSML): purpose, consumers, how a unit, hierarchy, equipment and graphics are represented, schema openness, open parsers/writers

### Takeaway
NVG and MilX are picture formats (symbol code + geometry + label), MSDL and C2SIM are scenario formats that carry sides, units and command relations (C2SIM adds orders, reports and tasks), C-BML is the superseded tasking/reporting predecessor of C2SIM, and JMSML is not an exchange format at all but a machine-readable description of the 2525D / APP-6(D) symbol sets. Open source code exists for NVG (MIT, JavaScript/TypeScript/Python), C2SIM (MIT artifacts, open reference server), JMSML (Apache-2.0) and for reading/writing MilX inside ORBAT Mapper (MIT); no open MSDL or C-BML parser was confirmed in this session.

### Cited Findings

**NVG (NATO Vector Graphics)**
- The NATO Interoperability Standards and Profiles (NISP) lists "NATO Vector Graphics (NVG) 2.0.2" as NATO NVG 2.0.2:2015 (snippet only). — [NISP volume 3](https://nhqc3s.hq.nato.int/apps/architecture/nisp/volume3/ch01s03.html)
- The NVG format "is based on SVG" (description used by the NVGTools project). — [abrowning80/NVGTools](https://github.com/abrowning80/NVGTools)
- `spatialillusions/nvg` is a "Javascript library for Nato Vector Graphics"; input may be XML or JSON; methods `parseXML(XML)`, `getItem(uri)`, `toGeoJSON()`; MIT licence. It converts some elements to shapes for GeoJSON (circles to polygons) using a sphere approximation "with an error up to 0.5%", does not draw tactical graphics itself and says it "can however be used together with milsymbol or mil-sym-js to draw tactical symbology to a webmap". The README points to TidepediA for NVG documentation and schemas. — [spatialillusions/nvg](https://github.com/spatialillusions/nvg)
- `anesdi73/nvg-parser` is "an nvg parser in TypeScript", MIT, based on spatialillusions/nvg; its types were generated from the NVG 2.0 schemas (`nvg.data.2.0.xsd`, `nvg.types.2.0.xsd`) and its example document declares `version="2.0.2"`; built for Angular 6 (TypeScript 2.9.2 at most), which suggests it is old. Published on npm as `nvg-parser`. — [anesdi73/nvg-parser](https://github.com/anesdi73/nvg-parser)
- `NVGTools` (Python, fork of daveb1034/NVGTools, 98 commits) reads an NVG file into four lists (points, polylines, polygons, multipoints) for a file geodatabase; "The reader suports version 1.4.0 of the schema", was "tested agains versions 1.5.0 and 2.0.0"; the NVG 2.0.0 additions it does not handle are "the rect and orbit elements". Its writer does not support points "due to the need to implement APP6A and Mil2525B SIDCs". No licence is stated on the page. — [abrowning80/NVGTools](https://github.com/abrowning80/NVGTools)
- Luciad's NVG model recognises these symbol standards in an NVG symbol: "'APP6A', 'APP6B', 'APP6C', 'APP6D', 'MS2525B', 'MS2525C', 'MS2525D', 'ICON', or a user defined standard"; for military standards the text is a symbology code. Its class names (`TLcdNVG15MapObject`, `TLcdNVG20SymbolizedContent`) show separate handling for NVG 1.5 and 2.0 (snippet only; page host blocked). — [Luciad TLcdNVGSymbol reference](https://dev.luciad.com/portal/reference/LuciadLightspeed/com/luciad/format/nvg/model/TLcdNVGSymbol.html)
- TNO's `scenarist` scenario editor converts its output to NVG, so it is an open NVG generator (snippet only). — [TNOCS/scenarist](https://github.com/TNOCS/scenarist)

**MSDL (Military Scenario Definition Language, SISO-STD-007)**
- MSDL grew out of the OneSAF programme's wish to cut scenario development time and cost, uses XML so several simulations can consume one scenario, and its product development group "culminated in November 2008 with a formal SISO-approved Version 1.0 MSDL specification and XML Schema set" (snippet only). — [STO-EN-MSG-141-07](https://www.sto.nato.int/publications/STO%20Educational%20Notes/STO-EN-MSG-141/EN-MSG-141-07.pdf)
- Top-level parts described in the same source: ForceSides defines relationships between sides and forces, Organizations lists the units in the scenario, Overlays are collections of tactical graphics tied to particular unit or entity owners, and Environment covers scenario time, geographic extent and weather (snippet only). — [STO-EN-MSG-141-07](https://www.sto.nato.int/publications/STO%20Educational%20Notes/STO-EN-MSG-141/EN-MSG-141-07.pdf)
- OneSAF added MSDL document validation and "enhanced 2525B symbol code use", which ties MSDL symbol identifiers to 2525B-era 15-character letter codes (snippet only). — [STO-EN-MSG-141-07](https://www.sto.nato.int/publications/STO%20Educational%20Notes/STO-EN-MSG-141/EN-MSG-141-07.pdf)
- The UK Defence M&S Standards Profile lists both MSDL and C-BML as "Superseded", with the change recorded at "V9.0 10 November 21" (snippet only). — [UK Defence M&S Standards Profile v13](https://assets.publishing.service.gov.uk/media/68f8726df038caddfad11ac9/Defence_MS_Standards_Profile_v13.pdf)

**C2SIM (SISO-STD-019 / -020)**
- C2SIM is "Command and Control Systems – Simulation Systems Interoperation (C2SIM), SISO-STD-019-2020 / NATO STANAG 4856 Ed 01"; accepted in SISO balloting 29 March 2020 (snippet only). — [STO-EN-MSG-211-3.0](https://www.sto.nato.int/publications/STO%20Educational%20Notes/STO-EN-MSG-211/EN-MSG-211-3.0.pdf)
- It is defined as an ontology in three layers: Core, Standard Military Extension (SMX: "an Entity has a ForceSide" is given as an SMX example) and Land Operations Extension (LOX: ground warfare classes and properties, layered on Core+SMX) (snippet only). — [STO-EN-MSG-211-2.3](https://www.sto.nato.int/publications/STO%20Educational%20Notes/STO-EN-MSG-211/EN-MSG-211-2.3.pdf)
- Message families: "Domain Messages (Orders, Reports, and Plans)" and "Initialization Messages" (snippet only). Training material shows an initialization file starting with ForceSide entries (Blue = NATOCoalition, an OPFOR side, a Neutral side) and has students run the same order in VR-Forces and in SWORD (snippet only). — [STO-EN-MSG-211-2.3](https://www.sto.nato.int/publications/STO%20Educational%20Notes/STO-EN-MSG-211/EN-MSG-211-2.3.pdf)
- The C2SIM product development group "consolidated both C-BML and MSDL PDGs"; the C2SIM product nomination was approved in 2014 (snippet only). — [STO-MP-MSG-138](https://www.sto.nato.int/publications/STO%20Meeting%20Proceedings/STO-MP-MSG-138/$MP-MSG-138-T.pdf)
- `OpenC2SIM/C2SIMArtifacts` on GitHub: "artifacts supporting the Command and Control Systems - Simulation Systems Interoperation (C2SIM)", MIT licence, top-level folders `Derived products`, `Documents`, `Ontology`, `Utilities`; 60 commits; the organisation page shows it last updated 26 Aug 2026 and lists the language as Java. — [OpenC2SIM/C2SIMArtifacts](https://github.com/OpenC2SIM/C2SIMArtifacts), [OpenC2SIM organisation](https://github.com/OpenC2SIM)
- Other OpenC2SIM repositories: `MSG201CWIX` (updated 24 Apr 2025), `OpenC2SIM.github.io` (XSLT, updated 28 Aug 2024). — [OpenC2SIM organisation](https://github.com/OpenC2SIM)
- The OpenC2SIM project home lists a "C2SIM Reference Implementation Server v4.8.3.1" built for the CWIX2023 schema, as a runnable war file including source code (snippet only; host blocked). — [openc2sim.github.io](https://openc2sim.github.io)
- The older George Mason University repository `gmuc4i/c2sim` is no longer updated; GMU directs users to openc2sim.github.io (snippet only). — [gmuc4i/c2sim](https://github.com/gmuc4i/c2sim)
- TNO publishes a separate "c2sim-server" that implements the marshaller role of SISO-STD-019-2020 (snippet only; licence not confirmed). — [TNO c2sim-server](https://tno-mst.github.io/c2sim-server/)
- A 2024 NATO educational note says the OpenC2SIM server is open source and that other servers exist "however none is generally available as open source" (snippet only). — [STO-EN-MSG-211-2.3](https://www.sto.nato.int/publications/STO%20Educational%20Notes/STO-EN-MSG-211/EN-MSG-211-2.3.pdf)

**C-BML (Coalition Battle Management Language)**
- Published as SISO-STD-011-2014; folded, with MSDL, into C2SIM (snippet only). — [STO-MP-MSG-138](https://www.sto.nato.int/publications/STO%20Meeting%20Proceedings/STO-MP-MSG-138/$MP-MSG-138-T.pdf)
- Listed as "Superseded" in the UK Defence M&S Standards Profile, with "C2SIM-TaskingReporting ingested into C2SIM" (snippet only). — [UK Defence M&S Standards Profile v13](https://assets.publishing.service.gov.uk/media/68f8726df038caddfad11ac9/Defence_MS_Standards_Profile_v13.pdf)

**MilX (.milxly / .milxlyz, gs-soft MSS)**
- MILXLY, and the compressed MILXLYZ, "is a format for the exchange of situation reports. It contains only MSS symbols of the situation report", not redlining, pins or camera pictures (KADAS Albireo documentation; snippet only). — [KADAS MSS documentation](https://kadas-albireo.github.io/en/mss)
- On KADAS import, symbol definitions in an older standard are converted automatically (snippet only). — [KADAS MSS documentation](https://kadas-albireo.github.io/en/mss)
- map.army describes `.milxlyz` as the zip-compressed variant and `.milxly` as the uncompressed XML variant of the same layer format; it can write older MilX versions for systems such as KADAS Albireo but always reads the current version, so a round trip through an older version may lose attributes (snippet only). — [map.army MilX format page](https://www.map.army/doc/en/about/milx-format/)
- The specification is not public: map.army says that to generate `.milxly` programmatically one should contact gs-soft AG for the current specification (snippet only). — [map.army MilX format page](https://www.map.army/doc/en/about/milx-format/)
- ORBAT Mapper (MIT, browser application) reads and writes MilX without the vendor library: "Basic MilX (.milxlyz) import from map.army" (Nov 2022), "Add name field to units when exporting to MilX format" and custom fill colours for MilX import and export (Mar 2023), "MilX imports now bring in tactical graphics as control measures" keeping direction and text amplifiers (Oct 2026), and "MilX import reads it from G_G_GLC" for the line of contact (Nov 2026). — [ORBAT Mapper CHANGELOG](https://github.com/orbat-mapper/orbat-mapper/blob/main/CHANGELOG.md)

**JMSML (Joint Military Symbology XML)**
- "an XML schema, and associated instance data, designed to definitively document the contents of US DOD MIL-STD-2525D and NATO APP-6(D)". Contents: XSD for the base and symbol-set portions of the SIDC; XML instance data for the base of both standards and "each symbol set, including all legacy symbols from 2525C and Bc2"; SVG for "all of the frames, entities, modifiers, and other graphic amplifiers"; a C# (.NET) library for bi-directional conversion between the 15-character and the 20-digit SIDC, with unit tests. Apache-2.0, copyright 2014 Esri. — [Esri/joint-military-symbology-xml](https://github.com/Esri/joint-military-symbology-xml)
- The repository is "no longer maintained" and was archived on 19 Sep 2024. It does not mention 2525E. The README admits that parts of the schema (DrawingRules, LabelRules, Geometries) "have been defined ... but are otherwise empty of full instance data". — [Esri/joint-military-symbology-xml](https://github.com/Esri/joint-military-symbology-xml)

### Inferences
- NVG carries a symbol as a string that names its standard and then the code (Luciad lists APP6A to APP6D and MS2525B to MS2525D), so an NVG writer can state which code scheme it used. NVGTools' remark about "APP6A and Mil2525B SIDCs" suggests most NVG in circulation uses 15-character letter codes; a 2525D-only tool should expect to write a letter code for widest acceptance and to read both.
- The ORBAT Mapper entry "G_G_GLC" (a 2525C/APP-6B style tactical graphic function code for line of contact) indicates that MilX files identify graphics with letter-based codes rather than 20-digit 2525D codes.
- For a browser tool, the only formats with usable open JavaScript/TypeScript code today are NVG (two MIT parsers) and MilX (inside ORBAT Mapper, MIT, not a standalone package). MSDL and C2SIM would need a hand-written XML mapping against the published schemas.
- JMSML is useful as data (entity tables, legacy mapping, SVG), not as something to import or export.

### Gaps
- NVG element and attribute names were not read from the schema (TidepediA and the XSDs were not reachable or not found on open pages). Unverified recollection: NVG 2.0 content elements are `point`, `text`, `multipoint`, `circle`, `ellipse`, `rect`, `polyline`, `polygon`, `arrow`, `corridor`, `orbit`, `arc`, `arcband`, plus `g` (group) and `composite`; coordinates are WGS 84 longitude,latitude; a `symbol` attribute holds a prefixed code such as `app6a:SFGPUCI----D---` or `2525b:...`; `label`, `modifiers`, `style`, `ExtendedData`, `metadata` and time stamps are optional; NVG also defines a SOAP/REST service protocol. NVG has no unit hierarchy, equipment table or tasking.
- MSDL element detail was not read from the standard. Unverified recollection: root `MilitaryScenario` with `ScenarioID`, `Options` (including the symbology and coordinate data standards in use), `Environment`, `ForceSides`, `Organizations` (`Units`, `Equipment`), `Overlays`, `Installations`, `TacticalGraphics`, `MOOTWGraphics`; a `Unit` has an `ObjectHandle` (UUID), a 15-character `SymbolIdentifier`, `Name`, `UnitSymbolModifiers` (echelon, unique designation, higher formation, combat effectiveness), a `Disposition` with a location in MGRS, UTM, geodetic or geocentric form, and `Relations` with a `ForceRelation` that is either a `CommandRelation` (commanding superior handle plus a relationship type such as organic, attached, OPCON, TACON) or a `ForceSideRelation`, plus `SupportRelations`; equipment items point at an organic superior; a tactical graphic has a symbol identifier, `AnchorPoints` and its associated overlays. MSDL holds the starting situation only: no orders, tasks or phases.
- C2SIM element detail was not read from the schema. Unverified recollection: an initialization body holds object definitions (entities, with an entity type that can be an `APP6-SIDC` 15-character code or a DIS entity type, a name, a UUID, a superior, a side and a current state with location and operational status), force sides and their relationships, and scenario settings; an order body holds tasks (for land, a manoeuvre warfare task with a task name code, performing entity, affected entity, start time, location or map graphic reference, and temporal relations to other tasks); report bodies carry position and observation reports; system command messages control the simulation.
- C-BML structure not verified. Unverified recollection: XML schemas derived from the JC3IEDM data model, expressing orders, requests and reports as who/what/when/where/why, in "light" and "full" profiles.
- MilX XML structure not verified (specification is not public). Whether KADAS and swisstopo publish any schema could not be checked because the documentation hosts were blocked.
- No open source MSDL or C-BML parser/writer was found. ORBAT Mapper's changelog, as read, does not mention MSDL.
- Version number and date of the current C2SIM schema, and the licence of the TNO server, not confirmed.

## 2. Which formats carry an order of battle or task organisation versus only a picture, and which carry plans, phases, tasks or time

### Takeaway
Only MSDL and C2SIM carry sides, units and command relations as data; C2SIM (and its predecessor C-BML) is the only family here that carries orders, tasks and reports. NVG, KML and MilX carry a drawn picture; hierarchy survives in them only as folders or groups, if at all.

### Cited Findings
- MSDL: ForceSides hold relationships between sides and forces, Organizations lists units, Overlays group tactical graphics by owner, Environment holds scenario time, extent and weather (snippet only). — [STO-EN-MSG-141-07](https://www.sto.nato.int/publications/STO%20Educational%20Notes/STO-EN-MSG-141/EN-MSG-141-07.pdf)
- C2SIM: "Domain Messages (Orders, Reports, and Plans)" plus "Initialization Messages"; an entity has a ForceSide (snippet only). — [STO-EN-MSG-211-2.3](https://www.sto.nato.int/publications/STO%20Educational%20Notes/STO-EN-MSG-211/EN-MSG-211-2.3.pdf)
- SISO's stated aim for C2SIM is one standard that supports "seamless initialization and tasking-reporting", merging MSDL (initialization) with C-BML (tasking and reporting) (snippet only). — [STO-MP-MSG-138](https://www.sto.nato.int/publications/STO%20Meeting%20Proceedings/STO-MP-MSG-138/$MP-MSG-138-T.pdf)
- MilX "contains only MSS symbols of the situation report" (snippet only). — [KADAS MSS documentation](https://kadas-albireo.github.io/en/mss)
- KML hierarchy by convention: ORBAT Mapper writes "one folder per side when exporting KML" (Mar 2023), added nested folders and "folders for events" (Sep 2025) and a `radioFolder` list style for a "multiple events" time mode (Jan 2026). — [ORBAT Mapper CHANGELOG](https://github.com/orbat-mapper/orbat-mapper/blob/main/CHANGELOG.md)
- Spreadsheets are used in practice for the order of battle: ORBAT Mapper has "basic XLSX export" (Jan 2023), generic unit spreadsheet import (CSV/TSV) with custom field mapping and update mode (Feb 2026), and imports from the Spatial Illusions ORBAT builder and unit generator (Apr 2023, Sep 2024). — [ORBAT Mapper CHANGELOG](https://github.com/orbat-mapper/orbat-mapper/blob/main/CHANGELOG.md)

### Inferences
- Summary table (picture vs. structure), combining cited findings with the unverified recollections listed under Gaps in section 1:

| Format | Units with symbol code | Force hierarchy / task organisation | Equipment, strength | Tactical graphics | Orders, tasks, phases | Time |
|---|---|---|---|---|---|---|
| NVG | yes (prefixed code string) | no (groups only) | no (free extended data) | yes, generic geometry plus code | no | optional time stamps (unverified) |
| KML/KMZ | by convention only | folders by convention | no | as drawn lines/polygons | no | TimeStamp/TimeSpan |
| MilX | yes (MSS symbol string) | no | no | yes | no | no (unverified) |
| GeoJSON | by convention only | by convention only | by convention | as drawn geometry | no | by convention |
| MSDL | yes (15-char) | yes: sides, command and support relations | equipment items; strength via modifiers (unverified) | yes, anchor points + code | no | scenario start time only |
| C2SIM | yes | yes: side, superior | entity type, status (unverified) | yes, map graphics referenced by tasks | yes: orders, tasks, reports | yes: task start times and temporal relations (unverified) |
| C-BML | references units | limited | no | locations in tasks | yes | yes |

- A COA Builder plan (task organisation per COA, phases, tasks) has no home in NVG or KML. The nearest open standard home is C2SIM (order + initialization); the nearest simple home for a starting ORBAT is MSDL-like structure or the tool's own workbook.

### Gaps
- Whether C2SIM "Plans" messages model phases as such was not confirmed from the standard.
- No source read on how strength (personnel/equipment counts) is represented in MSDL or C2SIM.

## 3. How the main renderers differ (milsymbol vs the Mission Command mil-sym renderers vs Esri)

### Takeaway
milsymbol (MIT) draws single symbols only, to SVG or canvas; the Mission Command renderers (Apache-2.0, Java / Android / TypeScript) draw single symbols and also multipoint control measures, returning GeoJSON or GeoSVG that a web map can display. `mil-sym-ts` is therefore the only maintained open source library found that renders axis of advance, phase lines, boundaries and similar multipoint graphics in the browser.

### Cited Findings

**milsymbol**
- "creates military unit symbols according to MIL-STD-2525 and STANAG APP-6"; lists MIL-STD-2525C, 2525D, 2525E, FM 1-02.2 and STANAG APP-6 B, D and E; "Since version 3.0, symbology will be rendered as closely as possible to MIL-STD-2525E / STANAG APP-6 E / FM 1-02.2". — [spatialillusions/milsymbol](https://github.com/spatialillusions/milsymbol)
- Output: "SVG/Canvas output (using SVG or Canvas draw instructions)" via `asSVG()` and `asCanvas()`; options include size, quantity, staffComments, additionalInformation, direction, type, dtg, location; MIT licence; 1,408 commits. The README does not mention tactical graphics or multipoint symbols. — [spatialillusions/milsymbol](https://github.com/spatialillusions/milsymbol)

**Mission Command renderers (mil-sym-java, mil-sym-android, mil-sym-ts)**
- mil-sym-ts is "an TypeScript port of the Java-based MIL-STD rendering libraries"; supports "the entire MIL-STD-2525D Change 1 and 2525E Change 1", "APP6D support has been added as well", and "partial support for APP6Ev2 (16)(icons only)". — [missioncommand/mil-sym-ts](https://github.com/missioncommand/mil-sym-ts)
- "Rendering of multipoints as GeoJSON, GeoSVG or as a MilStdSymbol Object"; single-point icons as SVG; the web build uses the browser canvas, the Node build depends on node-canvas (Node support from version 2.2.0). Apache-2.0. npm packages `@armyc2.c5isr.renderer/mil-sym-ts` (Node) and `@armyc2.c5isr.renderer/mil-sym-ts-web`. — [missioncommand/mil-sym-ts](https://github.com/missioncommand/mil-sym-ts)
- A `mil-sym-ts-web` build numbered 2.9.2 is on unpkg (seen as a URL in search results), which gives a lower bound for the current version. — [unpkg mil-sym-ts-web 2.9.2](https://app.unpkg.com/@armyc2.c5isr.renderer/mil-sym-ts-web@2.9.2/files/C5Ren.mjs)
- mil-sym-java: same standards list; icons as BufferedImage (Java), Bitmap (Android) and SVG; the 2525C renderer (the "SEC Renderer") is retired though its libraries and usage notes remain available; dependencies jsvg (MIT), svgSalamander (LGPL or BSD), Geodesy (Apache-2.0); Apache-2.0; 335 commits. mil-sym-js is not mentioned among the current ports. — [missioncommand/mil-sym-java](https://github.com/missioncommand/mil-sym-java)
- Multipoint API (shared by the ports): `WebRenderer.RenderSymbol(id, name, description, symbolCode, controlPoints, altitudeMode, scale, bbox, modifiers, attributes, format)`; control points are decimal degrees "x1,y1 [xn,yn]..."; `scale` is map scale (example 5869879.2); `bbox` is "lowerLeftX, lowerLeftY, upperRightX, upperRightY"; format codes 3 = GeoSVG, 2 = GeoJSON (recommended), 1 = JSON (deprecated), 0 = KML (deprecated). `RenderMultiPointAsMilStdSymbol` returns an object instead of text. — [mil-sym-java wiki: 2525D Renderer Overview](https://github.com/missioncommand/mil-sym-java/wiki/2525D--Renderer-Overview)
- Symbol codes are 20 to 30 characters (example 20-digit "10032500002422000000"). Version codes in the SIDC: 11 = 2525D change 1, 15 = 2525E change 1, 10 = APP-6D, 16 = APP-6E v2 (icons only). The same wiki page elsewhere gives 13 for 2525E "(not yet supported)", an internal inconsistency in the documentation. — [mil-sym-java wiki: 2525D Renderer Overview](https://github.com/missioncommand/mil-sym-java/wiki/2525D--Renderer-Overview)
- Single point: `MilStdIconRenderer.RenderSVG(symbolID, modifiers, attributes)`; attributes PixelSize (default 35), LineColor, FillColor, KeepUnitRatio, ICON, fonts, ModifierPlacement; modifier constants include C_QUANTITY, H_ADDITIONAL_INFO_1, T_UNIQUE_DESIGNATION_1, B_ECHELON, AM_DISTANCE (comma-separated, e.g. "1000,2000,3000"), X_ALTITUDE_DEPTH. — [mil-sym-java wiki: 2525D Renderer Overview](https://github.com/missioncommand/mil-sym-java/wiki/2525D--Renderer-Overview)
- `MSLookup.getMSInfo(symbolID)` returns per-symbol metadata: version, symbol set, name, path, geometry, draw rule, minimum and maximum point count, and applicable modifiers. 3D airspace shapes (draw rules AREA1, AREA10, RECTANGULAR1, CIRCULAR1, CORRIDOR1) render to KML or GeoJSON when an altitude is given. — [mil-sym-java wiki: 2525D Renderer Overview](https://github.com/missioncommand/mil-sym-java/wiki/2525D--Renderer-Overview)
- The mil-sym-ts wiki has both a "2525C Renderer Overview" and a "2525D Renderer Overview" page and refers to the Java wiki for usage and for "interpreting GeoJSON or GeoSVG output". — [mil-sym-ts wiki](https://github.com/missioncommand/mil-sym-ts/wiki)

**Esri**
- `Esri/military-features-data` (Apache-2.0, copyright 2013-2018 Esri): source data for Esri defence feature templates, folders `military-features`, `military-overlay`, `military-symbology-styles` (stand-alone style files for the Dictionary Renderer). Standards listed: MIL-STD-2525D (June 2014), 2525C (Nov 2008), 2525B Change 2 (Mar 2007), APP-6(B) (June 2008), APP-6(D) (Version 1, Study Draft 2, June 2016). No 2525E or APP-6(E). Reuses SVG and derived data from JMSML. Archived 28 Aug 2024, "no longer maintained". — [Esri/military-features-data](https://github.com/Esri/military-features-data)
- `Esri/military-symbology` is the Military Symbol Editor add-in for ArcGIS Pro (2525D, 2525B Change 2, APP-6(D)); it depends on the Military Overlay geodatabase or layer package; Apache-2.0; archived 28 Aug 2024; "Beginning at ArcGIS Pro 2.6 this functionality is installed with ArcGIS Pro". — [Esri/military-symbology](https://github.com/Esri/military-symbology)

**Comparison**

| | milsymbol | mil-sym-ts (and java/android) | Esri open repos |
|---|---|---|---|
| Licence | MIT | Apache-2.0 | Apache-2.0 (archived 2024) |
| Runs in browser | yes | yes (web build) | no (ArcGIS data and add-in) |
| 2525C letter codes | yes | retired separate renderer | yes (styles) |
| 2525D | yes | yes (Change 1) | yes |
| 2525E | yes (drawing follows 2525E from v3.0) | yes (Change 1) | no |
| APP-6 | B, D, E | D; E v2 icons only | B, D |
| Single symbols | SVG, canvas | SVG (plus images on Java/Android) | dictionary styles |
| Multipoint control measures | not mentioned in README | yes: GeoJSON, GeoSVG, object (KML deprecated) | rule-based in ArcGIS, not a library |
| Symbol metadata lookup | not mentioned | MSLookup (draw rule, point counts) | JMSML XML |

### Inferences
- COA Builder already draws units with milsymbol. To add standard-conforming multipoint graphics without writing each geometry by hand, the practical route is to call `mil-sym-ts-web` only for control measures, take its GeoJSON output and add it as a Leaflet GeoJSON layer; the renderer needs the current map scale and bounding box, so graphics must be re-rendered on zoom.
- Apache-2.0 (mil-sym-ts) and MIT (milsymbol, nvg, ORBAT Mapper) are compatible with shipping in a self-contained browser tool; Apache-2.0 needs the licence and notices kept.
- ORBAT Mapper (MIT) is a second browser reference for control measures: its changelog shows GeoJSON import/export and styled KML/KMZ export of "rendered control measures" from August 2026. Which rendering code it uses for them was not confirmed.

### Gaps
- Size of the `mil-sym-ts-web` bundle and whether it works from `file://` without a server were not checked.
- The exact count of control measures supported, and the documented GeoJSON output structure ("Interpreting GeoJSON Output" wiki page), were not read.
- Latest release numbers and dates for milsymbol and the mil-sym ports are not shown on the repository pages (no GitHub releases) and the API was unavailable.
- Unverified recollection: Spatial Illusions also has an experimental "milgraphics" library (MIT) that turns some tactical graphics into GeoJSON, far from complete; and the older JavaScript renderer `mil-sym-js` (2525B/C, Apache-2.0) is unmaintained and replaced by mil-sym-ts.
- No current open source browser renderer for APP-6E control measures was found.

## 4. Conventions for carrying a 2525/APP-6 symbol code in GeoJSON or KML, and conversion between 2525C letter codes and 2525D number codes

### Takeaway
There is no standard GeoJSON or KML property for a symbol code; each tool has its own convention, and KML exports normally bake the symbol into an icon image. Letter-to-number conversion is well served: the JMSML legacy tables (Apache-2.0) are the common source, packaged for JavaScript as `@orbat-mapper/convert-symbology` (MIT), and conversion is lossy in both directions.

### Cited Findings
- `@orbat-mapper/convert-symbology` converts "MILSTD 2525C ↔ 2525D / APP-6 C ↔ D" with `convertLetterSidc2NumberSidc()` and `convertNumberSidc2LetterSidc()`; each returns `{ sidc, match, success }` where `match` is `exact`, `partial`, `closest` or `failed` and `sidc` is empty on failure. MIT; 56 commits. — [orbat-mapper/convert-symbology](https://github.com/orbat-mapper/convert-symbology)
- Its mappings come from JMSML ("Thank you ESRI for making this data available!"). Stated limits: "it is not possible to convert every symbol identification code"; "Most of the available mappings are for symbols that are ment to be drawn"; codes that exist only for hierarchy may fail, and the library then picks the closest match. — [orbat-mapper/convert-symbology](https://github.com/orbat-mapper/convert-symbology)
- JMSML itself ships a C# library for "bi-directional lookup of SIDCs" between the 15-character and 20-digit forms, with instance data that includes "all legacy symbols from 2525C and Bc2". — [Esri/joint-military-symbology-xml](https://github.com/Esri/joint-military-symbology-xml)
- ORBAT Mapper documentation says it converts letter-based to numeric codes with convert-symbology, that not all 2525D codes convert to 2525C or the reverse, and that most 2525C/APP-6C symbols exist in 2525D/APP-6D but may look different (snippet only; host blocked). The converter was added to its symbol picker in October 2022. — [ORBAT Mapper docs: military symbology](https://orbat-mapper-docs.pages.dev/guide/military-symbology), [ORBAT Mapper CHANGELOG](https://github.com/orbat-mapper/orbat-mapper/blob/main/CHANGELOG.md)
- ORBAT Mapper handles 30-character 2525E codes for custom symbols (fix dated Oct 2026) and maps old symbology standard names such as `app6` in scenario files to the current standard (Nov 2026). — [ORBAT Mapper CHANGELOG](https://github.com/orbat-mapper/orbat-mapper/blob/main/CHANGELOG.md)
- ORBAT Mapper KML/KMZ: "Embed unit icons in KMZ export" (Aug 2022), custom icons in KMZ (Feb 2026), "styled KML/KMZ export for rendered control measures, including generated labels and text amplifiers" (Aug 2026). GeoJSON: basic export (Aug 2022), feature import (June 2024), paste from clipboard (Apr 2026), control measures (Aug 2026); imported GeoJSON attributes are kept and shown as tags (Nov 2026). — [ORBAT Mapper CHANGELOG](https://github.com/orbat-mapper/orbat-mapper/blob/main/CHANGELOG.md)
- TAK / Cursor-on-Target does not carry a SIDC as such in the event type: the type is a hyphen-delimited string in a type tree, e.g. `a-f-G-U-C` = atom, friendly, ground, unit, combat, used for ATAK user position updates; FreeTAKServer documentation maps types to icons under a path `COT_MAPPING_2525B/a-f/a-f-G-U-C` (snippet only). — [FreeTAKServer docs: MIL-STD-2525](https://freetakteam.github.io/FreeTAKServer-User-Docs/About/architecture/mil_std_2525/)
- The open `node-CoT` library (`@tak-ps/node-cot`) converts between CoT and GeoJSON; a GeoJSON Feature's properties carry the CoT `type`, e.g. `type: "a-f-G"` (snippet only). — [node-CoT](https://dfpc-coe.github.io/node-CoT)
- An NVG symbol names its standard explicitly (APP6A to APP6D, MS2525B to MS2525D, ICON, or user-defined) (snippet only). — [Luciad TLcdNVGSymbol reference](https://dev.luciad.com/portal/reference/LuciadLightspeed/com/luciad/format/nvg/model/TLcdNVGSymbol.html)
- Esri's ArcGIS standard-message documentation works from a 15-character SIDC and uses its positions (standard identity, battle dimension, position 5) to choose the layer a feature belongs to (ArcGIS 10.0-era page; snippet only). — [ArcGIS: creating military features from standard messages](https://help.arcgis.com/en/arcgisdesktop/10.0/help/000n/000n00000068000000.htm)
- The mil-sym renderers accept 20 to 30 digit codes and put the standard version in the first two digits (10 = APP-6D, 11 = 2525D ch1, 15 = 2525E ch1). — [mil-sym-java wiki: 2525D Renderer Overview](https://github.com/missioncommand/mil-sym-java/wiki/2525D--Renderer-Overview)

### Inferences
- Since the first two digits of a number SIDC state the standard version, a 20-digit code is self-describing; a letter code is not, so an export that carries a letter code should also carry the standard name (as NVG does with its prefix).
- A safe GeoJSON convention for COA Builder is to write the 2525D number code under one clearly named property and, where conversion succeeds, the 2525C letter code under another, together with the match quality from convert-symbology, so that receivers on either scheme can draw the symbol.
- For CoT, the type string must be derived from affiliation, dimension and function (a 2525B-style mapping), so 2525D-only symbols with no 2525C equivalent degrade to a generic type unless an extra detail element carries the full code.
- KML has no symbol-code field; interoperability rests on embedded icon images (KMZ) plus, optionally, the code in ExtendedData for tools that know to look.

### Gaps
- The actual GeoJSON property names used by ORBAT Mapper, by the output of spatialillusions/nvg `toGeoJSON()`, and by mil-sym-ts GeoJSON output were not confirmed (docs hosts blocked, source files not read).
- Unverified recollection: milsymbol's own map examples read `feature.properties.SIDC` plus modifier properties named after milsymbol options (e.g. `uniqueDesignation`, `higherFormation`); ATAK carries a 2525 letter code in a CoT detail element `<__milsym id="..."/>` and, in newer versions, a 2525D code in `<__milicon id="..."/>`; ArcGIS dictionary renderers for 2525D read separate fields (`symbolset`, `symbolentity`, `identity`/`affiliation`, `echelon`, modifiers) rather than one SIDC field, and a `sidc` field for 2525C/B styles. None was checked this session.
- No open conversion table between 2525D and 2525E or APP-6D and APP-6E codes was found; the 2525E code extends the 20 digits to 30.

## 5. Open tools to view or validate NVG, and systems known to import NVG

### Takeaway
Open NVG tooling is thin and mostly old: two small MIT parsers (JavaScript, TypeScript) and an ArcGIS-oriented Python reader. Confirmed NVG consumers in this session are Luciad (read and write) and map.army (import of 2.0.0 / 2.0.2); no NVG support in ArcGIS Pro or FME was found, and nothing on SitaWare or NATO NCOP could be confirmed from open pages.

### Cited Findings
- `spatialillusions/nvg` (JavaScript, MIT): parse NVG XML, output GeoJSON for any web map; 90 commits. — [spatialillusions/nvg](https://github.com/spatialillusions/nvg)
- `anesdi73/nvg-parser` (TypeScript, MIT, npm `nvg-parser`): typed object model generated from the NVG 2.0 XSDs. — [anesdi73/nvg-parser](https://github.com/anesdi73/nvg-parser)
- `NVGTools` (Python): NVG 1.4.0 reader to file geodatabase feature classes, partly tested on 1.5.0 and 2.0.0; writer incomplete. — [abrowning80/NVGTools](https://github.com/abrowning80/NVGTools), [daveb1034/NVGTools](https://github.com/daveb1034/NVGTools)
- LuciadFusion's data-format table lists NVG for both decoding and encoding, extensions `*.nvg` and `*.xml`, in the defence symbology category (snippet only). — [LuciadFusion data formats](https://dev.luciad.com/portal/productDocumentation/LuciadFusion/docs/articles/guide/lls_data_support.html)
- map.army "supports importing NVG layers", versions 2.0.0 and 2.0.2, import only (snippet only; host blocked). — [map.army NVG page](https://www.map.army/doc/en/data-exchange/nvg/)
- ArcGIS Pro: an Esri Community idea asks to "Enable support for SVG and NVG", i.e. NVG was not natively supported when posted (snippet only; date not read). — [Esri Community idea](https://community.esri.com/t5/arcgis-pro-ideas/enable-support-for-svg-and-nvg-nato-vector/idi-p/967180)
- FME (Safe Software): community threads ask for an NVG reader/writer and report it as unsupported (snippet only; undated). — [Safe community idea](https://community.safe.com/ideas/new-reader-writer-nato-vector-graphics-nvg-32773)
- A NATO-related summary describes NVG as "actively being used by a number of NATO and national systems" (snippet only; secondary source). — [Scribd: NATO Vector Graphics notes](https://www.scribd.com/document/334591827/NATO-Vector-Graphics-Notes)
- A 2016 mil-oss mailing list thread announces an NVG-to-GeoJSON library, consistent with the age of spatialillusions/nvg (snippet only). — [mil-oss group thread](https://groups.google.com/g/mil-oss/c/e7EAaTpjuWs)

### Inferences
- The simplest open check of an NVG export from COA Builder is: validate against the NVG 2.0 XSDs (the nvg-parser repository names `nvg.data.2.0.xsd` and `nvg.types.2.0.xsd`, so copies may be in that repository), then round-trip through spatialillusions/nvg `toGeoJSON()` and through map.army import.
- Because open readers differ in version coverage (1.4 in NVGTools, 2.0 in nvg-parser and map.army), stating the version written and keeping to elements common to 1.4 and 2.0 (point, polyline, polygon, text, circle, ellipse, arrow, corridor) is the cautious choice; `rect` and `orbit` are named as 2.0 additions by NVGTools.

### Gaps
- No QGIS plugin, Leaflet layer or OpenLayers format class for NVG was found in search results.
- Could not confirm NVG import/export in SitaWare (Systematic), NATO NCOP / NCOP 2, ArcGIS Military Overlay or other C2 systems from open vendor pages. Unverified recollection: NVG originated in NATO ACT's TIDE community to feed overlays into NCOP and JCOP, and SitaWare Headquarters lists NVG among its interoperability formats.
- Whether the NVG XSDs are openly redistributable (TidepediA normally needs an account) was not verified.
- Last commit dates of the three NVG repositories could not be read.

## 6. What each standard or library owns versus leaves to the application

### Takeaway
The symbology standards own the meaning and look of a code; renderers own turning a code plus amplifiers (and, for mil-sym, control points, scale and extent) into drawing output; exchange formats own a container for codes and geometry. Scenario logic (task organisation per course of action, phases, templates, strength roll-up, editing, storage) is left to the application in every case except C2SIM, which standardises orders and reports but not their editing or display.

### Cited Findings
- milsymbol owns the drawing of one symbol from a code and options and returns SVG or canvas; placing it on a map is the caller's job. — [spatialillusions/milsymbol](https://github.com/spatialillusions/milsymbol)
- mil-sym renderers own multipoint geometry generation but need the caller to supply control points, map scale and bounding box for every render, and return GeoJSON/GeoSVG for the caller's map to show; they also expose symbol metadata (draw rule, minimum and maximum point count, modifiers) so the caller can build an editor. — [mil-sym-java wiki: 2525D Renderer Overview](https://github.com/missioncommand/mil-sym-java/wiki/2525D--Renderer-Overview)
- spatialillusions/nvg owns parsing and geometry conversion only; drawing symbols is delegated ("can however be used together with milsymbol or mil-sym-js"). — [spatialillusions/nvg](https://github.com/spatialillusions/nvg)
- JMSML owns the catalogue (entities, modifiers, frames, legacy mapping, SVG) but its drawing rules, label rules and geometries sections are empty, so it cannot drive a tactical graphics renderer by itself. — [Esri/joint-military-symbology-xml](https://github.com/Esri/joint-military-symbology-xml)
- convert-symbology owns code translation and reports match quality; deciding what to do with `partial`, `closest` or `failed` is left to the caller. — [orbat-mapper/convert-symbology](https://github.com/orbat-mapper/convert-symbology)
- MilX owns only "MSS symbols of the situation report"; everything else in a KADAS project (redlining, pins, pictures) is outside it, and the specification is controlled by gs-soft AG (snippets only). — [KADAS MSS documentation](https://kadas-albireo.github.io/en/mss), [map.army MilX format page](https://www.map.army/doc/en/about/milx-format/)
- C2SIM owns the vocabulary (Core, SMX, LOX ontologies) and message kinds (initialization, orders, reports, plans); exchange in practice runs through a server such as the OpenC2SIM reference server or the TNO server (snippets only). — [STO-EN-MSG-211-2.3](https://www.sto.nato.int/publications/STO%20Educational%20Notes/STO-EN-MSG-211/EN-MSG-211-2.3.pdf), [openc2sim.github.io](https://openc2sim.github.io)
- ORBAT Mapper shows what an open browser application adds on top: ORBAT tree, time, scenario events, custom symbols and fill colours, layer selection on import/export, and many import paths (spreadsheets, MilX, GeoJSON, KML/KMZ, GPX, ORBAT generators). — [ORBAT Mapper CHANGELOG](https://github.com/orbat-mapper/orbat-mapper/blob/main/CHANGELOG.md), [orbat-mapper/orbat-mapper](https://github.com/orbat-mapper/orbat-mapper)

### Inferences
- Suggested read/write set for COA Builder, in priority order, from the evidence above:
  1. GeoJSON (read and write) as the lossless open format, with the number SIDC, the converted letter SIDC and the standard name in properties; it is the one format every open tool here (ORBAT Mapper, node-CoT, mil-sym output, nvg.js output, QGIS) handles.
  2. KML/KMZ (write; read as reference layers) with embedded icons and side/echelon folders, as ORBAT Mapper does.
  3. NVG 2.0 (write, and read for round-trip tests) with letter codes from convert-symbology, for NATO-style consumers such as Luciad-based systems and map.army.
  4. MilX (read first, then write) for exchange with map.army and KADAS; ORBAT Mapper's MIT code is the only open reference, since the specification is not public.
  5. MSDL and C2SIM initialization (write) only if a simulation or C2 partner needs the ORBAT with command relations; both use XML and letter codes, and both standards are open through SISO, but no ready browser library exists.
  6. C-BML: do not implement; it is superseded by C2SIM.
- COA Builder's custom SIDC extensions and task-organisation states have no equivalent in any of these formats; exports must fall back to the standard code and put the extras in free properties or extended data.

### Gaps
- No source describes a common open convention for exchanging threat templates, situation templates or doctrinal templates; these appear to be application-specific everywhere.
- No verification of how SitaWare, NCOP or ArcGIS treat unknown extended data in NVG or KML on import.
- All structural detail on MSDL and C2SIM in these notes rests on search snippets and recollection; the SISO standards and schemas should be read directly before any implementation decision.
