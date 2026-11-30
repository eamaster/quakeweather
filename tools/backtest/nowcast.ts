#!/usr/bin/env node
/**
 * QuakeWeather Nowcasting Model Training
 * 
 * This script:
 * 1. Fetches historical USGS earthquake data
 * 2. Extracts features (rates, ETAS intensity, time-since-last, maxMag)
 * 3. Labels cells (y=1 if M≥M0 event within horizon T)
 * 4. Fits L2 logistic regression
 * 5. Calibrates probabilities (Platt scaling)
 * 6. Evaluates (AUC, Brier, reliability)
 * 7. Writes public/models/nowcast.json and nowcast_eval.json
 * 
 * Educational use only. NOT a certified forecasting system.
 */

import {fetchUSGSDataChunked} from '../../src/shared/catalog';
import {PredictModelSchema, ModelEvalSchema} from '../../src/shared/schemas';
import {gridCenters} from '../../src/shared/grid';
import {extractCellFeatures,type CellFeatureVector} from '../../src/shared/features';
import {applyCalibration,predict,sigmoid,type LogisticModel} from '../../src/shared/scoring';
import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_CONFIG, PRESETS, BacktestConfig } from './config';
import { QuakeEvent, haversineKm, DAY_MS } from '../../src/server/lib/etas';

// ============================================================================
// Configuration
// ============================================================================

const args = new URLSearchParams(process.argv.slice(2).map(arg => arg.replace(/^--/, '')).join('&'));
const preset = args.get('preset') ?? DEFAULT_CONFIG.region.id;
if (!Object.prototype.hasOwnProperty.call(PRESETS,preset)) throw new Error('Unknown preset '+preset);
const CONFIG = PRESETS[preset];
const OUTPUT_DIR = path.resolve(args.get('output-dir') ?? 'public/models');
type CellFeatures = CellFeatureVector & {lat:number;lon:number;time:number;label:number};

function extractFeatures(
  lat: number,
  lon: number,
  time: number,
  allEvents: QuakeEvent[],
  config: BacktestConfig,
  horizon: number
): CellFeatures {
  const label = allEvents.some(e => e.t >= time && e.t < time+horizon*DAY_MS &&
    e.mag >= config.M0_label && haversineKm(lat,lon,e.lat,e.lon)<=config.rate_radius_km);
  const features = extractCellFeatures(lat,lon,time,allEvents,{M0:config.M0_label,rateRadiusKm:config.rate_radius_km,etasParams:config.etas});
  return {lat,lon,time,label:Number(label),...features};
}

// ============================================================================
// Logistic Regression (L2 regularized)
// ============================================================================

function trainLogisticRegression(
  samples: CellFeatures[],
  lambda: number = 0.01,  // L2 regularization
  learningRate: number = 0.01,
  maxIter: number = 1000
): LogisticModel {
  const featureNames = ['rate_7', 'rate_30', 'rate_90', 'maxMag_7', 'maxMag_30', 'maxMag_90', 'time_since_last', 'etas'];
  
  // Initialize weights
  let intercept = 0;
  const coeffs: Record<string, number> = {};
  featureNames.forEach(name => coeffs[name] = 0);
  
  // Normalize features
  const means: Record<string, number> = {};
  const stds: Record<string, number> = {};
  
  for (const name of featureNames) {
    const values = samples.map(s => (s as any)[name] || 0);
    means[name] = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((a, b) => a + (b - means[name]) ** 2, 0) / values.length;
    stds[name] = Math.sqrt(variance) || 1;
  }
  
  // Gradient descent with class weighting
  const positives = samples.filter(s => s.label === 1).length;
  const negatives = samples.length - positives;
  const posWeight = negatives / positives;  // Balance classes
  
  console.log(`Training logistic regression: ${samples.length} samples (${positives} positive, ${negatives} negative)`);
  console.log(`Positive weight: ${posWeight.toFixed(2)}`);
  
  for (let iter = 0; iter < maxIter; iter++) {
    let totalLoss = 0;
    let dIntercept = 0;
    const dCoeffs: Record<string, number> = {};
    featureNames.forEach(name => dCoeffs[name] = 0);
    
    // Compute gradients
    for (const sample of samples) {
      const normalized: Record<string, number> = {};
      for (const name of featureNames) {
        normalized[name] = ((sample as any)[name] - means[name]) / stds[name];
      }
      
      const pred = predict(normalized, { intercept, coeffs, featureNames });
      const weight = sample.label === 1 ? posWeight : 1;
      const error = (pred - sample.label) * weight;
      
      dIntercept += error;
      for (const name of featureNames) {
        dCoeffs[name] += error * normalized[name];
      }
      
      // Log loss
      const y = sample.label;
      totalLoss += -weight * (y * Math.log(pred + 1e-10) + (1 - y) * Math.log(1 - pred + 1e-10));
    }
    
    // Update weights with L2 regularization
    intercept -= learningRate * dIntercept / samples.length;
    for (const name of featureNames) {
      coeffs[name] -= learningRate * (dCoeffs[name] / samples.length + lambda * coeffs[name]);
    }
    
    if (iter % 100 === 0) {
      console.log(`  Iter ${iter}: Loss = ${(totalLoss / samples.length).toFixed(4)}`);
    }
  }
  
  // Store normalized coefficients
  const finalCoeffs: Record<string, number> = {};
  for (const name of featureNames) {
    finalCoeffs[name] = coeffs[name] / stds[name];
  }
  const finalIntercept = intercept - featureNames.reduce((sum, name) => 
    sum + coeffs[name] * means[name] / stds[name], 0
  );
  
  return {
    intercept: finalIntercept,
    coeffs: finalCoeffs,
    featureNames,
  };
}

