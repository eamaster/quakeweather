import { DAY_MS, parseUSGSGeoJSON, type QuakeEvent } from './etas';
export interface CatalogQuery {
  starttime: string;
  endtime: string;
  minmagnitude: number;
  minlatitude: number;
  maxlatitude: number;
  minlongitude: number;
  maxlongitude: number;
}
export async function fetchUSGSDataChunked(
  query: CatalogQuery,
  chunkDays = 180,
  request: typeof fetch = fetch,
): Promise<QuakeEvent[]> {
  if (!Number.isFinite(chunkDays) || chunkDays <= 0)
    throw new Error('Expected a positive catalog window');
  if (query.minlongitude > query.maxlongitude) {
    const east = await fetchUSGSDataChunked(
      { ...query, maxlongitude: 180 },
      chunkDays,
      request,
    );
    const west = await fetchUSGSDataChunked(
      { ...query, minlongitude: -180 },
      chunkDays,
      request,
    );
    return [
      ...new Map([...east, ...west].map((event) => [event.id, event])).values(),
    ];
  }
  const byId = new Map<string, QuakeEvent>();
  async function read(start: number, end: number): Promise<void> {
    const params = new URLSearchParams({ format: 'geojson' });
    for (const [key, value] of Object.entries(query))
      params.set(key, String(value));
    params.set('starttime', new Date(start).toISOString());
    params.set('endtime', new Date(end).toISOString());
    const res = await request(
      'https://earthquake.usgs.gov/fdsnws/event/1/query?' + params,
    );
    if (res.status === 204) return;
    if (!res.ok && res.status !== 400)
      throw new Error(`USGS catalog returned ${res.status}`);
    const body = res.ok
      ? ((await res.json()) as { features: unknown[] })
      : null;
    if (!body || body.features.length >= 19500) {
      if (end - start < 1000)
        throw new Error('USGS catalog window could not be resolved');
      const mid = Math.floor((start + end) / 2);
      await read(start, mid);
      await read(mid, end);
      return;
    }
    for (const event of parseUSGSGeoJSON(body))
      if (event.id) byId.set(event.id, event);
  }
  const stop = Date.parse(query.endtime);
  for (
    let from = Date.parse(query.starttime);
    from < stop;
    from += chunkDays * DAY_MS
  ) {
    await read(from, Math.min(from + chunkDays * DAY_MS, stop));
  }
  return [...byId.values()];
}
