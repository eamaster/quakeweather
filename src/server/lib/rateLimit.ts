import type { Context } from 'hono';
type Bucket = { tokens: number; updated: number };
export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private nextCleanup = 0;
  constructor(
    readonly maxTokens = 30,
    readonly windowSeconds = 600,
  ) {}
  async checkLimit(identifier: string) {
    const now = Date.now();
    if (now >= this.nextCleanup) {
      for (const [key, bucket] of this.buckets) {
        if (now - bucket.updated >= this.windowSeconds * 1000)
          this.buckets.delete(key);
      }
      this.nextCleanup = now + this.windowSeconds * 1000;
    }
    const refillRate = this.maxTokens / this.windowSeconds;
    const bucket = this.buckets.get(identifier) ?? {
      tokens: this.maxTokens,
      updated: now,
    };
    const tokens = Math.min(
      this.maxTokens,
      bucket.tokens + ((now - bucket.updated) / 1000) * refillRate,
    );
    const allowed = tokens >= 1;
    const balance = tokens - Number(allowed);
    this.buckets.set(identifier, { tokens: balance, updated: now });
    return {
      allowed,
      remaining: Math.floor(balance),
      limit: this.maxTokens,
      windowSeconds: this.windowSeconds,
      retryAfterSeconds: allowed
        ? 0
        : Math.max(1, Math.ceil((1 - balance) / refillRate)),
    };
  }
}
export const weatherRateLimiter = new RateLimiter();
export async function enforceLimit(c: Context, limiter: RateLimiter) {
  const result = await limiter.checkLimit(
    c.req.header('CF-Connecting-IP') ??
      c.req.header('X-Forwarded-For') ??
      'unknown',
  );
  c.header('X-RateLimit-Limit', String(result.limit));
  c.header('X-RateLimit-Remaining', String(result.remaining));
  if (result.allowed) return;
  c.header('Retry-After', String(result.retryAfterSeconds));
  return c.json(
    {
      error: 'Rate limit exceeded',
      message: `Maximum ${result.limit} requests per ${Math.round(result.windowSeconds / 60)} minutes.`,
    },
    429,
  );
}
