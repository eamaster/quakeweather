import { AftershockQuerySchema } from '../../shared/schemas';
import { destinationPoint } from '../../shared/geo';
import { fetchRegionalCatalog90d } from '../lib/usgs';
import { Hono } from 'hono';
import { Env } from '../lib/types';
import { cacheOptions, createCacheManager } from '../lib/cache';
import { RateLimiter, enforceLimit } from '../lib/rateLimit';
import { etasIntensity, probAtLeastOne } from '../lib/etas';

const aftershockRoute = new Hono<{ Bindings: Env }>();

const rateLimiter = new RateLimiter();
aftershockRoute.get('/', async c => {
  const query = AftershockQuerySchema.safeParse(c.req.query());
  if (!query.success) return c.json({error:'Invalid aftershock parameters'},400);
  const {lat,lon,time,eventId,mag,m0,horizon,radius,nPoints} = query.data;
  const cacheKey = 'aftershock:'+JSON.stringify(query.data);
  const cache = createCacheManager(c.env);
  const cached = await cache.get(cacheKey);
  if (cached) return c.json(cached,200,{'X-Cache':'HIT'});
  const limited = await enforceLimit(c,rateLimiter);
  if (limited) return limited;
  try {
    const catalog = await fetchRegionalCatalog90d([lon,lat,lon,lat],Math.max(m0-1,2.5),cache,time);
    const events = catalog.filter(e=>e.t < time);
    // Add the mainshock itself
    events.push({ t: time, lat, lon, mag });
    
    // Compute ETAS intensity at center and probability
    const lambda = etasIntensity(events, time + 1000, lat, lon, {
      radiusKm: radius,
      M0: m0,
    });
    
    const probability = probAtLeastOne(lambda, horizon);
    
    // Generate probability ring (circle of points)
    const ringPoints: { lat: number; lon: number; probability: number }[] = [];
    
    for (let i = 0; i < nPoints; i++) {
      const angle = (i / nPoints) * 2 * Math.PI;
      const {lat:ringLat,lon:ringLon} = destinationPoint(lat,lon,radius,angle);
      // Compute ETAS intensity at this ring point
      const ringLambda = etasIntensity(events, time + 1000, ringLat, ringLon, {
        radiusKm: radius,
        M0: m0,
      });
      
      const ringProb = probAtLeastOne(ringLambda, horizon);
      
      ringPoints.push({
        lat: ringLat,
        lon: ringLon,
        probability: ringProb,
      });
    }
    
    const result = {
      type: 'aftershock',
      generated: new Date().toISOString(),
      mainshock: {
        eventId,
        lat,
        lon,
        mag,
        time,
      },
      parameters: {
        m0_threshold: m0,
        horizon_days: horizon,
        radius_km: radius,
      },
      center_probability: probability,
      center_lambda: lambda,
      ring: ringPoints,
      statistics: {
        max_probability: Math.max(...ringPoints.map(p => p.probability)),
        mean_probability: ringPoints.reduce((sum, p) => sum + p.probability, 0) / ringPoints.length,
        min_probability: Math.min(...ringPoints.map(p => p.probability)),
      },
      recent_events_count: events.length,
      disclaimer: 'EXPERIMENTAL AFTERSHOCK PROBABILITIES - Educational use only. NOT for safety-critical decisions.',
    };
    
    // Cache result
    await cache.set(cacheKey, result, cacheOptions.aftershock);
    
    return c.json(result, {
      headers: {
        'Cache-Control': 'public, max-age=900',
        'X-Cache': 'MISS',
      },
    });
    
  } catch (error) {
    console.error('Error computing aftershock probability:', error);
    return c.json(
      {
        error: 'Failed to compute aftershock probability',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      500
    );
  }
});

export default aftershockRoute;