// ============================================================================
// Calibration (Platt Scaling)
// ============================================================================

interface CalibrationParams {
  A: number;
  B: number;
}

function plattScaling(predictions: number[], labels: number[]): CalibrationParams {
  // Fit P_calibrated = sigmoid(A * logit(P_raw) + B)
  // Simplified: use linear fit in logit space
  
  let A = 1.0;
  let B = 0.0;
  
  // Simple Newton's method for 100 iterations
  for (let iter = 0; iter < 100; iter++) {
    let gradA = 0, gradB = 0;
    let hessAA = 0, hessAB = 0, hessBB = 0;
    
    for (let i = 0; i < predictions.length; i++) {
      const p = Math.max(1e-10, Math.min(1 - 1e-10, predictions[i]));
      const logitP = Math.log(p / (1 - p));
      const z = A * logitP + B;
      const pCal = sigmoid(z);
      const y = labels[i];
      
      const diff = pCal - y;
      const weight = pCal * (1 - pCal);
      
      gradA += diff * logitP;
      gradB += diff;
      
      hessAA += weight * logitP * logitP;
      hessAB += weight * logitP;
      hessBB += weight;
    }
    
    // Newton step
    const det = hessAA * hessBB - hessAB * hessAB;
    if (Math.abs(det) < 1e-10) break;
    
    const dA = -(hessBB * gradA - hessAB * gradB) / det;
    const dB = -(-hessAB * gradA + hessAA * gradB) / det;
    
    A += dA * 0.1;  // Learning rate
    B += dB * 0.1;
    
    if (Math.abs(dA) < 1e-6 && Math.abs(dB) < 1e-6) break;
  }
  
  return { A, B };
}

// ============================================================================
// Evaluation Metrics
// ============================================================================

function computeAUC(predictions: number[], labels: number[]): number {
  // Sort by prediction descending
  const pairs = predictions.map((p, i) => ({ p, y: labels[i] }))
    .sort((a, b) => b.p - a.p);
  
  let auc = 0;
  let positives = 0;
  let negatives = 0;
  
  for (const pair of pairs) {
    if (pair.y === 1) {
      positives++;
    } else {
      auc += positives;
      negatives++;
    }
  }
  
  return positives === 0 || negatives === 0 ? 0.5 : auc / (positives * negatives);
}

function computeBrier(predictions: number[], labels: number[]): number {
  let sum = 0;
  for (let i = 0; i < predictions.length; i++) {
    sum += (predictions[i] - labels[i]) ** 2;
  }
  return sum / predictions.length;
}

function computeReliability(predictions: number[], labels: number[], nBins: number = 10): any[] {
  const bins = [];
  
  for (let b = 0; b < nBins; b++) {
    const low = b / nBins;
    const high = (b + 1) / nBins;
    
    const inBin = predictions
      .map((p, i) => ({ p, y: labels[i] }))
      .filter(pair => pair.p >= low && (pair.p < high || b===nBins-1));
    
    if (inBin.length > 0) {
      const predMean = inBin.reduce((sum, x) => sum + x.p, 0) / inBin.length;
      const obsMean = inBin.reduce((sum, x) => sum + x.y, 0) / inBin.length;
      bins.push({bin:b+1, mean_prob:predMean, observed_rate:obsMean, count: inBin.length });
    }
  }
  
  return bins;
}

// ============================================================================
// Grid Generation
// ============================================================================

// ============================================================================
// Main Training Pipeline
// ============================================================================

