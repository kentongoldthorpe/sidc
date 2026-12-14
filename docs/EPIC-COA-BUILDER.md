# EPIC: COA Builder — Course of Action editor for military symbols (SIDC)

| Field | Value |
|---|---|
| Epic ID | COA-1 |
| Status | Epics 1–3 and Milestone 10 done; Epic 3 backlog done 2026-11-25: B-1 text above lines ✅, B-2 snapping and the template grid ✅. **Epic 5, Data exchange** done (X-1 to X-5). **Epic 4, Weather (IPB/IPOE)**: W-1 to W-5 done (forecasts, light data, critical values and the effects matrix, CSV import and form entry, the Weather workspace, the weather slide). **G-1 MGRS grid** done. **Epic 6, Analog ⇄ digital** done: E6-1 MGRS everywhere, E6-2 worksheets, E6-3 versions and updates from files, E6-4 overlays at map scale, E6-5 photo underlay, E6-6 the area of operations (`docs/ANALOG-DIGITAL-WORKFLOW.md`, `docs/CHANGE-SHEETS.md`). **Epic 7, Sync between copies** done 2026-11-29: S-1 to S-5 (`docs/SYNC.md`). **The workbook** (D51, 2026-11-30): the app is the engine, an `.xlsx` workbook holds the work (`docs/WORKBOOK.md`). **Epic 8, Layers and orders of battle** (D52, 2026-11-30): point graphics, layers, orders of battle, sheets named by convention. History: Milestones 0–9 (GUI, storage, slides, import/export, lines and areas, hardening 0.2.0), Epic 3 threat models T-1 to T-7, Milestone 10 data model v2. |
| Architecture | Ports & Adapters (Hexagonal), message envelopes, in-process message bus |
| Delivery method | Test-Driven Development (red → green → refactor), testing messages at the boundaries only |
| Reference | `docs/ARCHITECTURE.md`: UML diagrams and the message catalogue for every boundary |
| Stack | HTML, CSS, vanilla JavaScript (ES modules). No frameworks, no build step, no npm dependencies |
| Test runner | Node.js built-in `node:test` + `node:assert/strict` (Node ≥ 20) |
| Vendored libraries | Leaflet (map), milsymbol by Spatial Illusions (SIDC → SVG), both copied into `vendor/` |

---

## 1. Problem & goal

Planners need to sketch **Courses of Action (COAs)**. A COA is a named collection of military symbols, each identified by a **SIDC** (Symbol Identification Code, MIL-STD-2525 / APP-6) and placed on a map.

**Goal:** a browser app where the user can, using only the GUI:

1. **CRUD COAs**: create, list, view, rename/edit, duplicate, and delete.
2. **CRUD symbols within a COA**: add, list, view, edit (SIDC, label, modifiers), move (drag on the map), and delete.
3. See every symbol of the active COA rendered correctly on a map.
4. Keep work across reloads, and move COAs between machines as JSON files.

### Non-goals (this epic)
- Multi-user / server sync, authentication.
- Full 2525 tactical-graphic symbology. Simple lines, areas and range rings arrived in Milestone 8 (decisions D15–D18).
- Symbol-browser "wizard" covering the full 2525 catalogue (a SIDC text field with live preview is in scope; a picker is a follow-on epic).
- Offline map tiles (see Open Questions).

---

## 2. Architectural principles

1. **Dependency rule:** source dependencies point inward only.
   `adapters → application → domain`. The domain and application layers never import an adapter, never touch `window`, `document`, `localStorage`, `L` (Leaflet), or `ms` (milsymbol).
2. **Ports are plain JS contracts.** Each port is documented with JSDoc `@typedef` / `@interface` and enforced by a **shared contract test suite** that every adapter for that port must pass.
3. **All interaction crosses the hexagon boundary as an envelope.** Commands, queries, events, and replies share one envelope shape (§4).
4. **The domain is pure.** Aggregate functions take state plus input and return new state plus events. Time and IDs are injected. No hidden I/O.
5. **Immutability:** domain objects are deep-frozen. Updates produce new objects.
6. **Errors are values.** Use cases return a `Result` (`{ ok: true, value }` or `{ ok: false, error }`). Only programmer errors throw.
7. **One composition root** (`src/main.js`) is the only place that knows about concrete adapters.
8. **No build step.** The browser loads `src/**` as native ES modules. Node runs the same files for tests (`"type": "module"` in `package.json`, used only for scripts, with **zero dependencies**).

---

## 3. Architecture overview

```
              DRIVING (primary) ADAPTERS                      DRIVEN (secondary) ADAPTERS
        ┌──────────────────────────────┐                ┌────────────────────────────────┐
        │ DomCoaListView   (DOM)       │                │ LocalStorageCoaRepository      │
        │ DomSymbolEditor  (DOM)       │                │ InMemoryCoaRepository (tests)  │
        │ LeafletMapView   (drag/click)│                │ MilsymbolRenderer              │
        │ FileImportControl (File API) │                │ BrowserFileGateway (download)  │
        └──────────────┬───────────────┘                │ CryptoIdGenerator / SeqIdGen   │
                       │ envelopes                      │ SystemClock / FixedClock       │
                       ▼                                └───────────────▲────────────────┘
        ┌────────────────────────────────────────────────────────────── │ ───────────────┐
        │  APPLICATION                                                  │ driven ports   │
        │   MessageBus (dispatch/query/publish, middleware)             │                │
        │   Command handlers  ── use ──►  CoaRepository, IdGenerator, Clock,             │
        │   Query handlers                SymbolRenderer, FileGateway, EventPublisher    │
        │  ┌─────────────────────────────────────────────────────────────────────────┐   │
        │  │  DOMAIN: Coa aggregate, MapSymbol entity, Sidc / LatLng / Label VOs,    │   │
        │  │          domain events, invariants, DomainError codes                   │   │
        │  └─────────────────────────────────────────────────────────────────────────┘   │
        └────────────────────────────────────────────────────────────────────────────────┘
                       │ events (envelopes)
                       ▼
        Views subscribe to events → re-render (DOM list, map layer, editor)
```

**Flow example: drag a symbol on the map.**
`LeafletMapView` fires `dragend` → builds a `symbol.move` command envelope → `bus.dispatch()` → `MoveSymbolHandler` loads the COA through `CoaRepository`, calls `Coa.moveSymbol()` (pure), saves with an optimistic revision check, publishes `symbol.moved` → `LeafletMapView` and `DomSymbolEditor` update. The map view never mutates state itself.

### 3.1 Folder structure

```
sidc/
├── index.html                  # shell; loads vendor scripts (classic) + src/main.js (module)
├── css/
│   ├── tokens.css              # colors, spacing, light/dark
│   └── app.css
├── src/
│   ├── shared/
│   │   ├── envelope.js         # createEnvelope, isEnvelope, deriveEnvelope
│   │   ├── result.js           # ok(), err(), isOk()
│   │   ├── errors.js           # ErrorCode enum, appError()
│   │   └── freeze.js           # deepFreeze
│   ├── domain/
│   │   ├── sidc.js             # Sidc value object (structural validation)
│   │   ├── lat-lng.js
│   │   ├── label.js
│   │   ├── map-symbol.js       # entity
│   │   ├── coa.js              # aggregate root (pure functions)
│   │   └── events.js           # domain event type constants + factories
│   ├── application/
│   │   ├── ports/              # JSDoc contracts only
│   │   │   ├── coa-repository.js
│   │   │   ├── symbol-renderer.js
│   │   │   ├── file-gateway.js
│   │   │   ├── id-generator.js
│   │   │   └── clock.js
│   │   ├── bus/
│   │   │   ├── message-bus.js
│   │   │   └── middleware.js   # envelope validation, logging, error capture
│   │   ├── messages.js         # message type catalogue + payload schemas
│   │   ├── commands/           # one handler per file
│   │   └── queries/
│   ├── adapters/
│   │   ├── persistence/
│   │   │   ├── in-memory-coa-repository.js
│   │   │   ├── local-storage-coa-repository.js
│   │   │   └── migrations.js
│   │   ├── rendering/milsymbol-renderer.js
│   │   ├── files/browser-file-gateway.js
│   │   ├── system/crypto-id-generator.js
│   │   ├── system/system-clock.js
│   │   └── ui/
│   │       ├── dom-coa-list-view.js
│   │       ├── dom-symbol-editor.js
│   │       ├── leaflet-map-view.js
│   │       └── dom-helpers.js
│   └── main.js                 # composition root
├── tests/
│   ├── support/                # FixedClock, SequenceIdGenerator, FakeStorage, builders
│   ├── contracts/              # reusable port contract suites
│   ├── shared/ domain/ application/ adapters/   # mirrors src/
│   └── architecture.test.js    # enforces the dependency rule
├── vendor/
│   ├── package.json            # {"type":"commonjs"} so Node can require() the UMD bundles
│   ├── README.md               # library names, versions, source URLs, licenses
│   ├── leaflet/  (leaflet.js, leaflet.css, images/, LICENSE)
│   └── milsymbol/ (milsymbol.js, LICENSE)
├── docs/
│   └── EPIC-COA-BUILDER.md     # this file
└── package.json                # {"type":"module","scripts":{"test":"node --test","serve":"python3 -m http.server 8080"}}
```

> **Note:** ES modules do not load from `file://` in most browsers, so the app must be served (`python3 -m http.server`). This is still pure static hosting: GitHub Pages, any web server, or a USB stick plus Python all work.

---

## 4. Message envelopes

Every message crossing the application boundary uses one shape:

```js
/**
 * @typedef {'command'|'query'|'event'|'reply'} MessageKind
 * @typedef {Object} Envelope
 * @property {MessageKind} kind
 * @property {string} type           // dotted, e.g. "coa.create", "symbol.moved"
 * @property {number} v              // payload schema version for this type
 * @property {string} id             // unique message id
 * @property {string} correlationId  // id of the originating user action (same across the whole chain)
 * @property {string|null} causationId // id of the message that directly caused this one
 * @property {string} at             // ISO-8601 UTC timestamp
 * @property {Object} payload        // type-specific, frozen
 * @property {{source:string, actor?:string}} meta
 */
```

**Example: command and resulting event**

```json
{ "kind":"command", "type":"symbol.add", "v":1,
  "id":"m-01", "correlationId":"m-01", "causationId":null,
  "at":"2026-11-22T20:40:00.000Z",
  "payload":{ "coaId":"c-7", "sidc":"10031000001211000000",
              "position":{"lat":34.05,"lng":-117.6}, "label":"A/1-5" },
  "meta":{ "source":"ui.symbol-editor" } }

{ "kind":"event", "type":"symbol.added", "v":1,
  "id":"m-02", "correlationId":"m-01", "causationId":"m-01",
  "at":"2026-11-22T20:40:00.004Z",
  "payload":{ "coaId":"c-7", "revision":4,
              "symbol":{ "id":"s-3", "sidc":"10031000001211000000",
                         "position":{"lat":34.05,"lng":-117.6}, "label":"A/1-5", "modifiers":{} } },
  "meta":{ "source":"app" } }
```

**Reply envelope** (returned from `dispatch` / `query`): `kind:"reply"`, `type:"<request type>.reply"`, `causationId` = request id, `payload` = `Result`:

```js
{ ok: true,  value: {...} }
{ ok: false, error: { code: "VALIDATION_FAILED", message: "Name is required", details: { field: "name" } } }
```

**Naming conventions**
- Commands are imperative: `coa.create`, `coa.rename`, `coa.update`, `coa.duplicate`, `coa.delete`, `symbol.add`, `symbol.update`, `symbol.move`, `symbol.remove`, `coa.import`, `coa.export`.
- Events are past tense: `coa.created`, `coa.updated`, `coa.duplicated`, `coa.deleted`, `symbol.added`, `symbol.updated`, `symbol.moved`, `symbol.removed`, `coa.imported`.
- Queries are nouns: `coa.list`, `coa.get`, `symbol.preview` (SIDC → SVG plus validity).

**Persistence and file envelopes** reuse the idea with a document header so formats can evolve:

```json
{ "format":"coa-builder/coa", "schemaVersion":1, "savedAt":"2026-11-22T20:40:00Z",
  "data":{ "id":"c-7", "name":"COA 1 – Envelopment", "revision":4, "symbols":[ ... ] } }
```

Export bundles use `"format":"coa-builder/bundle"` with `data.coas: [...]`. Readers run `migrations.js` (`v1 → v2 → …`) before handing data to the domain. Unknown or newer versions are rejected with `UNSUPPORTED_VERSION`.

### 4.1 Error codes (`src/shared/errors.js`)
`VALIDATION_FAILED`, `INVALID_SIDC`, `NOT_FOUND`, `CONFLICT` (stale revision), `UNKNOWN_MESSAGE_TYPE`, `INVALID_ENVELOPE`, `STORAGE_UNAVAILABLE`, `STORAGE_QUOTA_EXCEEDED`, `IMPORT_INVALID`, `UNSUPPORTED_VERSION`, `UNEXPECTED` (caught throw, wrapped by middleware).

---

## 5. Domain model

| Concept | Type | Rules / invariants |
|---|---|---|
| `Coa` | Aggregate root | `id`, `name` (trimmed, 1–120 chars), `description` (≤ 2000), `createdAt`, `updatedAt`, `revision` (int, +1 per change), `symbols` (ordered array of `MapSymbol`). Symbol ids are unique within a COA. |
| `MapSymbol` | Entity (within Coa) | `id`, `sidc: Sidc`, `position: LatLng`, `label` (unique designation, ≤ 30), `modifiers` (allow-listed keys only: `higherFormation`, `additionalInformation`, `staffComments`, `dtg`, `quantity`, `direction` 0–359). Named `MapSymbol` to avoid clashing with JS `Symbol`. |
| `Sidc` | Value object | Structural validation only: **20 or 30 digits** (2525D/E, APP-6D/E numeric) or **15 characters** in the 2525C letter form (`[A-Z0-9*-]{15}`). Normalized (trim, uppercase). *Semantic* validity (does this symbol exist?) belongs to the `SymbolRenderer` port, so the domain doesn't depend on milsymbol. |
| `LatLng` | Value object | `lat` ∈ [-90, 90], `lng` normalized into [-180, 180). Finite numbers only. |

The aggregate API is pure functions. Each returns `Result<{ coa, events }>`:

```js
createCoa({ id, name, description }, { now })
renameCoa(coa, { name }, { now })
updateCoa(coa, { name?, description? }, { now })
duplicateCoa(coa, { newId, name, symbolIds }, { now })   // symbolIds: fresh ids, injected
addSymbol(coa, { symbolId, sidc, position, label, modifiers }, { now })
updateSymbol(coa, { symbolId, sidc?, label?, modifiers? }, { now })
moveSymbol(coa, { symbolId, position }, { now })
removeSymbol(coa, { symbolId }, { now })
```

Deleting a COA is an application-level concern (repository `remove`) and emits `coa.deleted`.

---

## 6. Ports catalogue

### Driving (inbound) port: the bus
```js
bus.dispatch(commandEnvelope) -> Promise<ReplyEnvelope>
bus.query(queryEnvelope)      -> Promise<ReplyEnvelope>
bus.subscribe(eventTypeOrPattern, handler) -> unsubscribe   // "symbol.*", "*"
bus.use(middleware)
```

### Driven (outbound) ports
| Port | Methods | Adapters |
|---|---|---|
| `DocumentRepository` (D31; replaced `CoaRepository` and `SettingsRepository`) | `list(collection)`, `get(collection, id)`, `save(collection, doc, { expectedRevision })`, `remove(collection, id, { expectedRevision })` → `Result` | `InMemoryDocumentRepository`, `LocalStorageDocumentRepository`, `HttpFileDocumentRepository` (`serve.ps1`) |
| `SymbolRenderer` | `render(sidc, { label, modifiers, size }) → { svg, anchor:{x,y}, width, height, valid, warnings[] }` | `MilsymbolRenderer(ms)` (library injected through the constructor); `StubRenderer` (tests) |
| `FileGateway` | `exportJson(filename, object) → Result<void>`, `readJson(file) → Promise<Result<object>>` | `BrowserFileGateway` (Blob + `<a download>`, `FileReader`/`file.text()`); `FakeFileGateway` |
| `IdGenerator` | `next(prefix) → string` | `CryptoIdGenerator` (`crypto.randomUUID`, with a fallback on non-secure contexts); `SequenceIdGenerator` (tests) |
| `Clock` | `now() → ISO string` | `SystemClock`, `FixedClock` |
| `EventPublisher` | `publish(eventEnvelope)` | provided by the bus itself |

The UI views are also adapters. `MapView` and `ListView` are small driven interfaces too (`renderCoa(coaDto)`, `highlight(symbolId)`), so presentation logic can be tested with a recording fake.

---

## 7. Testing strategy (TDD, boundary-only)

**Test the messages at the boundaries, not the code behind them.** A test sends a message
across a boundary and asserts on the messages that come back. Internal functions (domain
aggregates, value objects, helpers) are never imported by tests. They are covered by the
behaviour they produce at the boundary, so they can be refactored freely. A test that reaches
inside needs a specific, written-down reason.

**Workflow for every story:** red → green → refactor. Write the failing boundary test first and
watch it fail. Write the least code that passes it. Refactor while the tests stay green. Commit at green.

| Boundary | Test style | Doubles | Runs in |
|---|---|---|---|
| **Application API** (driving port): `createApplication()` | Send command and query envelopes through `tests/support/app-harness.js`. Assert on reply envelopes, published events, and later query results. Never peek into a repository. | In-memory driven adapters, `FixedClock`, `SequenceIdGenerator`, `StubRenderer`, recording `FileGateway` | Node |
| **Message bus** mechanics | Envelopes in and out, with throwaway handlers | same | Node |
| **Envelope format** (`shared/envelope.js`, used by every adapter) | Build, validate and JSON round-trip envelopes | none | Node |
| **Driven ports**: one contract suite each in `tests/contracts/` | Call port methods and assert on the returned Results. **Every** adapter runs the same suite, test doubles included. | `FakeStorage` (Web Storage API) for the localStorage adapter | Node |
| `MilsymbolRenderer` | `SymbolRenderer` contract against the real vendored `milsymbol.js` (`asSVG()` needs no DOM) | none | Node |
| **UI adapters** (driving) | DOM events in → envelopes dispatched to a recording fake app; events published → DOM out. Leaflet behaviour is covered by the manual smoke checklist in the DoD. | fake app | Browser, or Node with a fake DOM where needed |
| **Fitness** (specific reason: they guard structure, not behaviour) | `architecture.test.js` (dependency rule), `skeleton.test.js` (layout, vendored libraries), `docs.test.js` (the catalogue in `docs/ARCHITECTURE.md` matches the registered messages) | — | Node |

Conventions:
- Files are named `*.test.js`. Run them with `npm test` (`node --test`) or watch with `node --test --watch`. Use only `node:test` and `node:assert/strict`.
- Coverage: `node --test --experimental-test-coverage`. Aim for 100 % of lines in `src/shared`, `src/domain` and `src/application` **reached through boundary tests**. An uncovered line is either a missing boundary scenario or dead code, which gets deleted.
- Tests must be deterministic: no real time, randomness or network.
- `docs/ARCHITECTURE.md` is the reference for every message at every boundary. Update it in the same commit as the code.

## 8. Definition of Done (each story)

- [ ] Acceptance criteria are covered by tests that were written first and seen failing.
- [ ] `node --test` is green, and `architecture.test.js` is green.
- [ ] No new runtime or dev dependencies (vendored libraries only, with versions in `vendor/README.md`).
- [ ] Public functions and ports have JSDoc types.
- [ ] Any new message type is added to `messages.js` with its payload validator and a `v` number.
- [ ] UI stories: manual smoke checklist passed in current Chrome and Firefox. Usable by keyboard. No console errors. Works at 375 px width.
- [ ] Code reviewed and merged to the main branch.

---

## 9. Stories

Estimates use story points (1, 2, 3, 5, 8). The milestones are ordered so that each one leaves a working, tested system.

### Milestone 0: Foundation

**COA-1.1 Repo skeleton and test harness (2) ✅**
As a developer, I want the folder layout, `package.json` (no dependencies), a vendored libraries README, and a passing sample test, so TDD can start immediately.
- AC: `node --test` runs and passes one placeholder test. `python3 -m http.server` serves `index.html`, which shows "COA Builder" and an empty map container.
- AC: Leaflet and milsymbol are in `vendor/` with LICENSE files and pinned versions recorded. `vendor/package.json` sets `"type":"commonjs"`.

**COA-1.2 Architecture fitness test (2) ✅**
- AC: `architecture.test.js` fails if any file in `src/domain` or `src/application` imports from `src/adapters` or `vendor`, or references browser globals. Proven with a fixture file that violates the rule.

**COA-1.3 Result and error codes (1) ✅**
- AC: `ok(v)`, `err(code, message, details)`, and `isOk(r)` exist. Error objects are frozen. Codes come from a frozen enum, and unknown codes throw (programmer error).

**COA-1.4 Envelope module (3) ✅**
- AC: `createEnvelope({kind,type,v,payload,meta}, {id, now})` returns a deep-frozen envelope with `correlationId = id` and `causationId = null`.
- AC: `deriveEnvelope(parent, {...})` copies `correlationId` and sets `causationId = parent.id`.
- AC: `validateEnvelope(x)` returns `INVALID_ENVELOPE` with details for a missing or invalid kind, type, v, id, at, or payload.
- AC: An envelope survives a `JSON.stringify` → `JSON.parse` round-trip and is still valid.

**COA-1.5 In-process message bus (5) ✅**
- AC: `dispatch` routes a command to exactly one registered handler. Registering a second handler for the same type throws.
- AC: Dispatching an unknown type returns a reply with `UNKNOWN_MESSAGE_TYPE`.
- AC: A handler that throws is turned into a `UNEXPECTED` error reply. The bus never rejects.
- AC: Events the handler publishes reach subscribers after the handler's save succeeds, in order, with derived correlation and causation ids. Wildcard subscriptions (`symbol.*`, `*`) work. A failing subscriber does not break the others or the reply.
- AC: Middleware runs in registration order around handlers. Envelope validation middleware is installed by default.

### Milestone 1: Vertical slices through the Application API

Because of the boundary-only testing rule (§7), the domain and its handlers are built one
message at a time. Each slice adds the domain rules, the handler, any driven port it needs (with
its contract suite and in-memory adapter), and a row in `docs/ARCHITECTURE.md` §6. All of it is
tested by sending envelopes. (This replaces the original layer-by-layer stories 1.6–1.14 and
Milestone 2. The SIDC, LatLng and label rules from those stories now appear as `VALIDATION_FAILED`
or `INVALID_SIDC` replies in the slices below.)

