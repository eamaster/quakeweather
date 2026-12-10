import {z} from 'zod';
import type {FeedType} from './types';

export const OUTLOOK_FEED = '4.5_month';
export const MODEL_CAPABILITY = 'predict-wrapped-bounds';
export function summaryUrl(feed: FeedType | typeof OUTLOOK_FEED) {
  return `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${feed}.geojson`;
}

const productSchema = z.object({
  properties: z.object({
    products: z.object({
      oaf: z.array(z.object({
        status: z.string().optional(),
        preferredWeight: z.number().default(0),
        updateTime: z.number(),
        contents: z.record(z.object({url:z.string().optional()})),
      })).optional(),
    }),
  }),
});

export function forecastUrl(detail: unknown) {
  const products = productSchema.parse(detail).properties.products.oaf ?? [];
  const preferred = products.filter(p => p.status !== 'DELETE')
    .sort((a,b) => b.preferredWeight - a.preferredWeight || b.updateTime - a.updateTime)[0];
  return preferred?.contents['forecast.json']?.url;
}

const bulletin = z.object({
  creationTime: z.number(),
  expireTime: z.number(),
  forecast: z.array(z.object({
    label: z.string(), timeStart: z.number(), timeEnd: z.number(),
    bins: z.array(z.object({magnitude:z.number(), probability:z.number().min(0).max(1)})),
  })),
});

export function activeForecast(data:unknown, now:number) {
  const report = bulletin.parse(data);
  if (report.creationTime > now || report.expireTime <= now) return [];
  return report.forecast.filter(w => w.timeStart <= now && now < w.timeEnd && w.bins.length);
}
