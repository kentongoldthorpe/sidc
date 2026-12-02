# Terrain: a draft MCOO from elevation, water and roads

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
   area of operations**. With the area of operations, **Only inside the area of operations** is ticked:
   the ground outside its outline (not just outside the rectangle round it) is left out of the
   classes, the counts and the draft. Lines are cut at the outline; a lake or dry lake is kept whole
   when part of it is inside.
2. **Load elevation…** and pick the `.tif`. The slope classes are drawn over the map, and the
   section says how much of the area is in each.
3. Change the thresholds, the block size or the smallest area if the draft is too busy or too coarse.
4. **Draft slope areas** writes the areas into a layer named `MCOO`: green restricted, brown severely
   restricted, with a legend on the map and no labels. They are ordinary areas: move a corner,
   delete one, add your own. Drafting again replaces the areas it drafted and keeps yours (an area
   you gave a label or another colour is yours).

| Setting | Default | What it does |
|---|---|---|
| Restricted from | 30 % | slope at which ground is restricted (ATP 2-01.3 table B-2, mechanized and armored) |
| Severely from | 45 % | slope at which it is severely restricted |
| Block | 150 m | posts are grouped in blocks; a block is an obstacle when half its posts are |
| Smallest area | 0.5 km² | smaller areas are left out |

## Water and roads (D72)

The USGS **US Topo Map Vector** data: one zip of shapefiles per 7.5-minute map sheet, about 1 MB,
holding that sheet's streams, water bodies and roads. A half-degree square is about 16 to 26 sheets.

```bash
curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/TopoMapVector/CA/Shape/VECTOR_Fort_Irwin_CA_7_5_Min_Shape.zip
```

A sheet is named after its map (`VECTOR_<Name>_<State>_7_5_Min_Shape.zip`). You only need to know one:
**Map › Terrain › Water and roads › Load map sheets…** reads it (several at once is fine) and lists
the sheets of your area it has not been given yet, as download commands to copy. Load those and it
lists any further ones, until none is missing.

Tick what to draft, then **Draft water and roads**. It goes into the same `MCOO` layer, beside the
slope areas, in its own colours (the legend names them); drafting again replaces only the water and
roads.

| Drafted | From | By default |
|---|---|---|
| Water body | lakes, ponds, reservoirs, marsh | yes |
| Dry lake or wash (seasonal) | playas, wash areas, intermittent lakes | yes |
| Stream or canal (perennial) | perennial streams, canals and ditches | yes |
| Wash (intermittent) | intermittent and ephemeral streams, 3 km or longer | no: a desert has thousands |
| Highway or connecting road | controlled-access and secondary highways, connecting roads, ramps | yes |
| Local road | local roads, 2 km or longer (**Local roads only from**: the streets of a town go, the road across the desert stays) | no |
| Track (4WD) | four-wheel-drive roads | no |

Segments are joined into one line where two meet end to end (a road also runs on through a junction,
along the way that is straightest), lines and outlines are thinned (to
within 25 m), cut at the edge of the area, and short lines (under 500 m) and small areas (under
0.05 km²) are left out. At most 600 are drafted: beyond that the longest and largest are kept.

The data says where water and roads are, not what they do to movement: a stream has no width or
depth here, a dry lake no season. Decide which are obstacles; delete the rest.

## Finding your way on the map (D73)

- **Shade the relief** (Terrain, on by default once an elevation file is loaded): the ground drawn as
  a shaded picture under everything else, lit from the north-west as shaded maps are. It needs no
  internet. Like the slope picture it is not kept: it is drawn again when the file is loaded.
- **Map › Base map**: *USGS topo* (the topographic map: contours, names, roads) and *Imagery* (aerial
  photography) from the USGS National Map, beside the grid and OpenStreetMap. They need the internet
  and cover the United States; nothing is requested from them unless you choose one.

## Centring the map and the products

- **Map › Area of operations › Zoom to it** brings the whole AO into view; **Layers › Zoom** does the
  same for a layer (the MCOO, an event template).
- **Export › Slide frame › Frame the area of operations** goes to the AO and makes that view the
  shared frame, so every slide is centred on it. For another extent, zoom to it and use *Set shared
  frame from current view*.
- **Terrain › Show the legend on the map** turns the map's legend off and on (remembered). Slides and
  printed overlays keep theirs.

## What it is not

Slope is all elevation says. The table that gives 30 % and 45 % also classes ground by streams,
vegetation and roads, and built-up areas matter too: none of that is in the draft, so add it by hand.
A 30 m post smooths ground: a wadi bank or a cut a vehicle cannot cross may not show. The elevation
is not kept in the workbook: the layer is. Load the file again to draft again.

Files read: classic TIFF (not BigTIFF), one band, 32-bit floats or 16-bit integers, uncompressed,
LZW or Deflate, in latitude and longitude. A file on a projected grid (UTM metres) is refused.
