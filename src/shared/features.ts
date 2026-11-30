import {
  DEFAULT_ETAS_PARAMS,
  DAY_MS,
  etasIntensity,
  type EtasParams,
  type QuakeEvent,
} from './etas';
import { haversineKm, normalizeLon } from './geo';
export const RATE_RADIUS_KM = 100;
export function extractCellFeatures(
  lat: number,
  lon: number,
  timeMs: number,
  events: QuakeEvent[],
  options: {
    rateRadiusKm: number;
    M0: number;
    etasParams?: Partial<EtasParams>;
  },
) {
  const params = { ...DEFAULT_ETAS_PARAMS, ...options.etasParams };
  const radius = Math.max(params.radiusKm, options.rateRadiusKm);
  const latWindow = radius / 111 + 0.5;
  const maxLatitude = Math.min(90, Math.abs(lat) + latWindow);
  const lonWindow =
    radius / (111 * Math.cos((maxLatitude * Math.PI) / 180)) + 0.5;
  const local: QuakeEvent[] = [];
  const features = {
    rate_7: 0,
    rate_30: 0,
    rate_90: 0,
    maxMag_7: 0,
    maxMag_30: 0,
    maxMag_90: 0,
    time_since_last: 999,
    etas: 0,
  };
  for (const event of events) {
    const age = (timeMs - event.t) / DAY_MS;
    if (
      age <= 0 ||
      age > Math.max(90, params.timeWindowDays) ||
      Math.abs(event.lat - lat) > latWindow ||
      Math.abs(normalizeLon(event.lon - lon)) > lonWindow
    )
      continue;
    local.push(event);
    if (haversineKm(lat, lon, event.lat, event.lon) > options.rateRadiusKm)
      continue;
    if (event.mag >= options.M0)
      features.time_since_last = Math.min(features.time_since_last, age);
    for (const window of [7, 30, 90] as const) {
      if (age > window) continue;
      features[`rate_${window}`] += 1 / window;
      features[`maxMag_${window}`] = Math.max(
        features[`maxMag_${window}`],
        event.mag,
      );
    }
  }
  features.etas = etasIntensity(local, timeMs, lat, lon, params);
  return features;
}
export type CellFeatureVector = ReturnType<typeof extractCellFeatures>;
