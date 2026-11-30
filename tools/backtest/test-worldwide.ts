import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeGridDimensions,
  gridCenters,
  selectFittedCellDeg,
  MAX_GRID_CELLS,
} from '../../src/shared/grid';
import { isPointInBBox } from '../../src/shared/geo';
import { REGIONS } from '../../src/shared/regions';
import { RateLimiter } from '../../src/server/lib/rateLimit';
import { createCacheManager } from '../../src/server/lib/cache';
import { fetchUSGSDataChunked } from '../../src/shared/catalog';
import { groundExplanation } from '../../src/shared/grounding';
import { extractCellFeatures } from '../../src/shared/features';
import { DAY_MS } from '../../src/shared/etas';
import { scaleHorizon } from '../../src/shared/scoring';
import { PredictModelSchema, ModelEvalSchema } from '../../src/shared/schemas';
import model from '../../public/models/nowcast.json';
import evaluation from '../../public/models/nowcast_eval.json';
import app from '../../src/server/index';

for (const id of [
  'global',
  'iran',
  'southeast_asia',
  'ring_of_fire',
] as const) {
  test('fitted grid covers ' + id, () => {
    const bounds = REGIONS[id].bbox;
    const fit = selectFittedCellDeg(bounds, 0.25);
    const cells = gridCenters(bounds, fit.cellDeg);
    assert.equal(cells.length, fit.rows * fit.cols);
    assert.ok(
      cells.length <= MAX_GRID_CELLS &&
        cells.every((c) => isPointInBBox(c.lat, c.lon, bounds)),
    );
  });
}
test('rate limits refill in seconds', async (t) => {
  let clock = 0;
  t.mock.method(Date, 'now', () => clock);
  const limiter = new RateLimiter();
  for (let i = 0; i < 30; i++)
    assert.ok((await limiter.checkLimit('test')).allowed);
  assert.equal((await limiter.checkLimit('test')).retryAfterSeconds, 20);
  clock = 19500;
  assert.equal((await limiter.checkLimit('test')).retryAfterSeconds, 1);
  clock = 20000;
  assert.ok((await limiter.checkLimit('test')).allowed);
});
test('zero-binding caches share entries until TTL expires', async (t) => {
  let clock = 1000;
  t.mock.method(Date, 'now', () => clock);
  await createCacheManager().set('expiry-test', 'ok', { ttl: 1 });
  clock = 1999;
  assert.equal(await createCacheManager().get('expiry-test'), 'ok');
  clock++;
  assert.equal(await createCacheManager().get('expiry-test'), null);
});
test('bundled artifacts and real feature differentiation', () => {
  PredictModelSchema.parse(model);
  ModelEvalSchema.parse(evaluation);
  const events = [{ t: DAY_MS, lat: 30, lon: 52, mag: 5 }];
  const vector = (lon: number) =>
    extractCellFeatures(30, lon, 2 * DAY_MS, events, {
      rateRadiusKm: 100,
      M0: 4.5,
    });
  assert.ok(vector(52).etas > vector(1).etas);
  assert.equal(vector(52).maxMag_7, 5);
  assert.equal(vector(1).rate_90, 0);
  assert.ok(scaleHorizon(0.2, 7, 7) > scaleHorizon(0.2, 7, 1));
});
test('local explanation excludes Alaska, Japan and Chile', () => {
  const recentEvents = [
    [30, 52],
    [62, -150],
    [35, 140],
    [-33, -70],
  ].map(([lat, lon]) => ({ lat, lon, mag: 5, time: 1, place: String(lat) }));
  const result = groundExplanation({
    bbox: REGIONS.iran.bbox,
    topCells: [{ lat: 30, lon: 52, probability: 0.1 }],
    recentEvents,
    horizonDays: 1,
    m0Threshold: 4.5,
    modelRegion: 'Global',
  });
  assert.deepEqual(result.recentEvents, [recentEvents[0]]);
  assert.equal(result.topCells[0].nearestPlace, '30');
});
const feature = {
  id: 'event',
  geometry: { coordinates: [52.5, 30.5, 10] },
  properties: { mag: 5, time: Date.now() - DAY_MS },
};
for (const overflow of ['400', 'near-limit'])
  test(
    'catalog bisects ' + overflow + ' and deduplicates boundary events',
    async () => {
      let calls = 0;
      const events = await fetchUSGSDataChunked(
        {
          starttime: '2025-01-01',
          endtime: '2025-01-05',
          minmagnitude: 4,
          minlatitude: 25,
          maxlatitude: 40,
          minlongitude: 44,
          maxlongitude: 64,
        },
        180,
        async () => {
          if (++calls === 1)
            return overflow === '400'
              ? new Response('Too many', { status: 400 })
              : Response.json({ features: Array(19500).fill(null) });
          return Response.json({ features: [feature] });
        },
      );
      assert.equal(calls, 3);
      assert.equal(events.length, 1);
    },
  );
test('prediction HTTP paths enforce grid, reuse responses and catalog, and scale horizon', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return Response.json({ features: [feature] });
  });
  const get = (step: number, horizon: number) =>
    app.request(
      `/api/predict?bbox=44,25,64,40&cellDeg=${step}&horizon=${horizon}&M0=4.5`,
    );
  const invalid = await get(0.5, 7);
  assert.equal(invalid.status, 400);
  assert.equal(
    ((await invalid.json()) as { totalCells: number }).totalCells,
    1200,
  );
  assert.equal(computeGridDimensions(REGIONS.iran.bbox, 0.5).totalCells, 1200);
  assert.equal(calls, 0);
  const first = await get(1, 7);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('X-Cache'), 'MISS');
  assert.equal(first.headers.get('X-RateLimit-Remaining'), '29');
  const week = (await first.json()) as {
    total_cells: number;
    model_region: string;
    max_probability: number;
    cells: { features: { etas: number } }[];
  };
  assert.equal(week.total_cells, 300);
  assert.ok(
    week.model_region &&
      new Set(week.cells.map((c) => c.features.etas)).size > 1,
  );
  assert.equal((await get(1, 7)).headers.get('X-Cache'), 'HIT');
  const next = await get(1, 1);
  assert.equal(next.headers.get('X-RateLimit-Remaining'), '28');
  assert.ok(
    ((await next.json()) as typeof week).max_probability < week.max_probability,
  );
  assert.equal(calls, 1);
});
