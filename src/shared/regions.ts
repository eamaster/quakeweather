import type { BBox } from './types';
export const REGIONS = {
  global: { name: 'Global', bbox: [-180, -90, 180, 90] },
  iran: { name: 'Iran / Zagros', bbox: [44, 25, 64, 40] },
  southeast_asia: { name: 'SE Asia', bbox: [95, -12, 141, 7] },
  japan: { name: 'Japan', bbox: [128, 30, 146, 46] },
  california: { name: 'California', bbox: [-125, 32, -114, 42] },
  new_zealand: { name: 'New Zealand', bbox: [165, -48, 180, -34] },
  ring_of_fire: { name: 'Pacific Ring of Fire', bbox: [120, -50, -60, 60] },
} satisfies Record<string, { name: string; bbox: BBox }>;
export type RegionId = keyof typeof REGIONS;
