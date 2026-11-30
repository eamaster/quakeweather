export function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(36);
}

export function roundCoordinate(coord: number, precision: number = 2): number {
  return Math.round(coord * Math.pow(10, precision)) / Math.pow(10, precision);
}

export function createCacheKey(prefix: string, params: Record<string, any>): string {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return `${prefix}:${hashString(sorted)}`;
}

export function isStale(timestamp: number, maxAgeSeconds: number): boolean {
  return Date.now() - timestamp > maxAgeSeconds * 1000;
}

export function formatDate(timestamp: number): string {
  return new Date(timestamp).toISOString();
}

