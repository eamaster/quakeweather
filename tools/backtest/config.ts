import {REGIONS,type RegionId} from '../../src/shared/regions';
import {DEFAULT_ETAS_PARAMS,type EtasParams} from '../../src/shared/etas';
import {RATE_RADIUS_KM} from '../../src/shared/features';
function coverage(id:RegionId) {
  return {region:{id,name:REGIONS[id].name,is_global:id==='global'},bbox:REGIONS[id].bbox};
}
// Backtest configuration for earthquake nowcasting model training
// This config uses SE Asia (Malaysia + Indonesia) as the primary region
// with global fallback capabilities

export interface BacktestConfig {
  region:{id:RegionId;name:string;is_global:boolean};
  // Region definition
  bbox: [number, number, number, number];  // [minLon, minLat, maxLon, maxLat]
  cellDeg: number;                         // Grid cell size in degrees

  // Label parameters
  M0_label: number;                        // Minimum magnitude for positive labels
  horizons: number[];                      // Prediction horizons in days

  // Training period
  train_start: string;                     // ISO date or "now"
  train_end: string;                       // ISO date or "now"
  holdout_days: number;                    // Days to hold out for final test

  // Completeness guard
  Mc_min: number;                          // Minimum completeness magnitude

  // Feature extraction
  rate_windows_days: number[];             // Windows for rate calculation
  rate_radius_km: number;                  // Radius around cell for rate features
  include_weather: boolean;                // Include weather anomaly features
  weather_window_hours: number;            // +/- window for weather anomalies

  // ETAS kernel parameters
  etas: EtasParams;
}

// Default configuration: SE Asia (Malaysia + Indonesia)
export const DEFAULT_CONFIG: BacktestConfig = {
  // Region: Malaysia + Indonesia
  ...coverage('southeast_asia'),
  cellDeg: 0.25,

  // Labels
  M0_label: 4.5,            // Use 3.5 for dense regional models (CA/JP)
  horizons: [1, 3, 7],      // Predict 1, 3, and 7 days ahead

  // Training time
  train_start: "2010-01-01",  // Use 2015-01-01 if M0_label=3.5 regionally
  train_end: "now",           // Will resolve to yesterday
  holdout_days: 90,

  // Completeness guard
  Mc_min: 4.0,              // Use 3.0 for dense regions (CA/JP)

  // Features
  rate_windows_days: [7, 30, 90],
  rate_radius_km: RATE_RADIUS_KM,
  include_weather: true,    // Optional; drop if no lift
  weather_window_hours: 24, // +/- window to compute anomalies

  // ETAS kernel (for feature + aftershock ring)
  etas: DEFAULT_ETAS_PARAMS,
};

// Preset configurations for different use cases
export const PRESETS: Record<string, BacktestConfig> = {
  global: {
    ...DEFAULT_CONFIG,
    ...coverage('global'),
    cellDeg: 0.5,
    M0_label: 4.5,
    horizons: [7],
    train_start: "2010-01-01",
    Mc_min: 4.0,
    include_weather: false,  // Too expensive for global
  },

  southeast_asia: {
    ...DEFAULT_CONFIG,
    ...coverage('southeast_asia'),
    cellDeg: 0.25,
    M0_label: 4.5,
    horizons: [1, 3, 7],
    train_start: "2010-01-01",
    Mc_min: 4.0,
  },

  california: {
    ...DEFAULT_CONFIG,
    ...coverage('california'),
    cellDeg: 0.25,
    M0_label: 3.5,
    horizons: [1, 3, 7],
    train_start: "2015-01-01",
    Mc_min: 3.0,
  },

  japan: {
    ...DEFAULT_CONFIG,
    ...coverage('japan'),
    cellDeg: 0.25,
    M0_label: 3.5,
    horizons: [1, 3, 7],
    train_start: "2015-01-01",
    Mc_min: 3.0,
  },

  new_zealand: {
    ...DEFAULT_CONFIG,
    ...coverage('new_zealand'),
    cellDeg: 0.25,
    M0_label: 3.5,
    horizons: [1, 3, 7],
    train_start: "2015-01-01",
    Mc_min: 3.0,
  },

  // Pacific Ring of Fire (extended)
  ring_of_fire: {
    ...DEFAULT_CONFIG,
    ...coverage('ring_of_fire'),
    cellDeg: 0.5,
    M0_label: 4.5,
    horizons: [7],
    train_start: "2010-01-01",
    Mc_min: 4.0,
    include_weather: false,
  },
};

export default DEFAULT_CONFIG;

