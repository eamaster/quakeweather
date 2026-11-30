import { z } from 'zod';
import { longitudeSpan } from './geo';

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);
const positive = z.number().finite().positive();
const probability = z.number().min(0).max(1);
export const BBoxSchema = z
  .tuple([longitude, latitude, longitude, latitude])
  .refine(
    (b) => b[1] < b[3] && longitudeSpan(b) > 0,
    'Expected a non-empty bounding box',
  );
const region = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  is_global: z.boolean(),
});
export const EtasParamsSchema = z.object({
  K: positive,
  alpha: positive,
  p: positive,
  c: positive,
  q: positive,
  d: positive,
  M0: z.number(),
  timeWindowDays: positive.max(90),
  radiusKm: positive,
});
export const PredictModelSchema = z
  .object({
    version: z.string().min(1),
    trained: z.string().datetime(),
    region,
    config: z.object({
      bbox: BBoxSchema,
      cellDeg: positive,
      M0_label: z.number(),
      horizon: positive,
      Mc_min: z.number(),
    }),
    model: z.object({
      intercept: z.number(),
      coeffs: z.record(z.number()),
      featureNames: z.array(z.string()).nonempty(),
    }),
    calibration: z.object({
      type: z.literal('platt').default('platt'),
      A: z.number(),
      B: z.number(),
    }),
    etas_params: EtasParamsSchema,
  })
  .refine(
    (m) =>
      m.model.featureNames.every(
        (n) =>
          n in m.model.coeffs &&
          [
            'rate_7',
            'rate_30',
            'rate_90',
            'maxMag_7',
            'maxMag_30',
            'maxMag_90',
            'time_since_last',
            'etas',
          ].includes(n),
      ),
    'Unsupported model features',
  );
export const ModelEvalSchema = z.object({
  version: z.string(),
  evaluation_date: z.string().datetime(),
  region,
  metrics: z.object({
    auc: probability,
    brier_score: probability,
    precision: probability,
    recall: probability,
    f1_score: probability,
    raw_auc: probability.optional(),
    raw_brier_score: probability.optional(),
  }),
  calibration: z.object({
    reliability_bins: z.array(
      z.object({
        bin: z.number().int().positive(),
        count: z.number().int().nonnegative(),
        mean_prob: probability,
        observed_rate: probability,
      }),
    ),
  }),
  training_info: z.object({
    total_samples: positive,
    positive_samples: z.number(),
    negative_samples: z.number(),
    training_period: z.string(),
    validation_period: z.string(),
  }),
  feature_importance: z
    .array(z.object({ name: z.string(), coeff: z.number() }))
    .optional(),
});
const magnitude = z.coerce.number().min(0).max(10);
export const PredictQuerySchema = z.object({
  bbox: z
    .string()
    .transform((v) => v.split(',').map((s) => (s.trim() ? Number(s) : NaN)))
    .pipe(BBoxSchema)
    .optional(),
  cellDeg: z.coerce.number().positive().max(360).optional(),
  horizon: z.coerce.number().int().min(1).max(7).optional(),
  M0: magnitude.optional(),
});
export const AftershockQuerySchema = z.object({
  eventId: z.string().max(128).default('unknown'),
  lat: z.coerce.number().pipe(latitude),
  lon: z.coerce.number().pipe(longitude),
  mag: magnitude,
  time: z.coerce.number().positive(),
  m0: magnitude.default(3),
  horizon: z.coerce.number().positive().max(30).default(3),
  radius: z.coerce.number().positive().max(500).default(150),
  nPoints: z.coerce.number().int().min(3).max(256).default(64),
});
const point = z.object({ lat: latitude, lon: longitude });
export const ExplainRequestSchema = z.object({
  bbox: BBoxSchema,
  horizonDays: z.number().int().min(1).max(7),
  m0Threshold: magnitude,
  modelRegion: z.string().min(1).max(160),
  topCells: z.array(point.extend({ probability })).min(1).max(5),
  recentEvents: z
    .array(
      point.extend({
        mag: z.number(),
        time: z.number(),
        place: z.string().nullable(),
      }),
    )
    .max(30),
});
export type ExplainRequest = z.infer<typeof ExplainRequestSchema>;
export type ModelEvaluation = z.infer<typeof ModelEvalSchema>;
