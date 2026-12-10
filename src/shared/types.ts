export interface Env {
  OPENWEATHER_API_KEY: string;
  MAPBOX_TOKEN: string;
  AI?: Ai;
  EXPLANATION_MODEL?: string;
  COHERE_API_KEY?: string;
  MODEL_URL?: string;
  ALLOWED_ORIGINS?: string;
  CACHE_KV?: KVNamespace;
}

export type BBox = [number, number, number, number];

export interface QuakeFeature {
  type: 'Feature';
  properties: {
    mag: number;
    place: string;
    time: number;
    updated: number;
    tz: number | null;
    url: string;
    detail: string;
    felt: number | null;
    cdi: number | null;
    mmi: number | null;
    alert: string | null;
    status: string;
    tsunami: number;
    sig: number;
    net: string;
    code: string;
    ids: string;
    sources: string;
    types: string;
    nst: number | null;
    dmin: number | null;
    rms: number;
    gap: number | null;
    magType: string;
    type: string;
    title: string;
    contextScore?: number;
  };
  geometry: {
    type: 'Point';
    coordinates: [number, number, number]; // [lon, lat, depth]
  };
  id: string;
}

export interface QuakeCollection {
  type: 'FeatureCollection';
  metadata: {
    generated: number;
    url: string;
    title: string;
    status: number;
    api: string;
    count: number;
  };
  features: QuakeFeature[];
}

export interface WeatherCurrent {
  dt: number;
  temp: number;
  feels_like: number;
  pressure: number;
  humidity: number;
  dew_point: number;
  uvi: number;
  clouds: number;
  visibility: number;
  wind_speed: number;
  wind_deg: number;
  wind_gust?: number;
  weather: Array<{
    id: number;
    main: string;
    description: string;
    icon: string;
  }>;
  pop?: number;
}

export interface WeatherHourly {
  dt: number;
  temp: number;
  feels_like: number;
  pressure: number;
  humidity: number;
  wind_speed: number;
  wind_gust?: number;
  weather: Array<{
    id: number;
    main: string;
    description: string;
    icon: string;
  }>;
  pop: number;
}

export interface WeatherAlert {
  sender_name: string;
  event: string;
  start: number;
  end: number;
  description: string;
}

export interface WeatherResponse {
  current: WeatherCurrent;
  hourly?: WeatherHourly[];
  daily?: any[];
  alerts?: WeatherAlert[];
  approximate?: boolean;
}

export interface InsightResponse {
  text: string;
  bullets: string[];
  disclaimer: string;
}

export type FeedType =
  | 'all_hour'
  | 'all_day'
  | '2.5_day'
  | '4.5_week'
  | 'significant_month';

// Prediction types
export interface PredictCell {
  lat: number;
  lon: number;
  probability: number;
  lambda: number;
  features: Record<string, number>;
}

export interface PredictResponse {
  type: 'nowcast';
  generated: string;
  model_version: string;
  model_trained: string;
  model_region: string;
  is_global_model: boolean;
  model_source: 'configured_url' | 'bundled';
  rows: number;
  cols: number;
  horizon_days: number;
  M0_threshold: number;
  bbox: [number, number, number, number];
  cellDeg: number;
  total_cells: number;
  cells: PredictCell[];
  max_probability: number;
  mean_probability: number;
  disclaimer: string;
}

export interface AftershockResponse {
  type: 'aftershock';
  generated: string;
  mainshock: {
    eventId: string;
    lat: number;
    lon: number;
    mag: number;
    time: number;
  };
  parameters: {
    m0_threshold: number;
    horizon_days: number;
    radius_km: number;
  };
  center_probability: number;
  center_lambda: number;
  ring: Array<{ lat: number; lon: number; probability: number }>;
  statistics: {
    max_probability: number;
    mean_probability: number;
    min_probability: number;
  };
  recent_events_count: number;
  disclaimer: string;
}

export interface ExplainResponse {
  explanation: string;
  generated: string;
  top_cells_analyzed: any[];
  recent_events_analyzed: any[];
  disclaimer: string;
}
