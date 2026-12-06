// Background maps (D109): the tile services the map can show, and which of their tiles cover a slide.
// One list, used by the map (Leaflet templates) and by the slide export (tiles as images).

export const BASEMAPS = Object.freeze({
  osm: Object.freeze({ label: 'OSM', template: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19, credit: '© OpenStreetMap contributors' }),
  usgsTopo: Object.freeze({ label: 'USGS topo', template: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}', maxZoom: 16, credit: 'USGS The National Map' }),
  usgsImagery: Object.freeze({ label: 'Imagery', template: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', maxZoom: 16, credit: 'USGS The National Map' }),
});

/** Shaded relief (D117): drawn under whichever base map is chosen, which is then made part see-through over it. United States only. */
export const RELIEF = Object.freeze({ label: 'Shaded relief', template: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSShadedReliefOnly/MapServer/tile/{z}/{y}/{x}', maxZoom: 16, credit: 'USGS The National Map' });
/** How solid the base map is drawn, per cent. */
export const BASE_OPACITIES = Object.freeze([20, 30, 40, 50, 60, 70, 80, 90, 100]);
export const baseOpacityOf = (value) => (BASE_OPACITIES.includes(Number(value)) ? Number(value) : 100);
/**
 * A slide's background from the choices made (D109, D117).
 * @param {string | null} key  a BASEMAPS key, or anything else for none (the plain grid)
 * @param {{ relief?: boolean, opacity?: number }} [look]  relief underneath; how solid the base map is (per cent)
 * @returns {object | null}  { template, maxZoom, credit, opacity?, under? } for layoutSlide; relief alone when there is no base map
 */
export function backgroundOf(key, { relief = false, opacity = 100 } = {}) {
  const base = Object.hasOwn(BASEMAPS, key ?? '') ? BASEMAPS[key] : null;
  if (!base) return relief ? { template: RELIEF.template, maxZoom: RELIEF.maxZoom, credit: RELIEF.credit } : null;
  const alpha = baseOpacityOf(opacity) / 100;
  return {
    template: base.template, maxZoom: base.maxZoom,
    credit: relief && base.credit !== RELIEF.credit ? `${base.credit} · ${RELIEF.credit}` : base.credit,
    ...(alpha < 1 ? { opacity: alpha } : {}),
    ...(relief ? { under: { template: RELIEF.template, maxZoom: RELIEF.maxZoom } } : {}),
  };
}

export const tileUrl = (template, z, x, y) => template.replace('{z}', z).replace('{x}', x).replace('{y}', y);

/**
 * The tiles that cover a box of a Web Mercator world `world` pixels wide, centred on world pixel (cx, cy).
 * The zoom is the one whose tiles are nearest their own size (181 to 362 px drawn), never past maxZoom.
 * @param {{ world: number, cx: number, cy: number, box: { x, y, w, h }, template: string, maxZoom?: number }} input  box in slide pixels
 * @returns {{ href: string, x: number, y: number, w: number, h: number }[]}  whole pixels, edges shared, so no seams
 */
export function tilesFor({ world, cx, cy, box, template, maxZoom = 19 }) {
  const z = Math.max(0, Math.min(maxZoom, Math.round(Math.log2(world / 256))));
  const n = 2 ** z;
  const t = world / n;
  const left = cx - box.w / 2;
  const top = cy - box.h / 2;
  const out = [];
  for (let ty = Math.max(0, Math.floor(top / t)); ty <= Math.min(n - 1, Math.floor((top + box.h) / t)); ty++) {
    for (let tx = Math.floor(left / t); tx <= Math.floor((left + box.w) / t); tx++) {
      const x0 = Math.round(box.x + tx * t - left);
      const y0 = Math.round(box.y + ty * t - top);
      const x1 = Math.round(box.x + (tx + 1) * t - left);
      const y1 = Math.round(box.y + (ty + 1) * t - top);
      out.push({ href: tileUrl(template, z, ((tx % n) + n) % n, ty), x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); // x wraps round the world
    }
  }
  return out;
}
