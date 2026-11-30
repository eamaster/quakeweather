import type { BBox } from './types';
export const R_EARTH_KM = 6371;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export const normalizeLon = (lon: number) =>
  lon >= -180 && lon <= 180 ? lon : ((((lon + 180) % 360) + 360) % 360) - 180;
export const longitudeSpan = ([w, , e]: BBox) => (e >= w ? e - w : 360 + e - w);
export function normalizeBBox([w, s, e, n]: BBox): BBox {
  const world = Math.abs(e - w) >= 360;
  return [
    world ? -180 : normalizeLon(w),
    Math.max(-90, s),
    world ? 180 : normalizeLon(e),
    Math.min(90, n),
  ];
}
export function isPointInBBox(
  lat: number,
  lon: number,
  bbox: BBox,
  padDeg = 0,
) {
  const offset = (((lon - bbox[0] + padDeg) % 360) + 360) % 360;
  return (
    lat >= bbox[1] - padDeg &&
    lat <= bbox[3] + padDeg &&
    offset <= longitudeSpan(bbox) + 2 * padDeg
  );
}
export type Point = { lat: number; lon: number };
export function minDistanceToCellsKm(lat: number, lon: number, cells: Point[]) {
  return cells.reduce(
    (d, cell) => Math.min(d, haversineKm(lat, lon, cell.lat, cell.lon)),
    Infinity,
  );
}
export function destinationPoint(
  lat: number,
  lon: number,
  distanceKm: number,
  bearingRad: number,
): Point {
  const delta = distanceKm / R_EARTH_KM;
  const phi = toRad(lat);
  const end = Math.asin(
    Math.sin(phi) * Math.cos(delta) +
      Math.cos(phi) * Math.sin(delta) * Math.cos(bearingRad),
  );
  const offset = Math.atan2(
    Math.sin(bearingRad) * Math.sin(delta) * Math.cos(phi),
    Math.cos(delta) - Math.sin(phi) * Math.sin(end),
  );
  return {
    lat: (end * 180) / Math.PI,
    lon: normalizeLon(lon + (offset * 180) / Math.PI),
  };
}
