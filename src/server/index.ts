import {MODEL_CAPABILITY} from '../shared/outlook';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { Env } from './lib/types';
import quakesRoute from './routes/quakes';
import weatherRoute from './routes/weather';
import insightRoute from './routes/insight';
import predictRoute from './routes/predict';
import aftershockRoute from './routes/aftershock';
import explainRoute from './routes/explain';

const app = new Hono<{ Bindings: Env }>();

const defaultOrigins = ['https://hesam.me', 'https://eamaster.github.io', 'https://quakeweather-api.smah0085.workers.dev', 'http://localhost:5173', 'http://127.0.0.1:5173'];

app.use('*', async (c, next) => {
  await next();
  c.header('X-Frame-Options', 'DENY');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
});
app.use('*', cors({
  origin: (origin, c) => {
    const origins = c.env?.ALLOWED_ORIGINS?.split(',').map((s: string) => s.trim()) ?? defaultOrigins;
    return origins.includes(origin) ? origin : null;
  },
  allowMethods: ['GET', 'POST', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Cache-Control'],
  exposeHeaders: ['Retry-After', 'X-Cache', 'X-RateLimit-Remaining'],
}));

// Health check
app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '2.0.0',
    features: [MODEL_CAPABILITY, 'quakes', 'weather', 'insights', 'predict', 'aftershock', 'explain'],
  });
});

// API routes
app.route('/api/quakes', quakesRoute);
app.route('/api/weather', weatherRoute);
app.route('/api/insight', insightRoute);
app.route('/api/predict', predictRoute);
app.route('/api/aftershock', aftershockRoute);
app.route('/api/explain', explainRoute);

// Root endpoint
app.get('/', (c) => {
  return c.json({
    name: 'QuakeWeather API',
    version: '2.0.0',
    endpoints: {
      health: '/api/health',
      quakes: '/api/quakes',
      weather: '/api/weather',
      insight: '/api/insight',
      predict: '/api/predict (EXPERIMENTAL)',
      aftershock: '/api/aftershock (EXPERIMENTAL)',
      explain: '/api/explain (EXPERIMENTAL)',
    },
    disclaimer: 'Experimental prediction features are for educational use only. NOT for safety-critical decisions.',
  });
});

export default app;

