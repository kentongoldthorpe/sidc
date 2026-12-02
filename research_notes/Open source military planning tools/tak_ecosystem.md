# TAK ecosystem (ATAK / WinTAK / iTAK / TAK Server / FTS / OTS / taky / pytak / node-CoT / CloudTAK) as a destination and source of data for COA Builder

Research date: 2026-12-02.

**How this was verified (read first).** The research environment could not open ordinary web pages: `tak.gov`, `docs.cloudtak.io`, `docs.opentakserver.io`, `freetakteam.github.io`, `toyon.github.io`, `meshtastic.org` and `en.wikipedia.org` all failed to resolve, and the GitHub API was refused. What did work was `git clone` of the public GitHub repositories and web search (snippets only). So:

- **"Verified in source"** = read directly from a shallow clone of the repository at its default-branch HEAD on 2026-12-02 (commit and date given in the last section). These are the strong findings.
- **"Search snippet"** = a web-search summary of a page I could not open. Treat as a lead, not a confirmed fact.
- Anything from general recollection is in **Gaps**, never in Cited Findings.

URL shorthand used below: `ATAK:` = `https://github.com/TAK-Product-Center/atak-civ/blob/main/`, `NODECOT:` = `https://github.com/dfpc-coe/node-CoT/blob/main/`.

---

## 1. What can ATAK / WinTAK / iTAK import, and by what mechanism? Which routes are simplest without a server?

### Takeaway
ATAK imports almost everything a planning tool can produce — a data package zip, loose `.cot` files, KML/KMZ, GPX, shapefile, GeoJSON, GML, DTED, GRG imagery, MBTiles — through one Import Manager (Local SD / HTTP URL / KML Link / another app), and none of these need a server. A data package (zip with `MANIFEST/manifest.xml`) holding `.cot` files is the only route that lands as native, editable TAK map items on ATAK; KML/GeoJSON land as read-only file overlays. WinTAK and iTAK are closed and I could only confirm their import lists from search snippets.

### Cited Findings

