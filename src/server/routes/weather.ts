import { Hono } from 'hono';
import { Env } from '../lib/types';
import { createCacheManager } from '../lib/cache';
import { fetchWeather } from '../lib/openweather';
import { enforceLimit, weatherRateLimiter } from '../lib/rateLimit';
import { z } from 'zod';

const weatherRoute = new Hono<{ Bindings: Env }>();

const weatherQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  t: z.coerce.number().optional(),
});

weatherRoute.get('/', async (c) => {
  try {
    const query = c.req.query();
    const { lat, lon, t } = weatherQuerySchema.parse(query);

    const limited = await enforceLimit(c, weatherRateLimiter);
    if (limited) return limited;
    const timestamp = t || Date.now();
    const apiKey = c.env.OPENWEATHER_API_KEY;

    if (!apiKey) {
      throw new Error('OpenWeather API key not configured');
    }

    const cache = createCacheManager(c.env);
    const weather = await fetchWeather(lat, lon, timestamp, apiKey, cache);

    return c.json(weather, {
      headers: {
        'Cache-Control': 'public, max-age=600',
        'Content-Type': 'application/json',
      },
    });
  } catch (error) {
    console.error('Error fetching weather:', error);
    
    if (error instanceof Error && error.message.includes('rate limit')) {
      return c.json(
        {
          error: 'Weather API rate limit exceeded',
          message: 'The weather service is temporarily unavailable. Please try again later.',
        },
        503
      );
    }

    return c.json(
      {
        error: 'Failed to fetch weather data',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      500
    );
  }
});

export default weatherRoute;

