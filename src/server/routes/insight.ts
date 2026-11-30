import { Hono } from 'hono';
import { Env, QuakeFeature, WeatherResponse } from '../lib/types';
import { contentCacheKey, createCacheManager, cacheOptions } from '../lib/cache';
import { generateInsight } from '../lib/insight';

const insightRoute = new Hono<{ Bindings: Env }>();


insightRoute.post('/', async (c) => {
  try {
    const body = await c.req.json();
    const { quake, weather } = body as { quake: QuakeFeature; weather: WeatherResponse };

    if (!quake || !weather) {
      return c.json(
        {
          error: 'Missing required data',
          message: 'Both quake and weather data are required',
        },
        400
      );
    }

    const cacheKey = await contentCacheKey("insight", {quake,weather});
    const cache = createCacheManager(c.env);

    // Check cache
    const cached = await cache.get(cacheKey);
    if (cached) {
      return c.json(cached, {
        headers: {
          'Cache-Control': 'public, max-age=300',
          'Content-Type': 'application/json',
        },
      });
    }

    const insight = generateInsight(quake, weather);

    // Cache result
    await cache.set(cacheKey, insight, cacheOptions.insight);

    return c.json(insight, {
      headers: {
        'Cache-Control': 'public, max-age=300',
        'Content-Type': 'application/json',
      },
    });
  } catch (error) {
    console.error('Error generating insight:', error);
    return c.json(
      {
        error: 'Failed to generate insight',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      500
    );
  }
});

export default insightRoute;