**ATAK (verified in source, ATAK-CIV 5.5.1)**
- The ATAK user manual shipped in the repo says Import offers five sources: "Local SD, Gallery, KML Link, HTTP URL or Choose App", and that Import Manager accepts "ATAK configuration, Data package zip files, Elevation Data (such as DTED, SRTM, Quantized Mesh or other forms), imagery and overlay files". — [ATAK_SUM.typ §25 Import](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)
- Same manual: "Imagery file types that are supported include XML, SQLite, MVT, GeoPackage with imagery, CADRG, CIB, ECRG, GeoTiff, JPG2000, KMZ with imagery, MrSid, NTIF, and PFPS. Overlay file types that are supported include DRW, GPX, KML, KMZ, LPT and Shape." — [ATAK_SUM.typ §25](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)
- The manual's overlay list is shorter than the code. The registered import sorters also include GeoJSON (`.geojson`, plus zipped GeoJSON), GML (plus zipped), `.cot` CoT event files, MVT and `.mbtiles`, zipped shapefile, DTED cells and zipped DTED, GRG, user icon sets, preferences, certificates, video, APKs. — [ImportFilesTask.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/importfiles/task/ImportFilesTask.java)
- GeoJSON import is a real handler: extension `.geojson`, copied to the `overlays` directory, content type "GeoJSON". — [ImportGeoJsonSort.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/importfiles/sort/ImportGeoJsonSort.java)
- A loose CoT file is importable: extension `.cot`, matched by the presence of `<event`, MIME `application/cot+xml`; the source file is removed after import "so it won't be reimported next time ATAK starts". — [ImportCotSort.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/importfiles/sort/ImportCotSort.java)
- Data packages are recognised by extension `.zip` or `.dpk` (content type "Data Package", MIME `application/zip`); in strict mode a zip without a mission-package manifest is rejected as "just a plain old zip file". — [ImportMissionPackageSort.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/importfiles/sort/ImportMissionPackageSort.java)
- DTED import takes a zip whose root directory is `DTED`, with cells ending `.dt0`–`.dt3`. — [ImportDTEDSort.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/importfiles/sort/ImportDTEDSort.java)
- On-device folders: root `atak`, with `overlays`, `DTED`, `export`, `tools`, `Databases`, `config`, `support`; data packages live under `tools/datapackage` with `files`, `transfer` and `incoming` subfolders. A folder named `atakdata` is scanned and imported at start-up. — [FileSystemUtils.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/engine/src/main/java/com/atakmap/coremap/filesystem/FileSystemUtils.java); [MissionPackageFileIO.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/missionpackage/file/MissionPackageFileIO.java); [ImportExportMapComponent.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/importexport/ImportExportMapComponent.java)
- Import strategies offered to the user are Copy, Move, or Use in Place; "Some file extensions, like GPX or ZIP files for example, may result in a prompt for the user to select which import method to use"; plug-ins can add import handlers. — [ATAK_SUM.typ §25](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)
- "KML Link" fetches a KML over HTTP with a refresh interval; "HTTP URL" fetches other file types; both then appear under Remote Resources in Overlay Manager. — [ATAK_SUM.typ §25](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)
- Routes can be imported from a KML or GPX file, or converted from an existing line on the map, including "a line within a KML overlay". — [ATAK_SUM.typ §4 Routes](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)
- Elevation: ATAK streams elevation by default ("DTED, SRTM, etc.") if none was provisioned, and uses the highest-resolution source available; sources named are DTED0, SRTM, Quantized Mesh, "TAK Terrain" and "TAK Bathy". — [ATAK_SUM.typ §9 Elevation Manager](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)
- A device can send a data package to a TAK contact directly (peer to peer) as well as to a TAK Server or "another application"; peer transfer serves the file from a local web server on the sending device. — [ATAK_SUM.typ §11](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ); [missionpackage-rules.txt](https://github.com/TAK-Product-Center/atak-civ/blob/main/commoncommo/core/missionpackage-rules.txt)

**iTAK (search snippets only)**
- The App Store listing says iTAK supports "Import and display of KML, KMZ, GeoPDF overlays"; a 2.12.3 release note added exporting map items as KML/KMZ; release notes mention data-package import fixes (a package containing only a basemap; packages with no iconset path). — [iTAK on the App Store](https://apps.apple.com/app/itak/id1561656396)
- pytak generates separate "ATAK + iTAK ZIPs" for onboarding, i.e. the two clients do not take an identical connection package. — [pytak README](https://github.com/snstac/pytak/blob/main/README.md)

**WinTAK (search snippets only)**
- A US wildfire TAK training page describes a video on importing GeoPDFs "into iTAK, ATAK, and WinTAK". — [WFTAK iTAK training](https://wftak.wildfire.gov/pages/itak-training)
- A community TAK guide lists vector overlays "DRW, MVT, GPX, KML, KMZ, LPT and Shapefile" and says a subset of KML is supported, "including Styles, Placemark Point, LineString, Polygon, MultiGeometry". It is a third-party mirror describing the mobile client, not WinTAK. — [k360 TAK file guide](https://k360.takserver.ru/client/files/)

**QR codes (search snippets only)**
- A community tool generates TAK onboarding QR codes and has a "URL Import" option that makes a QR code to import a data package *from a URL*; it warns that QR codes hold little data and to "use data packages" beyond that. — [qrtak](https://joshuafuller.github.io/qrtak)

### Inferences
- Ranking by effort for a user with no server, ATAK: (1) one data package zip, opened via Import Manager → Local SD, or shared to ATAK from email/Files ("Choose App"); (2) a single `.kmz` or `.geojson` the same way; (3) a URL the user types into "HTTP URL"/"KML Link". All three are file hand-offs a browser tool can produce as a download.
- QR is not a file-transfer route in itself: it carries a URL, so it needs somewhere to host the package. For a browser-only tool this means QR is only useful if COA Builder (or the user) can put the zip at a reachable address.
- The lowest common denominator across all three clients, on the evidence found, is KML/KMZ. Data packages are understood by all three, but what each client does with the `.cot` contents inside is not confirmed for iTAK or WinTAK.
- GeoJSON is safe for ATAK only. I found no evidence for or against GeoJSON import in iTAK or WinTAK.
- The terrain overlay of restricted areas is best sent as KMZ (styled polygons, widely imported) or, if it is a raster, as a KMZ ground overlay / GeoTIFF, which ATAK treats as imagery or a GRG.

### Gaps
- No authoritative WinTAK or iTAK import list could be opened (tak.gov unreachable; both clients are closed source). Whether WinTAK imports GeoJSON, and whether iTAK imports `.cot` files, shapefiles, GPX or DTED, is unconfirmed.
- Exactly how the manual's "Choose App" source and Android share-to-ATAK behave for a zip arriving by email was not traced in code.
- Whether ATAK still watches a folder for auto-import on current Android versions (scoped storage) beyond the start-up `atakdata` scan was not verified.
- GeoPDF import in ATAK itself: the handler was not located in the core import list; it may be provided by the imagery layer scanner or a plug-in. Only the wildfire training page (snippet) asserts it.

---

## 2. How are units, drawings, routes and 2525 symbols represented in CoT?

### Takeaway
A CoT event is a small XML record — `uid`, `type`, `how`, `time`/`start`/`stale`, one `<point>`, and a free-form `<detail>`. Only the envelope is a published MITRE schema; everything TAK needs for shapes, colours, routes and symbols lives in `<detail>` and is defined by what the clients do, documented after the fact as XSDs and example files in the ATAK repo. Units are carried mainly by the `type` string (`a-h-G-U-C-I` = hostile ground unit, combat, infantry), which ATAK converts mechanically to a 2525C code; a full symbol code can be added in `<__milsym id="…">` (multi-point graphics and 2525C) and, in newer ATAK, `<__milicon id="…">` (single-point symbols).

### Cited Findings

**Envelope — documented (MITRE public-release schema, copied into the ATAK repo)**
- Required event attributes: `version`, `type`, `uid`, `time`, `start`, `stale`, `how`; optional `access`, `qos`, `opex`. — [CoT Base-Event Schema (PUBLIC RELEASE).xsd](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/mitre)
- `uid` is "a globally unique name for this specific piece of information. Several 'events' may be associated with one UID, but in that case, the latest (ordered by timestamp), overwrites all previous events for that UID." — [CoT Base-Event Schema](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/mitre)
- `time` is when the event was generated; `start` and `stale` "define an interval in time for which the event is valid". — [CoT Base-Event Schema](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/mitre)
- `how` "gives a hint about how the coordinates were generated", e.g. to flag human-entered coordinates. TAK's own examples use `h-g-i-g-o` for user-placed markers and `h-e` for drawn shapes and routes. — [CoT Base-Event Schema](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/mitre); [takcot examples](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/examples)
- `<point>` requires `lat`, `lon` (WGS-84 decimal degrees), `hae` (height above ellipsoid, metres), `ce` (circular error, metres — "intended to define a circular area around the event point, not necessarily an error") and `le` (linear error for the height). — [CoT Base-Event Schema](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/mitre)
- TAK writes `9999999.0` for unknown `hae`, `ce` and `le` in every example file. — [takcot examples](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/examples)

**Detail — de facto, described by TAK after the fact**
- The `takcot` folder holds "the XSD definitions for all TAK CoT communication", one XSD per message kind (Marker – 2525, Marker – Icon Set, Marker – Spot, Drawing Shapes – Circle / Free Form / Rectangle / Telestration, Range & Bearing – Line / Circle / Bullseye, Route, Geo Fence, Chat) and one per detail element (`__milsym`, `__group`, `color`, `strokeColor`, `strokeWeight`, `fillColor`, `contact`, `link`, `remarks`, `archive`, `usericon`, `labels_on`, `shape`, `height`, `status`, `track`, `precisionlocation`, and others), plus example `.cot` files. — [takcot](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot)
- The maintainers of node-CoT state the position bluntly: "The CoT Spec is very informally developed by rough internal concensus of large TAK Clients within the TPC (TAK Product Center). The following is a current understanding of the spec primarily developed through reverse engineering TAK clients". — [node-CoT README](https://github.com/dfpc-coe/node-CoT/blob/main/README.md)

**Type string and 2525**
- ATAK converts a CoT type to a 2525C code with a fixed rule: the type must start with `a`; the third character gives affiliation (`f` or `a` → friend, `n` → neutral, `s`/`j`/`k`/`h` → hostile, anything else → unknown); each following letter becomes the next character of the code, with `P` (present) inserted after the battle-dimension letter; the result is padded with `-` to 15 characters. So `a-h-G-U-C-I` → `SHGPUCI--------`. If the renderer cannot draw the result, ATAK drops the last segment of the type and tries again. — [CotUtils.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/src/main/java/gov/tak/api/cot/CotUtils.java)
- The reverse rule (2525C → type) maps only friend, neutral, hostile and unknown; every other affiliation letter falls through to `a-u`. — [CotUtils.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/src/main/java/gov/tak/api/cot/CotUtils.java)
- TAK's own "Marker – 2525" example carries **no symbol code at all**: it is `type='a-u-G'` plus `<usericon iconsetpath='COT_MAPPING_2525B/a-u/a-u-G'/>`, `<contact callsign='…'/>`, `<color argb='-1'/>`, `<archive/>`, `<status readiness='true'/>`, `<remarks/>`, `<precisionlocation altsrc='???'/>` and a `<link … relation='p-p'>` back to the creating device. — [Marker - 2525.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Marker%20-%202525.cot)
- `__milsym` is documented as one element with a required `id` attribute: "This field can contain the APP6C, MIL-STD 2525A, B, C, D symbol identifier and it is up to the processing system to process the identifier correctly". — [__milsym.xsd](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/xsd/details/__milsym.xsd)
- In current ATAK there are two elements: `__milsym` ("multi-point") and `__milicon` ("single-point"). On write, ATAK emits `__milicon` for single-point symbols, and emits `__milsym` for multi-point graphics *and* for single-point 2525C "for most robust backwards interoperability". Both may contain `<unitmodifier code="…">text</unitmodifier>` children (text amplifiers) and a child `<link point="…" type="b-m-p-c" relation="c-p">` (a control point). — [MilSymDetailHandler.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/src/main/java/gov/tak/api/symbology/MilSymDetailHandler.java)
- If ATAK has no renderer for a code it passes the code through unchanged in whichever element it arrived in. — [MilSymDetailHandler.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/src/main/java/gov/tak/api/symbology/MilSymDetailHandler.java)
- ATAK ships symbology providers for 2525C, 2525D and 2525E, and a C↔D mapping table (`ms2525cd-mapping.csv`, rows such as `SUGPUCFT--*****,101305000000`). — [milstd2525 providers](https://github.com/TAK-Product-Center/atak-civ/tree/main/takkernel/shared/src/main/java/gov/tak/platform/symbology/milstd2525); [ms2525cd-mapping.csv](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/assets/ms2525cd-mapping.csv)
- node-CoT writes **both** `__milsym` and `__milicon` with the same code, with the comment: "Clients disagree on which detail carries the SIDC … Emit both, as TAKX itself does, so the symbol resolves regardless of the receiving client's version". It also accepts a numeric 2525D/E code in place of a CoT type and derives the type from it. — [from_geojson.ts](https://github.com/dfpc-coe/node-CoT/blob/main/lib/parser/from_geojson.ts)
- node-CoT's notes say TAK clients choose a renderer from the first two digits of a numeric code and "fall back to 2525C — where a numeric SIDC is never a valid symbol — when the version is unknown to them, resulting in no symbol being rendered at all". — [2525.ts](https://github.com/dfpc-coe/node-CoT/blob/main/lib/utils/2525.ts)

**Shapes, as TAK's own examples write them**
- Free-form line or polygon: `type='u-d-f'`; vertices are repeated `<link point='lat,lon'/>` elements in `<detail>`; a polygon repeats the first vertex at the end; the event `<point>` is the centre. — [Drawing Shapes - Free Form.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Drawing%20Shapes%20-%20Free%20Form.cot)
- Rectangle: `type='u-d-r'` with exactly four `<link point>` corners (not closed) and `<tog enabled='0'/>`. — [Drawing Shapes - Rectangle.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Drawing%20Shapes%20-%20Rectangle.cot)
- Circle: `type='u-d-c-c'`; centre is the event `<point>`; radius is `<shape><ellipse major='…' minor='…' angle='360'/>` in metres, with a nested `<link type='b-x-KmlStyle'>` holding a KML `<Style>` (LineStyle colour/width, PolyStyle colour) that duplicates the stroke and fill. — [Drawing Shapes - Circle.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Drawing%20Shapes%20-%20Circle.cot)
- Other shape types in the ATAK code: ellipse `u-d-c-e`, multi-polyline / telestration group `u-d-f-m`, drawing point `u-d-p`, keyhole `u-d-k`. — [DrawingEllipse.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/drawing/mapItems/DrawingEllipse.java); [CotMapAdapter.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/cot/CotMapAdapter.java)
- Range & bearing line: `type='u-rb-a'`, start at the event `<point>`, then `<range value>` (metres), `<bearing value>` (degrees), `<inclination>`, `<rangeUnits>`, `<bearingUnits>`, `<northRef>`. Range circle: `type='u-r-b-c-c'`, same `<shape><ellipse>` form as a drawing circle. — [Range & Bearing - Line.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Range%20%26%20Bearing%20-%20Line.cot); [Range & Bearing - Circle.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Range%20%26%20Bearing%20-%20Circle.cot)
- Route: `type='b-m-r'`, event point `0.0, 0.0`, each vertex a `<link uid='…' type='b-m-p-w' (named waypoint) | 'b-m-p-c' (control point) point='lat,lon' callsign='…' relation='c'/>`, plus `<link_attr method='Driving' direction='Infil' routetype='Primary' order='Ascending Check Points' prefix='CP' …/>` and `<__routeinfo><__navcues/></__routeinfo>`. — [Route.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Route.cot)
- Styling: `<strokeColor value='-1'/>`, `<strokeWeight value='4.0'/>`, `<fillColor value='-1761607681'/>` — colours are signed 32-bit ARGB integers (that fill is 0x96FFFFFF, white at about 59% opacity). ATAK also reads and writes `<strokeStyle value='solid|dashed|dotted|outlined'/>`. — [Drawing Shapes - Free Form.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Drawing%20Shapes%20-%20Free%20Form.cot); [StrokeFillDetailHandler.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/cot/detail/StrokeFillDetailHandler.java)
- Marker colour is written `<color argb='-65536'/>` on markers but `<color value='-1'/>` on shapes — both spellings appear in TAK's own examples. — [Marker - Spot.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Marker%20-%20Spot.cot); [Route.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Route.cot)
- Label and name: `<contact callsign='Shape 1'/>` is the display name for every item kind, not only people; `<labels_on value='true|false'/>` toggles the label; `<remarks>` is free text. — [takcot examples](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/examples)
- Custom icon: `<usericon iconsetpath='<iconset-uid>/<group>/<file>.png'/>`; spot markers use `type='b-m-p-s-m'` with `iconsetpath='COT_MAPPING_SPOTMAP/b-m-p-s-m/<argb>'`. — [Marker - Icon Set.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Marker%20-%20Icon%20Set.cot); [Marker - Spot.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Marker%20-%20Spot.cot)
- `<archive/>` (empty element) marks an item to be kept: ATAK sets an `archive` flag on the item and treats it as a persistent "special type" rather than a transient track. — [ArchiveDetailHandler.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/cot/detail/ArchiveDetailHandler.java); [CotMapAdapter.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/cot/CotMapAdapter.java)
- node-CoT documents the same point from the outside: property `archived` — "TAK Clients will ignore the stale value and retain the feature". — [node-CoT README](https://github.com/dfpc-coe/node-CoT/blob/main/README.md)
- node-CoT's list of "known special CoT types": `u-d-f` LineString or Polygon, `u-d-r` four-cornered rectangle, `u-d-p` point, `u-d-c-c` circle, `u-rb-a` range line; plus chat `b-t-f`, alerts `b-a-…`, CASEVAC `b-r-f-h-c`, and mission-sync notifications `t-x-m-…`. — [node-CoT README](https://github.com/dfpc-coe/node-CoT/blob/main/README.md)
- Wire formats: legacy "Protocol Version 0" is plain XML, one `<event>` after another on a TCP stream, split on `</event>`; newer "TAK Protocol" wraps a protobuf payload behind a magic-number header, and "All clients must support decoding TAK protocol version '0' (legacy XML)". — [protocol.txt](https://github.com/TAK-Product-Center/atak-civ/blob/main/commoncommo/core/impl/protobuf/protocol.txt)

### Inferences
- For COA Builder's units: send `type` derived from the SIDC (affiliation + battle dimension + function letters) **and** the full code in `__milicon` and `__milsym` together. The type guarantees a sensible fallback icon on every client; the two detail elements carry echelon and modifiers to clients that can draw them. This is exactly what node-CoT does and attributes to TAKX.
- CoT type strings carry no echelon, no mobility, no HQ/task-force/dummy flags and no status other than "present" (the converter hard-codes `P`). A 2525D unit reduced to type alone loses all of that; `__milicon`/`__milsym` is the only place it survives.
- Tactical graphics (boundaries, phase lines, axes of advance) have two honest options: a plain `u-d-f` line or polygon with colour and a label (works everywhere), or a `u-d-f` shape carrying `__milsym id="<graphic code>"` (drawn as the real graphic by ATAK's built-in "Briefing Graphics and Tactical Symbols" tool, and as a plain line elsewhere). The second degrades gracefully, so it is the better default.
- The `link point` list is the *control points*, not the rendered outline. For a graphic whose drawn shape is computed from a few anchor points (an axis of advance, say), the receiving client re-derives the shape; COA Builder should send its anchor points in the order the 2525 standard defines, not a pre-rendered outline.
- Range rings map to `u-r-b-c-c` (one event per ring) or to a drawing circle `u-d-c-c`. A weapon-range ring attached to a unit is a separate CoT event with its own uid.

### Gaps
- I did not find a TAK-authored example `.cot` that contains `__milsym` or `__milicon`; their shape above comes from the handler code, not from a sample file.
- node-CoT's comment on version digits is internally inconsistent (it sets its 2525D constant to `10` but the comment reads "10 => APP6-D, 11 => 2525D, 13 => 2525E, 15 => 2525E Ch1"). I did not confirm in the mil-sym renderer which leading digits ATAK accepts. **This must be tested on a device before COA Builder commits to a numeric SIDC prefix.**
- The meaning of each `unitmodifier code` value (which letter is unique designation, higher formation, etc.) was not extracted.
- `__group` (team name and role) is defined in `takcot/xsd/details/__group.xsd` but I did not read it; it applies to live users, not planned units.
- The MITRE CoT type catalogue (`CoTtypes.xml`) exists in node-CoT as `lib/types/cot-types.xml`; I did not analyse how many 2525 function codes it covers. A FreeTAKServer doc (search snippet) says about 1,000 of 3,000+ catalogued CoT types trace directly to 2525 — [FTS docs](https://freetakteam.github.io/FreeTAKServer-User-Docs/About/architecture/mil_std_2525/).

---

## 3. What exactly is a TAK data package / mission package, and how do Data Sync missions differ?

### Takeaway
A data package is an ordinary zip with one required file, `MANIFEST/manifest.xml` (root `MissionPackageManifest version="2"`), listing each entry in the zip; entries ending `.cot` are parsed as CoT events and become map items, everything else is handed to the normal file importers. It is a one-shot file copy. A Data Sync mission is a live, server-held collection that clients subscribe to and that pushes changes; it requires a TAK Server (or a compatible one) and cannot be handed over as a file, though it can be exported as one.

### Cited Findings
- Manifest root is `MissionPackageManifest` with a required integer attribute `version` (value 2) and two required children, `Configuration` and `Contents`. — [MissionPackageManifest.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/missionpackage/file/MissionPackageManifest.java)
- The manifest path is `MANIFEST/manifest.xml`. All content paths are relative to the folder that contains `MANIFEST`: "`<zip file>/MANIFEST/manifest.xml` would require `<zip file>/test.kml`"; a nested `mydata/MANIFEST/manifest.xml` is also accepted. — [MissionPackageManifest.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/missionpackage/file/MissionPackageManifest.java); [MissionPackageBuilder.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/missionpackage/file/MissionPackageBuilder.java)
- `Configuration` is a list of `<Parameter name="…" value="…"/>`. A valid configuration needs `name` and `uid`; other recognised names are `remarks`, `onReceiveImport`, `onReceiveDelete`, `deleteWithPackage` and `onReceiveAction`. — [MissionPackageConfiguration.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/missionpackage/file/MissionPackageConfiguration.java)
- Each `Contents` entry is `<Content zipEntry="path/in/zip" ignore="false">` with optional parameters `name`, `uid`, `contentType`, `visible`, `isCoT`, `refContent`, `localpath`. — [MissionPackageContent.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/missionpackage/file/MissionPackageContent.java)
- An entry is treated as CoT if its `isCoT` parameter is true **or its zip path ends in `.cot`**. CoT entries are read and injected as events; other entries are extracted and passed to the regular import sorters (so a KML inside a package is imported as a KML overlay). — [MissionPackageContent.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/missionpackage/file/MissionPackageContent.java); [MissionPackageExtractor.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/missionpackage/file/MissionPackageExtractor.java)
- When ATAK builds a package itself, each map item is stored as `<uid>/<uid>.cot`. — [MissionPackageBuilder.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/missionpackage/file/MissionPackageBuilder.java)
- ATAK release notes record a fix for "mission packages incorrectly created on Windows machines" (4.6.1.0). — [VERSION.md](https://github.com/TAK-Product-Center/atak-civ/blob/main/VERSION.md)
- node-CoT reads and writes the same structure: it requires `MANIFEST/manifest.xml`, treats "2" as the common version, and sets `onReceiveImport` / `onReceiveDelete` in the configuration; its README says it supports "Data Packages (CoTs, Attachments, etc)". — [data-package.ts](https://github.com/dfpc-coe/node-CoT/blob/main/lib/data-package.ts); [node-CoT README](https://github.com/dfpc-coe/node-CoT/blob/main/README.md)
- What users put in a package, per the ATAK manual: "a route, place markers, shapes and imagery … All of these items can be included in a data package and sent to each person on the team … In addition to Map Items (with or without attachments), external files (from the SD card) may be included." Visibility of a package's contents can be toggled as a unit. — [ATAK_SUM.typ §11](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)
- Upload to a server uses `/Marti/sync/missionquery?hash=…`, `/Marti/sync/missionupload`, then `/Marti/api/sync/metadata/<hash>/tool`; recipients are told about the file by a CoT "file transfer request" containing the URL. — [missionpackage-rules.txt](https://github.com/TAK-Product-Center/atak-civ/blob/main/commoncommo/core/missionpackage-rules.txt)

**Data Sync missions**
- TAK Server exposes a mission REST API: `/missions`, `/missions/{name}`, `/missions/{name}/contents`, `/missions/{name}/subscription`, `/missions/{name}/subscriptions/roles`, `/missions/{name}/invitations`, `/missions/{name}/log`, `/missions/{name}/layers`, `/missions/{name}/feed`, `/missions/{name}/kml`, `/missions/{name}/archive`, `/missions/{name}/copy`, `/missions/{name}/password`, `/missions/{name}/token`, `/missions/guid/{guid}/changes`, `/missions/guid/{guid}/cot`, `/missions/guid/{guid}/externaldata`, parent/child links. — [MissionApi.java in TAK-Product-Center/Server](https://github.com/TAK-Product-Center/Server/tree/main/src/takserver-core)
- Mission changes are announced to clients as CoT: `t-x-m` mission, `t-x-m-n` created, `t-x-m-d` deleted, `t-x-m-i` invite, `t-x-m-c` change, `t-x-m-c-h` layer change. — [node-CoT README](https://github.com/dfpc-coe/node-CoT/blob/main/README.md)
- (Search snippet) The ATAK Data Sync guide says the plugin synchronises ATAK devices on the same TAK Server, the server stores all data for a mission in a server-side database, and a feed can be exported "as a Data Package, Feed Log or Feed Config JSON". The guide found is for plugin 1.2/1.3 on ATAK 4.7/4.8. — [ATAK Data Sync User Guide v1.3](https://freetakteam.github.io/FreeTAKServer-User-Docs/tools/Manuals/ATAK_Data_Sync_User_Guide_Version_1.3_ATAK_4.8.pdf)
- (Search snippet) tak.gov's product page says client plugins "such as DataSync and Execution Checklist, also require TAK Server". — [tak.gov/products](https://tak.gov/products)
- OpenTAKServer lists "Mission API – Data Sync plugin" among current features. — [OpenTAKServer README](https://github.com/brian7704/OpenTAKServer/blob/master/README.md)

### Inferences
- A minimal COA Builder package is: `MANIFEST/manifest.xml` + one `<uid>/<uid>.cot` per unit/graphic + optionally `overlay.kmz`. Following ATAK's own `<uid>/<uid>.cot` layout is the safest choice because that is what every client has been tested against.
- Give the package a stable `uid` per plan (or per COA) and each CoT a stable uid; re-importing a revised package then updates items in place rather than duplicating them (the MITRE rule that the latest event for a uid overwrites earlier ones).
- Use forward slashes and UTF-8 in zip entry names; ATAK needed a specific fix for Windows-built packages, so backslash paths are a known hazard for any zip library.
- One package per COA is a natural mapping: the package's visibility toggle then shows or hides a whole COA on the device.
- Data Sync is the right target only if COA Builder later gains a server connection; it then gives live updates, a change log, roles and layers. Without a server the data package is the only form.

### Gaps
- No verbatim sample `manifest.xml` from a TAK source is quoted here (the LearnATAK page that has one was unreachable). The element and parameter names above are exact, taken from the Java classes; the precise attribute spelling of `Parameter` (`name`/`value`) should be confirmed against a package exported from ATAK.
- What `onReceiveAction` does, and the exact effect of `deleteWithPackage`, were not traced.
- Whether iTAK and WinTAK honour `onReceiveImport`/`onReceiveDelete` identically is unknown.
- The difference between "mission package" and "data package": the code and UI use both names for the same thing (class names say MissionPackage, content type says "Data Package"); I found no source stating a distinction.

---

## 4. What do these tools export, and what do TAK deployments bridge to?

### Takeaway
ATAK exports map items as KML, KMZ, GPX, shapefile and data packages; TAK Server serves missions as KML and holds the CoT history; node-CoT and CloudTAK convert CoT to and from GeoJSON. Bridges that are openly documented run through CoT gateways — ADS-B, APRS, Meshtastic, ArcGIS Velocity and an Esri ATAK plugin — and I found no existing TAK-to-NVG gateway.

### Cited Findings
- ATAK export classes present in the code: KML, KMZ, GPX, SHP (shapefile), generic OGR, Mission Package, Route, Video, Attachment. — [importexport package](https://github.com/TAK-Product-Center/atak-civ/tree/main/atak/ATAK/app/src/main/java/com/atakmap/android/importexport)
- User flow: Overlay Manager → Multi-Select → Export → "choose a file format, then select each category of overlays"; the result can be saved, or sent "to a TAK Contact, TAK Server or an application". Files go to the `export` folder. — [ATAK_SUM.typ §9](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ); [FileSystemUtils.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/engine/src/main/java/com/atakmap/coremap/filesystem/FileSystemUtils.java)
- Routes can be exported as well as imported (KML or GPX for import is stated; export formats are listed by the Routes tool). — [ATAK_SUM.typ §4](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)
- TAK Server has a per-mission KML endpoint (`/missions/guid/{guid}/kml`), a per-mission CoT endpoint, mission logs, and "Data Feed" APIs for plugging in external sources. — [TAK-Product-Center/Server](https://github.com/TAK-Product-Center/Server/tree/main/src)
- FreeTAKServer lists "KML generation", "COT recording in a database", data-package upload/retrieval, federation between FTS instances and an "Extensive REST API". — [FreeTAKServer README](https://github.com/FreeTAKTeam/FreeTakServer/blob/master/README.md)
- node-CoT "converts between TAK message protocols (XML & Protobuf) and a Javascript object/JSON format" and "can bidirectionally convert CoT messages into GeoJSON"; input geometry must be a single `Point`, `LineString` or `Polygon` Feature ("Multi Geometries are not supported"). — [node-CoT README](https://github.com/dfpc-coe/node-CoT/blob/main/README.md)
- CloudTAK describes itself as a "Full Featured in-browser TAK Client" and a way to "Facilitate ETL operations to bring non-TAK data sources into a TAK Server". Its file-import task accepts `.kml`, `.kmz`, `.geojson`/`.geojsonld`/`.json`, `.shp`, `.gdb` (file geodatabase), `.mbtiles`, and `.pdf`/`.tif`/`.tiff`. — [CloudTAK README](https://github.com/dfpc-coe/CloudTAK/blob/main/README.md); [tasks/events/src/transforms](https://github.com/dfpc-coe/CloudTAK/tree/main/tasks/events/src/transforms)
- node-tak is "a typed SDK for performing TAK Server REST API operations" with a CLI (`tak mission list`, `tak package list`, `tak stream`). — [node-tak README](https://github.com/dfpc-coe/node-tak/blob/main/README.md)
- pytak is "a Python library and command-line TAK client for building small, usable TAK clients, servers, and gateways". — [pytak README](https://github.com/snstac/pytak/blob/main/README.md)
- takproto converts "TAK Protocol Protobuf messages to Python objects" and serialises CoT XML as protobuf, for "ATAK, WinTAK, iTAK, TAKX, TAK Tracker & TAK Server". — [takproto README](https://github.com/snstac/takproto/blob/main/README.md)

**Bridges (search snippets only)**
- ADS-B: `adsbcot` converts aircraft data to CoT for ATAK, TAKX, WinTAK and iTAK. — [adsbcot docs](https://adsbcot.readthedocs.io/)
- APRS: `aprscot` forwards APRS (RF or APRS-IS) as CoT. — [snstac/aprscot](https://github.com/snstac/aprscot)
- Mesh radios: Meshtastic "bridges … by converting mesh messages to and from Cursor on Target format"; the page notes one official-plugin path no longer works. — [Meshtastic TAK integration](https://meshtastic.org/docs/software/android/user/tak/)
- ArcGIS: ArcGIS Velocity has a "TAK Client" feed that receives XML CoT events from a TAK server (labelled beta in some versions). — [ArcGIS Velocity TAK Client](https://doc.arcgis.com/en/velocity/ingest/tak-client.htm)
- ArcGIS: Esri publishes an ATAK plugin, distributed via TAK.gov, to view ArcGIS content in ATAK and stream device location back to ArcGIS. — [Esri blog](https://esri.com/arcgis-blog/products/arcgis-mission/decision-support/the-tak-plugin-to-arcgis-is-here)
- ArcGIS: a US wildfire TAK deployment describes two-way exchange with ArcGIS Feature Services. — [WFTAK system integrations](https://wftak.wildfire.gov/guest/system-integrations)
- Sit(x): described as a cloud-hosted "TAK Server-as-a-Service", "fully interoperable with ATAK, WinTAK, and the Government off-the-shelf TAK Server". Sources disagree on the vendor (PAR Government in older pages and the App Store listing; Booz Allen's product site also presents it). — [Booz Allen Sit(x)](https://www.boozallen.com/expertise/products/sitx-situational-awareness-in-real-time.html); [Sit(x) on the App Store](https://apps.apple.com/us/app/sitx/id1571182201)
- NVG: the only hit for a TAK–NVG adapter was one project's documentation marking NVG as "Status: Planned" with "no NVG support exists yet". — [NVG Tactical Graphics note](https://docs-c63.pages.dev/protocol/interop-standards/nvg-tactical-graphics/)

### Inferences
- COA Builder already exports all three things a TAK deployment can use directly: CoT XML (wrap it in a data package), KML/KMZ (any client, any server-less route), GeoJSON (ATAK, CloudTAK, node-CoT).
- Reading TAK data back in is realistic by two routes: a KML/KMZ or data package exported from ATAK, or GeoJSON produced by node-CoT/CloudTAK. Parsing `.cot` files from a data package is the highest-fidelity return path because it preserves uids and types.
- NVG and CoT appear to be separate worlds in the open-source ecosystem. A tool that exports both, as COA Builder does, is itself the bridge; there is nothing to integrate with on the TAK side.
- node-CoT is MIT-licensed TypeScript that already does GeoJSON → CoT and builds data packages, and it encodes hard-won client quirks (emit both `__milsym` and `__milicon`; companion shapes). It is the obvious reference — or dependency — for a browser tool. Note it pulls in Node-only pieces (archiver, fs), so browser use would need checking.

### Gaps
- CloudTAK's *export* formats and its Data Sync support could not be confirmed (docs site unreachable); only its import handlers were read from source.
- TAK Server's KML output and "latest SA" KML feeds were identified by endpoint name only; their content was not inspected.
- No confirmed information on WinTAK or iTAK export beyond iTAK's KML/KMZ export note.
- Mission logs: the API endpoints exist; I did not find documentation of an export file format for them.
- ATAK plugins relevant to planning — Data Sync is confirmed to exist and need a server; I found **no reliable public source** for a "Mission Planner"-style plugin, nor a public catalogue of range/bearing, DTED or GRG plugins. Range & bearing, bullseye, elevation tools (viewshed, contour lines, heatmap), GRG/"Rubber Sheet" imagery alignment, routes and "Briefing Graphics and Tactical Symbols" are **built into core ATAK** per the manual's table of contents ([ATAK_SUM.typ](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)), not plugins. The plugin catalogue lives on tak.gov, which was unreachable. One search hit notes many plugins are not open source and are only on TAK.gov ([Hackaday, 2022](https://hackaday.com/2022/09/08/the-tak-ecosystem-military-coordination-goes-open-source)).

---

## 5. What does TAK own itself versus delegate?

### Takeaway
ATAK owns the CoT data model, the import/export pipeline, data packages, the map item store and its own C++/Java map engine; it delegates military symbol drawing to the open-source mil-sym renderer, and relies on external data for base maps, elevation and geocoding. Storage, history, missions and federation belong to the server, not the client.

### Cited Findings
- Symbology is delegated: ATAK's 2525 providers import `armyc2.c5isr.renderer.*` and the build pulls `io.github.missioncommand:mil-sym-android-renderer` / `mil-sym-java` — the US Army Mission Command open-source renderer. — [MilStd2525dSymbologyProviderBase.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/src/main/java/gov/tak/platform/symbology/milstd2525/MilStd2525dSymbologyProviderBase.java); [takkernel/shared/build.gradle](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/build.gradle)
- Symbology is pluggable: there is an `ISymbologyProvider` interface and a registry that picks a provider from the symbol code; ATAK's own code handles the unit-type picker, the C↔D mapping and affiliation logic. — [SymbologyProvider.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/src/main/java/gov/tak/platform/symbology/SymbologyProvider.java)
- Map engine is in-house: the repo contains `takengine` and `takkernel` (engine), plus vendored `cesium-native`, `draco` and Khronos headers for 3D tiles. — [atak-civ repository root](https://github.com/TAK-Product-Center/atak-civ)
- Base maps are delegated to tile sources: MOBAC-style XML map source definitions, WMS, MBTiles/MVT, GeoPackage, plus streaming tile clients; the manual also mentions WFS support. — [takkernel map formats](https://github.com/TAK-Product-Center/atak-civ/tree/main/takkernel/engine/src/main/java/com/atakmap/map); [ATAK_SUM.typ §8](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)
- Elevation is consumed, not produced: sources in code are DTED, SRTM, Mapbox Terrain-RGB and quantized mesh; analysis tools (viewshed, contour lines, heatmap) are ATAK's own. — [takkernel formats](https://github.com/TAK-Product-Center/atak-civ/tree/main/takkernel/engine/src/main/java/com/atakmap/map/formats); [ATAK_SUM.typ §23](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/docs/user_manual/ATAK_SUM.typ)
- Geocoding uses external services (a Nominatim geocoder class is present, selectable in preferences). Route planning is an interface that planners plug into (`ManualRoutePlannerInterface2`). — [atak-civ source tree](https://github.com/TAK-Product-Center/atak-civ/tree/main/atak/ATAK/app/src/main/java/com/atakmap/android)
- Networking and CoT transport are ATAK's own library, `commoncommo` (mesh UDP multicast, TCP streaming to servers, mission-package transfer, enrolment). — [commoncommo](https://github.com/TAK-Product-Center/atak-civ/tree/main/commoncommo)
- TAK Server owns persistence and federation: it requires PostgreSQL + PostGIS, and the source tree has `federation-hub-broker`, `federation-hub-policy`, `federation-hub-ui`, `takserver-retention`, `takserver-plugins`, `takserver-usermanager`. — [TAK Server README](https://github.com/TAK-Product-Center/Server/blob/main/README.md); [TAK Server src](https://github.com/TAK-Product-Center/Server/tree/main/src)
- Lighter servers trade features for simplicity: taky is a "Light weight COT Router and Data Package Server" with optional Redis persistence and plain-file package storage; OpenTAKServer needs RabbitMQ and nginx and lists Federation as "Planned". — [taky README](https://github.com/tkuester/taky/blob/main/README.md); [OpenTAKServer README](https://github.com/brian7704/OpenTAKServer/blob/master/README.md)

### Inferences
- TAK does not draw 2525 itself, so "will my symbol render in ATAK" is really "will mil-sym render this code". COA Builder's custom extensions (extra modifiers, combined icons, text) have no place in that pipeline and must be stripped to the standard code before export — or sent as a custom PNG icon via `usericon` if the exact picture matters more than the semantics.
- TAK has no order-of-battle, task organisation, COA or template concepts. Hierarchy, phases and COA membership have to be flattened — into callsigns, remarks, hashtags, or one package per COA.
- Because base maps and elevation are the user's own, COA Builder should not try to ship them; a restricted-terrain overlay is an overlay (KMZ/GeoJSON/GRG), drawn over whatever map the device has.

### Gaps
- Which routing engines ATAK ships with or commonly uses was not determined.
- WinTAK's and iTAK's rendering stack is closed; whether they use the same mil-sym renderer is unknown.
- How federation between servers filters or rewrites CoT was not read.

---

## 6. Common pitfalls when generating CoT from another application

### Takeaway
The failures that bite are quiet ones: items that vanish because `stale` passed and no `<archive/>` was sent, duplicates because uids were regenerated, symbols that render as nothing because the client's renderer does not know the code's version, and shapes that differ between clients because the detail schema is convention rather than contract.

### Cited Findings
- **Stale + archive.** Every TAK example of a user-drawn item carries `<archive/>`, and ATAK treats archived items as persistent. node-CoT documents that with `archived` set, "TAK Clients will ignore the stale value and retain the feature". — [takcot examples](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/examples); [node-CoT README](https://github.com/dfpc-coe/node-CoT/blob/main/README.md)
- **Stale times in TAK's own examples**: shapes and routes use `stale` = `time` + 24 hours; placed markers use roughly + 17 days. — [takcot examples](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/examples)
- **uid stability.** "The latest (ordered by timestamp), overwrites all previous events for that UID." — [CoT Base-Event Schema](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/mitre)
- **Types ATAK refuses.** On receipt ATAK rejects events whose type starts with `t` (tasking) apart from a short allow-list, and routes chat (`b-t-f…`) and file-transfer types elsewhere; they never become map items. — [CotMapAdapter.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/src/main/java/com/atakmap/android/cot/CotMapAdapter.java)
- **Types that do not render fall back silently.** If the 2525C code built from a type cannot be drawn, ATAK strips the last segment and retries, so an over-specific or misspelt function code degrades to its parent icon without any error. — [CotUtils.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/src/main/java/gov/tak/api/cot/CotUtils.java)
- **Affiliation is coarse.** In the type → 2525C rule, suspect (`s`), joker (`j`) and faker (`k`) all draw as hostile; assumed friend (`a`) draws as friend; pending and anything else draws as unknown. Going the other way, only F/N/H/U are recognised. — [CotUtils.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/src/main/java/gov/tak/api/cot/CotUtils.java)
- **2525C vs 2525D.** `__milsym` historically held any of APP-6C / 2525A–D "and it is up to the processing system to process the identifier correctly". Current ATAK splits single-point symbols into `__milicon`; node-CoT emits both because "Clients disagree on which detail carries the SIDC". An unknown numeric version prefix results in "no symbol being rendered at all". — [__milsym.xsd](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/xsd/details/__milsym.xsd); [MilSymDetailHandler.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/src/main/java/gov/tak/api/symbology/MilSymDetailHandler.java); [from_geojson.ts](https://github.com/dfpc-coe/node-CoT/blob/main/lib/parser/from_geojson.ts); [2525.ts](https://github.com/dfpc-coe/node-CoT/blob/main/lib/utils/2525.ts)
- **`__milicon` is recent.** The handler marks the single `DETAIL` constant deprecated "since 5.5" in favour of the two-element split, so ATAK before 5.5 knows only `__milsym`. — [MilSymDetailHandler.java](https://github.com/TAK-Product-Center/atak-civ/blob/main/takkernel/shared/src/main/java/gov/tak/api/symbology/MilSymDetailHandler.java)
- **Circles need redundant styling.** TAK's circle examples carry both `strokeColor`/`fillColor` details and a KML `<Style>` inside `<shape><link type='b-x-KmlStyle'>`; node-CoT refuses to build a circle without a `shape.ellipse` and always writes the KML style too. — [Drawing Shapes - Circle.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Drawing%20Shapes%20-%20Circle.cot); [from_geojson.ts](https://github.com/dfpc-coe/node-CoT/blob/main/lib/parser/from_geojson.ts)
- **Polygon vs line is implicit.** Both are `u-d-f`; a polygon is a `link` list whose last point repeats the first, plus a `fillColor`. — [Drawing Shapes - Free Form.cot](https://github.com/TAK-Product-Center/atak-civ/blob/main/takcot/examples/Drawing%20Shapes%20-%20Free%20Form.cot)
- **No multi-geometries.** node-CoT: "Multi Geometries are not supported and must be cast to their non-multi type". — [node-CoT README](https://github.com/dfpc-coe/node-CoT/blob/main/README.md)
- **Colour encoding.** Signed 32-bit ARGB integers in CoT details, but KML-style `aabbggrr` hex inside the nested `<Style>`; and `color argb=` vs `color value=` both occur. — [takcot examples](https://github.com/TAK-Product-Center/atak-civ/tree/main/takcot/examples)
- **Stream framing (only if sending live).** Each message must be prefaced by the XML header and a newline, and TAK servers "require that no arbitrary newlines follow the `</event>` end of message". — [protocol.txt](https://github.com/TAK-Product-Center/atak-civ/blob/main/commoncommo/core/impl/protobuf/protocol.txt)
- **Coordinate precision.** pytak changed its default from 4 to 7 decimal places because 4 rounded positions "to ~10 m". — [pytak CHANGELOG](https://github.com/snstac/pytak/blob/main/CHANGELOG.md)
- **Windows-built zips.** ATAK needed a fix for "mission packages incorrectly created on Windows machines". — [VERSION.md](https://github.com/TAK-Product-Center/atak-civ/blob/main/VERSION.md)
- **Markers with attached shapes.** node-CoT notes that for a marker with a companion shape "ATAK removes the shape with the marker when it goes stale". — [from_geojson.ts](https://github.com/dfpc-coe/node-CoT/blob/main/lib/parser/from_geojson.ts)

### Inferences
- A safe COA Builder CoT profile: always `<archive/>`; `stale` well in the future (TAK itself uses a day to a few weeks, and archive makes it moot); `how='h-g-i-g-o'` for placed units and `h-e` for drawn graphics; `hae`/`ce`/`le` = `9999999.0` when unknown; uid derived deterministically from the plan and object id; 7 decimal places.
- Hostile units: a planning tool's threat template with *suspect* or *assumed friend* units will look plain hostile / friend on a TAK client that only reads the type. If that distinction matters, it only survives in `__milicon`/`__milsym`.
- Planned/anticipated status (dashed frames), which a COA sketch uses heavily, is lost in the type string — the converter always writes "present". Again only the full code carries it.
- Because bad types fail silently to a parent icon, COA Builder should validate its SIDC → type mapping against a known list rather than trusting letter-for-letter conversion; 2525D has entities with no 2525C / CoT equivalent, and ATAK's own C↔D table is the nearest thing to an authority.
- ATAK-versus-WinTAK shape differences: I found no source that enumerates them. The evidence that they exist is indirect — node-CoT's remark that clients disagree, and the redundant styling TAK writes into circles. Treat cross-client rendering as something to test, not assume.

### Gaps
- No documented list of differences between how ATAK and WinTAK parse shape details was found. This is a real unknown, not a clean bill of health.
- Precisely when ATAK removes a non-archived item after `stale` (immediately, greyed first, or on a timer) was not traced in code.
- Maximum sizes (vertices per shape, events per package, package size) were not found; the manual only says there is a configurable send-size threshold.
- Which numeric SIDC version prefixes ATAK 5.5 accepts — see the inconsistency noted in section 2.

---

## 7. Licences and activity as of December 2026

### Takeaway
The government clients and server are GPL-3.0 but published as periodic source drops that lag the shipping apps; the community libraries a browser tool would actually reuse (node-CoT, node-tak, pytak, takproto, taky) are MIT or Apache. The actively moving projects at the end of 2026 are node-CoT/node-tak/CloudTAK, OpenTAKServer and pytak; FreeTAKServer, taky and takproto have had no commits on their default branches since 2024.

### Cited Findings
All dates are the last commit on the default branch as cloned on 2026-12-02 (verified by `git log`), and licences are from the LICENSE file in each repository.

| Project | Open? | Licence | Last commit (default branch) | Notes |
|---|---|---|---|---|
| ATAK-CIV, `TAK-Product-Center/atak-civ` | Open | GPL-3.0 | 2025-12-01, "Merge branch 'upstream/5.5.1.10'" | Build file sets `ATAK_VERSION = "5.5.1"`. README still titled AndroidTacticalAssaultKit-CIV. |
| ATAK-CIV, `deptofdefense/AndroidTacticalAssaultKit-CIV` | Open | GPL-3.0 | 2024-10-18, commit message "4.6.0.5" | The original location; a year older and about a major version behind the TAK-Product-Center copy. |
| TAK Server, `TAK-Product-Center/Server` | Open | GPL-3.0 | 2026-04-03, "Merge … upstream/5.7-RELE…" | Requires Java 17, PostgreSQL + PostGIS. |
| WinTAK | **Closed** (no public source found) | — | — | Distributed via tak.gov. |
| iTAK | **Closed** (no public source found) | — | — | Distributed via the Apple App Store. |
| FreeTAKServer | Open | EPL-2.0 | 2024-10-29 | `pyproject.toml` version 2.2.1; Python 3.11. |
| OpenTAKServer | Open | GPL-3.0-or-later | 2026-11-23 | Python ≥3.10; needs RabbitMQ, nginx. |
| taky | Open | MIT | 2024-04-05 | "Light weight COT Router and Data Package Server". |
| pytak | Open | Apache-2.0 | 2026-10-23 | Changelog head: 7.5.2, plus unreleased changes. |
| takproto | Open | MIT | 2024-08-30 | |
| node-CoT (`@tak-ps/node-cot`) | Open | MIT | 2026-12-01 | Version 14.61.2. |
| node-tak (`@tak-ps/node-tak`) | Open | MIT | 2026-12-01 | |
| CloudTAK | Open | AGPL-3.0 | 2026-12-01 | v14.6.1 dated 2026-12-01 in its changelog. |

- Sources for the table: [atak-civ LICENSE.md](https://github.com/TAK-Product-Center/atak-civ/blob/main/LICENSE.md) and [build.gradle](https://github.com/TAK-Product-Center/atak-civ/blob/main/atak/ATAK/app/build.gradle); [deptofdefense ATAK-CIV](https://github.com/deptofdefense/AndroidTacticalAssaultKit-CIV); [TAK Server LICENSE.md](https://github.com/TAK-Product-Center/Server/blob/main/LICENSE.md); [FreeTAKServer LICENSE](https://github.com/FreeTAKTeam/FreeTakServer/blob/master/LICENSE); [OpenTAKServer pyproject.toml](https://github.com/brian7704/OpenTAKServer/blob/master/pyproject.toml); [taky LICENSE](https://github.com/tkuester/taky/blob/main/LICENSE); [pytak LICENSE](https://github.com/snstac/pytak/blob/main/LICENSE); [takproto LICENSE](https://github.com/snstac/takproto/blob/main/LICENSE); [node-CoT LICENSE](https://github.com/dfpc-coe/node-CoT/blob/main/LICENSE); [node-tak LICENSE](https://github.com/dfpc-coe/node-tak/blob/main/LICENSE); [CloudTAK LICENSE](https://github.com/dfpc-coe/CloudTAK/blob/main/LICENSE) and [CHANGELOG](https://github.com/dfpc-coe/CloudTAK/blob/main/CHANGELOG.md).
- ATAK's README adds a public-domain note: "Works created by U.S. Federal employees as part of their jobs typically are not eligible for copyright in the United States … In places where it is eligible for copyright … this work is licensed as described in LICENSE.md." — [atak-civ README](https://github.com/TAK-Product-Center/atak-civ/blob/main/README.md)
- The `VERSION.md` files in both government repos are stale (ATAK's stops at 4.6.1.0, TAK Server's at 4.5.0) even though the code is newer; do not read versions from them. — [atak-civ VERSION.md](https://github.com/TAK-Product-Center/atak-civ/blob/main/VERSION.md); [Server VERSION.md](https://github.com/TAK-Product-Center/Server/blob/main/VERSION.md)
- node-CoT and node-tak are copyright "Center of Excellence – DFPC – CDPS – State of Colorado" (2026). — [node-CoT LICENSE](https://github.com/dfpc-coe/node-CoT/blob/main/LICENSE)
- OpenTAKServer lists the clients it works with as "ATAK, WinTAK, iTAK, TAKAware, TAKX, CloudTAK, and PyTAK". — [OpenTAKServer README](https://github.com/brian7704/OpenTAKServer/blob/master/README.md)
- (Search snippet) FreeTAKServer 2.2.1 is the newest release found on PyPI, dated 10 May 2024 by Snyk; no 2026 release was found. — [FreeTAKServer on PyPI](https://pypi.org/project/FreeTAKServer); [Snyk advisor](https://snyk.io/advisor/python/FreeTAKServer)
- (Search snippet) tak.gov's product page lists WinTAK-CIV and iTAK with no licensing information; a 2022 Hackaday article confirms ATAK-CIV and the official TAK Server as open-sourced on GitHub. — [tak.gov/products](https://tak.gov/products); [Hackaday](https://hackaday.com/2022/09/08/the-tak-ecosystem-military-coordination-goes-open-source)

### Inferences
- Licence consequences for COA Builder: reading TAK's schemas and example files to write a compatible exporter creates no licence obligation. Copying GPL-3.0 code from ATAK or TAK Server would. node-CoT (MIT) can be used or adapted freely. CloudTAK is AGPL — fine to interoperate with, not to embed.
- The public ATAK source (5.5.1, December 2025) is about a year old at the time of writing and the app in the field may be newer; the `__milicon` split shows the detail schema is still moving, so the source is a floor, not the current state.
- "WinTAK and iTAK are closed" rests on absence of evidence (no repository, no licence statement found) rather than an explicit statement I could open. It is consistent with every source seen.
- FreeTAKServer's main repository looks dormant since late 2024; OpenTAKServer is the lively community server. For testing COA Builder output against a server, OpenTAKServer or the official TAK Server are the current choices; taky is small enough to remain usable but is not being updated.

### Gaps
- Whether `deptofdefense/AndroidTacticalAssaultKit-CIV` is formally archived or carries a redirect notice could not be checked (GitHub API and web pages blocked). One aggregator listing (search snippet) shows an "Archived" label of unclear scope — [AlternativeTo](https://alternativeto.net/software/atak-civ/about).
- Current shipping versions of ATAK, WinTAK, iTAK and TAK Server on tak.gov / app stores as of December 2026 were not obtainable.
- FreeTAKServer may be developed on other branches or in sibling repositories (its README refers to a "digitalpy" architecture); only the default branch was checked.
- Star counts, contributor counts and issue activity were not available without the GitHub API.
- TAKX and WebTAK (named in passing by takproto, OpenTAKServer and node-CoT) were not researched; their openness is unknown.