**COA-1.6 Slice: `coa.create`, `coa.get`, `coa.list` (5) ✅**
- AC: `coa.create {name, description?}` replies `ok(Coa)` (revision 1, trimmed text, `createdAt = updatedAt = clock.now()`, no symbols) and publishes `coa.created {coa}`.
- AC: A missing, non-string, blank or over-120-character name, a description over 2000 characters, or unknown fields gives `VALIDATION_FAILED { problems: [{field, reason}] }`. All problems are reported at once, and nothing is stored or published.
- AC: Payload `v` ≠ 1 gives `UNSUPPORTED_VERSION {type, v, supported}`. Repository failures pass through unchanged.
- AC: `coa.get {coaId}` gives `ok(Coa)` or `NOT_FOUND {coaId}`. `coa.list {}` gives summaries, most recently updated first.
- AC: The `CoaRepository` port contract suite passes for `InMemoryCoaRepository`.

**COA-1.7 Slice: `coa.update` (3) ✅**
- AC: `coa.update {coaId, expectedRevision, name?, description?}` replies `ok(Coa)` with revision + 1 and the new `updatedAt`, and publishes `coa.updated {coa, changed}`.
- AC: Validation as for create. A stale `expectedRevision` gives `CONFLICT`, an unknown id gives `NOT_FOUND`, and neither publishes anything. A no-op update (no changes) is `ok` with no event.

**COA-1.8 Slice: `coa.duplicate`, `coa.delete` (3) ✅**
- AC: Duplicating gives a new id, a default name of `"<name> (copy)"`, revision 1 and new symbol ids, and publishes `coa.duplicated`. `coa.get` of the source is unchanged.
- AC: Deleting with the right revision publishes `coa.deleted`, after which `coa.get` is `NOT_FOUND`. A stale revision gives `CONFLICT`.

**COA-1.9 Slice: `symbol.add` (5) ✅**
- AC: Replies `{coaId, revision, symbol}`, publishes `symbol.added`, and `coa.get` shows the symbol.
- AC (table-driven, all through replies): SIDCs with 20 or 30 digits or the 15-character letter form are accepted and normalised (trimmed, upper-case). Other lengths, characters or blanks give `VALIDATION_FAILED` on `sidc`, reported together with any other problems. (`INVALID_SIDC` is kept for well-formed SIDCs the renderer rejects; see COA-1.11.) Lat outside ±90, NaN or non-numbers give `VALIDATION_FAILED (position.lat)`. Lng is normalised (190 → −170). A label over 30 characters or modifiers outside the allow-list give `VALIDATION_FAILED`.
- AC: Stale revision gives `CONFLICT`. Unknown COA gives `NOT_FOUND`.

**COA-1.10 Slice: `symbol.update`, `symbol.move`, `symbol.remove` (5) ✅**
- AC: Each replies with the new revision and publishes its event (`symbol.moved` includes `from` and `to`). Order of the other symbols is preserved.
- AC: Unknown `symbolId` gives `NOT_FOUND {coaId, symbolId}`. Stale revision gives `CONFLICT`. Validation is as in 1.9.
- AC: A stale revision is checked before the symbol is looked up, so a stale client gets `CONFLICT`, not `NOT_FOUND`. Updates and moves that change nothing after normalising reply with the current state, with no write and no event. `symbol.update` replaces modifiers as a whole, and its event lists `changed`.

**COA-1.11 Slice: `symbol.preview` + `SymbolRenderer` port (3) ✅**
(Takes over the original 1.18.)
- AC: `symbol.preview {sidc, label?, modifiers?, size?}` replies `{svg, valid, warnings, anchor, width, height}` for any SIDC string, including invalid ones.
- AC: `symbol.add` and `symbol.update` use the renderer for semantic validity. A well-formed SIDC that milsymbol rejects gives `INVALID_SIDC {sidc, warnings}`.
- AC: The `SymbolRenderer` contract passes for `StubRenderer` and for `MilsymbolRenderer` (real vendored milsymbol in Node: friendly infantry, hostile armor, invalid SIDC).

### Milestone 2: Run it in a browser (GUI first, decision D5)

**COA-2.1 App shell, composition root and browser test runner (5) ✅**
- AC: `main.js` wires `createApplication()` with the system adapters, `MilsymbolRenderer(ms)` and the in-memory repository until Milestone 3 lands.
- AC: `SystemClock` and `CryptoIdGenerator` pass the Clock and IdGenerator contract suites. `CryptoIdGenerator` falls back to `crypto.getRandomValues` when `randomUUID` is unavailable (non-secure context).
- AC: The layout has a COA sidebar, the map in the centre and a symbol editor drawer. It works at 375 px wide and in light and dark mode.
- AC: `tests/browser/index.html` is an in-browser test runner with no dependencies. It tests UI adapters at their boundary: DOM events in → envelopes out to a recording fake app; published events in → DOM out. It runs in any browser and headless here.

**COA-2.2 App client: the UI's single way into the app (3) ✅**
- AC: `client.send(type, payload)` and `client.ask(type, payload)` build envelopes (`meta.source` = the view) and resolve with the reply's Result.
- AC: It remembers the latest revision of each COA from replies and events, and fills in `expectedRevision` when asked.
- AC: Commands for the same COA run one at a time (a per-COA queue), so a drag followed quickly by an edit doesn't cause a spurious `CONFLICT`.
- AC: Tested in Node at its boundary: its API in, envelopes out to a fake app.

**COA-2.3 `serve.ps1`: a PowerShell static server (3) ✅**
- AC: `pwsh ./serve.ps1` (or Windows PowerShell 5.1) serves the app on `http://localhost:8080/` using `System.Net.HttpListener`. It listens on localhost only.
- AC: It sends correct MIME types (`.js` → `text/javascript`, which module scripts require; `.css`, `.svg`, `.png`, `.json`, `.geojson`). Path traversal outside the app folder is refused with 403.
- AC: `npm run serve` (Python) stays as an alternative.
- Done: `tests/serve/serve-ps1.test.js` starts the real script (PowerShell 7.4 here) and checks MIME types, folder index, HEAD, 405, no-store and nosniff headers, traversal (including encoded and Windows drive paths) and dot-files. It skips cleanly without PowerShell. `serve.cmd` provides double-click start on Windows. **Not yet verified on Windows PowerShell 5.1.**

### Milestone 3: Persistence: GeoJSON files via the PowerShell server, browser storage as fallback (decision D6)

**COA-3.1 GeoJSON COA document format (3) ✅**
- AC: One COA is one GeoJSON `FeatureCollection` (RFC 7946). Each symbol is a `Point` feature: `geometry.coordinates = [lng, lat]`, and `properties = { id, sidc, label, modifiers }`. COA metadata (`id, name, description, revision, createdAt, updatedAt`) and `schemaVersion` live in a top-level `"coa"` foreign member. Feature order is symbol order.
- AC: COA → GeoJSON → COA is lossless. Malformed documents give `IMPORT_INVALID` with problems, and are never partially applied.
- Why GeoJSON: it opens in QGIS and ArcGIS, and lines (a later epic) map directly to `LineString`.

**COA-3.2 `serve.ps1` file API (5) ✅**
- AC: `GET /api/health` → `{ storage: "files", dataDir }`. `GET /api/coas` → `{ ids }` (changed from summaries: PowerShell 7's `ConvertFrom-Json` rewrites dates and accepts non-standard JSON, so the server never parses documents for the list; the client reads and validates each one). `GET`, `PUT` and `DELETE` on `/api/coas/{id}` read, write and remove `data/coas/{id}.geojson`.
- AC: Optimistic concurrency: `PUT` and `DELETE` send `If-Match: <revision>`, and a mismatch gives 409 with `{ expectedRevision, actualRevision }`. `If-None-Match: *` on create gives 409 if the file exists.
- AC: Ids are restricted to `[A-Za-z0-9_-]{1,128}`, writes go to a temp file then rename, and the server listens on localhost only.

**COA-3.3 `HttpFileCoaRepository` adapter (5) ✅**
- AC: Uses injected `fetch`, and maps HTTP status to Results (404 → `NOT_FOUND`, 409 → `CONFLICT`, network down → `STORAGE_UNAVAILABLE`).
- AC: Passes the `CoaRepository` contract suite against a Node fake of the file API. It also runs against the real `serve.ps1` when PowerShell is available.

**COA-3.4 Pick storage at startup (2) ✅**
- AC: If `/api/health` answers, COAs are saved as GeoJSON files. Otherwise the app falls back to browser storage (COA-1.15). The UI shows which is in use.

**COA-1.15 `LocalStorageCoaRepository`: fallback (5) ✅**
- AC: Passes the CoaRepository contract suite using an injected `FakeStorage`.
- AC: Data is stored in the COA-3.1 GeoJSON format, one key per COA (`coa-builder:coa:<id>`). COAs are found by key prefix, so there's no separate index to fall out of step.
- AC: `QuotaExceededError` becomes `STORAGE_QUOTA_EXCEEDED`. Missing or blocked storage becomes `STORAGE_UNAVAILABLE`. One corrupt COA does not hide the others.

**COA-1.16 Schema migrations ✅ (2)**
- Done (consolidation): storage schema v2 (adds line, area and range-ring features); `migrate` in `geojson-coa.js` upgrades v1 → v2 on every read, and a newer version gives `UNSUPPORTED_VERSION { found, supported: [1, 2] }`.
- AC: `migrate(doc)` upgrades step by step to the current `schemaVersion`. A newer version than supported gives `UNSUPPORTED_VERSION`, and the data is left unchanged. Used by all storage and import paths.

**COA-1.17 Cross-tab / external change awareness (3, stretch)**
- AC: A `storage` event, or a file changed on disk (polled through the server), becomes `coa.externally-changed`, and the UI offers a reload.

### Milestone 4: Symbol rendering
Moved into COA-1.11.

### Milestone 5: GUI views (driving adapters)

All views talk to the app only through the app client (COA-2.2). They are tested at the DOM boundary in the browser runner (COA-2.1). Only renderer SVG is inserted as markup; all user text uses `textContent`. (Checked: milsymbol escapes label and modifier text.)

**COA-1.20 COA list view: CRUD (5) ✅**
- AC: Lists COAs with name, symbol count and last updated time. Users can create (inline form), rename, duplicate and delete (with a confirm dialog naming the COA). Selecting a COA makes it active.
- AC: The view re-renders only from events and query replies. Error replies show next to the relevant field.
- Done: rename works with Enter/Escape **and** Save/Cancel buttons (touch screens). The most recently changed COA is selected on start-up, and the selection clears if that COA is deleted anywhere. Names are always shown as text.

**COA-1.21 Symbol list and editor: CRUD (8) ✅**
- AC: The active COA's symbols are listed with a thumbnail, label and SIDC.
- AC: The SIDC can be entered **either** by picking a preset (a short list of common units: friendly or hostile infantry, armour, mechanised infantry, artillery, recon, HQ, and so on) **or** by typing it. A live preview (`symbol.preview`, debounced) shows validity and warnings (decision D2).
- AC: The form covers label, modifiers and lat/lng, and deleting asks for confirmation. Selecting in the list highlights on the map, and the reverse.
- Done: the presets are a builder (affiliation × 12 unit types × echelon × HQ → a 2525D SIDC; each checked in milsymbol), and a typed SIDC is read back into the builder or shown as "custom". "Pick on map" fills the position from the next map click; on phones the panel steps aside while picking. Edits move first, then update, so an invalid position saves nothing. The map fits to a COA's first units and pans to a selected unit that's out of view.

**COA-1.22 Leaflet map view (5) ✅**
- AC: Base layers: an offline lat/lng grid (default) and an optional OpenStreetMap layer, switched with Leaflet's layer control (decision D3).
- AC: Symbols are drawn as `L.divIcon` from renderer SVG, anchored at the renderer's anchor. Dragging sends `symbol.move`, and on `CONFLICT` the marker snaps back and a message is shown. "Place symbol" mode means a map click pre-fills the editor's lat/lng.
- AC: The map fits to the COA's symbols when a COA is selected, and switching COAs clears the old layer.
- Done: the grid draws lines on canvas tiles and labels each line once along the left and bottom edges; OSM is only fetched when chosen. Markers are milsymbol SVG via `symbol.preview` (cached), pinned at the renderer's anchor; drag → `symbol.move`, refused moves snap back with a message. "Place symbol" (click the map to fill the editor's position) moved to COA-1.21, where the editor exists.

**COA-1.21b Copy units and delete groups of units (5) ✅** *(requested during manual testing)*
- AC: New commands `symbol.copy` (one or many units, within a COA or into another; fresh ids; optional offset; all or nothing in one revision) and `symbol.remove-many` (all or nothing in one revision). Both publish the existing per-unit events, so the views need no new subscriptions.
- AC: Units have tick boxes. Ticking any shows a bar with the count, "Copy to" (this COA or any other), Copy, Delete (with confirmation naming the count) and Clear. Copies within the same COA are nudged slightly south-east, keeping a group's formation.
- AC: The edit form has **Copy unit**, which copies the unit and opens the copy, ready to move.

**COA-1.21c Fixes and options from manual testing (3) ✅**
- `serve.py` (standard library) sends `no-store` like `serve.ps1`. `python3 -m http.server` let the browser mix cached old modules with new ones after `git pull` ("No command handler for symbol.copy").
- Views batch reloads for a burst of events (one redraw instead of one per copied unit; this was the stutter).
- An open unit form follows changes made elsewhere (map drag, other tabs) in every field the user hasn't changed, and Save sends only the changed fields. Before, Save after a drag moved the unit back.
- Map section option: **semi-transparent units (50%)**, with the selected unit kept opaque; remembered per browser.

### Milestone 5b: Layout v2: every tool on one side (decision D9)

**COA-5b.1 One left panel with collapsible sections (5) ✅**
- AC: A single panel on the left holds the sections **COAs**, **Units** and **Map** (and **Export** in Milestone 6a). Each section header is a button with `aria-expanded` that collapses or expands it. The map takes the rest of the width.
- AC: A header button shows or hides the whole panel. On narrow screens the panel slides over the map, and it still steps aside for "Pick on map".
- AC: Which sections are open is remembered in this browser (a per-viewer convenience; losing it is harmless).

**COA-5b.2 COA section levels (3) ✅**
- AC: The COA section has four levels: **collapsed** (header only), **active** (the active COA), **recent** (the active COA plus the 3 most recently used), and **all** (every COA, scrollable). "Show more" and "Show less" step between the expanded levels, and the header toggles collapsed or expanded, remembering the level.
- AC: "Recently used" means most recently *selected* in this browser, filled up with the most recently changed COAs when there's no history yet. The history is remembered in this browser.
- AC: Create, rename, duplicate and delete keep working at every expanded level.

**COA-5b.3 Map section: base layers in the panel (2) ✅**
- AC: The base-map choice (Grid (offline) / OpenStreetMap (online)) moves from Leaflet's floating control into the Map section as radio buttons. OSM is still only fetched when chosen, and the choice is remembered in this browser.

### Milestone 6a: Presentation export: PNG slides (decisions D10–D14)

