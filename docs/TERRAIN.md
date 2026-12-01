# Terrain: a draft MCOO from elevation

Decision D71. For an area you give, the app reads an elevation file, classes the ground by slope and
drafts the restricted and severely restricted terrain into a layer, as the start of a modified
combined obstacle overlay (ATP 2-01.3, step 2).

## Getting the elevation

The USGS **1 arc-second DEM** (about 30 m posts), one GeoTIFF per 1° × 1° cell, about 50 MB. A cell
is named by its north-west corner: `n36w117` covers 35° to 36° N, 117° to 116° W.

```bash
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/n36w117/USGS_1_n36w117.tif
```

Change the cell name in both places for another area, or pick *Elevation Products (3DEP), 1 arc-second
DEM, GeoTIFF* in the National Map downloader. Do not take the 1/3 arc-second DEM: it is nine times
the data.

## In the app

**Map › Terrain**

1. Type the area: north, west, south, east in degrees (west longitudes are negative), or **Use the
   area of operations**.
2. **Load elevation…** and pick the `.tif`. The slope classes are drawn over the map, and the
   section says how much of the area is in each.
3. Change the thresholds, the block size or the smallest area if the draft is too busy or too coarse.
4. **Draft MCOO layer** writes the areas into a layer named `MCOO`: green restricted, brown severely
   restricted, with a legend on the map and no labels. They are ordinary areas: move a corner,
   delete one, add your own. Drafting again replaces the areas it drafted and keeps yours (an area
   you gave a label or another colour is yours).

| Setting | Default | What it does |
|---|---|---|
| Restricted from | 30 % | slope at which ground is restricted (ATP 2-01.3 table B-2, mechanized and armored) |
| Severely from | 45 % | slope at which it is severely restricted |
| Block | 150 m | posts are grouped in blocks; a block is an obstacle when half its posts are |
| Smallest area | 0.5 km² | smaller areas are left out |

## What it is not

Slope is all elevation says. The table that gives 30 % and 45 % also classes ground by streams,
vegetation and roads, and built-up areas matter too: none of that is in the draft, so add it by hand.
A 30 m post smooths ground: a wadi bank or a cut a vehicle cannot cross may not show. The elevation
is not kept in the workbook: the layer is. Load the file again to draft again.

Files read: classic TIFF (not BigTIFF), one band, 32-bit floats or 16-bit integers, uncompressed,
LZW or Deflate, in latitude and longitude. A file on a projected grid (UTM metres) is refused.