async function main() {
  console.log('════════════════════════════════════════');
  console.log('  QuakeWeather Nowcast Model Training');
  console.log('════════════════════════════════════════\n');
  
  // 1. Fetch training data
  console.log('Step 1: Fetching historical earthquake data...\n');
  
  const endDate = new Date();
  endDate.setDate(endDate.getDate() - CONFIG.holdout_days);
  const startDate = CONFIG.train_start === 'now' 
    ? new Date(endDate.getTime() - 365 * 86400000)
    : new Date(CONFIG.train_start);
  
  const allEvents = await fetchUSGSDataChunked({
    starttime: startDate.toISOString().split('T')[0],
    endtime: endDate.toISOString().split('T')[0],
    minmagnitude: CONFIG.Mc_min,  // Fetch slightly below threshold
    minlatitude: CONFIG.bbox[1],
    maxlatitude: CONFIG.bbox[3],
    minlongitude: CONFIG.bbox[0],
    maxlongitude: CONFIG.bbox[2],
  });
  
  console.log(`\n✓ Loaded ${allEvents.length} events from ${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}\n`);
  
  // 2. Generate grid
  console.log('Step 2: Generating spatial grid...\n');
  const gridCells = gridCenters(CONFIG.bbox,CONFIG.cellDeg);
  console.log(`✓ Generated ${gridCells.length} grid cells (${CONFIG.cellDeg}° resolution)\n`);
  
  // 3. Extract features for each horizon
  console.log('Step 3: Extracting features and labels...\n');
  
  const horizon = CONFIG.horizons[0];  // Use primary horizon for training
  console.log(`Using horizon: ${horizon} days\n`);
  
  // Sample time points for training (every 7 days to reduce computation)
  const timePoints: number[] = [];
  const trainStart = startDate.getTime() + 90 * 86400000;  // Skip first 90 days (need history)
  const trainEnd = endDate.getTime() - horizon * 86400000;   // Leave room for labels
  
  for (let t = trainStart; t < trainEnd; t += 7 * 86400000) {
    timePoints.push(t);
  }
  
  console.log(`Sampling ${timePoints.length} time points...\n`);
  
  const samples: CellFeatures[] = [];
  let sampleCount = 0;
  const totalSamples = timePoints.length * gridCells.length;
  
  for (const t of timePoints) {
    for (const cell of gridCells) {
      const features = extractFeatures(cell.lat, cell.lon, t, allEvents, CONFIG, horizon);
      samples.push(features);
      
      sampleCount++;
      if (sampleCount % 10000 === 0) {
        console.log(`  Extracted ${sampleCount} / ${totalSamples} samples (${(sampleCount/totalSamples*100).toFixed(1)}%)`);
      }
    }
  }
  
  const positives = samples.filter(s => s.label === 1).length;
  console.log(`\n✓ Extracted ${samples.length} samples (${positives} positive, ${samples.length - positives} negative)\n`);
  console.log(`  Positive rate: ${(positives / samples.length * 100).toFixed(2)}%\n`);
  
  // 4. Train-validation split (temporal)
  console.log('Step 4: Splitting data (temporal validation)...\n');
  
  const splitTime = trainEnd - 180 * 86400000;  // Last 6 months for validation
  const trainSamples = samples.filter(s => s.time+horizon*DAY_MS < splitTime);
  const calibrationEnd = splitTime + 90*DAY_MS;
  const calSamples = samples.filter(s=>s.time >= splitTime && s.time+horizon*DAY_MS < calibrationEnd);
  const valSamples = samples.filter(s=>s.time >= calibrationEnd);
  if (!calSamples.length || !valSamples.length || !trainSamples.some(s=>s.label) || !trainSamples.some(s=>!s.label))
    throw new Error('Insufficient catalog samples to train and evaluate');
  
  console.log(`✓ Train: ${trainSamples.length} samples, Validation: ${valSamples.length} samples\n`);
  
  // 5. Train model
  console.log('Step 5: Training logistic regression model...\n');
  
  const model = trainLogisticRegression(trainSamples, 0.01, 0.01, 1000);
  
  console.log('\n✓ Model trained!\n');
  console.log('Coefficients:');
  console.log(`  Intercept: ${model.intercept.toFixed(4)}`);
  for (const name of model.featureNames) {
    console.log(`  ${name}: ${model.coeffs[name].toFixed(4)}`);
  }
  console.log();
  
  // 6. Evaluate on validation set
  console.log('Step 6: Evaluating model on validation set...\n');
  
  const valPreds = valSamples.map(s => predict(s as any, model));
  const valLabels = valSamples.map(s => s.label);
  
  const aucRaw = computeAUC(valPreds, valLabels);
  const brierRaw = computeBrier(valPreds, valLabels);
  
  console.log(`✓ Raw model performance:`);
  console.log(`  AUC: ${aucRaw.toFixed(4)}`);
  console.log(`  Brier Score: ${brierRaw.toFixed(4)}\n`);
  
  // 7. Calibrate probabilities
  console.log('Step 7: Calibrating probabilities (Platt scaling)...\n');
  
  const calibration = plattScaling(calSamples.map(s=>predict(s, model)),calSamples.map(s=>s.label));
  console.log(`✓ Calibration parameters: A=${calibration.A.toFixed(4)}, B=${calibration.B.toFixed(4)}\n`);
  
  const valPredsCal = valPreds.map(p => applyCalibration(p, calibration));
  const aucCal = computeAUC(valPredsCal, valLabels);
  const brierCal = computeBrier(valPredsCal, valLabels);
  
  console.log(`✓ Calibrated model performance:`);
  console.log(`  AUC: ${aucCal.toFixed(4)}`);
  console.log(`  Brier Score: ${brierCal.toFixed(4)}\n`);
  
  // 8. Compute reliability curve
  console.log('Step 8: Computing reliability curve...\n');
  
  const reliability = computeReliability(valPredsCal, valLabels, 10);
  console.log(`✓ Reliability curve computed (${reliability.length} bins)\n`);
  
  // 9. Save model and evaluation
  console.log('Step 9: Saving model and evaluation results...\n');
  
  // Ensure output directory exists
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }
  
  // Save model
  const modelOutput = {
    version: '2.0.0',
    region:CONFIG.region,
    trained: new Date().toISOString(),
    config: {
      bbox: CONFIG.bbox,
      cellDeg: CONFIG.cellDeg,
      M0_label: CONFIG.M0_label,
      horizon: horizon,
      Mc_min: CONFIG.Mc_min,
    },
    model: {
      intercept: model.intercept,
      coeffs: model.coeffs,
      featureNames: model.featureNames,
    },
    calibration: {
      A: calibration.A,
      B: calibration.B,
    },
    etas_params: CONFIG.etas,
  };
  
  const modelPath = path.join(OUTPUT_DIR, 'nowcast.json');
  const artifact = PredictModelSchema.parse(modelOutput);
  console.log(`✓ Model saved to: ${modelPath}\n`);
  
  // Save evaluation
  const tp=valLabels.filter((y,i)=>y===1 && valPredsCal[i]>=0.5).length;
  const precision=tp / (valPredsCal.filter(p=>p>=0.5).length || 1);
  const recall=tp / (valLabels.filter(Boolean).length || 1);
  const evalOutput = {
    version:artifact.version,evaluation_date:artifact.trained,region:CONFIG.region,
    training_info:{total_samples:samples.length,positive_samples:positives,negative_samples:samples.length-positives,
      training_period:new Date(trainStart).toISOString()+' to '+new Date(splitTime).toISOString(),
      validation_period:new Date(calibrationEnd).toISOString()+' to '+new Date(trainEnd).toISOString()},
    metrics:{auc:aucCal,brier_score:brierCal,raw_auc:aucRaw,raw_brier_score:brierRaw,precision,recall,
      f1_score:precision+recall ? 2*precision*recall/(precision+recall) : 0},
    calibration:{reliability_bins:reliability},
    feature_importance: model.featureNames.map(name => ({
      name,
      coeff: model.coeffs[name],
    })).sort((a, b) => Math.abs(b.coeff) - Math.abs(a.coeff)),
  };
  
  const evalPath = path.join(OUTPUT_DIR, 'nowcast_eval.json');
  const evaluation=ModelEvalSchema.parse(evalOutput);
  fs.writeFileSync(modelPath,JSON.stringify(artifact,null,2));
  fs.writeFileSync(evalPath,JSON.stringify(evaluation,null,2));
  console.log(`✓ Evaluation saved to: ${evalPath}\n`);
  
  console.log('════════════════════════════════════════');
  console.log('  Training Complete! 🎉');
  console.log('════════════════════════════════════════\n');
  console.log('Summary:');
  console.log(`  • Model: ${modelPath}`);
  console.log(`  • Evaluation: ${evalPath}`);
  console.log(`  • AUC (calibrated): ${aucCal.toFixed(4)}`);
  console.log(`  • Brier (calibrated): ${brierCal.toFixed(4)}`);
  console.log('\nNext steps:');
  console.log('  1. Review evaluation metrics');
  console.log('  2. Deploy model to production (already in public/models/)');
  console.log('  3. Test /api/predict endpoint');
  console.log('\n⚠️  EDUCATIONAL USE ONLY - Not for safety-critical decisions!\n');
}

// ============================================================================
// Run
// ============================================================================

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error('Error during training:', error);
    process.exit(1);
  });
}

export { extractFeatures, trainLogisticRegression, plattScaling, computeAUC, computeBrier };

