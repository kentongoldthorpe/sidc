# Syncing copies of a COA

Epic 7, decision D49. Two or more people hold copies of the same COA: in a project file passed on a
USB stick, then each working on their own laptop, sometimes with no network at all. A **sync
package** carries what one copy changed since the version both last had, small enough for a slow
link (a radio data burst, a chat message, a QR code). The receiver previews the merge item by item and
field by field, chooses where both changed the same thing, and applies it as one revision that undo
puts back.

This complements the paper path (`docs/CHANGE-SHEETS.md`): a change sheet matches items **by name**,
because people write names; a sync package matches them **by id**, because both copies came from the
same file.

## The structure: a tree with typed leaves

A COA is a fixed tree: a heading (name, description, slide frame) and two lists of leaves, **units**
and **lines** (lines, areas, rings and sectors), each with an id and a fixed set of fields
(`docs/DATA-DICTIONARY.md`). Every rule that checks a unit or a line typed into the app checks one
arriving in a package too.

Each leaf has a hash, and the COA has a **tree root**: a hash of the heading's hash and every leaf's id
and hash (`src/domain/coa-tree.js`, `treeHashes`). Equal roots mean equal content; a changed leaf
changes its own hash and the root, and nothing else. Hashes are FNV-1a 64 over the canonical form
(keys sorted, numbers at 7 decimals, about 1 cm), so the same content gives the same root on every
machine and in every encoding. The root is shown as `3f9a-c210` (its first 8 hex digits); the version
fingerprint (`K7Q3-MD2A`, for paper) is a separate code that leaves out ids.

## Known versions

Each copy keeps, per COA, the last 12 versions it has in common with others (`coa-snapshots`, not in
the project file):

| Origin | When |
|---|---|
| `shared` | the COA came in a project file, or was in one this copy exported (Projects → Export marks every COA shared) |
| `sent` | this copy made a sync package of it |
| `received` | this copy applied a package and could rebuild the sender's version from it |
| `merged` | the result of applying a package, when it differs from what was sent (known here only) |

A package is made against the newest version that is not `merged`: one the others have.

## The package

```json
{ "format": "coa-builder/sync", "version": 1, "header": { "classification": "UNCLASSIFIED", "…": "…" },
  "coa": { "id": "…", "name": "COA 1" }, "base": "db8864689e727715", "head": "6155bebb7791110e",
  "meta": null,
  "changes": [
    { "kind": "unit", "id": "sym-25", "was": "28de09e3188c5a8d",
      "fields": { "position": { "base": { "lat": 34.0086415, "lng": -77.0047523 }, "theirs": { "lat": 34.5, "lng": -77.5 } } } } ] }
```

- `base` the version the changes are against (null: everything, for a copy that has never had it),
  `head` the sender's version after them.
- Each change is an item **added** `{ kind, id, theirs }` (whole), **changed** `{ kind, id, was,
  fields }` (only the fields that changed, before and after; a missing `base` or `theirs` means the
  field was not there) or **removed** `{ kind, id, was }`. `was` is the item's hash in the base
  version.
- `meta` is the heading `{ base, theirs }` when it changed.
- The header carries the classification marking and the version fingerprint, as every export does.

## The merge

`mergeThreeWay` (`src/domain/coa-tree.js`) merges the package into this copy, field by field:

| Base | Mine | Theirs | Result |
|---|---|---|---|
| a | a | b | b: only they changed it |
| a | b | a | b: only I changed it |
| a | b | b | b: we agree |
| a | b | c | **conflict**: kept as mine until chosen "theirs" |

An item they removed is removed when mine is still as it was (its hash equals `was`); if I changed it,
that is a conflict. An item I removed that they changed is a conflict too; taking theirs back needs
their whole item, rebuilt from the base version when this copy knows it (otherwise only "keep mine"
is offered). With no common base (a first exchange, `base` null), every difference is a conflict, and
identical items are simply the same.

The merged COA is checked as a whole before anything is saved: a bad value in a package is refused
and named by its change (`package.changes[3].position.lat`).

## Encodings

The same package, in three forms (`src/adapters/files/sync-file.js`); all three are read by every
adapter:

| Form | File | Use |
|---|---|---|
| compact | `.coasync` | the smallest: a file, a data burst; its body deflated when that is smaller |
| text | `.txt`, `COASYNC1:` then base64url | to paste into a chat, an email or a form |
| JSON | `.json` | to read or check by eye |

