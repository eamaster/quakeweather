import { Hono } from 'hono';
import bundled from '../../../public/models/nowcast.json';
import { PredictModelSchema, PredictQuerySchema } from '../../shared/schemas';
import {
  computeGridDimensions,
  gridCenters,
  MAX_GRID_CELLS,
  selectFittedCellDeg,
} from '../../shared/grid';
import { extractCellFeatures, RATE_RADIUS_KM } from '../../shared/features';
import { applyCalibration, predict, scaleHorizon } from '../../shared/scoring';
import {
  createCacheManager,
  cacheOptions,
  type CacheManager,
} from '../lib/cache';
import { RateLimiter, enforceLimit } from '../lib/rateLimit';
import { fetchRegionalCatalog90d } from '../lib/usgs';
import type { Env, PredictResponse } from '../lib/types';

const baseline = PredictModelSchema.parse(bundled);
const limiter = new RateLimiter();
async function loadModel(url: string | undefined, cache: CacheManager) {
  if (url) {
    const key = 'model:' + url;
    try {
      let model = await cache.get<typeof baseline>(key);
      if (!model) {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw new Error('Unavailable model');
        model = PredictModelSchema.parse(await response.json());
        await cache.set(key, model, cacheOptions.predict);
      }
      return { model, source: 'configured_url' as const };
    } catch {
      console.warn(
        'Configured model unavailable or invalid. Serving bundled baseline.',
      );
    }
  }
  return { model: baseline, source: 'bundled' as const };
}
const route = new Hono<{ Bindings: Env }>();
route.get('/', async (c) => {
  const input = PredictQuerySchema.safeParse(c.req.query());
  if (!input.success)
    return c.json(
      { error: 'Invalid prediction parameters', message: input.error.message },
      400,
    );
  const cache = createCacheManager(c.env);
  const { model, source } = await loadModel(c.env?.MODEL_URL, cache);
  const {
    bbox = model.config.bbox,
    horizon = model.config.horizon,
    M0 = model.config.M0_label,
  } = input.data;
  const cellDeg =
    input.data.cellDeg ??
    selectFittedCellDeg(bbox, model.config.cellDeg).cellDeg;
  const dims = computeGridDimensions(bbox, cellDeg);
  if (dims.totalCells > MAX_GRID_CELLS)
    return c.json(
      {
        error: 'Grid too large',
        ...dims,
        suggestedCellDeg: selectFittedCellDeg(bbox, cellDeg).cellDeg,
      },
      400,
    );
  const key = JSON.stringify([
    'predict',
    model.version,
    model.trained,
    source,
    bbox,
    cellDeg,
    horizon,
    M0,
  ]);
  const cached = await cache.get<PredictResponse>(key);
  if (cached) return c.json(cached, 200, { 'X-Cache': 'HIT' });
  const denied = await enforceLimit(c, limiter);
  if (denied) return denied;
  const now = Date.now();
  let events;
  try {
    events = await fetchRegionalCatalog90d(
      bbox,
      model.config.Mc_min,
      cache,
      now,
    );
  } catch {
    return c.json(
      {
        error: 'USGS catalog unavailable',
        message: 'The earthquake catalog could not be loaded.',
      },
      502,
    );
  }
  const cells = gridCenters(bbox, cellDeg).map(({ lat, lon }) => {
    const features = extractCellFeatures(lat, lon, now, events, {
      rateRadiusKm: RATE_RADIUS_KM,
      M0,
      etasParams: model.etas_params,
    });
    const base = applyCalibration(
      predict(features, model.model),
      model.calibration,
    );
    return {
      lat,
      lon,
      features,
      lambda: features.etas,
      probability: scaleHorizon(base, model.config.horizon, horizon),
    };
  });
  const result: PredictResponse = {
    type: 'nowcast',
    generated: new Date(now).toISOString(),
    model_version: model.version,
    model_trained: model.trained,
    model_region: model.region.name,
    is_global_model: model.region.is_global,
    model_source: source,
    horizon_days: horizon,
    M0_threshold: M0,
    bbox,
    cellDeg,
    rows: dims.rows,
    cols: dims.cols,
    total_cells: cells.length,
    cells,
    max_probability: Math.max(...cells.map((c) => c.probability)),
    mean_probability:
      cells.reduce((sum, c) => sum + c.probability, 0) / cells.length,
    disclaimer: `Experimental baseline for M≥${model.config.M0_label}. The selected magnitude filters the recent-event feature. Regional forecast accuracy is unverified.`,
  };
  await cache.set(key, result, cacheOptions.predict);
  return c.json(result, 200, { 'X-Cache': 'MISS' });
});
export default route;
