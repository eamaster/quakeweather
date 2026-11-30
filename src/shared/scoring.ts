export const sigmoid = (z: number) =>
  1 / (1 + Math.exp(-Math.max(-50, Math.min(50, z))));
export type LogisticModel = {
  intercept: number;
  coeffs: Record<string, number>;
  featureNames: string[];
};
export function predict(
  features: Record<string, number>,
  model: LogisticModel,
) {
  return sigmoid(
    model.featureNames.reduce(
      (sum, name) => sum + features[name] * model.coeffs[name],
      model.intercept,
    ),
  );
}
export function applyCalibration(p: number, cal: { A: number; B: number }) {
  const safe = Math.min(1 - 1e-10, Math.max(1e-10, p));
  return sigmoid(cal.A * Math.log(safe / (1 - safe)) + cal.B);
}
export function scaleHorizon(
  base: number,
  referenceDays: number,
  horizon: number,
) {
  return -Math.expm1((Math.log1p(-base) * horizon) / referenceDays);
}