**COA-6a.1 Export frame on the map (5) ✅**
- AC: Choose an aspect ratio: **16:9, 4:3 or 5:4**. The map shows the frame with the area outside it shaded; what's inside is exactly what gets exported.
- AC: There is **one shared frame** (ratio, centre and zoom), used by every COA, so COA slides line up for comparison. A COA can **override** it with its own frame, and can go back to the shared one.
- AC: The shared frame and the overrides are saved with the data (files or browser storage), not just in the browser's UI settings.
- Done: `Frame = { aspect, center, width }` (width in degrees of longitude, so it's resolution-independent). The shared frame and marking live in a **settings** document (`settings.get` / `settings.update`, a new `SettingsRepository` port: memory, browser storage, `data/settings.json` via `serve.ps1`). A COA's own frame is set with `coa.update { frame }`, not a separate `coa.set-frame`. The Export section has the slide shape, set shared frame or COA frame from the current view, use shared frame, zoom to frame, show/hide the frame, and the marking (text, colour presets, preview).

**COA-6a.2 Slide renderer: PNG (8) ✅**
- AC: Renders a slide at 1920×1080 (16:9), 1600×1200 (4:3) or 1500×1200 (5:4) on a canvas, with no screenshot library.
- AC: The slide contains, at minimum:
  - **classification bars** at top and bottom, always present: default text `UNCLASSIFIED` on green, changeable per export and never blank
  - the **title** (the COA name) and the **DTG** of the export
  - the framed **map**: grid or OpenStreetMap underneath, symbols drawn sharp from their SVG
  - a **legend**: each unit's symbol and label
- AC: The output is a `.png` download named from the COA name and DTG.
- Done: **layout** (`adapters/export/slide-layout.js`) is a pure function producing a **display list** (rects, text, lines, symbol images in slide pixels), tested in Node; the same list can feed SVG or `.pptx` later. **Painting** (`paint-slide.js`) draws it on a canvas, tested by reading pixels. The frame is fitted into the map area ("this area is guaranteed on the slide"); the extra space shows the surroundings. The legend uses the bare symbol (SIDC only). The DTG is UTC (`230215ZNOV26`). The base map is the grid; **OpenStreetMap under slides is a follow-up** (tile downloads can't be tested here).

**COA-6a.3 Export all COAs with the shared frame (2) ✅**
- AC: One action exports a PNG per COA using the shared frame (respecting overrides only if asked), so a comparison brief is consistent.
- Done: COAs in natural name order (COA 2 before COA 10), one DTG for the whole set, separate downloads (the browser may ask once to allow multiple downloads). A single zip download is a possible follow-up.

**COA-6a.4 Full-bleed slides (from manual testing) (3) ✅**
- The map covers the slide edge to edge between the metadata strip (title, DTG) on top and the bottom banner; no white margins.
- The on-screen frame has the shape of the slide's map area (`mapAreaRatio`), so what you frame is exactly what fills the slide.
- The legend is a see-through box over the corner of the map that hides the fewest units (top-right preferred).
- Fix: Export PNG now reads the COA fresh, so units added after selecting it are included.



**COA-1.23 Export ✅ (3)**
- Done: **Export → Data file**: JSON (the import format, complete), GeoJSON (points tagged with their COA) or CSV (one row per unit, columns named like the import fields; RFC 4180, UTF-8 BOM, formula-safe). Download the selected COA or all COAs in one file, named like slides (`coa-1_230215ZNOV26.csv`, `coas_….json`). The format is remembered. No core command is needed: the view reads COAs with `coa.get`.
- Original AC:
- AC: Export one or more COAs as GeoJSON (the COA-3.1 format), or as CSV with one row per symbol: `coa_name, label, sidc, lat, lng, higherFormation, …`. Files are written through `FileGateway`, with the filename slugged from the COA name plus a date.

**COA-1.28 Documented import format ✅ (5)** (numbered 1.28 because 1.25 is undo/redo)
- Done: `coa.import { document }` takes a `coa-builder/import` v1 document, specified for outside producers in `docs/IMPORT-FORMAT.md`, with a JSON Schema (`docs/import/coa-import.schema.json`) and examples (`docs/import/examples/`). Tests import every example, through the stub and the real milsymbol renderer, and check that the schema matches the fields the app accepts.
- Done: all or nothing. Every problem is reported by path (e.g. `coas[0].units[3].sidc`), unknown fields are refused, and limits are 100 COAs and 1000 units per COA. Imports always create new COAs, with one `coa.imported` event each.
- Done: the **Import COAs…** button in the COAs section accepts that format or the app's own GeoJSON files (converted by `readImportFile`). It selects the first imported COA and lists any problems.

**COA-1.24 Import GeoJSON and CSV ✅ (5)**
- Done: **Import COAs…** reads CSV and GeoJSON point files (grouped into COAs by name) as well as the import format and storage files. Problems are shown as `row 3, column sidc` or `features[2].properties.sidc`. Imports are always copies, so "import as copy" needs no prompt.
- Original AC:
- AC: Input goes through format validation and migration, then the domain rules. Nothing is trusted, and nothing is partially written. `IMPORT_INVALID` lists problems by row or feature.
- AC: An id collision offers "import as copy". `coa.imported` is published for each COA.

**COA-6.3 Import COAs from text documents (8, needs samples; decision D4)**
- Update: the extraction may live in **another system** that reads the documents and writes the COA-1.28 import format (`docs/IMPORT-FORMAT.md`). If it does, this story shrinks to optional in-app parsing.
- AC: Paste or open a text document. The new query `coa.parse-text { text }` returns **draft** COAs (name, units with SIDC or a best guess, positions) plus per-line warnings. Nothing is saved yet.
- AC: A review screen lets the user fix drafts, then imports them with `coa.import`.
- AC: Parsing is pure application logic, tested by sending sample documents through `coa.parse-text`.
- Open: which document formats and coordinate formats (decimal lat/lng, DMS, **MGRS**) must be supported. MGRS parsing needs no library, but it's real work.

### Milestone 7: Hardening (superseded by Milestone 9)

The stories below moved into Milestone 9, with fuller acceptance criteria.

**COA-1.25 Undo / redo (5, stretch)**
Inverse commands from published events (`symbol.moved` → `symbol.move` back to `from`). Events are not stored, so undo history lasts only for the session.

**COA-1.26 Accessibility and keyboard pass (3)**
Focus order, ARIA labels, Escape closes dialogs, Delete removes the selected symbol (with confirmation), and visible focus rings.

**COA-1.27 Release checklist (1)**
A README covering running with `serve.ps1` or Python and testing with `npm test` plus the browser runner, vendored library versions and licenses, and the smoke checklist.

### Milestone 7a: Consolidation ✅ (after the architecture review, 2026-11-23)

- Fixed: graphic labels were rendered as HTML on the map (script injection from typed labels or import files). They are now text nodes, with a regression test.
- Active-COA store shared by all views: one `coa.get` per change instead of six. The Lines & areas editor keeps what you type when the graphic changes elsewhere. The map fits to lines, areas and rings as well as units.
- Storage schema v2 with step-by-step migration (COA-1.16).
- `npm run test:browser`: a committed headless runner for the browser specs.
- File formats together in `src/adapters/files/`. Shared `isObject`/`wrapLng`, the map message box and the test drag helper replace their copies. Dead `graphics ?? []` fallbacks removed.

### Milestone 8: Lines, areas and range rings (decisions D15–D18)

The model is one **graphic** entity per COA (`src/domain/graphic.js`):
`{ id, kind, side, label, color?, points | center + radius }`. The kind fixes the shape:

| Shape | Kinds | Geometry |
|---|---|---|
| line | `phaseLine`, `boundary`, `axisOfAdvance`, `route`, `line` | `points` (2–500) |
| area | `objective`, `assemblyArea`, `engagementArea`, `area` | `points` (3–500, closed implicitly) |
| circle | `rangeRing` | `center`, `radius` (metres) |

**COA-8.1 Core, storage and files ✅ (5)**
- Done: `graphic.add`, `graphic.update` (the kind changes only within its shape; `color: null` goes back to the side colour) and `graphic.remove`, with `graphic.added`, `graphic.updated` and `graphic.removed` events. Optimistic concurrency works as for symbols. `coa.duplicate` copies graphics with fresh ids.
- Done: storage GeoJSON writes LineString, Polygon (closed ring) and Point-with-radius features with `properties.kind`; older files read as COAs with no graphics. The repository contract checks that every adapter keeps graphics exactly.
- Done: the import format (still v1, additive) has `coas[].graphics` (max 500), in the schema and docs; the JSON and GeoJSON exports and the Import button carry graphics. CSV stays units only.
- Done: lines stay continuous across the 180° meridian.

**COA-8.2 Draw and edit on the map ✅ (8)**
- Done as specified below: `map-drawer.js` (shared request state, like the picker), `draw-tool.js` (clicks, double-click/Enter, Backspace, Esc, hint with Cancel), `graphics-layer.js` (colours, hostile dashed, labels above lines and hidden while selected, arrowheads, point, midpoint and ring handles, right-click removes a point) and `graphics-view.js` (the panel section). Picking and drawing cancel each other.
- AC: Leaflet draws lines, areas and rings in their colour, with labels. Axis of advance gets an arrowhead. Hostile graphics are dashed.
- AC: A **Lines & areas** panel section lists the active COA's graphics and offers Draw buttons per kind. Clicking adds points; double-click or Enter finishes; Esc cancels; Backspace removes the last point. A range ring takes a centre click, then a radius click, or a typed radius in km.
- AC: Selecting a graphic shows an editor (kind within its shape, label, side, colour override, radius) and draggable point handles. Dragging a handle saves (`graphic.update`). Midpoint handles insert a point. A point can be deleted, keeping the minimum.
- AC: The narrow-screen panel steps aside while drawing, as with Pick on map.

**COA-8.3 Graphics on slides ✅ (3)**
- Done: a new display item `path` (points, closed, colour, width, dash, fill) that the painter strokes and fills. Graphics are drawn over the grid and under the units, with halo labels (lines above their middle, areas at the centroid, rings on the top edge, as on the map) and filled arrowheads. Rings are 96-point geodesic circles.
- AC: `layoutSlide` adds clipped paths for lines, areas and rings under the units, in the same colours, with labels and arrowheads. Rings are drawn as geodesic circles. The legend stays units only.

### Milestone 9: Hardening (epic 2, planned 2026-11-23)

**Goal:** nothing a user does is lost or silently overwritten. The app can be driven by keyboard
and a screen reader. A release can be carried to an offline machine and checked in minutes. No new
planning features.

**Out of scope:** phases and timing, COA comparison, editable PowerPoint (kept for later epics).

**H-1 Undo and redo ✅ (5)** (was COA-1.25)
- Done: `coa.restore` (domain `parseCoaContent` + `restoreCoa`), `undo-history.js` (per COA, 50 steps, fed by the active-COA store, so a group change is one step; history is dropped for a COA that changed while another was selected), Undo/Redo in the header with Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y (not while typing in a field), and "Deleted “X”. Undo" in the COA list. CONFLICT is reported, never overwritten.
- AC: Ctrl+Z / Ctrl+Shift+Z (and buttons in the header) undo and redo the last change to the
  **active COA**: units, lines, areas, rings, frames, name and description, group copy and delete.
  History is per COA and lasts for the session (it is not stored). Selecting another COA keeps
  each COA's history.
- AC: Undo is one new core command, `coa.restore { coaId, expectedRevision, content }`. It puts back
  a COA's content (name, description, frame, symbols, graphics) as a new revision, with ids kept,
  and publishes `coa.restored`. The UI keeps the snapshots (adapter state, not domain state).
  Redo is another restore.
- AC: Undo of **Delete COA** brings the COA back with the same id (`coa.restore` with
  `expectedRevision: 0`), for as long as the session lasts.
- AC: If the COA changed elsewhere since (another tab or person), undo gives `CONFLICT` and says
  so. It never overwrites someone else's work.
- Decided (D19): per COA.

**H-2 Stay in sync with other tabs and windows ✅ (5)** (was COA-1.17)
- Done, more simply than planned below (decision D20 made it single-user). `cross-window-sync.js` (a UI adapter): each window announces its own `coa.*`, `symbol.*`, `graphic.*` and `settings.*` events on a `BroadcastChannel`. The others reload the active COA, the COA list and the settings, and say "Updated from another window.". The `storage` event and window focus also reload, catching changes nobody announced. Reloading teaches the app client the new revisions, so there is no CONFLICT afterwards. No core, port or `serve.ps1` change was needed, and the `watch` port below stays unbuilt until several people share a server.
- AC: The `CoaRepository` port gets an optional `watch(onChange)`. LocalStorage implements it with
  the browser `storage` event. HttpFile polls `GET /api/coas?revisions`, which returns
  `[{ id, revision }]` (a new `serve.ps1` endpoint, covered by the file-API contract).
- AC: The core publishes `coa.changed-elsewhere { coaId, revision }`. The active-COA store reloads,
  and the app client learns the new revision, so the next command does not hit `CONFLICT`.
- AC: If you are editing a unit or a line when it changes elsewhere, the fields you have not
  touched follow (already true). A notice says "Changed in another window" with a Reload action.
- Decided (D20): one person, several tabs or windows. Polling every few seconds is enough, and sharing is by export/import.

**H-3 Keyboard and screen reader ✅ (5)** (was COA-1.26)
- Done: `keyboard-shortcuts.js`. Delete removes the selected unit or line at once (changed from "with confirmation": Ctrl+Z now brings anything back, and a note says so). Arrow keys nudge 10 px, Shift 50 px, and Leaflet's arrow panning is off while something is selected. Esc closes the editor. "Or type the points" in Lines & areas adds lines, areas and rings from typed `lat, lng` lines, naming any line it cannot read. Automated checks: `a11y.spec.js` (accessible names, unique ids and live regions on the whole app with editors open) and `tests/contrast.test.js` (WCAG AA for the token pairs, both themes).
- AC: Everything can be done without a mouse except drawing on the map, which gets a
  keyboard-free fallback: units already take typed coordinates; lines and areas get a "type
  points" box (one lat, lng per line).
- AC: Delete (with confirmation) removes the selected unit or graphic. Arrow keys nudge the
  selected unit or graphic (Shift for bigger steps). Esc cancels picking and drawing, and closes
  dialogs and editors.
- AC: Every control has an accessible name, live regions announce status messages, focus stays
  visible, and the panel and dialogs have a sensible focus order.
- AC: Automated checks in the browser specs: no unlabelled inputs or buttons and no duplicate ids
  in the mounted app. A Node test checks WCAG AA contrast (4.5:1) for the text and background
  tokens in both themes.

**H-4 Fail safely ✅ (3)**
- Done: `storage-health.js` watches every reply. On `STORAGE_UNAVAILABLE`, `STORAGE_QUOTA_EXCEEDED` or `UNEXPECTED`, a banner over the map says the change was not saved and what to do. It checks the store again every 5 s (Retry now checks at once) and says when saving works again. "Back up all COAs" (COAs section and banner) saves one import-format JSON file, falling back to the COA on screen when stored COAs cannot be read. The CSP is in `index.html`, `serve.ps1` and `serve.py` (a Node test checks they agree), and every browser spec runs under it, with a final spec asserting no violations. `style-src` allows inline styles: Leaflet and the milsymbol SVGs need them, and scripts stay `'self'` only.
- AC: When storage fails (file server stopped, browser storage full, `UNEXPECTED`), a clear
  banner says what happened and what to do. Edits are never shown as saved when they were not.
  The app retries reaching `serve.ps1` and says when it is back.
- AC: "Back up all COAs" (one JSON import-format file) is offered when storage fails, and from the
  COAs section at any time.
- AC: Content-Security-Policy (meta tag): scripts and styles only from the app's own origin,
  images also from `data:`/`blob:`, map tiles from OpenStreetMap only. `serve.ps1` sends the same
  CSP as a header. The browser specs run under it.

**H-5 Large COAs stay fast ✅ (2)**
- Done: measured with 1000 units and 200 lines. It appears in about 0.5 s. A one-unit move used to take 0.5 s to show, with a 0.36 s freeze, because every change rebuilt all markers and redrew every line (profiled). The map view now re-uses markers (rebuilding only those whose look changed, moving the rest), and the graphics layer redraws only graphics that changed. A move now shows in about 0.13 s, with the longest freeze 0.08 s. Storage was never the bottleneck (about 10 ms per read or write). `performance.spec.js` checks the time budget (generous: 3 s) and that markers and lines are re-used.
- AC: A COA with 1000 units and 200 graphics loads, pans and saves smoothly. Budget: under 1 s to
  show after selecting, on a mid-range laptop. A browser spec builds such a COA and checks a time
  budget, generous enough not to be flaky. Markers are re-used between renders instead of being
  rebuilt for every change.

**H-6 Release package and checklist ✅ (2)** (was COA-1.27)
- Done: `npm run package` (`tools/package.mjs`, zip written without dependencies) produces `dist/coa-builder-0.2.0.zip` (115 files, one folder, the build time stamped into `src/shared/version.js`). `tests/release.test.js` reads the zip back: contents, exclusions, byte-identical files. The version is in the title's tooltip and in exported files' `source`. `CHANGELOG.md` and `docs/RELEASE-CHECKLIST.md` are written. The extracted package was run in a browser.
- AC: `npm run package` produces `coa-builder-<version>.zip` with the app, `vendor/`, `serve.ps1`,
  `serve.cmd`, docs and examples, ready to copy to an offline machine.
- AC: The version and build date show in the app (header tooltip) and in exported files' `source`.
- AC: `CHANGELOG.md`, and `docs/RELEASE-CHECKLIST.md`: run the Node, browser and PowerShell tests,
  smoke-test the checklist by hand (create, draw, export a PNG, export and import JSON, two tabs),
  then package.

**Order:** H-4 (safety net first) → H-1 → H-2 → H-3 → H-5 → H-6. Each story is its own commit with tests.

### Epic 3: Threat models — IPB/IPOE steps 3 and 4, before the map (planned 2026-11-23)

**Why:** good threat COAs start without terrain. Step 3 (*Evaluate the threat*) builds a **threat
model**: the **doctrinal template** (how the threat fights, drawn to scale), its preferred tactics,
and its **high-value targets**. Step 4 (*Determine threat COAs*) writes each COA's **statement**
and play. Only then is the play laid on terrain as a **situation template (SITTEMP)**, which is what
COA Builder already does. Because the template is to scale, frontages, depths, fields of fire and
air-defence coverage keep their real distances, so a layout's constraints show before any terrain.

**Decisions:** D21 threat side only; D22 ranges come from a reusable **systems list**; D23 HVT is a
**tag** on a unit; D24 placing a threat COA creates a **new COA** linked back to its model.

**Model**

| Thing | Fields | Notes |
|---|---|---|
| **System** (library) | `{ id, name, role: direct \| indirect \| airDefence \| sensor \| other, maxRange (m), minRange?, arc (°, 360 = all round) }` | Entered by the user, once, and reused (e.g. "SA-15, AD, 12 km, 360°"; "T-72 gun, direct, 2.5 km, 60°"). Nothing is built in. |
| **Threat model** | `{ id, name, description (doctrine source, tactics), formation, coas[] }` | A new aggregate with its own revision, stored like COAs. |
| **Template** (formation or a COA's play) | units `{ id, sidc, label, x, y (m), facing (°), systems: [systemId], hvt }` and graphics in metres | Template space: the reference point is (0, 0) and **up (+y) is the direction of attack**. |
| **Threat COA** (inside a model) | `{ id, name, rank: mostLikely \| mostDangerous \| other, statement: { who, what, when, where, why, how }, endState, template }` | Starts as a copy of the model's formation, then the play is drawn on it. |

**Placement (template → SITTEMP).** You choose an anchor point on the map and a bearing for the
direction of attack. Each template point at (x, y) metres goes to the geodesic destination from the
anchor: distance √(x² + y²), bearing + atan2(x, y). Every distance and angle is preserved. The
result is a new COA: units (with HVT tags), lines and areas, a range ring for each 360° system, a
**sector** for each arc system, and the COA statement as the description. It keeps
`source: { threatModelId, threatCoaId, anchor, bearing }` so it can be placed again.

**Architecture notes**
- The template canvas re-uses Leaflet with a flat, metre-based coordinate system (`L.CRS.Simple`,
  where 1 unit = 1 m), a metric grid and a scale bar. The draw tool, graphics layer, markers and
  handles work unchanged, because they already speak lat/lng and Leaflet maps that onto metres.
- New core messages (same rules as today: envelopes, revisions, events): `system.*`,
  `threat-model.*`, `threat-coa.*`, and `threat-coa.place`, which goes through the COA aggregate,
  so the new COA is checked like any other.
- Storage: `serve.ps1`'s file API becomes general over collections (`/api/coas`,
  `/api/threat-models`, `/api/systems`). Browser storage gets the same, with its own key prefixes.
  The PowerShell tests must be run on a PowerShell machine.
- Map COAs gain an optional unit `hvt` flag (storage v3, import format v1 additive) and a new graphic
  kind `sector` `{ center, radius, minRadius?, bearing, arc }`.

**Stories**

**T-1 Systems list ✅ (3).** Done: `DocumentRepository` port with three adapters and the `/api/docs/<collection>/<id>` file API (both contracts pass against the real `serve.ps1`), `domain/system.js`, `system.create` / `system.update` / `system.delete` / `system.list`, and the **Systems** panel section (km in the form, metres stored; the editor follows changes elsewhere; synced across windows). It sits in the main panel until T-2 adds the Threat models workspace. Add, edit and delete systems (name, role, max/min range, arc). A
`system.*` core with storage in both adapters, and a small panel view.

**T-2 Threat model and template canvas (8).** *T-2a ✅: `domain/threat-model.js` (templates in metres, ids assigned by the core, systems and SIDCs checked) and `threat-model.create` / `update` / `set-template` / `delete` / `list` / `get`. *T-2b ✅: the **Map | Threat models** switch in the header (remembered per browser). The threat workspace has the Threat models, Template and Systems sections and the template canvas: Leaflet `CRS.Simple`, 1 unit = 1 m, with a metric grid, reference point, direction of attack, scale bar, frontage and depth, and Fit. Units are draggable and placed by click or typed x/y, with facing, systems and HVT badges. Coverage is drawn to scale (`domain/template-geometry.js`: rings, sectors along the facing, minimum-range bands), and template lines and areas are drawn with the existing draw tool. Checked in the real app on `serve.ps1`.* Create, rename and delete threat models. A second
workspace (switch **Map | Threat models** in the header) shows the template canvas: a metric grid,
a scale bar and the reference point. Place units (presets or SIDC) by click or by typed x/y in
metres, drag them, set facing, attach systems and tag HVTs. Draw lines and areas in metres. Units'
systems are drawn as rings or sectors to scale. Frontage and depth of the formation are shown live.

**T-3 Threat COAs and statements ✅ (5).** Done: `threat-coa.add` (the play is a copy of the formation with the same unit ids), `threat-coa.update` (name, rank, the six statement parts, end state) and `threat-coa.remove`, and `set-template` with a COA as target. There can be only one most likely and one most dangerous COA; the message names the holder. The **Threat COAs** section lists Formation and the COAs (MLCOA/MDCOA badges) and has the statement editor. Selecting a play shows it on the canvas: units with an end position have a faded start, a dashed arrow and a solid end, both draggable, with coverage at the end. The template editor edits whichever play is shown (end x/y, Pick end on canvas, No movement). Add threat COAs to a model (copied from its formation).
Each has a name, rank (most likely, most dangerous, other), a statement form (who, what, when,
where, why, how), an end state, and its own play (moves, axes, objectives) on the canvas. A side
list switches between the formation and each COA.

**T-4 Sectors of fire ✅ (3).** Done: graphic kind `sector` `{ center, radius, minRadius?, bearing, arc }` in the core, storage (a Point with properties), the import format and schema, and the JSON and GeoJSON exports. On the map it is drawn with two clicks (centre, then where it points at its range; the arc comes from the form), and it has a centre handle and a rim handle (range and direction). It has editor fields and appears on slides. `domain/geodesy.js` (destination, bearing, distance, geodesic sector outline) also replaced the slide layout's own copy of the ring maths. Template sectors stay with systems. A new graphic kind `sector` on the map and in the template: drawn
and edited (centre, radius, optional minimum range, bearing, width), on slides, in import and export.

**T-5 Place on map ✅ (5).** Done: `domain/placement.js` (`templateToMap`, `placePlay`) and the `threat-coa.place` command create a new COA named "… (SITTEMP)" with the COA statement as its description and a `source` link (model, play, anchor, bearing, positions), emitting `coa.placed`. **Place on map…** in the Threat COAs panel switches to the map and shows a faded preview, built by the same `placePlay`, zoomed to fit: drag ✛ to move it, drag ↻ or type a bearing to turn it, and choose start, end, or end with move arrows. **Place** creates and selects the COA; **Cancel** or Escape goes back. Systems become rings (360°) or sectors along bearing + facing. Still open: "Place again" from the stored `source`, and the `hvt` flag is dropped until T-6. Original plan: Pick an anchor (click or type) and a bearing, preview the whole template
on the map with ranges, move and rotate it as one piece, then **Place** to create the SITTEMP COA
(D24). Distances are preserved, which a test checks with geodesic measurement. "Place again" from the
COA re-uses its stored anchor and bearing.

**T-6 HVT tags on the map (2).** The unit `hvt` flag: a highlight on the map and slides, an "HVT"
marker in the legend, and carried through storage, import, export and undo.

**T-7 Template slide ✅ (2).** Done: **Slide (PNG)** in the Threat COAs panel makes a slide of the play shown (`adapters/export/template-slide.js`, painted like map slides): the same banners, title strip (model · COA (MLCOA)) and DTG; the play to scale on a metric grid (reference point, faded starts, move arrows, ends, weapon ranges in role colours, lines, HVT badges), "↑ Direction of attack", a scale bar, frontage and depth; and beside it the COA statement (or the model's description for the formation) and a unit list with weapons. Labels never overlap each other or the boxes. It uses the project's marking and slide shape. Originally: A PNG of the doctrinal template or a threat COA: the play on the metric
grid with a scale bar, ranges and sectors, HVTs marked, and the COA statement beside it. Uses the
same banners and DTG as map slides.

**Order:** T-1 → T-2 → T-4 → T-3 → T-5 → T-6 → T-7. The open questions below are settled while building T-2.

**Decided before T-2:** D25 sets the canvas range at platoon to brigade: about 200 m to 60 km
across, with grid steps from 50 m to 10 km. D26 has a threat COA's play show each unit's **start
and, optionally, end position**, joined by an arrow. When placing on the map you choose start, end,
or end with a ghosted start.

**T-2 is split:** T-2a covers the threat model core and storage. Templates are edited by replacing
the whole template (`threat-model.set-template`); new items get ids from the core. T-2b covers the
workspace switch and the canvas.

### Milestone 10: Data model v2 (planned 2026-11-23, decisions D27–D31)

From the architecture review after T-5. Design and reasons: `docs/DATA-MODEL-V2.md`. Order: one
storage port ✅ → Project manifest ✅ → rich units and unit templates (absorbs T-6) → one drawing with a
georeference (placement sets it) → T-7 on the single renderer.

**M10-1 One storage port ✅.** `DocumentRepository` is the application's only storage port; the COA
and settings ports and their six adapters are gone. Handlers use `coaStore` and `settingsStore`
(`src/application/stores/coa-store.js`) over it, which keep the COA-shaped results and errors. COAs
stay GeoJSON and settings stay where they were (same files, same browser keys), so existing data needs
no migration; the COA and settings contracts now run through every document adapter and the real
`serve.ps1`. `pickStorage` replaced `pickCoaRepository`.

**M10-2 Projects ✅.** A project (D27) holds its own COAs, settings, systems and threat models. The
app runs inside one project, chosen by `main.js` (the last one this browser opened); opening another
reloads the page, like opening another ArcGIS Pro project. Everything saved before is the **Default**
project, unchanged: its collections keep their plain names, and other projects' collections are
`<collection>--<projectId>` (ids are short, e.g. `p50e89b9a187`), which the frozen `serve.ps1` (D32)
already stores as `data/<collection>--<id>/…`. Messages: `project.list/get/create/rename/delete`,
`project.export` (one `coa-builder/project` JSON file) and `project.import` (a new project, ids kept, a
taken name gets "(2)"). UI: a Project section (both workspaces) and the project name in the header.
Settings stay a document of their own rather than living in the project manifest. Also fixed: the
browser test helper `waitFor` never awaited async conditions, so 49 waits checked nothing; they now
do, and all pass.

**M10-3a Rich units ✅ (absorbs T-6).** Units carry `weapons`, `hvt`, `facing` and `details` (D28),
on map COAs and in templates, checked by `domain/weapon.js`. Through storage (GeoJSON schema v3),
the import format and schema (JSON and GeoJSON; CSV keeps `facing` and `hvt`), data export, project
files, undo, duplicate and copy. Templates hold weapons instead of system ids (old ones are read
with the systems copied in); placing a play copies each unit's weapons, HVT tag and details, with the
facing turned into a true bearing, instead of adding ring and sector graphics. The map and slides
draw every unit's ranges from its weapons and badge HVTs (legend "(HVT)"); the unit editors have an
HVT box, facing, a weapons list (copy from the systems list or type one) and details. Next, M10-3b:
unit templates replace the Systems panel.

**M10-3b Unit templates ✅.** A unit template (D29) is a ready-made unit: name, symbol, label, facing,
HVT tag, weapons and details, stored per project. `unit-template.create/update/delete/list`, an
export query and `unit-template.import` for the documented file (`docs/UNIT-TEMPLATES.md`), which is
how unit data from reference sources is brought in by hand or by another tool. The Unit templates
section (both workspaces) replaces the Systems section; both unit editors can start a unit from a
template, and their weapons lists copy from the templates' weapons. `unit-template.from-systems`
turns the old systems list into templates when the user asks. Projects export and import their
templates.

**M10-4a Linked SITTEMPs ✅ (D30, D33).** A COA placed from a threat play stays linked to it: placed
units and drawings carry `link: { key }`, `source` holds the georeference, the model revision it
follows and the keys the user deleted. `coa.update-from-template` takes the play as it is now (new
units appear, removed ones go, linked units follow symbols, weapons, HVT and details);
`coa.re-place` moves or turns the COA as one piece (the placement preview in "Moving" mode, from
the Units section's **Move or turn…**); `symbol.snap-to-template` puts a unit moved on the map back.
The Units section shows where the COA was placed from and flags a play that changed since; moved
units are marked off template on the map. Storage schema v4.

**M10-4b One drawing renderer ✅.** `src/adapters/ui/views/drawing.js` draws for the map's graphics
layer, the template canvas and the placement preview: two spaces (`MAP_SPACE` lat/lng with geodesic
sectors, `TEMPLATE_SPACE` metres), `shapeLayer` (lines, areas, rings, sectors), `addLabel` (one
label placement rule), `weaponRanges` (every unit's ranges) and one symbol icon cache, plus the HVT
badge. Weapon ranges take their role's colour everywhere (domain `WEAPON_ROLE_COLORS`), slides
included. Also: the template canvas no longer has a box over the drawing (Fit is a button; attack,
frontage and depth sit beside the scale bar).

### Epic 4: Weather — IPB/IPOE weather effects (planned 2026-11-24, decisions D34–D37)

Goal: the weather part of IPB step 2 (describe environmental effects): a forecast for the AO in
0000–1200 and 1200–2400 periods, light data, and a weather effects matrix that rates operations and
systems green, amber or red against critical values.

**W-1 Forecasts and light data (core) ✅.** Per project: forecasts { name, area, time zone, periods
(date, 0000–1200 | 1200–2400: temperature max/min, wind, gusts, direction, visibility, ceiling,
cloud cover, precipitation type and amount, humidity, notes), light (date: BMNT, sunrise, sunset,
EENT, moonrise, moonset, illumination) }. Commands to create, edit one period or day (the form),
import many rows, and delete.

**W-2 Critical values and the effects matrix ✅.** Criteria { name, group, rules: factor, amber, red }
with a starter set of examples; `weather.matrix` rates each criterion per period (the worst rule
wins; missing data is shown as unknown) and says why.

**W-3 CSV import ✅.** `docs/WEATHER-IMPORT.md`: a forecast CSV and a light-data CSV, units in the
column names (°C or °F, kt or mph, km, m or statute miles), all-or-nothing with every problem
listed by row and column.

**W-4 Weather workspace ✅.** A third workspace: forecasts and critical values in the panel; the
forecast table, light data and the effects matrix on the board; form entry per period and day.

**W-5 Weather slide ✅.** **Slide (PNG)** in the Weather workspace: the forecast as slides for the
weather brief, three days (six periods) each, with the project's marking and slide shape. One table:
dates and periods across the top; the effects matrix as coloured G/A/R/? cells (example critical
values starred, with a reminder to check them); the forecast, only factors with data (ceiling UNL,
precipitation in words); light data across each day; a legend. When critical values do not all fit,
the slide says how many are left out. `src/adapters/export/weather-slide.js` (layout, tested) and
`views/weather-slide-export.js`.

**Later:** weather in project files (done with W-1); linking COA phases to periods; an API feed (D37).

### Epic 5: Data exchange — legible and exportable at every stage (planned 2026-11-24, decisions D38–D39)

Goal: every stage's data (map COAs and SITTEMPs, threat models, unit templates, weather, the whole
project) can be handed to another system in a documented format, with its classification marking.

**X-1 Headers, data dictionary, project schema ✅.** The `export.header` query and a header in every
data file (COA JSON, GeoJSON, CSV with the marking as its first line, the backup, the project and
unit template files); importers accept it. `docs/DATA-DICTIONARY.md` lists every record and field
with types and units, checked against the code by tests. `docs/PROJECT-FORMAT.md` and
`docs/project/project.schema.json` document the project file, checked by tests.

**X-2 GeoJSON v2 ✅.** Done: `src/adapters/exchange/features.js` (`coaFeatures`, and `fromExchangeFeature` to read them back), the GeoJSON export written from it (`docs/GEOJSON-EXPORT.md`), simplestyle colours, and the Weapons (CSV) export; v2 files import exactly. Plan: One shared step from records to map features (WGS 84, flat properties named
with units, style hints); GeoJSON written from it. Rings, sectors and every unit's weapon ranges as
geodesic polygons; weapons as flat fields (`weapon1_name`, `weapon1_max_m`, …) and a weapons CSV
keyed by unit id; `hvt` and `sidc` as plain fields.

**X-3 KML/KMZ ✅.** Done: `src/adapters/exchange/kml.js` (`writeKml`), `zip.js` (a stored ZIP writer with CRC-32) and `kmz.js` (`buildKmz`, icons drawn by the symbol renderer and turned into PNGs in the browser); KML and KMZ in Export → Data file (a 3 × 2 format grid); `docs/KML-EXPORT.md`. Also fixed: the Weapons format button had no name. Plan: From the same features: a folder per COA, units as placemarks with their 2525
symbol as the icon (rendered to PNG, packed in a KMZ by a small built-in zip writer), styled lines
and polygons, labels, ExtendedData with every field, the marking in the document.

**X-4 Threat models and weather out ✅.** Done: the threat model file `coa-builder/threat-model` v1
(`threat-model.export` / `threat-model.import`, Export model / Import model… in the Threat models
panel; `docs/THREAT-MODEL-FORMAT.md` and `docs/threat-model/threat-model.schema.json`, both checked
by tests; all-or-nothing import with every problem by path; a used name gets "(2)"); weather out as
forecast and light-data CSV in the import format (tested to round-trip), the effects matrix as CSV
(G/A/R/? and reasons) and everything as `coa-builder/weather` JSON (`weather.export`), from Export
buttons in the Weather workspace. A placed play is a COA, so it already goes out as GeoJSON/KML/KMZ.
Plan: A threat-model file (JSON, metres, with a schema) and its
plays placed as GeoJSON/KML; weather as CSV (the import format, so it round-trips) and JSON, and
the effects matrix as CSV.

**X-5 TAK and NVG ✅.** Done: `src/adapters/exchange/cot.js` (`cotType`, `cotEvents`,
`buildTakPackage`): a TAK data package (manifest plus one Cursor-on-Target event per unit, line,
area and weapon range; stable uids, so sending again updates; the marking in every event's
remarks); `src/adapters/exchange/nvg.js` (`writeNvg`): NATO Vector Graphics 2.0, a group per COA,
units as points with their symbol code; TAK and NVG in Export → Data file (now 3 + 3 + 2);
`docs/TAK-AND-NVG-EXPORT.md`. Not yet checked in a real TAK client or against the NVG XSD (D40).

### Epic 6: Analog ⇄ digital (planned and done 2026-11-25)

Goal: planning that starts on paper and acetate becomes digital, and goes back to paper, with the
least re-entry and no silent loss of data. The workflow and its rules are in
`docs/ANALOG-DIGITAL-WORKFLOW.md`: think on any surface, record on a form; one master at a time,
moving only at a transfer point with a read-back; every item keeps one name; MGRS end to end;
marking and a version fingerprint on every copy.

**E6-1 MGRS everywhere ✅.** Done: every position going in may be `{ mgrs }` (`parseLatLng`), so
messages, JSON points and centres, and the placement anchor take grids; units in JSON and CSV take
`mgrs` instead of lat/lng, and when both are given they must agree (`mgrsAgrees`: the point is in
the square) or the file is refused, naming the row and column. A typed grid is stored as the
square's centre and shown back as typed (`mgrsOf`). The unit editor has a Grid (MGRS) field kept in
step with lat/long; Or type the points takes grid lines (a bad line is named); the placement panel
shows and takes the reference point as a grid; the units list shows each unit's 8-digit grid for
read-back. CSV export has an `mgrs` column; GeoJSON, KML and NVG units an `mgrs` field; TAK remarks
the grid. Also fixed: the import schema lacked a line's `annotation` (B-1).

**E6-2 Worksheets ✅.** Done (`docs/WORKSHEETS.md`): Export → Worksheets prints the unit, lines
and areas, and change worksheets (all three or one; Letter or A4 landscape), blank or pre-filled from
the selected COA with blank lines for additions: the marking top and bottom of every page, Page n of
m, project, COA, version and DTG, the CSV column under each heading, and a sign-off with counts on the
last page (`src/adapters/export/worksheets.js`, print-ready HTML with no scripts, printed through a
hidden frame or saved to print elsewhere). CSV templates to type them into. Typing back: a unit may
name a unit template (`template`) instead of a symbol code, in imports and updates; CSV takes lines
and areas (a row with `kind` or `points`; points are grids separated by `;`; a ring's one point is its
centre), the worksheet's kind codes (PL, BDY, OBJ…), side letters (F H N U) and `X` for HVT.

**E6-3 Fingerprints and change import ✅.** Done (`docs/CHANGE-SHEETS.md`): `coaFingerprint`
(`src/domain/coa-changes.js`) gives every COA a version code from its content, shown under the COA
list, beside the DTG on slides, and in every exported file (`export.header` `versions`; a
`# version` line in CSV). **Update from file…** reads a change sheet (a CSV with an `action`
column: add, change, remove, `newLabel` to rename; only `label` required) or an edited export,
and previews every change matched by name (grids before and after, metres moved, moves of 5 km or
more flagged) with `coa.diff`; `coa.update-from-file` applies it as one revision, refusing with
`VERSION_MISMATCH` when the file was made from another version unless the user ticks to apply
anyway, and records the transfer (when, file, versions before and after, counts, entered and read
back by) in `coa.transfers` (storage schema v5). Undo puts it back and keeps the record. Also fixed:
a CSV export starting with its marking line could not be imported again (the file sniffer looked
only at the first line). Worksheets (E6-2) will print the version; lines and areas are changed from
GeoJSON or JSON, not CSV.

**E6-4 Overlay at map scale ✅.** Done (`docs/OVERLAYS.md`): Export → Overlay at map scale prints
the selected COA at 1:25 000, 1:50 000 or 1:100 000 (Letter or A4, either orientation; weapon ranges
optional) as print-ready HTML with one SVG per sheet sized in millimetres, drawn in UTM in the COA's
grid zone: crosses at every 1 km grid crossing, grid numbers on the edges, a corner reference, units
as their symbols, lines and areas in colour, the marking, version and a 100 mm check bar; larger COAs
tiled over numbered sheets (`src/adapters/export/overlay.js`). Measured in the printed PDF: crosses
20.00 mm apart at 1:50 000 and the check bar 100.00 mm (a first version came out 0.36 % small: a CSS
border inside the drawing and an overflow that made the browser shrink the page; both fixed).

**E6-5 Photo underlay ✅.** Done (`docs/PHOTO-UNDERLAY.md`): Map → Photo underlay loads a photo or
scan, placed by clicking 3 or more points on it and typing their grids; 3 points fit an affine
transform, 4 or more a projective one that also corrects perspective, by least squares in UTM
(`src/domain/image-registration.js`, `fitTransform`, with each point's residual in metres and the
RMS so a wrong click or grid stands out). Drawn under the units and lines as a mesh of triangles
(image → ground → screen: perspective and Mercator together; `views/underlay-layer.js`), with
opacity, Edit points and Remove. The photo stays in the tab only. Checked with a synthetic photo taken
at an angle: 5 points fitted within 3 m and its grid lay on the app's MGRS grid.

**E6-6 Area of operations ✅.** Done: an AO per project in the settings (`ao: { name, points }`,
`settings.update`; carried by the project file), set in the Map section from two corners (a box
square to the UTM grid, as a map sheet is: `boxAo`), from 3 or more points (grids or lat/lng), or
from the map view, and outlined on the map. Items outside it are flagged, never refused
(`src/domain/area-of-operations.js`: `insideAo`, `itemsOutside`): ⚠ on the unit's grid in the units
list, a line in the COA panel naming them, a warning in the unit editor as the grid is typed, and ⚠
on added or moved items in the update preview (`outsideAo` in `coa.diff`). Imports are checked the
same way once loaded: the COA panel names what is outside.

### Epic 7: Sync between copies (planned and done 2026-11-29)

Goal: copies of a COA held by different people, working apart and often offline, exchange only what
changed, in a form small enough for a slow link, and merge it with every clash shown for a person to
decide (`docs/SYNC.md`, D49). The COA is treated as a fixed tree, a heading and typed leaves (units,
lines) with defined fields, which gives hashes, deltas, a three-way merge and a bespoke compact
encoding; the same core is driven from the browser and from a command line.

**S-1 Tree and merge ✅.** `src/domain/coa-tree.js`: `treeHashes` (a hash per leaf and heading, and a
root), `changesSince` (added items whole, changed items as only their changed fields before and after
with the hash they had, removed items as that hash), `applyDelta`, and `mergeThreeWay` (field by field;
conflicts keyed `unit:<id>:<field>` or `…:removed`, kept as mine until resolved theirs).

**S-2 Known versions and sync messages ✅.** `coa-snapshots` (a project collection): up to 12 known
versions per COA, shared / sent / received / merged; a project import records each COA as shared.
`sync.mark-shared`, `sync.status`, `sync.pack`, `sync.preview` and `sync.apply`
(`src/application/commands/sync-commands.js`): a package is made against the newest version the
others have; applying is one revision with a `sync` transfer record and `coa.changes-applied`, or
adds the COA with its id. Also fixed: a project file whose COAs had transfer records (after an update
from a file) could not be imported again.

**S-3 Compact encoding ✅.** `src/adapters/exchange/compact.js`: CBOR with a fixed key dictionary,
positions as integers at 10⁻⁷° (the hashes' precision), hashes as 8 bytes, app ids as a prefix number
and 16 bytes, common values and repeated texts by number, times as milliseconds; strict decoding;
the `.coasync` file deflated when smaller; base64url text. For a 100-unit COA with real ids: one unit
moved is 269 B (476 B as gzipped JSON), the whole COA 4.7 KB (7.1 KB as gzipped JSON).

**S-4 In the app ✅.** COAs → Sync with other copies (`views/coa-sync-view.js`): Make sync package
(compact, text or JSON), Apply sync package… or Paste sync text…, with the preview and a mine /
theirs choice per conflict. Projects → Export marks the COAs shared.

**S-5 Command line ✅.** `tools/coa-cli.mjs`: `list`, `pack` (`--base` an older project file),
`apply` (preview; `--out` writes the merged project; `--theirs`), `inspect` (sizes in each form) and
`decode`, over the same application core with the real symbol rules.

### The workbook: the app as engine, the file as state (D51, done 2026-11-30)

Asked for 2026-11-30: in a constrained environment that keeps nothing between sessions, and offline at
any time, the work must live in one file that can be carried, edited in Excel, and opened by any copy
of the app; the app keeps no state of its own, except a recovery copy in case the file is lost.

**WB-1 xlsx ✅.** `src/adapters/files/xlsx.js`: read and write `.xlsx` with no dependencies (zip with
platform deflate, a small XML parser; shared and inline strings, rich text, numbers, booleans,
formulas' values, hidden sheets, frozen header row, text-format columns, marking in the print header).
Checked against openpyxl and LibreOffice files, both ways.

**WB-2 Mapping ✅.** `src/adapters/files/workbook.js`: README, COAs, Units, Lines, Weapons, Forecast and
Light tabs from the project file, and the project file itself in a hidden `_data` tab. Opening finds
the tabs edited since they were written (by hash; numbers at Excel's 15 digits, so a re-save is not an
edit) and applies only the cells that changed, by id; new rows (no id) are new items, deleted rows
removed; a workbook without `_data` is all new. The project file gains `knownVersions`, so sync carries
on after a workbook is opened again.

**WB-3 Applying ✅.** `workbook-apply.js`: the changes previewed COA by COA and forecast by forecast;
applied with `coa.restore` (now with an optional transfer record, `kind: edit`) and `weather.import`.

**WB-4 Session ✅.** `workbook-session.js`, `file-access.js`, `recovery-store.js`,
`views/workbook-view.js`, `main.js`: every workbook in a fresh engine over memory; Open, Save (over the
opened file where the browser allows, else a DTG-named download), Save as, New; ● unsaved in the
header, Ctrl+S, a question before unsaved changes are replaced or the tab closed; the recovery copy
updated within a second of every change and kept after saving; the app resumes from it. The Project
section is now the Workbook section (projects are workbooks).

**WB-6 AO tab and pasted points ✅** (asked for 2026-11-30: a pasted set of coordinates made an area but not the AO). The AO tool read only one point per line; it now shares one reader with typed lines and areas (`src/domain/typed-points.js`, `readTypedPoints`): points per line or separated by `;`, decimal lat/lng (comma, space or tab), N/S/E/W either side and either order, degrees-minutes-seconds, MGRS, GeoJSON and WKT (longitude first), a pair whose first number exceeds 90 read as longitude, latitude (with a note), a repeated closing point dropped. A problem names the point and keeps the AO there was. The workbook has an `AO` tab (one row per corner).

**WB-5 ✅.** Work saved before workbooks (browser storage, `serve.ps1`'s `data/`) is listed and brought
in, left as it was. The CLI reads and writes workbooks (`convert`). Checked in the real app: an earlier
version's COA brought in, saved, edited in another program, and opened with its edits shown and applied.

### Epic 8: Layers, orders of battle, and sheets by convention (D52, done 2026-11-30)

Asked for 2026-11-30: graphics that belong to the project rather than one COA (an event template,
obstacles), checkpoints, decision points and key terrain, orders of battle as sheets of their own, and
a sheet naming convention, so that much of the work can be done in Excel: build the ORBAT in the app
(the symbol codes), copy its rows into a COA's sheet, fill in the grids.

**E8-1 Points and NAI/TAI ✅.** Point kinds checkpoint (CP), decisionPoint (DP), keyTerrain (KT),
contactPoint (CTP) and point (PT), a `point` shape with one position; nai and tai areas. Drawn with
one click, labelled with their code (CP 1, NAI 3) on the map, slides, template slides and printed
overlays; GeoJSON Points (KML, NVG, TAK checkpoint or spot point); CSV and worksheet codes. Fixed:
`graphic.update` checked points as a line before knowing the graphic's shape.

**E8-2 Layers ✅.** A COA document with `layer: { slides }` (storage schema v6): drawn and edited with
the same tools (select it in the Layers section), shown under the selected COA on the map, and under
every COA on slides and printed overlays unless kept off them; hidden per browser on the map.

**E8-3 Orders of battle ✅.** `orbat.*` messages and the project file's `orbats`: named lists of units
with no position (names unique), built in the Orders of battle section with the symbol picker or from
a unit template.

**E8-4 Sheets by convention ✅.** Workbook version 2: `COAs` (the index), `AO`, `ORBAT_<NAME>`,
`<NAME>_units` / `_line` / `_polygon` / `_point` / `_ring` (a COA's start `COA_`, a layer's anything
else), `Weapons`, `Forecast`, `Light`, `_data`. A units sheet starts with an ORBAT sheet's columns, so
rows copy across. A sheet added by the convention adds a COA, layer or order of battle; the index adds
and renames them, and sets type and slides. Version 1 workbooks open with their data (their old tabs'
edits are not read). Checked with a workbook edited in openpyxl and saved again by LibreOffice.

**E8-5 Placing ✅.** Place an ORBAT unit on the selected COA with a map click (a copy); the section
shows how many are placed in that COA and which are not yet (by name).

### Later epics (out of scope here)

- **B-2 Snapping and the template grid ✅** (asked for 2026-11-23, done 2026-11-25, D42): a **Snap** control on the map and on the template canvas turns on snapping to points (units, line and area vertices, ring and sector centres), to the grid (the map's lat/long grid shown; the canvas grid) and to angles from the last point (15°, 45°, 90°); points win over angles, angles over the grid; **Alt** places freely; a small ring shows where a point snapped. It applies to drawing, dragging line handles and units, and click-to-place, on both. The canvas's **grid spacing** (auto, or 50 m to 10 km) sets the grid drawn (thinned to round multiples when lines would crowd), the grid snapped to, and the template slide's grid. Off by default; remembered per browser. The rule is `src/domain/snap.js` (`snapPoint`, `gridSpacing`); `src/adapters/ui/snapper.js` and `views/snap-control.js` apply it. Not yet: arrow-key nudges do not snap.
- **G-1 MGRS grid ✅** (asked for 2026-11-25, D43): **Map → MGRS grid** draws the Military Grid Reference System over either base map: grid zone boundaries, then 100 km, 10 km, 1 km or 100 m lines as the zoom allows (each zone with its own grid, cut at its edges, including the Norway and Svalbard exceptions), labels where lines meet the bottom and left edges, the 100 km squares (`18S UJ`) or grid zones (`18S`) named, and the reference under the pointer (precision follows the zoom). With **Snap → Grid**, points snap to the MGRS lines shown. Remembered per browser. `src/domain/mgrs.js` (UTM by the Krüger series; `toMgrs`, `parseMgrs`, `mgrsGridLines`) is checked against pyproj and the `mgrs` package. Not yet: typing MGRS where positions are typed, and polar (UPS) areas.
- **B-1 Text on lines ✅** (asked for 2026-11-23, done 2026-11-25, D41): a line's `annotation` (≤ 40, e.g. a time or H+2) shows above its name on the map, the template canvas and both kinds of slide. Edited in Lines & areas (map) and in the template editor (when drawing, or Edit on a listed line); kept by storage, COA JSON and GeoJSON import, placement of a play, and every export (KML/NVG fields, TAK remarks).

- **Presentation formats beyond PNG:** SVG, then native `.pptx` with editable text and the description in the speaker notes (decision D10).
- **Control measures (tactical graphics):** full 2525 or APP-6 graphic symbology. It needs its own renderer because milsymbol only draws point symbols.
- **COA comparison:** criteria with weights, scores per COA, and a decision matrix exported as a slide.
- **Timing / phases:** COA phases with order and time windows, and symbols shown per phase (decision D7, design open).
- **SIDC picker:** a full catalogue browser.

## 10. Composition root sketch (`src/main.js`)

```js
import { createApplication } from './application/create-application.js';
import { MilsymbolRenderer } from './adapters/rendering/milsymbol-renderer.js';
import { SystemClock } from './adapters/system/system-clock.js';
import { CryptoIdGenerator } from './adapters/system/crypto-id-generator.js';
import { pickStorage } from './adapters/persistence/pick-storage.js'; // files via serve.ps1, else browser storage, else memory
import { createAppClient } from './adapters/ui/app-client.js';
import { mountUi } from './adapters/ui/mount-ui.js';

const clock = new SystemClock();
const app = createApplication({
  clock,
  ids: new CryptoIdGenerator(globalThis.crypto),
  documentRepository: (await pickStorage({ fetch: globalThis.fetch, getStorage: () => globalThis.localStorage })).documentRepository,
  symbolRenderer: new MilsymbolRenderer(globalThis.ms),     // vendor global, injected here only
});

mountUi({ client: createAppClient(app), L: globalThis.L, root: document.getElementById('app') });
```

---

## 11. Risks and open questions

| # | Item | Mitigation / decision needed |
|---|---|---|
| R1 | **Map tiles need the internet** (OSM's tile usage policy also limits heavy use). Many military uses are offline or air-gapped. | Default to a plain graticule or blank base layer that works offline, with an optional online tile layer. Decide whether local MBTiles or a tile folder is a follow-on epic. |
| R2 | **Classification handling:** COA content may be sensitive. | Local-only storage, no network calls except optional tiles, and a configurable classification banner (stretch). Confirm requirements. |
| R3 | **localStorage limit** (about 5 MB). | Each COA is stored under its own key, and quota errors are surfaced. The repository port allows an IndexedDB adapter later without touching the core. |
| R4 | Which standard is the default: 2525D/E numeric or 2525C letter SIDCs? | Accept both (milsymbol renders both). Decide the default for new symbols; numeric 2525D is recommended. |
| R5 | `crypto.randomUUID` requires a secure context. | `IdGenerator` port with a fallback. Serving from `localhost` counts as secure. |
| R6 | ES modules don't run from `file://`. | `serve.ps1` (PowerShell only) or `npm run serve` (Python). |
| R7 | **`serve.ps1` can only be tested where PowerShell exists.** Node tests start it when `pwsh` is available (PowerShell 7.4 is used here). Windows PowerShell 5.1 is untested. | Its HTTP API is specified once, and a Node fake of it runs the repository contract. The same contract runs against the real `serve.ps1` whenever `pwsh` is available (on your machine, or here once PowerShell is allowed). |
| R8 | `HttpListener` permissions on Windows | Listening on `http://localhost:<port>/` normally needs no admin rights, but `http://+:<port>/` does. Verify on the target machines. |
| R9 | Text documents with military grid references | MGRS → lat/lng conversion is needed for document import. It's pure maths with no library, but needs careful tests. |

## 12. Decisions log

| # | Decision | Date |
|---|---|---|
| D1 | v1 COAs are **unit point symbols only**. Lines come next (simple `LineString`s), then full control-measure symbology. | 2026-11-22 |
| D2 | SIDC entry offers **both** presets and free typing, with a live preview. | 2026-11-22 |
| D3 | Base map: offline lat/lng grid by default, OpenStreetMap as an optional layer. | 2026-11-22 |
| D4 | Import COAs from **text documents** (parse → draft → review → import). | 2026-11-22 |
| D5 | Build the GUI before persistence so the app can be tried by hand early. UI tests use a dependency-free in-browser runner. | 2026-11-22 |
| D6 | Primary storage is **GeoJSON files** written by a **PowerShell server** (`serve.ps1`), for machines with only PowerShell and a browser. Browser storage is the fallback, and CSV is an import/export format. | 2026-11-22 |
| D7 | COAs need **timing** (phases). Model to be designed: see the open question in the session notes. | 2026-11-22 |
| D8 | A malformed SIDC is `VALIDATION_FAILED` on `sidc`. `INVALID_SIDC` means a well-formed SIDC the renderer doesn't recognise. | 2026-11-22 |
| D9 | Layout v2: every tool in **one left panel** of collapsible sections. The COA section has four levels: collapsed, active, active + **3** recent, and all (scroll). | 2026-11-23 |
| D10 | Presentation export is **PNG only** for now. SVG and native `.pptx` come later. | 2026-11-23 |
| D11 | Slide contents: **title, DTG, legend**, and a **classification bar** that is always present and defaults to **green `UNCLASSIFIED`**. The tool isn't for classified data, but marking is explicit by practice. | 2026-11-23 |
| D12 | Aspect ratios: **16:9, 4:3, 5:4** (military products often default to 4:3 or 5:4). | 2026-11-23 |
| D13 | **One shared export frame** by default, so COA slides line up, with an optional **per-COA override**. | 2026-11-23 |
| D14 | Order: layout v2 → presentation export (units only) → lines later. | 2026-11-23 |
| D15 | First graphics: lines (phase line, boundary, axis of advance, route, generic), areas (objective, assembly area, engagement area, generic) and range rings. No full 2525 graphic symbology yet. | 2026-11-23 |
| D16 | Colour comes from the side (friendly blue, hostile red, neutral green, unknown amber), with an optional per-graphic colour override. | 2026-11-23 |
| D17 | Drawing is by clicking points (double-click or Enter finishes, Esc cancels); points can be dragged, inserted and deleted afterwards. | 2026-11-23 |
| D18 | Graphics travel in the same import file (`coas[].graphics`, format v1, additive), in JSON and GeoJSON exports, and on PNG slides. | 2026-11-23 |
| D19 | Undo/redo history is **per COA**: Ctrl+Z only affects the selected COA. | 2026-11-23 |
| D20 | `serve.ps1` is a **personal, single-user** server; COAs are shared by exporting files. Sync (H-2) is for several tabs or windows of one person: plain polling, no multi-user merging. | 2026-11-23 |
| D21 | The pre-map step (threat models, doctrinal templates, threat COA statements) covers the **threat side only**; friendly COA development stays as it is. | 2026-11-23 |
| D22 | Unit weapon and sensor ranges come from a reusable **systems list** entered by the user (nothing built in). | 2026-11-23 |
| D23 | An HVT is a **tag** on a unit (highlighted on template, map and slides); no HVT list or HPT workflow yet. | 2026-11-23 |
| D24 | Placing a threat COA's template on the map creates a **new COA** (a SITTEMP) linked back to its threat model and COA. | 2026-11-23 |
| D25 | Template canvas range: platoon to brigade (about 200 m to 60 km across; grid 50 m to 10 km). | 2026-11-23 |
| D26 | A threat COA's play shows each unit's start and optional end position, joined by an arrow (like a football play). At placement: start, end, or end with a ghosted start. | 2026-11-23 |
| D27 | A **Project** (like an ArcGIS Pro `.aprx`) holds settings and lists its COAs, threat models and unit templates, which stay separate documents. Sharing is by project export. See `docs/DATA-MODEL-V2.md`. | 2026-11-23 |
| D28 | Units carry their own **weapons** (a list of ranges and arcs), HVT tag and checked reference **details**; values, not references. | 2026-11-23 |
| D29 | The systems list becomes **unit templates**, copied into a unit when used; filled by the user or a documented import (no live link to ODIN or similar). Supersedes D22. | 2026-11-23 |
| D30 | A threat play and its SITTEMP are **one drawing**: template metres plus an optional georeference (anchor, bearing); a unit moved to fit terrain gets a map override. Map COAs use the same drawing shape. Supersedes D24's copy. | 2026-11-23 |
| D31 | **One storage port** (`DocumentRepository`) for everything; COAs keep GeoJSON files through a converter. | 2026-11-23 |
| D32 | `serve.ps1` is **frozen**: kept working and tested, not extended. New storage needs (projects) must work through its existing API. | 2026-11-23 |
| D33 | D30 is built as a **linked SITTEMP**: a placed COA stays a map COA (so the map, slides, export and undo work unchanged) whose units and drawings are linked to the play and whose `source` is the georeference. The play is the source of truth: updating or moving re-places it and merges. A unit moved on the map is kept ("off template", with snap back); any other edit makes an item the user's own. | 2026-11-24 |
| D34 | Epic 3 is **pinned** to start the weather epic; its backlog (snapping on map and canvas, text above phase lines) stays open. | 2026-11-24 |
| D35 | Weather belongs to the **project** (its area of operations): one or more named forecasts. Each day has two periods, **0000–1200 and 1200–2400** (the IPB weather slice), in the forecast's time zone (Z by default). | 2026-11-24 |
| D36 | The effects matrix compares each period with **critical values** per operation or system (green/amber/red). A **starter set** is offered as clearly marked examples to check against the unit's references; every value is editable. | 2026-11-24 |
| D37 | No weather API yet: data comes from a **documented CSV import** or a **form**. A feed can be added later as another driving adapter sending the same import message. | 2026-11-24 |
| D38 | **Every data export carries a header** with the classification marking, project, export time and DTG, application and format (JSON and GeoJSON: a `header` object; CSV: the first line). Importers accept and ignore it. | 2026-11-24 |
| D39 | Exchange formats: **GeoJSON** (GIS, RFC 7946) and **KML/KMZ** (Google Earth, TAK, C2 viewers) for anything on the earth; documented **JSON** with schemas and **CSV** for everything else. Rings, sectors and weapon ranges are written as real polygons, with their parameters kept as properties. CoT and NATO Vector Graphics only when a system needs them. | 2026-11-24 |
| D40 | **TAK and NVG for C2 (X-5).** TAK gets a data package of CoT events, not one CoT file: it carries many items and TAK imports it directly. Uids are `coa-builder.<COA id>.<item id>` so a resend updates rather than duplicates; events are `h-e`, archived, stale after 7 days (planning graphics, not tracks). The CoT type comes from the symbol code (2525C gives the whole function; 2525D/E gives affiliation, dimension and unit/equipment/installation) and the full code rides in `__milsym`. NVG 2.0 uses `symbol="2525d:…"`/`"2525c:…"` for units; control measures carry their kind, not a tactical graphic code, until a C2 system needs one. Neither is checked against a real TAK client or the NVG XSD here; validate before relying on them. | 2026-11-25 |
| D41 | **Text above a line is a line's `annotation`**, one free-text field (≤ 40) beside the label, not a DTG or a 2525 modifier: people write times, H-hours or notes there. Lines only (areas and rings are refused), so it always has a place above the line; blank or null removes it. It is drawn above the name, both above the middle of the line. | 2026-11-25 |
| D42 | **Snapping is a view setting, worked out in screen pixels.** What snaps and the template grid spacing are per-browser preferences shared by the map and the canvas, not project or threat-model data: they change how you draw, not what is drawn (the template slide reads the spacing when it is made). The rule is pure (`domain/snap.js`): the nearest existing point within 10 px, else an angle from the last point, else the nearest grid intersection; the adapter measures in pixels, so the tolerance is what the eye sees at any zoom, and returns the exact target or grid point. Off by default (the backlog asked for optional snapping); Alt bypasses it. The map's grid is the lat/long grid shown at the zoom (a military grid such as MGRS is not drawn yet). | 2026-11-25 |
| D43 | **MGRS is computed in the app, not fetched**: UTM by the Krüger series to the third order (within a millimetre; tests compare it with pyproj and the `mgrs` package), MGRS letters by the standard schemes, references truncated (they name the square a point is in). The grid is an overlay, so it works offline over the plain grid or with OpenStreetMap; its spacing follows the zoom (lines at least 30 px apart) and is what grid snapping uses while it is shown. Between 80°S and 84°N only (UPS near the poles is not drawn). A position exactly on a zone boundary may be written in either zone; both name the same place. | 2026-11-25 |
| D44 | **Versions are fingerprints of content; updates go by name.** A COA's version is a 40-bit code from its content (name, description, units, lines; not ids, order or revision), written as 8 Crockford base-32 characters (`K7Q3-MD2A`, no I L O U) so it can be copied by hand; FNV-1a, computed in the domain (no crypto there). Files and sheets carry the version they were made from. An update matches items by name (case ignored), changes only the fields given, is previewed before it is saved, and is one revision with a transfer record; when the COA has changed since the file was made, applying is refused unless the user ticks that they checked it (no three-way merge: the preview shows each change against the COA as it is now). `replace` never removes unnamed items or kinds the file does not hold. | 2026-11-25 |
| D45 | **Worksheets are print-ready HTML, laid out like the import.** HTML rather than PNG pages (sharp text and ruled tables at any printer resolution, *Save as PDF* for free, one file with no scripts to print elsewhere); paginated by the app at fixed row heights, so every page carries the marking, title, version and Page n of m, and the sign-off always fits on the last. Each column names the CSV column it is typed into, and the importer accepts what is written on paper (worksheet codes for kinds and sides, X for HVT, grids, unit template names), so transcription needs no translation. | 2026-11-25 |
| D46 | **Overlays are drawn in UTM at true scale, not in the web map's projection.** Military maps are UTM-gridded, so an overlay drawn in UTM metres (the zone of the COA's centre) has the map's square 1 km grid and registers on it with crosses at every 1 km crossing; Web Mercator would be off by up to several per cent in scale with latitude. Sizes are millimetres in SVG; the page leaves 2 mm of slack so no browser shrinks it, and every sheet carries a 100 mm check bar because printer settings, not the app, decide the last step. Tiles do not overlap: each sheet is the next piece of ground. | 2026-11-25 |
| D47 | **Outside the area of operations is a flag, not an error.** Units and lines move beyond an AO for good reasons (deep fires, the threat's rear, an AO drawn small); refusing them would make the app fight the planner. A point far outside is, though, the most common sign of a mistyped grid, so it is flagged wherever it can enter or be seen (editor, list, COA panel, update preview) with ⚠ and the item's name. The AO is a project setting, like the marking: every COA in a project shares it. | 2026-11-25 |
| D48 | **A photo is placed by its own grid, with the fit shown.** Control points are a pixel and a typed grid (not a click on the web map): grid crossings are what a photographed map shows best, and typing a grid is how planners already read maps. 3 points give an affine fit, 4 or more a projective one (perspective), by least squares, and every point's residual is shown in metres, so registration is checked like any other transfer. The photo is never stored or sent: it is a tracing aid, kept in the tab, and the traced items are the record. | 2026-11-25 |
| D49 | **Copies sync by id, as a tree of typed leaves, by three-way merge, with a bespoke compact encoding.** A COA is a heading and two lists of leaves with fixed fields; each leaf and the whole have hashes (FNV-1a 64 over the canonical form, ids included), so equal roots mean equal content on every machine. Copies keep the versions they share (from project files and packages); a package holds only what changed since one of them: added items whole, changed items as their changed fields before and after (so a stale base still merges), removed items as a hash. The receiver merges field by field and a person decides every clash, previewed before anything is saved, applied as one revision with a transfer record. Matching is by id (copies come from one file); paper keeps matching by name (D44). The compact encoding is CBOR with an append-only key and value dictionary and lossless shortcuts the structure allows (positions as integers at 10⁻⁷°, the precision hashes compare at; hashes and ids as bytes; repeated texts by number), deflated on top when smaller: it decodes to the same package with the same hashes, and makes everyday deltas a few hundred bytes. Not signed or encrypted: a package carries the COA's marking and is handled like it. | 2026-11-29 |
| D50 | **The app also opens from a file, as a generated classic script.** Browsers refuse ES modules from `file://`, and many machines have no Node, Python or a PowerShell allowed to run scripts. `tools/build-file.mjs` (no dependencies) turns every module reached from `src/main.js` into a function in a small registry, imports into lookups of the names they use, exports into getters, and writes `coa-builder.js` and `coa-builder.html` (index.html with that script, its policy also allowing `file:` for browsers that give each local file its own origin). Both are committed, so a checkout or the release zip opens with a double-click; a test rebuilds them and fails when they are behind `src/`. The source keeps to the forms the builder handles and has no import cycles (it stops otherwise). `src/` stays the source of truth and is served as modules as before. | 2026-11-30 |
| D51 | **The app is an engine; a workbook file is the state.** Each workbook (`.xlsx`) runs in a fresh engine over memory; the app keeps nothing of its own except a recovery copy of the last workbook in the browser (a safety net for a closed tab or a lost file, never the record). The workbook is another encoding of the project file: the file itself in a hidden tab, so nothing is lost, and readable tabs in the CSV layouts people already use, so it can be read, printed and edited in Excel. Edits made in the tabs are found by comparing with what was written, applied cell by cell by id (an untouched value keeps every digit), shown before they are applied, and recorded like any transfer. This replaces browser and `serve.ps1` storage as where work lives (D27 projects become workbooks; D20's windows in step no longer share storage); work stored before is offered for bringing in. Why: work must survive environments that keep nothing, move as one file, and be opened offline anywhere, with the same rules for every change whichever way it is made. | 2026-11-30 |
| D64 | **Orders of battle are imported from the battle book itself.** The battle book (a PowerPoint-made PDF) is the best source the Army gives, and its text comes out with positions: each organisation-chart symbol is labelled with its name over its parent's type and an echelon mark above (what tells a label from body text), and each company page has an equipment table. PDF.js (vendored, loaded only when importing, run on the page's thread: workers and modules are refused from file://) reads the pages; `battle-book.js` finds the charts and tables; an order of battle is built from a chart named as the staff names it (battalions numbered left to right, `4/2-21`, the HQ under the brigade); each kind of unit takes its symbol and equipment page from a dictionary by chart type (`battle-book-symbols.js`, seeded from the 21 MECH APC BDE; what is set in the review is remembered in the browser). The book's own errors come through as it has them (the review shows each kind's page). | 2026-12-01 |
| D65 | **Placement rules are coverage checks, and a generated layout is a search for the cells that pass them.** On the zone grid (D59), worked out on the units as shown (rings from equipment, D63): units outside every air defence ring, and key points (key terrain, decision points, checkpoints; the centres of objectives, EAs, NAIs and TAIs) out of every indirect-fire ring. For each air defence or fires unit the panel offers the cell where it covers the most, tried there (it takes a slot, the cell is arranged again) and scored on the whole template, so a move never uncovers more than it covers; ties stay put, then go rearward. *Place all for coverage* moves each in turn, air defence first, in passes until nothing improves (fires want the umbrella, the umbrella follows what it protects). Only fires units by their symbol (2525D entity 13xxxx) are moved: a manoeuvre battalion's MANPADs and mortars count towards cover but do not move it. Pure, in `coverage.js`; the person still moves anything by hand. Not yet: weighting key points, terrain and line of sight, or a threat COA's phases. |
| D66 | **A unit template is a unit type, and an order-of-battle unit refers to it.** The data is layers, each naming the one below and storing only what it adds: a system (role, range, D63), a unit type (symbol, equipment), an order-of-battle unit (a name, a type, a parent), then the threat model and situation template above. Until now a unit *copied* its template's values, so a corrected table had to be corrected in every unit. Now a unit naming a type (`template`; the workbook column `type`) has the type's details and weapons where it gives none itself, resolved when shown (`unit-type.js`; `orbat.list { resolved: true }`, `orbat.strength`), never stored: change the type once and every unit, roll-up, ring and export follows. A unit's own equipment is an override, shown as such. A COA unit with no equipment of its own counts its order-of-battle unit's. Types are a `Types` sheet in the workbook (add, change, remove rows); importing orders of battle from another workbook brings the types they name (a library workbook, the way a team shares what rarely changes); the battle-book import makes one type per equipment page. Editors read the stored units, viewers the resolved ones, so nothing resolved is saved back. Not yet: a type's weapons in a sheet (rings come from Systems), types for COA units (they match their order-of-battle unit), and the threat model and situation template as sheets by reference (next). |
| D67 | **A threat model is sheets: its units by the zone and lane they are in, with task and purpose.** The next layer over the order of battle (D66) adds only where a unit is and what it does there. The workbook has a `Threats` index (name, description, the way the front faces), and per model `TM_<NAME>_zones` (zones front to back, lanes left to right, a size each; `part of` splits one) and `TM_<NAME>_units` (`label`, `sidc`, `zone`, `lane`, `task`, `purpose`, `hvt`; `x`, `y` for a unit in no cell). A row names its zone and lane, never coordinates: the grid lays it out (D59), and row order is the order in the cell. A new row whose `label` is an order-of-battle unit's name takes that unit's symbol and higher formation; its equipment and rings come by that name from the order of battle and its type, so nothing is copied. A template unit gains `task` (≤ 60) and `purpose` (≤ 160), also typed beside the unit in the zone grid panel. Sheets named this way that are new add a model. Stays in `_data` for now: a template's own lines and areas, a cell's rows × columns, weapons typed on a unit, and the threat COAs (plays): by phase, and their sheets, next. |
| D68 | **A situation template is one row: a threat model, an anchor and a bearing; its exceptions are the grids typed for its units.** The envelope over the threat model (D67) was already in the model (a COA with a `source`, units linked to the play, D30); it is now in the tables. The `COAs` sheet has `threat model`, `play`, `anchor` (a grid), `bearing` and `positions`: a new row with a threat model and an anchor places it (`threat-coa.place`); a changed anchor or bearing moves or turns it whole (`coa.re-place`). A unit of it given a grid in its units sheet is fitted to the ground (`link.moved`): it stays there when the template moves or changes. When a workbook's edits change a threat model's formation, the situation templates laid from it follow as the file is applied (shown in the preview first); in the app that stays a button, as before. A placed unit carries its task beside the symbol (staff comments, when it has none) and its task and purpose at the head of its notes. Other edits to a linked unit's row are overwritten by the next update: change the threat model or the order of battle for those. Not yet: a threat COA (play) as rows of exceptions to the formation by phase, and its statement, in sheets; a deleted linked row comes back on the next update (remove it in the app to keep it out). |
| D69 | **The event matrix is a table of rows by name, checked against the map.** ATP 2-01.3's event matrix goes with the event template (the NAIs, decision points and time phase lines, already drawn in a layer): one row per indicator: the NAI it would be seen in, what would be seen, earliest and latest from H-hour (`H+5`, `H-24`), the threat COA(s) it points to, a decision point, notes. Rows name their NAI, decision point and COAs as they are labelled ("NAI 3" and "3" are the same), so the matrix is typed in the workbook's `Events` sheet or the Event matrix section; one document per project (`event-matrix.set` replaces the rows as one revision), carried by the project file. The rows are kept as typed and `event-matrix.get` says what does not line up: an NAI or decision point named but not drawn, an NAI drawn with no indicator, a COA that is not there, a threat COA nothing points to, times that run backwards, and an NAI whose indicators point to every COA alike (it does not tell them apart, which is the matrix's purpose). Not yet: the matrix as a slide, time phase lines as their own kind of line with a time, and drafting rows from the differences between threat COAs. |
| D70 | **A threat COA by phase is the formation with exceptions, not a copy of it.** A threat COA used to be a full copy of the formation, drawn over: a change to the formation reached no COA. A COA may now have `phases` (`threat-coa.set-phases`): each phase lists only what changes in it (a unit to another zone and lane, or to a point; a new task and purpose; a unit that is no longer there) and starts from the phase before, the first from the formation (`phaseTemplate`). A COA with phases is laid from the formation, so it follows it; its own drawn play is then not used. Units keep the formation's ids, so a situation template has a `phase` (`source.phase`, the `phase` column of the `COAs` sheet) and moving it to another phase moves the same units on the map; with positions *endWithMoves* each unit that moved gets an arrow from where it was. In the workbook: `Threat COAs` (each COA's rank, statement and end state) and `Phases` (one row per change: model, coa, phase, time from H-hour, unit, zone, lane, task, purpose, out), by name, resolved when applied against the formation as it then is. In the app the Threat COAs section lists a COA's phases; choosing one shows it on the canvas, for the slide and for placing. An exception naming a unit or zone that has since gone is skipped, not an error. Not yet: editing phases in the app (the canvas refuses, saying why), a COA's own lines and areas by phase, and drafting event-matrix rows from where COAs differ. |
| D71 | **The MCOO is drafted from elevation, into an ordinary layer.** For IPOE from scratch the missing input was terrain. The app reads an elevation GeoTIFF (the USGS 3DEP 1 arc-second DEM: floats, LZW with the floating-point predictor, tiled; `adapters/files/geotiff.js`, in the browser, only the tiles of the area asked for), works out slope at every post (Horn's method) and classes it for mechanized and armored forces by ATP 2-01.3 table B-2: unrestricted under 30 %, restricted 30 to 45 %, severely restricted over 45 % (the thresholds can be changed). The classes are shown over the map as a picture, and drafted as areas into a layer named MCOO (no labels: two colours and a legend on the map): posts are grouped in blocks (150 m: a block is an obstacle when half its posts are, so scattered steep posts are not), blocks that touch are one area, small areas are left out, outlines are simplified. The layer is the product: areas like any other, corrected by hand, saved in the workbook; drafting again replaces only the drafted areas (those in its colours with no label). The elevation itself is not kept (it is read again from the file). Slope is all elevation says, and the draft says so: water, vegetation and built-up areas are added by hand until hydrography, roads and land cover are read. Not yet: mobility corridors and avenues of approach from the gaps, line of sight and intervisibility lines, key terrain candidates, and holes in areas. |
| D72 | **Water and roads come from the USGS topo map vector sheets, into the same layer.** ATP 2-01.3's table classes ground by streams, vegetation and roads as well as slope; elevation gives only slope. The National Map publishes the US Topo's vector data as one zip of shapefiles per 7.5-minute sheet (about 1 MB: NHD flowlines, water bodies and areas, road segments, in latitude and longitude), small enough to read in the browser (`adapters/files/shapefile.js`: zip, .shp lines and areas, .dbf attributes), unlike the state-wide files (California's roads are 932 MB). Each sheet names its eight neighbours, so given one the app lists the sheets of the area it still needs, as download commands. Features are classed by the data's own codes (road class; NHD type and code: perennial, intermittent, playa, wash), cut to the area, joined end to end where two meet, thinned and capped (`map-features.js`), and drafted into the MCOO layer with no labels, a colour per class, the legend naming them on the map, slides and overlays (`DRAFT_CLASSES`). Each draft (slope; water and roads) replaces only its own classes. Washes, local roads and tracks are counted but off by default: this area has 9,000 wash segments. The data says where water and roads are, not their width, depth or season: which are obstacles is the analyst's call. The draft can be held to the area of operations' outline, not the rectangle round it: posts outside are not classed or counted, lines are cut at it, a water area is kept whole when part of it is inside. Roads are joined through their junctions along the straightest way on, so a road is one line; local roads are drafted only from a length (2 km), which drops a town's streets and keeps the roads across open ground (in the first real area every road was classed local). Not yet: vegetation and built-up areas, road and water effects on the slope classes, mobility corridors. |
| D73 | **Orientation comes from the elevation already loaded, and from USGS base maps when online.** With only the grid under it, a drafted MCOO is hard to place. Offline: the loaded elevation is drawn as relief shading (`hillshade`: lit from the north-west at 45°, heights doubled) in a map pane of its own under every line, area and unit, with the slope picture; neither is kept. Online: the USGS National Map's topographic map and imagery join OpenStreetMap as base maps (public domain, United States only; `basemap.nationalmap.gov` is allowed for images in the content security policy, and nothing is requested unless one is chosen). Imagery that works offline (tiles on disk) is not done. |
| D74 | **Other systems get the layers too, and the TAK package follows ATAK's own source.** A survey of open tools (`reports/Open source military planning tools.md`) found the server-less route to a TAK client is the data package the app already wrote, and read from ATAK's code and node-CoT how to write it: each event in its own folder `<uid>/<uid>.cot`; the full symbol code in both `__milsym` and `__milicon` (clients disagree on which they read); `<archive/>` always; stable uids. The same survey's first lesson was to say what each export drops, so the TAK document now lists it. Exports for other systems (KML, KMZ, GeoJSON, NVG, TAK) now carry the project's layers that go on slides, each once as a group of its own, so the MCOO and an event template reach the device with the COA. Drafted terrain is named by its class and not labelled. The Army's replacement for the JBC-P software (MMC-S) is TAK-based, so this is the likely route to vehicle screens; that is unconfirmed until tried on one. Not done: a KMZ inside the package, TAK range-ring objects, reading a package back in. |
| D75 | **The process is read from the data, never ticked by hand; gaps are data too.** Planning with the app exposed the hard part: knowing where the work stands and what the order does not say. The Process section lists the four steps of IPOE (ATP 2-01.3) with the items each needs; an item is done when the data that makes it exists (`process.get`, a pure rule over the project: `domain/process.js`), so the list is right whoever did the work and in whichever file, and it cannot drift from the products. It names one next thing and goes to its section. What the order does not say is a row in **Gaps** (`gaps.get` / `gaps.set`, the workbook's `Gaps` sheet, the project file's `gaps`): the gap, why it matters, the assumption used meanwhile, a status as typed (open until decided, answered, closed, done or resolved). Considered and not done: ticking items by hand (goes stale), a status per product (the data already says), fixed status values (units write RFI numbers and names there). |
| D76 | **A workbook can be a folder: one file per sheet, CSV or Excel.** Some accounts have no Excel, and a piece of the work that is done (the AO, the ORBAT) is easier to hand over, check and keep as its own file. A folder is read as a workbook's sheets are (`adapters/files/sheet-folder.js` → `planWorkbook`): `<Sheet name>.csv` is that sheet, an `.xlsx` brings all of its sheets, and a CSV is read in place of the same sheet in a workbook beside it (the loose file is the one being worked on); two workbooks in one folder is refused. The same naming convention, columns, preview and apply: no second format to learn. Saved as a folder, the hidden `_data` sheet is `_data.csv`, so an edited CSV is told from what was written and ids are kept; CSV files alone (no `_data`) start a project with everything in them new. Numbers are read as a sheet would hold them; a long run of digits (a symbol code) stays text. Chrome and Edge write into the folder picked (File System Access); elsewhere the files are chosen with a folder input and saved as one zip. Considered and not done: a different layout per file type (JSON per product), and watching the folder for changes (a page cannot, portably). |
| D77 | **The area of interest starts as a rule of thumb the data can apply.** The unit's rule: the AO pushed out by the reach of the enemy's longest artillery. Both halves are already data (the AO outline; each ORBAT unit's equipment and the systems catalogue's ranges), so the app drafts it: `longestIndirectFire(orbats, systems)` names the system, its range and the unit holding it, and `bufferOutline(points, metres)` pushes the AO's hull out by that distance with rounded corners (`domain/area-of-operations.js`). The result is an ordinary line (a closed outline: a filled area would grey the map under it) labelled AOI in a layer `AOI`: it goes on slides, exports with the layers, and can be redrawn by hand; drafting again replaces it. The distance is a field, prefilled, because the rule is a start (air avenues, a reserve further back, or higher's AOI may widen it). Considered and not done: storing the AOI in settings beside the AO (a layer already does everything needed), and an exact buffer of a hollow outline (hollows nearer than the distance fill in anyway). |
| D78 | **Temperatures are shown and typed in °F or °C; kept in °C.** The unit is a matter of who is reading, not of the data: a per-browser choice (`adapters/ui/temperature-unit.js`, °F unless changed) that the weather board, the critical values and the weather slide follow, converting at the edge (`shownValue` / `keptValue` / `shownUnit` / `shownTemperatures` in `domain/weather.js`). Kept to two decimals of °C and shown to one of °F, so a °F typed comes back as typed (58 °F is 14.44 °C). Files, messages and the workbook's Forecast sheet keep °C (`temp_max_c`); the CSV reader already takes `temp_max_f`, `wind_mph`, `vis_sm`. Considered and not done: a project setting (it would put a display choice in the data and in every file format), and storing °F (two units in the data, and every rule would need to know which). |
| D79 | **The forecast is read as the source shows it.** The unit's weather page gives a table of periods at 0600 and 1800 with units in the cells (`17045.08 m`, `93%`, `26.99 in/Hg`), gusts as a range, `Trace` precipitation and the wind by compass point; retyping all that into clean numbers is the tedious step that invites mistakes. The CSV reader (`adapters/files/weather-csv.js`) now takes those cells as written: a trailing unit is dropped (the column name still says the unit), a range gives its higher end, `Trace` is 0 mm, a compass point becomes degrees, `0600` / `1800` are the two halves of the day. Dew point (`dewPointC`) and pressure (`pressureInHg`, kept as US pages give it) are new period values with no rating rule of their own. Considered and not done: reading the page or a screenshot directly (no stable format to rely on), and periods at arbitrary hours (the effects matrix is by half-day). |
| D80 | **The forecast is typed in from the weather page, row for row.** The weather page has no CSV export, so the forecast is typed by hand. The Weather board has a grid with the page's rows in the page's order (Temp Hi \| Lo, Weather, Winds, Gusts, Precipitation, Dew Pt, Humidity, Visibility, Pressure, Cloud Ceiling), a day per pair of columns (0600, 1800), and every cell typed as it reads on the page (`W 2 kt`, `3 - 17 kt`, `16407.03 m`, `27.41 in/Hg`, `58°F \| 44°F`). | A dash in Cloud Ceiling is no ceiling (UNL). The weather picture is a choice: a sky (sunny, partly cloudy, cloudy) is kept as no precipitation with the word in the notes; no cloud cover percentage is made up from it. The day's high and low go on both periods. 0600 is kept as the 0000–1200 period and 1800 as 1200–2400. An empty cell changes nothing. What is kept reads back in the page's form (visibility and ceiling in whole metres). Reading is in `src/adapters/files/weather-page.js`; the grid saves through `weather.import`. |
| D81 | **An order of battle has a strength.** A force at 45% is one number on the order of battle. Every unit's own equipment is reduced line by line: count × percent, rounded to the nearest whole number, never below 1 (3 → 1, 14 → 6, 2 → 1). | No unit and no kind of equipment disappears, so the result is close to the percentage, not exactly it; the panel says what it came to (21 MECH APC BDE at 45%: 245 of 535 items, 46%). The units keep their full-strength numbers, in the app and in the workbook, so the strength can be changed or removed without loss. The reduced counts are worked out where they are shown: `orbat.list { resolved: true }` gives them, and a unit placed on a COA (which holds full numbers) is reduced with its order of battle in `orbat.strength`. The number of subordinate units and the weapons' ranges are not changed. Set in the Orders of battle panel; not yet a workbook column. |
| D82 | **Labels can be hidden on the map, layer by layer.** In the Layers section each layer has a *Labels* checkbox beside *Map* and *Slides*, one more covers the selected COA's own units and graphics, and one the name on the area of operations (`aoLabel`). Off, units are drawn as the symbol alone, without their name and text modifiers, and graphics without their names. | It is a way of looking, not an edit: nothing is removed, and the choices are remembered per browser (`unlabelledLayers`, `mapLabels`) like which layers are shown. A layer being edited follows its own checkbox. Echelon and the other parts of the symbol code stay, since they are the graphic. The slide, overlay and file exports are not changed by it. (First built as one checkbox in the Map section; moved here the same day.) |
| D83 | **Range rings say what they are, by colour and caption.** Air defence is blue, indirect fires red, direct fires orange (sensors teal, other grey), the same on the map, the threat-model canvas, slides and exports (`WEAPON_ROLE_COLORS`). Each range carries a caption of what it is from and its reach, `1/7-21 · PLL-09 (122mm) · 18 km` (domain `rangeCaption`, on `coverageGraphics` as `caption` with `emphasis`): no box, in the range's colour, small and subdued for air defence and indirect fires, smaller and fainter for direct fires and the rest, so the picture is read from the units first. On the map the caption follows the layer's *Labels* switch (D82). The printed overlay draws the colours but no captions. | Asked for while reading the brigade's company-level model, where the rings could not be told apart. |
| D84 | **Range rings are switched by type of fires.** Four checkboxes (air defence, indirect fires, direct fires, sensors and other), each with its colour, in the Layers section and on the threat-model canvas (bottom left): one choice for both, kept per browser (`hiddenRanges` in the layers store, like the label switches). Off, those ranges and their captions are not drawn; the units and their weapons are untouched. Slides and exports draw every range. | A brigade at company level has too many direct-fire rings to read the air defence and fires under them. |
| D85 | **A threat model's units sheet has `higherFormation`.** `TM_<NAME>_units` gains the column a COA's units sheet already has: the unit this one is under. Naming a unit other than its order of battle's parent attaches it there for the model (D60: the gaining unit is (+), its own parent (-)); emptied on an existing row, it is its order of battle's again; left empty on a new row, it takes the order of battle's. The model already kept it (`modifiers.higherFormation` on a template unit); only the table could not say it. | Attaching each battalion's MANPAD platoon to a rifle company had to be typed in the table like everything else in a laydown. |
| D86 | **A Measure tool on the map.** A button under Snap. While it is on, clicks lay a path: each leg is labelled with its distance and its direction from true north (degrees and mils), the end with the total, and the control repeats the total and the last leg. Double-click or Enter ends a path (the next click starts another); Backspace removes the last point; Esc or the button clears it. Clicks snap as drawing does, and units and graphics take no clicks while measuring, so a path can start on one. It is drawn in its own pane above the units. Nothing is saved: a measurement is a reading, not a graphic (draw a line with an annotation to keep one). It turns off for picking and drawing and turns them off when it starts. The numbers are in the domain (`measure.js`), on the same sphere the map draws on. Map only: the threat canvas already has a scale and a metre grid. | Frontages, depths and ranges had to be read off the grid by eye while arranging a situation template. |
| D87 | **Avenues of approach and mobility corridors are graphics of their own, drawn as the MCOO draws them.** Two new line kinds. `avenueOfApproach` (workbook code `AOA`): its points are the path; it is drawn as a hollow arrow along it, its name inside, as wide as a twenty-fourth of its length each side (75 m to 1.5 km): the arrow's width is for reading, not a measurement. `mobilityCorridor` (`MC`): its two points are the width measured across the gap (first and last, if more); it is drawn as the corridor symbol (two shafts ending in open chevrons, the size of unit between them: `>-||-<`), lying along the corridor, at right angles to the measurement and through its middle, over the measured width as a fine dotted line; its text is its name and the width. The size comes from the width every time it is drawn, so dragging an end re-sizes it: division from 6 km, brigade from 3 km, battalion from 1.5 km, company from 500 m, platoon below (`CORRIDOR_SIZES` in `mobility.js`; the doctrinal table "Typical widths of mobility corridors", checked against the table the user supplied; the table stops at company, the platoon below it is the app's). A size typed in the corridor's `annotation` (XX, X, II, I, `...`, or its name) overrides the width and is then drawn, not written. The Measure tool keeps its last leg as a mobility corridor in the selected COA or layer (**Add as mobility corridor**), saying the size before it is added. Geometry is domain code on a flat plane through the first point, given back as lat/lng lines, so the map (COA graphics and layers) and the slides draw the same thing. Elsewhere they are still lines: the threat canvas, the printed overlay, and KML, GeoJSON and TAK exports carry the path or the width with the name (which for a corridor includes its width). | The MCOO's avenues were axis-of-advance arrows with widths typed as text; the unit wanted the doctrinal picture, and the size worked out from what was measured between the hills. |
| D88 | **Tactical tasks are graphics of their own, drawn as an overlay draws them.** Twelve line kinds (`src/domain/tactical-task.js`): `screen`, `guard`, `cover`, `block`, `fix`, `disrupt`, `delay`, `withdraw`, `counterattack`, `attackByFire`, `supportByFire`, `ambush` (workbook codes `SCR GRD COV BLK FIX DSR DLY WDR CATK ABF SBF AMB`). The first point is where the unit is or one flank, the last point where the task takes effect or the other flank; the symbol is worked out between those two in units of their distance, so it is sized by drawing it, with no size field. A counterattack is the avenue-of-approach arrow, dashed, along all its points. The letter (S, G, C, B, F, D, W, CATK) is written before the name unless the name already starts with it. Like D87: drawn on the map, in layers and on slides; exports to other systems and the threat-model canvas draw the plain line. Why line kinds and not a new shape: nothing else in the app (storage, sync, workbook, import, editing by handles) had to learn anything. The shapes were first drawn from memory of FM 1-02.2 (ATP 7-100.3 uses the same symbols in its figures); see D91 for the check. |
| D89 | **A placed model's zone grid can be switched off on the map.** The zones and lane lines of a situation template are ordinary graphics of the COA, told apart by their link key (`grid:zone:…`, `grid:lane:…`; `isGridGraphic` in `zone-grid.js`). One checkbox in the Layers section (`zoneGrid` in the layers store, kept per browser like the label and range choices) leaves them out of what the map draws. It is a way of looking: the graphics stay in the COA, the workbook, slides and exports. Also: an avenue of approach is an outline with no infill (the white wash hid the terrain under it). |
| D90 | **A line or area can be moved or turned as a whole.** A selected line or area has two grips besides its point handles: one at the middle of its points that moves them all by the same step over the ground, one above it that turns them round that middle. `src/domain/transform.js` (`centroid`, `movePoints`, `rotatePoints`) works on a flat plane through the pivot, so the shape keeps its size and angles; the result is saved as an ordinary `graphic.update` of `points`, so undo, sync and the workbook need nothing new. The move grip does not snap (it is not a point of the graphic); the turn grip snaps its angle from the pivot like any handle. While dragging, the outline follows; a symbol drawn from the points (a task, an avenue's arrow) is redrawn on release. |
| D91 | **A battle position is a symbol; the task symbols were checked against renderers of the standard.** `battlePosition` (workbook code `BP`) joins the kinds in `tactical-task.js`: its two points are its flanks, left then right as the defender faces his front, so the front is to the left of first-to-last; it is an oval a fifth as deep each way as it is wide, with the size of its unit (read from `annotation` like a mobility corridor's: I, II, X, XX, `...`) marked on the front edge, as the user described it from the manual. The size is typed, not worked out: unlike a corridor, a position's width does not say who holds it. The D88 shapes were compared with the geometry code of two open-source MIL-STD-2525 renderers (spatialillusions/milgraphics, missioncommand/mil-sym-ts), because FM 1-02.2 could not be reached from the build environment: block, attack by fire, support by fire and counterattack matched; screen/guard/cover (letter on both arms), disrupt (proportions), fix (zigzag), delay/withdraw (no tail after the half circle) and ambush (six strokes) were corrected. `taskSymbol` now also returns `dots` and `alsoAt`. One difference left on purpose: mil-sym-ts puts a battle position's echelon on the polygon's bottom segment; here it is on the front edge. |
| D92 | **A Deselect button on the map.** `deselect-control.js` clears the map's two selections (the unit, the graphic) and is disabled when both are empty. Esc already did this for a graphic, but nothing on screen said so, and a touch or mouse-only user had no way out of a selection. The selected COA or layer is not a selection in this sense and is left alone. |
| D93 | **A slide follows the map's view choices.** `asShownOnMap(coa, layersStore)` in `layers-store.js` builds the COA for the picture: layers that are marked for slides *and* shown on the map; the COA's zone grid only when on; graphics whose names are off marked `noLabel`; and a `view` (`unitLabels`, `rangeShown(role)`) that `layoutSlide` honours. With names off, units are rendered as the symbol alone, as on the map. `layoutSlide` takes `versionOf` so the version printed is still that of the whole COA with its slide layers: hiding something for a picture does not make it a different version. A checkbox under Slides (PNG), on unless changed (`slidesAsOnMap`), turns it off. Not for the printed overlay (it has its own weapons choice and is a record to trace from) or the data files (they are the data, not a view). |
| D94 | **The order of battle as a line chart on a slide.** The Orders of battle section exports the chosen order of battle as a PNG slide: each unit's symbol under the one named as its higher formation, joined by lines, with the project's marking and slide shape. Subordinates stand in a row under a bar; the lowest level shown is stacked as a ladder under its unit so a company's platoons take one column; the unit the chart starts at always gets a row. The chart can start at any unit that has subordinates and show 2, 3, 4 or all levels (remembered per browser); a note says how many units are shown of those under the start. It is one slide, shrunk to fit: the status says when it is too small to read. The symbols are the units' own (same renderer as the map); nothing is stored. A brigade of 180 units does not fit on one slide at every level; the levels and the start point are the user's way to cut it. Splitting over several slides automatically was left out until asked for. |
| D95 | **One Map layers section; every layer split into parts.** Everything drawn on the map is listed in one section: the selected COA (units, names, zone grid, range rings, its graphics by kind), the project layers, the area of operations, the base map and grid, the photo underlay. The separate Map section is gone. Each layer and the selected COA is split into *parts* by what is in it: what the terrain draft made by its class (restricted terrain, water, roads), everything else by kind (avenues of approach, NAIs, phase lines). A part is a tick box; unticked, those graphics are not drawn on the map or on PNG slides (D93), and the terrain legend names only what is drawn. The selected COA's units can be switched off too (with their range rings), for a picture of the ground alone. All of it is a way of looking, kept per browser: nothing is stored in the work, the workbook is unchanged, and no layer has to be organised by hand. Chosen over layers inside layers (a group field on each layer, or names with a slash): those need a new column in the workbook and upkeep by the user, and Excel sheet names cannot hold a slash. Not done: the printed overlay and the data exports still carry everything. |
| D96 | **A Delete button on the map.** Beside Deselect, under Measure: it removes the selected unit or graphic, exactly as the Delete key does (one undo step; the note says Ctrl+Z brings it back), and is greyed out when nothing is selected. `mountDeselectControl` takes an optional `onDelete`; `mountKeyboardShortcuts` returns `removeSelected()` so the key and the button share one path. The Delete button in the Lines & areas editor stays. Added because the key and the editor's button were easy to miss when working on the map. |
| D97 | **Threat model: labels on white, and a slide that shows the template as the canvas does.** `symbol.preview` takes `labelMask` (true or false); the renderer then draws milsymbol's box behind the label and modifiers (`infoBackground`, white). The threat canvas and the template slide ask for it; the map and its slides do not (labels there can already be switched off, and a box would hide ground). The box belongs to the unit's own symbol, so it can cover part of a neighbour drawn earlier: accepted for now. The template slide (`layoutTemplateSlide`) draws the zone grid (cells, zone names in a gutter left of the grid, lane names in front) and takes `rangeShown(role)`: the canvas's range choices (D84), which also set what the slide fits to. |
| D98 | **Threat model labels and their white box are view choices.** Two tick boxes on the canvas beside the range choices: *Labels* (`template-labels`) and *White behind labels* (`template-masks`, greyed out when labels are off). Kept per browser in the layers store (`templateLabels`, `templateMasks`), like the range choices (D84); nothing in the project changes. Labels off draws the symbol with its (+)/(-) only. The template slide follows both. |
| D99 | **Map tools are one icon bar.** Fit, Snap, Measure, Deselect and Delete were text buttons of different widths. Each is now a 30 by 30 icon button like Leaflet's zoom buttons (`tool-button.js`: `toolFace(button, icon, name)`), the controls joined into a strip. The tool's name stays the button's text (hidden until hover or keyboard focus, shown beside the button) and its `aria-label`; the native `title` is dropped so two tips do not overlap. A tool's panel (Snap, Measure) opens to the right of the bar. Icons are inline SVG paths in the code: no icon font or image files. |
| D100 | **The label mask is a white edge round the letters, not a box** (changes D97). milsymbol's `infoBackground` box belongs to one unit's symbol and so covered neighbouring symbols where units are close: units looked missing. `labelMask` now adds `stroke="#ffffff" paint-order="stroke"` to the symbol's text elements (the renderer edits the SVG; milsymbol's own text outline is not written to SVG). Same option, same tick box; nothing but text is painted white. |
| D101 | **Copying units in an order of battle.** `src/domain/orbat-copy.js`: `copyOrbatUnits(units, unitId, { find, replace, withSubordinates })` copies a unit and everything under it (by higher formation), replacing a piece of text in every name and in the higher formation of the units below the top; the top copy stays under the same higher formation. Because units are matched by name everywhere (D56, D60), a copy that keeps its name, or takes one already used, is refused and nothing is saved. Copies are placed after the last unit copied and get new ids. The view's *Copy* form shows what would be made before saving; it saves through `orbat.update` like every other change, so there is no new message. |
| D102 | **A new order of battle unit starts from the last one saved.** The add-unit form takes its symbol, higher formation, quantity, unit type and own equipment from the unit last saved in the view (added or edited). Not carried: the name (it must be unique), staff comments and the HVT mark (they belong to one unit, and an HVT mark carried silently would be wrong more often than right). Held in the view only: not stored, gone on reload. |
| D103 | **The workbook's sheets can be edited in the app (the Sheets workspace).** Where there is no spreadsheet program, the tables could only be edited as CSV in Notepad. The grid holds the rows a saved workbook would hold (`workbookSheets` of the open project); edits are kept in the view as drafts and, on *Check and apply*, are read by the same `planWorkbook` → `previewPlan` → `applyPlan` path as a workbook edited in Excel, applied to the open engine with no restart. So there is one set of rules, problems and previews for edited sheets, wherever they were edited; the grid adds none of its own. The `id`/`unit_id` columns and the Weapons sheet (which the plan does not read) cannot be typed in. A sheet changed in the app while a draft of it is open is said so before applying (the draft wins). Not done: adding a new sheet from the grid, multi-cell selection, column sorting and filtering. |
| D104 | **A slide can be exported as PowerPoint objects, first for the order of battle chart.** A PNG slide cannot be rearranged; staff rework charts in PowerPoint. `src/adapters/export/pptx.js` turns the same display list the PNG is painted from into one `.pptx` slide: `image` → a picture with the SVG (`asvg:svgBlip`) and a PNG fallback, `text` → a text box, `rect` → a rectangle, two-point `path`/`line` → a line, longer paths → a freeform. No library: the package is written with the app's own zip writer; checked by opening an exported file with LibreOffice and python-pptx. Identical symbols share one stored file but are separate pictures. Text halos and clipping are not carried. Because it works on any display list, the threat model and COA slides can use it later. |
| D105 | **A threat model unit's editor lists its equipment, and an item can be attached to another unit.** Man-portable systems (MANPADS, ATGM, grenade launchers) are held by a weapons platoon but fight attached to the companies; the template had no way to show or change who holds them. `moveEquipment(units, fromId, toId, name, count)` (`src/domain/equipment.js`, pure) moves a count of one item between two units' `details.equipment`; the editor (`template-editor-view.js`) lists each item with the catalogue ring it brings (`matchSystem`) and saves the move through `threat-model.set-template`. Rings follow because they are worked out from equipment (D63). It changes the template shown (the formation, or a play), not the order of battle. Also: equipment text now takes a comma after a count as a separator. |
| D106 | **Units to place: an order of battle as a list to click onto the threat model canvas.** Adding units meant choosing a cell, then a unit, in two drop-downs of the Zone grid panel, one at a time. The new panel (`unit-tray-view.js`) lists the order of battle; a click arms a unit and asks the canvas picker for the next click; the unit is added in the cell under the click (`cellAt(grid, point)`, `src/domain/zone-grid.js`; slot last, so the grid lays it out) or at the point where there is no grid, through `threat-model.set-template`. The next unplaced unit is then armed. A unit counts as placed when the template has a unit of its name (the rule the task organisation uses, D60), so one cannot be placed twice. The Zone grid panel's own *Add to cell* stays. |
| D107 | **Symbol size is a view choice, one for the map, the canvas and the slides.** Symbols were a fixed 40 px on the map and slides and 36 px on the canvas, small on a wide area. `symbolScale` (75 to 250%, `SYMBOL_SCALES`) is held in the layers store as a per-browser preference, like the label toggles: it is how the analyst looks at the picture, not part of the project, so it is not in the workbook. `createIconCache` multiplies the size (within the renderer's 10 to 200 limit) and keys its cache by it; the map's marker look includes it so markers are redrawn. Slide exports multiply their symbol size by the same figure so the slide matches the screen. The ORBAT chart fits its symbols to the slide and ignores it. |
| D108 | **The legend on a map slide is optional.** With many units the legend box covers ground the analyst wants seen, and a slide for a briefing that already names its units does not need it. `layoutSlide` takes `legend: false` and returns the slide without the legend items, nothing else changed; the Export section's *Include the legend* tick (pref `slidesLegend`, on by default) sets it. |
| D109 | **A map slide can have the topographic map or imagery under it.** Slides drew a plain grid whatever the map showed. `src/adapters/export/basemaps.js` is now the one list of tile services (`BASEMAPS`), used by the map and by slides; `tilesFor` gives the tiles covering the slide's frame at the zoom nearest their own size (at most about 70), and `layoutSlide({ basemap })` puts them first inside the map clip as `image` items with an `href`, drops the grid lines, keeps the edge labels (with a halo) and adds the credit OpenStreetMap asks for. The painter loads them with `crossOrigin = 'anonymous'` so the canvas can still be saved; a tile that fails is skipped and counted, and the export says so rather than failing. Default stays *Plain grid*: it works offline and on a network that blocks the services. The photo underlay is still not drawn on slides. |
| D110 | **A frame can be turned, and slides carry a north arrow.** A defence placed along 250° was drawn north-up on its slide, sideways to the threat model it came from. The frame gains an optional `rotation`: the true bearing at the top of the slide (0 to less than 360; 0 is not stored, so old frames are unchanged). It is part of the frame, so it is saved, synced (`rotation` appended to the compact key list) and shown on the map as a turned outline with its top edge solid. `layoutSlide` turns every map position about the frame centre in Web Mercator; symbols and text stay upright; background tiles are drawn turned (the tile set covers the corners); a turned plain grid has slanted lines and no edge labels. *Turn to the threat model* copies `coa.source.bearing` (the direction the model was placed along, which is up on its canvas) into the COA's **own** frame, because turning the shared frame would turn every COA. Setting a frame again from the view keeps the turn. The north arrow (`northArrow`, on by default, pref `slidesNorthArrow`) sits top-left, or top-right when the legend is top-left. Not done: the map itself is not turned, so the frame is set north-up and then turned; the at-scale overlay export is not turned. |
| D111 | **The frame is moved and sized on the map, not only taken from the view.** The frame could only be set to the largest box in the current view, so adjusting it meant panning and zooming the whole map and setting it again. The outline now carries two draggable handles (Leaflet markers): the centre moves it (`frameMovedTo`), the bottom-right corner sizes it about its centre so the edge passes through the pointer (`frameSizedTo`, in the frame's own turned axes, shape kept). The outline follows the drag; the frame is saved once on release, to the COA's own frame or the shared one (`saveFrame`). *Larger* and *Smaller* scale by 1.1 for small steps and for touch. There is no handle to turn the frame: the bearing is typed, or taken from the threat model (D110). |
| D112 | **Wire and mines are graphic kinds with their own marks.** A defence's obstacles could only be drawn as plain lines and areas. `src/domain/obstacle.js` adds `wireObstacle` and `concertina` (lines), `minefield` (area) and `mine` (point) to `GRAPHIC_KINDS`. Their marks (eight crosses, twelve loops, rows of filled mines of one size over the field, along its long axis; only whole mines inside the outline) are worked out in flat metres by `obstacleMarks`, sized to the obstacle and not to the screen, so one function serves a threat model's metres and, through a plane at the first point (`obstacleSymbol`), the map; `symbolLayers` now draws them in both spaces, and both slide layouts add them as `graphic-obstacle` paths. Obstacles are green whatever the side (`graphicColor`) and never dashed (`isDashed`, which replaces the scattered `side === 'hostile'` checks): on an overlay a dashed obstacle reads as planned. Simplified from the standard: one wire mark and one concertina mark (no single, double or triple strand), one mine mark (no antitank or antipersonnel), no planned or fenced variants; say which in the name. Exports to other systems (KML, TAK, NVG) and the at-scale overlay keep the plain geometry. |
| D113 | **The legend's rows are chosen by the analyst and kept with the project.** The legend listed every unit and every terrain class, or nothing (D108); it could not explain a drawn line. `settings.legend = { hidden: string[], added: { text, color, mark }[] }` (absent when nothing is customised; `parseLegend` in `src/domain/settings.js`). Rows are hidden by their **text**, not by unit id: the same unit has a different id on each COA, and the briefer thinks of the name. Added rows are a mark (`line`, `dashed`, `area`, `point`) in a colour and a text, drawn after the units and terrain on every map slide. It is a project setting, not a browser preference, because the slide is a product: it goes in the project file and so in the workbook's `_data`. `layoutSlide({ legendOptions })` applies it; `legendRowTexts` gives the Export section its list. Not done: reordering rows, a unit symbol as an added row, a legend per COA, and the threat model slide (which has no legend). |
| D114 | **The panel follows the work, and groups fold.** The panel had grown by accretion: Unit types and Systems sat at the bottom, far from Orders of battle and Units that use them, and long sections (Export) showed every group at once. | Sections are ordered as the work goes: Workbook, Process, COAs, Layers, Terrain, Orders of battle, Unit types, Systems, Units, Lines & areas, Event matrix, Export; then the threat and weather sections. Every `fieldset` with a `legend` in the panel folds on its legend (`collapsible-groups.js`, one observer on the panel; views are unchanged). State is a per-browser preference (`foldedGroups`, keyed section:legend text); a fixed list of seldom used groups starts folded. Folding only hides: controls stay in the DOM and keep their values. |
| D115 | **Twelve more task symbols, and one switch for task letters.** The tasks of D88 had block, fix and disrupt but not turn, the fourth obstacle effect, nor the common enabling tasks. An effect symbol is the task symbol without its letter. | `tactical-task.js` gains `turn`, `canalize`, `contain`, `breach`, `bypass`, `clear`, `penetrate`, `isolate`, `secure`, `occupy`, `retain`, `seize`: line kinds drawn between first and last point like the others, so every adapter that knew tasks draws them unchanged; compact values appended. Their shapes are the standard's forms in fixed proportions (the standard gives three points to several); not checked against the manual or a renderer, unlike D91's. Effects are not separate kinds: the letter is part of the symbol, so names and letters have a per-browser switch each (`taskNames`, `taskLetters` in the layers store; `labelOn(graphic)`, `asLabelled(graphic)`): names off leaves the letter alone on every task but a battle position, letters off draws the effect, on the map and on slides *as the map shows*. Not per graphic: an overlay is read one way. As before, a threat model's canvas draws a task as a plain line. |
| D116 | **A map slide's grid is chosen: latitude and longitude, MGRS, or none.** Slides carried only lines of latitude and longitude; the products are briefed in MGRS, and a slide over imagery may want no grid. | `layoutSlide({ grid })`: `'latlng'` (default, unchanged), `'mgrs'`, `'none'`. The MGRS grid comes from `mgrsGridLines` (the map's own, D43), at the closest of 100 m, 1 km, 10 km, 100 km that keeps lines 45 px apart at 1080 high; lines are paths (`grid-mgrs`), since they bend and each zone has its own; numbers where a line meets the bottom or left edge; 100 km squares named, or the centre's square at the top of the map. The choice is a per-browser preference (`slidesGrid`), like the background (D109): a way of exporting, not project data. Threat model and weather slides are unchanged. |
| D117 | **Shaded relief goes under the base map, which has an opacity.** Imagery shows what is on the ground but not its shape; the relief shows the shape. | `basemaps.js` gains `RELIEF` (USGS shaded relief, the host already allowed), `BASE_OPACITIES` and `backgroundOf(key, { relief, opacity })`. On the map the relief is one more tile layer below the base (z-index), and the tile base layers take the opacity; two per-browser preferences (`reliefUnder`, `baseOpacity`). A slide's `basemap` may carry `opacity` and `under`; the layout draws `basemap-relief` tiles first and the map over them with `alpha`. One opacity for the base map, not one per layer: project layers and units keep their own switches. With no base map the relief is the background. |
| D118 | **The Sheets grid validates as you type, with the workbook's own rules.** Typing rows is the fastest way to build a COA once known, but a wrong code or name was only found on *Check and apply*, and the values a column takes had to be remembered. | Two additions, no new rules. The grid runs `planWorkbook` on the drafts shortly after each edit and marks its problems in their cells (what *Check and apply* would say). `sheet-choices.js` (`columnChoices(sheet, column, sheets)`) lists what a column takes from the sheets themselves (unit types, units to be under, order-of-battle names, kind codes by sheet shape, sides, index values), offered through a `datalist` on the cell editor: suggestions, not a restriction, so the plan stays the one judge. Not done: Excel data-validation written into the saved .xlsx. |
| D119 | **The folder of files is the field desk, and it keeps a log.** A folder with one file per table is the analog model made literal: who owns which file is the division of labour, and it is plain to a new user in a way sheets in one workbook are not. | The folder of D76 is named the field desk in the interface. Saving into it writes only the files whose text differs (`file-access.saveFolder`), and `desk-log.js` appends a row per changed file to `LOG.csv` (when, file, new or changed, rows before and after, added and removed, by comparing lines). The log is write-only for the app and optional: no state depends on it, so it can be deleted, and it cannot say who (the browser does not know). `_data.csv` and the README are not logged. Not done: a start screen that offers a new desk first, logging edits made outside the app when a desk is opened, systems as a file of the desk. |
| D120 | **Systems are a sheet.** The catalogue that gives units their range rings (D63) was the one table that could only be typed in the panel or brought in by its own CSV, yet it is on the path of every COA with ranges. | `Systems` joins the workbook (`SYSTEM_COLUMNS`: name, role, maxRange, minRange, arc, id), written from `project.systems` and read like Types: a row without an id adds, a changed row updates, a missing row removes (`system.create/update/delete`), previewed first. Ranges are read by the catalogue's own reader (metres or km). A workbook saved before has no such sheet and loses nothing. |
| D121 | **Settings are a sheet, and the look travels with the work.** Settings were changed in scattered controls, and the look (symbol size, labels, base map, what slides carry) was kept per browser, so the same desk looked different on two machines. | `Config` (`config-sheet.js`): rows of setting, value, what it does. The classification marking is the project's (changed through `settings.update`, previewed). The look is the browser's preferences: written from them on save (`lookFrom`), and read on open into them before the app restarts (`plan.look`, not an edit: it never makes a workbook dirty or blocks on a preview). A row left empty or missing keeps the browser's own. Not here: the slide frame and legend rows (drawn on the map, kept in `_data`), and per-layer switches. A look changed in the Sheets workspace is stored at once but shown when the workbook is next opened. |
| D122 | **The desk's data file is named for what to do with it.** `_data.csv` reads like one more table to a new user, and editing it breaks the desk. It cannot be made much smaller: it is the project, and how an edit is told from what was written. | `sheet-folder.js` `DATA_FILE = '_do not edit (app data).csv'` for the `_data` sheet in a folder; `_data.csv` is still read, and passed over when the new file is beside it. The sheet in an .xlsx stays `_data` (hidden there). The log does not record it. |
| D123 | **A start screen.** A new user met an empty map and a panel of sixteen sections, with the file choices folded away in the first of them; nothing said the work lives in files. | `workbook-view.js` shows a `Start` dialog when mounted with `welcome` (`main.js`: no recovery copy, or only the untouched blank): New field desk (the blank project saved as a folder at once, `saveFolder({ as: true })`), Open field desk, Open workbook, or close. Shown once per opening of the app, never after a restart or when there is work to resume. The tutorial's entry will go here. |
| D124 | **A COA's control measure sheets are always there.** From an empty desk a COA had a units sheet but no line, area or point sheet until one was drawn on the map, so control measures could not be typed from the order. | `workbookSheets` writes `_line`, `_polygon` and `_point` for every COA (not a layer; `_ring` only when it has rows: rings come from systems). |
| D125 | **A symbol in plain words.** Found by building a COA from an empty desk in tables only: every new unit or type needed a 20-digit symbol code, which nobody types and a cell has no picker for. | `domain/symbol-words.js` `symbolFromWords`: a fixed list of sides, kinds and sizes and `hq`, to a MIL-STD-2525D land unit code; no guessing, an unknown word is a problem naming it. `workbook.js` `readSheet` reads it in any `sidc` column (one problem per symbol cell); `sheet-choices.js` offers common ones. The code is what is stored and written back. Not covered: equipment and other symbol sets, modifiers beyond rocket: use the picker or a code. |
| D126 | **Task and purpose are columns of a COA's units.** A completed COA has a task and purpose for every unit, and the units sheet had nowhere to type them but free text. | `UNIT_COLUMNS` gains `task`, `purpose` after `equipment` (ORBAT rows still paste into columns A to I). No new field: `domain/task-purpose.js` reads and sets the line D68 already writes at the head of `details.notes`; the task goes beside the symbol (`staffComments`) when it is 50 characters or fewer and nothing else is there, and follows a changed task. Not on ORBAT sheets (an order of battle has no task) and not a new stored field, so the compact encoding and the import schema are unchanged. |
| D127 | **An entry form above the grid.** A grid of bare column names asks a new user to know what each takes; a form can say it, with an example, and still leave the table in view as the thing being built. | `files/sheet-form.js` (pure): `formFields(sheet, header)` gives each column a title, an example, what it is, what it takes and whether it is needed (not the app's own columns); a test reads a row of the examples through `planWorkbook` so an example can never be one the sheet refuses. `sheets-view.js` draws it over the grid (at most half the height), validates a filled form as one more row with `session.planSheets` and adds it to the draft only when that row has no problem; mistakes go under their boxes. No second set of rules: the form is another way to type a row. Equipment keeps its one written form, `NAME xN`. |
| D128 | **Sheets is four fixed panes: form, preview, sheet, terminal.** Speed comes from the eyes not having to hunt: each thing is always in the same place, the screen always shows the state, and what has a known set of answers is a list. Form top left, a picture of the row top right (the symbol for a unit, the shape for a line or area, the ring for a system, else its cells), the sheet bottom left, a terminal bottom right with the command line under it. A command is the form on one line (`add label=1/A type=Tank platoon mgrs=…`), with `go`, `set`, `clear`, `apply`, `undo`, `discard`, `zoom`, `sheets`, `help`; Tab finishes a word from the sheet names, columns and list values; Up and Down bring commands back. Every button and the sheet list write their command in the log, so clicking teaches typing. A refused row is said in the log with its reason and nothing is added. Alt+1/2/3 go to form, sheet and command line, `:` in the grid goes to the command line, Alt+Z gives a pane the whole space. Narrower than 900 px the preview is a strip beside the form and sheet/terminal are tabs; narrower than 560 px all four are tabs; the command line is always there. Parsing, completion and the preview's content are pure modules (`sheet-command.js`, `sheet-preview.js`) so a text-only front end can reuse them. The map screen is unchanged. |
| D129 | **Vim keys are a tool switched on in the terminal.** `vim on` gives the sheet vim's keys; `vim off` takes them away; `vim` alone says which and lists them. Off is the default, so a new user who presses a letter still types in the cell. On is kept for that browser and shown as VIM beside the command line, with any half-typed key (`VIM 5`, `VIM d`). The keys: `h j k l` and `w b` move (a number first repeats), `0 $` row ends, `gg G` and `12G` rows, `i a` type keeping the text, `c s` type from empty, Escape while typing keeps the text, `x` empties the cell, `dd` deletes the row, `o O` add a row, `u` undo, `/` search from the command line, `n N` next and previous match, `:` the command line. A letter that is no command does nothing. Arrows, Enter, Tab, paste and the buttons are unchanged. `find TEXT` and `/TEXT` work in the terminal with vim on or off. Reading keys and searching are a pure module (`sheet-vim.js`). Not done: visual selection, yank and put, repeat (`.`). |
| D130 | **The tutorial is a folder beside the app.** `tutorial/` holds `tutorial.js` (the lessons, as data), `practice-order.html` (an invented order to work from) and a README. With the folder there the start screen offers Tutorial and the terminal takes `tutorial`, `tutorial off`, `next`, `back`, `lesson N`; without it the app is the same less the tutorial. A page opened from a file cannot read a file by name but can run a script, so the folder is found by loading `tutorial/tutorial.js`, which sets `window.COA_BUILDER_TUTORIAL`. The lessons are shown one step at a time in a bar above the panes of Sheets: what to do, the command to type (a button puts it in the command line; Enter is the learner's), and a tick when the sheets show it done. How a step is known to be done is data too (`shown`, `ran`, `sheet` with `row` or `rows`, `applied`, `all`), so a unit rewrites the lessons for its own order in Notepad; a file with a mistake is refused with the lesson and step named. The shipped lessons go from nothing to a completed COA in about 25 minutes: weapons, kinds of unit, a COA, seven units with task, purpose and grid, a phase line, an engagement area and a checkpoint, then the map. The place reached is kept per browser. The tutorial works in the open workbook and says so when that workbook already has work in it. A test reads the shipped folder: every command is one the terminal reads, and every fact typed is in the practice order. Not done: a user guide; lessons for the threat model, weather and the slides. |
| D131 | **The form writes the command; four quadrants; screens like desktops; a router's command line.** (Changes D128.) A form and a function call are the same thing shown two ways, and the app now shows it: the form is top left with the command line directly under it, and as a box is filled the line is written (`add name=Tank gun role=direct`); a line typed there fills the boxes as it is typed. A refused line comes back to be corrected in either place. The default is fixed: form top left, command line and its history bottom left (newest first, under the line, as on a Bloomberg panel), picture of the row top right, sheet bottom right, the halves equal. Narrow windows no longer rearrange the panes by themselves; instead the screens go round like desktops: 1 all four, 2 input (form, command line), 3 data (picture, sheet), 4 command line, 5 form, 6 sheet, 7 the map. Alt+] next, Alt+[ back (back from 1 is the map), Alt+1 to Alt+7 by number, `view N`; the same keys come back from the map. F6 goes round the panes. (The Super key belongs to the operating system; a browser cannot have it.) The row and edit actions are menus in the bar (Row, Edit, View), each item saying the key or command that does the same; Check and apply stays a button because it is the one action that commits. The command line reads as a router's: a word cut short is read where no other starts the same (`g sys`, `disc`, `lab=`), an ambiguous one is named with what it could be, Tab finishes the word, and `?` lists what can come next without running anything. The research (reports/Terminal style interface design lessons.md) advised keeping frequent actions visible; menus were chosen by the owner for the bar, with the key hints as the mitigation, and are to be judged in use. Not done: letting a user rearrange the quadrants; value abbreviations on Enter. |
| D132 | **In Sheets, Tools is a menu in the top bar and the data has the whole width.** The main screen is for the data in the moment: form, command line, picture, sheet. The Tools panel no longer stands beside it. The Tools button in the top bar opens a menu of the sections that belong to the screen (Workbook, Process, Unit types, Systems); the one picked opens over the left edge and is closed by its button, Escape, or a click on the screen. The Process list's Go still opens the section it names. Beside the map, the threat canvas and the weather board the panel is docked as before, for now: those are to become their own sets of full screens, each with its own tabs, for the work that has many options (building the MCOO and terrain, exports and slides, the CSV field desk), so that the options are laid out on the screen instead of stacked in a side panel. That is direction, not built. |
| D133 | **Modes give the tools of one production cycle; Sheets is where the work is done; each step of the guide is touched once.** The top bar is Sheets, MCOO, Weather, Threat models, Map, Export. MCOO and Export are not new screens yet: they are the same map with only that work's sections (a part's `data-workspace` may name several modes; one CSS rule per mode hides what does not name it). Tools is a menu in every mode (sections of the mode, and hide/show the panel); the panel stays docked beside a canvas, because map work goes back and forth between the two, and floats only over Sheets. Each Process item carries `sheet` (a name, or a prefix ending `_`) and/or `mode` + `section`; Go opens the sheet when the workbook has it, else the mode's section. 13 of 16 items are a sheet; area of interest, terrain and NAIs are a screen because they are drawn. With a workbook the app starts in Sheets. | Owner: modes are for tools specific to a production cycle; sheets are where most work happens; one sheet change or one screen change per step. Full-screen tabbed screens for MCOO and Export come later. |
| D134 | **Weather from a location: NOAA's forecast by request, light data by calculation.** The forecast comes from api.weather.gov (`/points/{lat},{lng}`, then that grid square's hourly data), read into the existing half-day periods keeping the worst hour of each; it is asked for only when the button is pressed, and `connect-src` allows that one host. Light data (BMNT, sunrise, sunset, EENT, moonrise, moonset, illumination) is calculated in the domain (`light.js`, low-precision almanac series), not fetched: it then works offline, outside the United States, and for any dates. BMNT/EENT are nautical twilight (sun 12° down); illumination is the moon's lit fraction at 2400 local. Times are local at one UTC offset for the whole run (the point's own zone when NOAA names it). Both go in through `weather.import` (merge). | Owner asked for NOAA data and illumination by location. The app runs from a file on networks that may block sites, so the part that can be calculated is calculated; the NOAA service has no light data and covers the US only. Checked against published sunrise/sunset and moon phases; the NOAA reader is tested on answers in the documented shape, not yet against the live service. |
| D135 | **Weather is worked in the Sheets quadrants and drawn a strip per day; the terminal is one box that fills its quadrant.** The Forecast and Light sheets use the same four quadrants as every sheet; their Picture is the whole forecast, a strip per day: a day track (0000–2400) and a night bar (1200 to 1200 the next day, so the night of that day and the morning after are one bar), with the moon drawn where it is up and as bright as its illumination. `weather-picture.js` (pure) works out the days from the sheets' rows or from a forecast; `weather-strip.js` draws them, in Sheets and on the Weather board. The terminal keeps the line on top (under the form that writes it), newest result first, in one bordered box. | Owner: weather follows the Sheets format, with a per-day graphic like the ATP's and an illumination bar for the night into the next morning; the terminal looked like a single line. The PNG weather slide is not changed yet. |
| D136 | **Sheets is the one screen; the other boards are visuals in its Picture quadrant.** With a workbook (`data-home="sheets"`) the mode switch is hidden and the map, threat canvas and weather board are moved into the Picture pane, chosen by folder tabs (Row, Map, MCOO, Threat, Weather, Export). `data-workspace` stays what it was underneath (which tools and which board), so the tools, the guide's Go and the pickers work unchanged; only the layout is one. Screen 7 is now `picture` (the Picture pane alone: any visual, expanded); `view map` still goes there. The tools panel always floats over the left edge and does not close on a click in the Picture pane, since map work goes between the two. Bars are low and the tabs are folder tabs; each quadrant has a colour. Without a workbook (the tests' bare shell) the old mode switch and docked panel remain. | Owner: fewer menus and a linear way to learn: one tab, and expand the map or another visual from it; lower menus, folder tabs as on a Bloomberg terminal, more colours. Supersedes the top-bar modes of D133 (their tool sets remain, as tabs on the picture). |
| D137 | **The tools are folder tabs on the Form quadrant; the top bar is logo, workbook, sheet.** With a workbook the panel element is moved into the Form pane and shows one section at a time, the one whose tab is picked (`Row` is the add-a-row form). The tabs are the sections of the current visual's mode, so they change with the Picture's tab. The Workbook section moves into a drop-down on the workbook's name; the sheet bar (sheet, Row/Edit/View, Check and apply) moves into the top bar, so there is one bar. Tools that only change what is shown (map layers, export, the guide) are tabs there too, so that nothing is left for a separate Tools menu. | Owner: the rule is that an action which changes sheet data shows its form in the Form quadrant, as folder tabs in the style of the Picture's; Tools goes; the top bar reads logo, workbook or field desk, sheet. Supersedes the Tools menu of D132/D133 and the floating panel of D136. |
| D138 | **Unit types, Systems and Critical values are not tabs; Forecasts is a tab only on the Forecast sheet.** `toolTab(section, sheet)` in `mount-ui.js` decides: `NOT_TABS` never show; a section in `SHEET_TABS` shows when its sheet is the one up (in any visual, and opening it does not change the visual); the rest follow the visual. The Sheets view passes the sheet shown to `tools.list(sheet)` and redraws the tabs when the sheet changes. | Owner: those three are not needed; the forecast tab should only show when the forecast sheet is up. Unit types and systems are edited in the Types and Systems sheets. Critical values got a sheet of their own in D139. |
| D139 | **Critical values are a sheet: `Critical values`, one row per rule.** Columns `name, group, factor, amber, red`; rows of one name are one set (as forecasts are rows of one `forecast`). `planWorkbook` gives `criteria: { added, changed, removed }`, checked with the domain's `parseCriterionFields`; `applyPlan` sends `weather-criterion.create / update / delete`. Values are in the stored unit (°C for temperatures, as the Forecast sheet's `temp_max_c`). A renamed set is a removal and an addition. No example sets are written into a new workbook. | Owner: if critical values are data, they are a sheet. With the Critical values tab gone (D138) they could not otherwise be edited with a workbook open. |
| D140 | **The form, the command line and the sheet show the same row as it is written.** `paintDraft()` in the Sheets view writes the form's values into the grid's "+" row (`tr[data-draft-row]`, yellow) whenever the form changes (which a typed command line also does); it is a picture only: nothing is in the sheet until the row is added. | Owner: the app is a loop of input, then see what it will be; the three ways in should each show in the others. |
| D141 | **The app is one loop: a sheet, its form, its picture.** (1) `pictureOf(sheet)` in `mount-ui.js` gives each sheet one visual (map, threat, weather, row); the Sheets view has no visual tabs when it is given. `focusOn` narrows the map to what the sheet draws: `layers.setFocus(ids)` (not kept; `null` when expanded) and the selected COA, found by the sheet's code in the COAs / Threats index sheets; the map is fitted when the thing changes. (2) `sheetGroups` (`src/adapters/files/sheet-groups.js`): the drop-down lists groups, `[data-sheet-tabs]` on the Sheet quadrant the sheets of one; layers always write `_line`, `_polygon`, `_point`. (3) `editable()` given to the map and graphics layers: with a workbook only a COA with a `source` (a placed threat model) is selected and dragged. (4) `TOOL_SHEETS`: a panel section is a Form-quadrant tab only on the sheets it fills. (5) Expanded, the Map layers section is a column beside the map. (6) `onDraft`: the row in the form is drawn on the map, yellow and dashed. The panels for COAs, units, lines and areas, the event matrix and the threat editors are not reachable with a workbook; their code stays for the shell without one. | Owner: the app is a tight loop for a person: several ways to enter data, then see at once whether it draws as meant; everything should adjust to what the selected sheet can do and what it renders. The map is view-only except for a placed threat model. MCOO and the event template are groups of sheets, shown as tabs on the Sheet quadrant. Supersedes the visual tabs of D136 and the tool rule of D137/D138. Export on the COAs sheet and the guide kept are the assistant's choices, open to change. |
| D142 | **Export is a tab on the sheets; its slide is the picture; PNG or PowerPoint; a 2:1 shape.** `sheet-slide-view.js`: `slidesOfSheet` makes the display list for the sheet shown (a table from the sheet's rows as they stand, `table-slide.js`; the ORBAT chart, the threat template and the weather slides from applied data, through builders split out of their exporters: `orbatSlide`, `templateSlide`, `weatherSlides`). The view paints it with `paintSlide` and shows that canvas; Save PNG saves the same; Save PowerPoint writes it with `slidePptx` (D104) as PowerPoint objects. `pictureOf(sheet, tool)` returns `slide` while the tab is open. `2:1` is added to `ASPECTS` and `SLIDE_SIZES` (1920 × 960). The slide shape of these slides is a per-browser choice (`slideAspect`). The section and its board are made by `mount-ui.js` for the workbook screen only. | Owner: most sheets will be exported; the tab should change the picture to the export's preview and the data should fill the slide as it is entered; the unit uses 16:9 PowerPoint with its own header and footer, so 16:8 / 2:1 content; PowerPoint is needed as an option. HTML/CSS was not used to make the PNG: a browser cannot turn a page into an image dependably; the display list is already painted to a canvas and written as PowerPoint. Next (not built): the same display lists as pages of an HTML site for the whole MDMP, and a COA's map slide in this tab. |
| D143 | **The COA map slide is in the Export tab; a third painter (SVG); the site.** `export-view.js` splits `buildSlide(coaOnly, frame, dtg)` from `renderSlide` and exposes `slideFor({coaId, aspect, now})`: the COA's or shared frame with the chosen shape, else a frame round the COA's contents or the AO (`frameAround`). `mount-ui.js` passes it to `mountSheetSlideView` as `mapSlide`; `hasSlide` is true for items sheets; the old panel stays on those sheets as the tab "Frame and data". `svg-slide.js`: `slideSvg(slide)` paints the same display list as SVG text. `site.js`: `siteFiles({title, marking, dtg, pages})` gives `index.html` and one page per thing (pure text, no script, no network); `saveSite()` in the slide view builds every slide, zips with `writeZip`. Why: the user asked that every sheet export the same way, and that the export also make the page of an HTML site for the whole MDMP, so annexes are only more pages. A zip now; writing into the field desk folder and annex pages come later. Not checked: the .pptx in PowerPoint 365. |
| D144 | **2:1 slides: small marking top left and bottom right, DTG top right.** `slideChrome` in `slide-layout.js`: when `W === 2 * H` the two full-width banners become two small tags (same roles `banner-top`, `banner-bottom`) and the DTG moves into the top band; band heights do not change, so the map frame ratio and every layout stay as they were. Why: the user's unit template has its own header and footer; this is a working answer until the unit settles the final marking and the content area of its template. |
| D145 | **Sheet switching made faster; map captions are pinned by CSS, not Leaflet tooltips.** Found by profiling the real app with a 127-unit COA and the CPU throttled 6x. (1) `setWorkspace('sheets')` no longer calls `sheetsView.show()` with a workbook (it re-exported the project and redrew the grid on every `go`); `load()` in `sheets-view.js` skips the redraw when the sheets read are the same text as last time (README left out: it carries the time), `load(true)` after an apply. (2) `focusOn` leaves layer focus alone on a sheet whose picture is not the map (it redrew the hidden map, then again on return). (3) `drawing.js` `pinLabel`: captions are zero-size `divIcon` markers in the tooltip pane with the text placed by CSS transform (`.pinned-label`, `.is-above`, `.is-right`); a permanent tooltip reads its own size when placed, which forced one page layout per caption. A line's or area's caption is now a part of its own, at `layer.getCenter()`; it does not follow a vertex while it is dragged, only after. Left: the browser's own layout and paint of the symbols and rings when the map is shown again; next options are keeping the map alive while hidden, or drawing rings on canvas. |
| D146 | **The command line does all four of create, read, update, delete, in a router's style.** `sheet-command.js`: verbs `show` (`sheet`, `row`, `changes`, `problems`) and `no ROW`; `set` with text before the first column is `{ verb: 'set', row, values }` (a row changed), without it the form filled as before; `add` takes the text before the first column as the first column's value. `wordFields`: when no `column=` is written, a column's whole name at the start of a word, outside quotes, begins its text (each column once); when any `=` is written only `=` begins a column, so every line that worked before reads the same. `sheet-edits.js`: `findRow` (name exactly, else number, else the only name starting so), `sheetChanges` (rows matched by id, else by place), `rowsAsText`. The view resolves the row, edits through the same `edit()` as the grid (drafts, undo, checked at once) and says what is wrong with a changed row. Why: the user asked for a Cisco IOS style line with show and full CRUD. Kept from this app, not IOS: edits are staged and `apply` puts them in (closer to Junos commit), so no `do` is needed: `show` works everywhere. Not done: Tab still finishes a column as `column=`; the navigation words are not pruned yet. |
| D147 | **One state line for typed, applied and saved.** The top bar showed the file name, "Changes not saved", Save and Check and apply side by side, and the count of typed cells elsewhere. Now `workbook-view.js` takes `work: () => ({ typed, problems })` and writes one line (`is-typed`, `is-dirty`, `is-saved`) naming the next step; `paint()` redraws it. `sheets-view.js` reports through `onPending(typed, problems)`; `mount-ui.js` moves the Check and apply button into the workbook bar (hidden when there is nothing typed) so the one button shown is the next step. Save is hidden while edits are only typed. Without `work` (no Sheets view) the bar is as it was. Why: the design review found the three states the most likely place for a new user to lose work or trust. Left as is: the count in the Sheet quadrant ("N cells changed … not applied yet"), which is about that sheet. |
| D63 | **Units get their range rings from their equipment, through the systems list (the equipment catalogue).** The systems list (D22, its panel gone since D28) is back as **Systems**: name, role, ranges, importable from CSV (`docs/orbats/olvana-systems.csv` holds the battle book's). A unit's equipment names its systems; each one the catalogue knows becomes a weapon, worked out where the COA or template is shown (`catalogue.js`, `coaAsShown` / `templateAsShown`), never stored: change a range and every ring follows. Matching ignores case, punctuation and calibres in brackets, and takes one name holding the other. A unit standing for its companies draws their systems (its total equipment, D55). A unit's own typed weapons come first. The panel lists the equipment no system covers, so missing rings are visible. Why derived: the equipment is what the battle book gives; typing weapons per unit is the step that never gets done. | 2026-12-01 |
| D62 | **A placed unit remembers which order-of-battle unit it is.** **Place** stores the ORBAT unit's id on the COA unit (`orbatRef`, a unit extra, so storage, sync, the workbook's `_data` and imports carry it); matching (placed, roll-up, task organisation, the tracker) uses it first, so renaming a unit on a COA no longer breaks its links. A unit without one (rows pasted in Excel, imports) is matched by its label as before; a label in more than one order of battle is reported as ambiguous. Unit templates do not take it (a template is no one unit). | 2026-12-01 |
| D61 | **The tools panel is resizable, per workspace; dense forms use one line per item.** A handle on the panel's edge (drag, or arrow keys; Home resets; double-click too) sets its width, remembered per workspace: the threat workspace starts at 440 px, the map at 340. The zone grid panel shows each zone or lane on one line (name, size, an actions menu), its groups collapsible and kept open or shut across redraws. Why: the threat workspace's forms had outgrown a fixed 340 px column; a wider panel where it is needed keeps the map's room elsewhere. | 2026-12-01 |
| D60 | **What a placed unit stands for is worked out from what is placed (task organisation).** A unit with a unit under it placed on its own is reduced, `(-)`; with every unit directly under it placed, it is drawn as its headquarters (the HQ flag staff, digit 8); a unit placed under another higher formation than its order of battle's is attached there, which is reinforced, `(+)` (`(±)` both). The higher formation on the COA (or a template unit's modifiers) is the attachment, so no new field: placing from an order of battle copies its parent, and changing it on the COA attaches the unit elsewhere for that COA only. Every order-of-battle unit is accounted for: placed, inside a placed unit above it (counted in that unit's totals), or missing; the Orders of battle section, the unit editor and the zone grid panel say which. The rest of a battalion need not be placed after one company: it stays inside `2-21 (-)`. Never stored (`task-org.js`, `coaAsShown`): the map, slides, overlays, the threat canvas and exports to other systems draw it; field F `reinforcedReduced` can still be typed for units no order of battle names. | 2026-12-01 |
| D59 | **A threat template can be laid out on a zone grid.** Zones front to back (ATP 7-100.3's five defensive zones by default: deep, frontal blocking, frontier defense, depth defense, rear defense) crossed by lanes; each named, sized in metres, split into parts (one level), reordered, added and removed. A unit put in a cell (leaf zone × leaf lane) is laid out by the domain on the cell's own grid (to fit, or rows × columns; rows grow to fit), in slot order, facing the front; its `x`, `y` are derived and stored, so placement, the canvas, slides and exports work unchanged. `facing` turns the whole grid in the template, so it is built facing the way it will lie on the map and lands as drawn at bearing 0, centred on the chosen point; 180° more reverses front and rear. Placed, the grid becomes linked graphics (an area per zone, a boundary per lane line). Why derived positions rather than a separate layout engine: one source of truth for where a unit is, and every existing consumer keeps working. A play (threat COA) starts with a copy of the formation's grid. | 2026-12-01 |
| D58 | **Codes 2525D had and Change 1 reserved are offered where milsymbol draws them.** Supply (`163400`, the plain bar) is in the picker's lists (`RESTORED` in `tools/build-symbology.mjs`), marked as reserved in Change 1, because orders of battle still use it and the renderer draws it. | 2026-12-01 |
| D57 | **Every dropdown is searchable, by one document-wide enhancement.** A click on a `<select>`, or typing while it has focus, opens a list with a search box instead of the browser's own; words narrow it by fuzzy matching (letters in order, word starts and initials ranked first, the option's group and code searched too; weak scattered matches dropped when a strong one exists), arrow keys and Enter choose, Escape closes. The `<select>` stays the source of truth (choosing sets it and fires input and change), so no view changed and existing code and tests work as before; arrow keys on a closed select still step through it. Why one enhancement: the app builds dozens of selects in many views, some with hundreds of options (2525D entities, custom modifiers); a per-view search box would be repeated and inconsistent (the symbol picker's own entity search is replaced by it). | 2026-12-01 |
| D56 | **Orders of battle import into the open project.** Opening a workbook replaces the project (D51), which is wrong for a force built elsewhere (a master ORBAT, another cell's work). Import ORBAT… reads only `ORBAT_` sheets (through the same workbook planner, so edits and `_data` details count) or a CSV in the ORBAT columns, shows each as new or replacing the one of the same name, and applies it with `orbat.create` / `orbat.update`. Units come in as new (their ids are another project's); names are kept, so placed units still match. Replacing by name, not merging unit by unit: an order of battle is edited as a whole in its sheet. | 2026-12-01 |
| D55 | **Each unit holds only its own equipment; totals are added up, per COA.** An order of battle is a tree by `higherFormation` (the parent's name in the same order of battle); a unit's `details.equipment` is what it holds itself (a battalion's HQ and anything not in a company). Totals are computed, never stored: in the order of battle, a unit's total is its own plus every unit under it; on a COA, a placed unit's total is its own (as the COA has it) plus each unit under it that is **not** placed on that COA, so a company placed on its own is taken off its battalion and brigade (`domain/equipment.js`, `orbat.strength`). Why: stored totals go stale the moment a company is detached or an Excel row is edited, and the same brigade is placed differently in every COA. Equipment is text in the workbook (`NAME xN; …`, an `equipment` column in ORBAT and units sheets) so it is typed in Excel; exports to other systems carry the totals, the app's own files each unit's own. | 2026-12-01 |
| D54 | **Symbols the standard has no code for are an extension of the code, not another field.** A SIDC may end with `+M1:`/`+M2:` and a land unit icon code (a custom modifier, drawn small in the modifier place), `+C:` and an icon code (combined at full size, at most twice), and `+T:` with up to 4 characters (text in the icon), e.g. `10061000151303000000+C:120400+C:130100` for a fire support company (artillery, anti-tank and air defence). Why in the code: the symbol is one value everywhere it already travels (COAs, orders of battle, templates, threat models, the workbook's `sidc` column, sync, the CLI), so copying a row in Excel copies the whole symbol, and the many places that draw a plain symbol (thumbnails, overlays, slides) keep the extras, which a modifier field would lose. Codes taken from the standard's own icons (any land unit entity) rather than drawn by hand, so the look matches. The digits stay a valid 2525D code: the extension is checked by the domain (`sidc.js`), drawn by registering private entity codes with milsymbol (`custom-icons.js`), and stripped for other systems (CoT, NVG, GeoJSON's `sidc`; `sidc_app` keeps it), which draw the standard symbol. Custom modifiers take the place of that slot's standard one (its digits must be 00). | 2026-12-01 |
| D53 | **Symbols are chosen from the standard's own tables, every field of the code.** The unit, template and order-of-battle editors share one picker over the 20-digit SIDC: standard identity, symbol set, echelon (or mobility, or towed array, as the set takes), HQ / task force / dummy, the entity (searchable, by entity › type › subtype), sector modifiers 1 and 2 by category, and version, context and status. Its lists are generated (`npm run build:symbology`) from the MIL-STD-2525D Change 1 tables vendored from `mil-std-2525` (MIT), not typed by hand; a test fails when they are behind the tables, and every modifier and amplifier offered is checked to draw in milsymbol. Codes stay 2525D (version 10): the published tables are 2525D, and milsymbol also draws 2525E (version 13), which the picker offers. A typed code the tables do not hold is kept as typed. Replaces the short preset lists (affiliation, unit type, echelon, HQ), which could not express modifiers. | 2026-11-30 |
| D52 | **The workbook is a set of named sheets; graphics and forces can belong to the project.** Sheet names carry meaning (`ORBAT_<NAME>`, `<NAME>_units/_line/_polygon/_point/_ring`, a COA's starting `COA_`), so the file explains itself, a person can add a COA, a layer or an order of battle by adding a sheet, and rows copy between sheets whose columns line up (an ORBAT's columns are the first of every units sheet). Layers are COA documents marked `layer`, so every tool, undo, storage, sync and the workbook work for them unchanged; they are drawn under every COA. Orders of battle are units without positions, matched to placed units by name (copies, not live links: links would break silently when rows are copied in Excel). Points (checkpoints, decision points, key terrain) are a shape of their own with one position, as people draw them. | 2026-11-30 |
