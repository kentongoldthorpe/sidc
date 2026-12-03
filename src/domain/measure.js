// Measuring on the map (D86): the legs and the total of a path of points, and how they are written.
// Distances are on the sphere the map draws on (geodesy.js); directions are from true north, also
// in mils (6400 to the circle).
import { distance, initialBearing } from './geodesy.js';

/**
 * A path's legs and total length. A point repeated on the one before it makes no leg.
 * @param {{ lat: number, lng: number }[]} points
 * @returns {{ legs: { from: object, to: object, metres: number, bearing: number }[], total: number }}
 */
export function measure(points) {
  const legs = [];
  for (let i = 1; i < points.length; i++) {
    const metres = distance(points[i - 1], points[i]);
    if (metres > 0) legs.push({ from: points[i - 1], to: points[i], metres, bearing: initialBearing(points[i - 1], points[i]) });
  }
  return { legs, total: legs.reduce((n, l) => n + l.metres, 0) };
}

/** "850 m", "1.23 km", "12.3 km", "123 km": three figures from a kilometre up. */
export function distanceText(metres) {
  if (metres < 999.5) return `${Math.round(metres)} m`;
  const km = metres / 1000;
  return `${km < 10 ? km.toFixed(2) : km < 100 ? km.toFixed(1) : Math.round(km)} km`;
}

/** "045° (800 mils)": degrees from true north in three figures, and mils. */
export function azimuthText(bearing) {
  const degrees = Math.round(bearing) % 360;
  const mils = Math.round((bearing * 6400) / 360) % 6400;
  return `${String(degrees).padStart(3, '0')}° (${degrees === 0 ? 0 : mils} mils)`;
}

export const legText = (leg) => `${distanceText(leg.metres)} · ${azimuthText(leg.bearing)}`;
