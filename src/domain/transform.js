// Moving and turning a graphic as a whole (D90): every point by the same step over the ground, or
// round a pivot. Worked out on a flat plane through the pivot (metres east and north), so the shape
// keeps its size and angles wherever it goes, then given back as lat/lng.
import { plane } from './mobility.js';

/** The middle of a set of points: the mean of their positions. */
export function centroid(points) {
  const pl = plane(points[0]);
  const flat = points.map(pl.to);
  return pl.from({ x: flat.reduce((s, p) => s + p.x, 0) / flat.length, y: flat.reduce((s, p) => s + p.y, 0) / flat.length });
}

/** The points moved so that `from` lands on `to`: the same metres east and north for each. */
export function movePoints(points, from, to) {
  return points.map((p) => {
    const here = plane(from).to(p); // where the point is from the old place
    return plane(to).from(here); // the same, from the new place
  });
}

/** The points turned `degrees` clockwise round `pivot`. */
export function rotatePoints(points, pivot, degrees) {
  const pl = plane(pivot);
  const t = (degrees * Math.PI) / 180;
  const cos = Math.cos(t); const sin = Math.sin(t);
  return points.map((p) => { const { x, y } = pl.to(p); return pl.from({ x: x * cos + y * sin, y: -x * sin + y * cos }); });
}
