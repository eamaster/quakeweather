import type { Env } from './types';
type Entry = { data: unknown; expires: number; etag?: string };
const memory = new Map<string, Entry>();
const MAX_ENTRIES = 200;
export const cacheOptions = {
  quakes: { ttl: 90, staleWhileRevalidate: 60 },
  weather: { ttl: 600 },
  insight: { ttl: 300 },
  predict: { ttl: 900 },
  catalog: { ttl: 900 },
  aftershock: { ttl: 900 },
  explain: { ttl: 900 },
};
const urlFor = (key: string) =>
  'https://cache.quakeweather-api.internal/' + encodeURIComponent(key);
function remember(key: string, entry: Entry) {
  memory.delete(key);
  memory.set(key, entry);
  if (memory.size > MAX_ENTRIES) memory.delete(memory.keys().next().value!);
}
export class CacheManager {
  constructor(
    private edge?: Cache,
    private kv?: KVNamespace,
  ) {}
  async get<T>(key: string): Promise<T | null> {
    let entry = memory.get(key);
    if (!entry || entry.expires <= Date.now()) {
      memory.delete(key);
      const response = await this.edge?.match(urlFor(key));
      entry = response
        ? ((await response.json()) as Entry)
        : ((await this.kv?.get<Entry>(key, 'json')) ?? undefined);
    }
    if (!entry || entry.expires <= Date.now()) return null;
    remember(key, entry);
    return entry.data as T;
  }
  async set<T>(key: string, data: T, options: { ttl: number }, etag?: string) {
    const entry = { data, expires: Date.now() + options.ttl * 1000, etag };
    remember(key, entry);
    if (this.edge || this.kv) {
      const json = JSON.stringify(entry);
      await Promise.all([
        this.edge?.put(
          urlFor(key),
          new Response(json, {
            headers: { 'Cache-Control': `public, max-age=${options.ttl}` },
          }),
        ),
        this.kv?.put(key, json, { expirationTtl: options.ttl }),
      ]);
    }
  }
}
export const createCacheManager = (env?: Env) =>
  new CacheManager(
    (
      globalThis as typeof globalThis & { caches?: { default?: Cache } }
    ).caches?.default,
    env?.CACHE_KV,
  );

export async function contentCacheKey(prefix: string, value: unknown) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return (
    prefix +
    ':' +
    Array.from(new Uint8Array(digest), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('')
  );
}
