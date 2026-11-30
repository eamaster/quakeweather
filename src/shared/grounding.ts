import { haversineKm, isPointInBBox, minDistanceToCellsKm } from './geo';
import type { ExplainRequest } from './schemas';
import { DEFAULT_ETAS_PARAMS } from './etas';
export function groundExplanation(input: ExplainRequest) {
  const radius = DEFAULT_ETAS_PARAMS.radiusKm;
  const ranked = input.recentEvents
    .map((event) => ({
      event,
      distance: minDistanceToCellsKm(event.lat, event.lon, input.topCells),
    }))
    .filter(
      ({ event, distance }) =>
        distance <= radius ||
        isPointInBBox(event.lat, event.lon, input.bbox, 2),
    )
    .sort((a, b) => a.distance - b.distance || b.event.mag - a.event.mag);
  const topCells = input.topCells.map((cell) => {
    let nearest: ExplainRequest['recentEvents'][number] | undefined;
    let distance = Infinity;
    for (const { event } of ranked) {
      const km = haversineKm(cell.lat, cell.lon, event.lat, event.lon);
      if (km <= radius && km < distance) {
        nearest = event;
        distance = km;
      }
    }
    return {
      ...cell,
      nearestPlace: nearest?.place ?? null,
      nearestDistanceKm: nearest ? distance : null,
      nearestMag: nearest?.mag ?? null,
    };
  });
  return {
    ...input,
    topCells,
    recentEvents: ranked.slice(0, 30).map((r) => r.event),
  };
}
