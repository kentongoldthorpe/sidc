# Vendored libraries

These are copied verbatim from each library's published npm package (`dist/`), so the app
has no build step and no runtime network dependency. Do not edit them; to upgrade, replace the
files and update this table (the test suite checks the versions here match the bundles).

| Library | Version | Files | Source | License |
|---|---|---|---|---|
| Leaflet | 1.9.4 | `leaflet/leaflet.js`, `leaflet/leaflet.css`, `leaflet/images/*` | https://www.npmjs.com/package/leaflet (https://github.com/Leaflet/Leaflet) | BSD-2-Clause (`leaflet/LICENSE`) |
| milsymbol | 3.0.5 | `milsymbol/milsymbol.js` | https://www.npmjs.com/package/milsymbol (https://github.com/spatialillusions/milsymbol) | MIT (`milsymbol/LICENSE`) |
| PDF.js | 3.11.174 | `pdfjs/pdf.min.js`, `pdfjs/pdf.worker.min.js` (loaded only when a battle book PDF is imported, D64; the last version shipped as classic scripts, which the app opened from a file needs) | https://www.npmjs.com/package/pdfjs-dist (https://github.com/mozilla/pdf.js) | Apache-2.0 (`pdfjs/LICENSE`) |
| mil-std-2525 | 0.2.8 | `mil-std-2525/2525d/*.tsv` (the MIL-STD-2525D Change 1 tables) | https://www.npmjs.com/package/mil-std-2525 (https://github.com/spatialillusions/mil-std-2525) | MIT (`mil-std-2525/LICENSE`) |

SHA-256 checksums:

```
db49d009c841f5ca34a888c96511ae936fd9f5533e90d8b2c4d57596f4e5641a  leaflet/leaflet.js
a7837102824184820dfa198d1ebcd109ff6d0ff9a2672a074b9a1b4d147d04c6  leaflet/leaflet.css
bcd2e1be63e75935ca318037523e01379e07d0c0b5c22cb82465ccaef59f058c  milsymbol/milsymbol.js
```

`vendor/package.json` sets `"type": "commonjs"` so Node can `require()` these UMD bundles from
tests, while the project root is `"type": "module"`. In the browser they are loaded with classic
`<script>` tags and expose the globals `L` and `ms`, which only `src/main.js` reads.

The `mil-std-2525` tables are not loaded by the app: `tools/build-symbology.mjs` (`npm run
build:symbology`) turns them into `src/adapters/ui/symbology-2525d.js`, the symbol picker's lists,
and `tests/symbology.test.js` fails when that file is behind them.