The compact encoding (`src/adapters/exchange/compact.js`) is CBOR (RFC 8949) with shortcuts that
the fixed structure allows. It starts `D9 D9 F7` and then tag 40000 with the dictionary version:

| Shortcut | Tag | Saves |
|---|---|---|
| keys are numbers from a fixed dictionary (`KEYS`) | — | a key in 1 byte |
| a position `{ lat, lng }` as two integers × 10⁷ | 40001 | 15 bytes for a position |
| a 16-hex-digit hash as its 8 bytes | 40002 | 8 bytes per hash |
| common values (unit, line, kinds, sides, markings) as numbers (`VALUES`) | 40003 | a word in 3 bytes |
| an ISO time as milliseconds | 40004 | 15 bytes per time |
| a text of 4 or more characters, or an id, seen before, as its number | 40005 | a repeated SIDC or id in 4 bytes |
| an id `<prefix>-<uuid>` as the prefix's number (`ID_PREFIXES`) and 16 bytes | 40006 | 18 bytes per id |

Positions travel at 10⁻⁷° (about 1 cm), the precision the tree hashes compare at: a position from a
click or a typed grid has more digits, which the receiver gets rounded, with the same hashes.
Everything else decodes exactly. `KEYS`, `VALUES` and `ID_PREFIXES` are **append only**: a number,
once given, means that key or value for ever, so an older copy reads a newer file's known parts.
Decoding is strict: definite lengths only, no unknown tags, keys or values, no data after the end, at
most 64 levels deep; anything else is refused with the byte where it went wrong.

The `.coasync` file then deflates that (raw deflate, RFC 1951; tag 40007) when the result is
smaller, as it is for a whole COA, where units repeat each other's structure. It is inflated to at
most 16 MB when read.

## Measured sizes

A COA of 100 units typed as MGRS grids (labels, higher formations, some weapons and HVTs) and 12
lines and areas, with the app's own ids (a uuid each), in bytes:

| | JSON | JSON, gzip | compact (CBOR) | `.coasync` | text to paste |
|---|---|---|---|---|---|
| the whole COA (a first exchange) | 34 877 | 7 144 | 10 247 | **4 701** | 6 278 |
| one unit moved | 734 | 476 | 269 | **269** | 369 |
| ten units moved | 2 817 | 1 116 | 1 043 | **713** | 961 |

About 120 B of every package is the header (classification marking, project, time, application,
fingerprint), which travels with it; one moved unit is under 90 B more. Against a whole project file
or a whole COA sent again, the everyday package (a few items changed) is 15 to 25 times smaller, and
it is smaller than gzipped JSON of the same package. A random uuid per item is the floor: 16 bytes
that nothing can compress.

## In the app

COAs section → **Sync with other copies**, under the selected COA's version:

- the tree version and the last version shared, sent or received;
- **Make sync package** (compact file, text to paste, or JSON): what changed since then;
- **Apply sync package…** (a file) or **Paste sync text…**: the preview lists what is added,
  changed and removed, and, under **Changed on both sides: choose**, each conflict with mine and
  theirs side by side (grids as MGRS). Apply makes one revision with a `sync` transfer record (base,
  head, counts, conflicts, entered by); undo puts it back. A package for a COA this project does not
  have adds it, with the same id, so later packages sync with it.

## On the command line

`tools/coa-cli.mjs` drives the same application core from a terminal, over project files: for a
laptop with no browser session, a script at a relay point, or checking a package before it is sent.

```bash
node tools/coa-cli.mjs list v2.json
node tools/coa-cli.mjs pack v2.json "COA 1" --base v1.json --out coa1.coasync
node tools/coa-cli.mjs inspect coa1.coasync
node tools/coa-cli.mjs apply theirs.json coa1.coasync --out merged.json
node tools/coa-cli.mjs decode coa1.coasync
```

`pack --base` makes the changes since the version in the older project file (the one the other side
was given); without it, the whole COA. `apply` previews (every change and conflict) and writes the
merged project only with `--out`; conflicts keep this copy's value unless `--theirs`. Exit codes: 0
done, 1 refused (the problems are listed), 2 wrong usage.

## Limits

- Sync is per COA. Threat models, unit templates and weather travel in project files.
- Ids are what match items: a COA rebuilt from paper (with new ids) syncs by change sheet, by name.
- The compact form rounds positions to 10⁻⁷° (about 1 cm); use JSON to move more digits.
- Twelve known versions are kept per COA: a package against an older base still merges (it carries
  the before values), but an item I removed cannot be taken back from it.
- Packages are not signed or encrypted; they are as sensitive as the COA and carry its marking.
