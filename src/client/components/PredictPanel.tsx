import {REGIONS} from '../../shared/regions';
import {computeGridDimensions,selectFittedCellDeg,ALLOWED_CELL_DEGS,MAX_GRID_CELLS} from '../../shared/grid';
import {groundExplanation} from '../../shared/grounding';
import {ApiError,apiFetch} from '../utils/api';
import type {QuakeFeature} from '../types';
import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PredictResponse, ExplainResponse } from '../types';

interface PredictPanelProps {
  onShowHeatmap: (data: PredictResponse | null) => void;
  quakes: QuakeFeature[];
  onShowMetrics: () => void;
  viewportBBox?: [number, number, number, number] | null;
}

export default function PredictPanel({ onShowHeatmap, quakes, onShowMetrics, viewportBBox }: PredictPanelProps) {

  const [isOpen, setIsOpen] = useState(false);
  const [isEnabled, setIsEnabled] = useState(false);
  const [horizon, setHorizon] = useState(7);
  const [M0, setM0] = useState(4.5);
  const [gridSize, setGridSize] = useState(1.0); // Start with safer default
  const [showExplanation, setShowExplanation] = useState(false);
  const [autoFit,setAutoFit] = useState(true);
  const bbox = viewportBBox ?? REGIONS.global.bbox;
  const fitted = selectFittedCellDeg(bbox,gridSize);
  const cellDeg = autoFit ? fitted.cellDeg : gridSize;
  const dims = computeGridDimensions(bbox,cellDeg);
  const overLimit = dims.totalCells > MAX_GRID_CELLS;
  const params = new URLSearchParams({bbox:bbox.join(','),cellDeg:String(cellDeg),horizon:String(horizon),M0:String(M0)});
  const active = isEnabled && !!viewportBBox && !overLimit;
  const {data:predictData,isLoading:predictLoading,error:predictError} = useQuery({
    queryKey:['predict',params.toString()],enabled:active,staleTime:300000,refetchInterval:900000,
    queryFn:({signal})=>apiFetch<PredictResponse>('/api/predict?'+params,{signal}),
  });
  const {data:explainData,isLoading:explainLoading,error:explainErrorObject,isError:explainError} = useQuery({
    queryKey:['explain',predictData?.generated,quakes[0]?.id],enabled:!!predictData && active && !predictError && showExplanation,
    queryFn:({signal})=>{
      const data=predictData!;
      const topCells=[...data.cells].sort((a,b)=>b.probability-a.probability).slice(0,5);
      const grounded=groundExplanation({bbox:data.bbox,horizonDays:data.horizon_days,m0Threshold:data.M0_threshold,modelRegion:data.model_region,
        topCells,recentEvents:quakes.map(q=>({lat:q.geometry.coordinates[1],lon:q.geometry.coordinates[0],mag:q.properties.mag,time:q.properties.time,place:q.properties.place}))});
      return apiFetch<ExplainResponse>('/api/explain',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(grounded)});
    },
  });
  const cohereNotConfigured = explainErrorObject instanceof ApiError && explainErrorObject.status===501;
  const handleToggle = () => setIsEnabled(!isEnabled);
  const handleExplainClick = () => setShowExplanation(!showExplanation);
  useEffect(()=>{
    onShowHeatmap(active && !predictError ? predictData ?? null : null);
  },[active,predictData,predictError,onShowHeatmap]);

  return (
    <>
      {/* Toggle Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`fixed bottom-4 right-4 z-50 px-4 py-2 rounded-lg shadow-lg transition-all ${
          isEnabled
            ? 'bg-purple-600 hover:bg-purple-700 text-white'
            : 'bg-gray-800 dark:bg-gray-700 hover:bg-gray-900 dark:hover:bg-gray-600 text-white'
        }`}
      >
        {isEnabled ? '🔮 Predict: ON' : '🔮 Predict (Experimental)'}
      </button>
      
      {/* Control Panel */}
      {isOpen && (
        <div className="fixed bottom-32 right-4 w-80 max-h-[60vh] overflow-y-auto bg-white dark:bg-gray-800 rounded-lg shadow-2xl border-2 border-purple-500 dark:border-purple-400 z-50">
          {/* Header with warning */}
          <div className="bg-gradient-to-r from-purple-600 to-pink-600 text-white p-4">
            <div className="flex items-start justify-between mb-2">
              <h3 className="font-bold text-lg">⚠️ Experimental Predictions</h3>
              <button
                onClick={() => setIsOpen(false)}
                className="text-white hover:text-gray-200"
              >
                ✕
              </button>
            </div>
            <p className="text-xs opacity-90">
              Educational probabilities only. NOT for safety decisions.
            </p>
          </div>
          
          <div className="p-4 space-y-4">
            {/* Enable/Disable Toggle */}
            <div className="flex items-center justify-between p-3 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg border border-yellow-300 dark:border-yellow-700">
              <div>
                <p className="font-semibold text-sm text-gray-900 dark:text-white">
                  Enable Nowcast
                </p>
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  Show probability heatmap
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={handleToggle}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-purple-300 dark:peer-focus:ring-purple-800 rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-purple-600"></div>
              </label>
            </div>
            
            {/* Configuration Controls */}
            <div className="space-y-3">
              {/* Horizon */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">
                  Time Horizon: {horizon} day{horizon !== 1 ? 's' : ''}
                </label>
                <input
                  type="range"
                  min="1"
                  max="7"
                  step="1"
                  value={horizon}
                  onChange={(e) => setHorizon(Number(e.target.value))}
                  className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700"
                  disabled={!isEnabled}
                />
                <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 mt-1">
                  <span>1d</span>
                  <span>7d</span>
                </div>
              </div>
              
              {/* Magnitude Threshold */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">
                  Min Magnitude (M0): {M0.toFixed(1)}
                </label>
                <input
                  type="range"
                  min="3.0"
                  max="5.5"
                  step="0.5"
                  value={M0}
                  onChange={(e) => setM0(Number(e.target.value))}
                  className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700"
                  disabled={!isEnabled}
                />
                <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 mt-1">
                  <span>M3.0</span>
                  <span>M5.5</span>
                </div>
              </div>
              
              {/* Grid Size */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">
                  Grid Resolution: {gridSize}° ({(gridSize * 111).toFixed(0)}km)
                </label>
                <select
                  value={gridSize}
                  onChange={(e) => setGridSize(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
                  disabled={!isEnabled}
                >
                  {ALLOWED_CELL_DEGS.map(step=><option key={step} value={step}>{step}°</option>)}
                </select>
              </div>
            </div>
            
            <label><input type="checkbox" checked={autoFit} onChange={e=>setAutoFit(e.target.checked)} /> Auto-Fit Resolution</label>
            <p>Grid: {dims.rows} × {dims.cols} = {dims.totalCells} / {MAX_GRID_CELLS} cells at {cellDeg}° {autoFit && fitted.adjusted && `(auto-fitted from ${gridSize}°)`}</p>
            {overLimit && <p role="alert">Grid exceeds the limit. Zoom in, increase cell size, or enable Auto-Fit.</p>}
            {predictError && <p role="alert">Previous heatmap cleared because the current view could not be computed.</p>}
            {isEnabled && (
              <div className="p-3 bg-gray-50 dark:bg-gray-900 rounded-lg">
                {predictLoading && (
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    ⏳ Computing probabilities...
                  </p>
                )}
                {predictError && (
                  <div className="text-sm text-red-600 dark:text-red-400">
                    <p>❌ Error: {(predictError as Error).message}</p>

                  </div>
                )}
                {predictData && (
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-green-600 dark:text-green-400">
                      ✓ Nowcast Active
                    </p>
                    <div className="text-xs text-gray-600 dark:text-gray-400 space-y-1">
                      <p>• Cells: {(predictData as PredictResponse).total_cells}</p>
                      <p>• Max Prob: {((predictData as PredictResponse).max_probability * 100).toFixed(2)}%</p>
                      <p>• Mean Prob: {((predictData as PredictResponse).mean_probability * 100).toFixed(3)}%</p>
                      <p>{predictData.model_region} · {predictData.is_global_model ? "Global" : "Regional"} · {predictData.model_source} · v{predictData.model_version} · {predictData.horizon_days}d · M ≥ {predictData.M0_threshold}</p><p>{predictData.disclaimer}</p><p>Trained: {new Date((predictData as PredictResponse).model_trained).toLocaleDateString()}</p>
                    </div>
                  </div>
                )}
              </div>
            )}
            
            {/* AI Explanation */}
            {isEnabled && predictData && (
              <div>
                <button
                  onClick={handleExplainClick}
                  className="w-full px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  {showExplanation ? '🤖 Hide' : '🤖 AI Explanation'}
                </button>
                
                {showExplanation && (
                  <div className="mt-2 p-3 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg border border-indigo-200 dark:border-indigo-800">
                    {explainLoading && (
                      <p className="text-xs text-gray-600 dark:text-gray-400">
                        Generating explanation...
                      </p>
                    )}
                    {cohereNotConfigured && (
                      <div className="text-xs text-gray-700 dark:text-gray-300">
                        <p className="mb-2">
                          ℹ️ AI explanation is currently disabled (Cohere API key not configured).
                          Predictions still show the heatmap without narrative text.
                        </p>
                        <p className="text-gray-600 dark:text-gray-400 italic">
                          The heatmap visualization above remains fully functional.
                        </p>
                      </div>
                    )}
                    {!cohereNotConfigured && explainError && (
                      <p className="text-xs text-red-600 dark:text-red-400">
                        ❌ Failed to load AI explanation: {explainErrorObject?.message}
                      </p>
                    )}
                    {!cohereNotConfigured && !explainError && explainData && explainData.explanation && (
                      <p className="text-xs text-gray-800 dark:text-gray-200 leading-relaxed">
                        {explainData.explanation}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            
            {/* Metrics Button */}
            <button
              onClick={onShowMetrics}
              className="w-full px-4 py-2 bg-gray-700 hover:bg-gray-800 dark:bg-gray-600 dark:hover:bg-gray-500 text-white rounded-lg text-sm font-medium transition-colors"
              disabled={!isEnabled}
            >
              📊 View Model Metrics
            </button>
            
            {/* Disclaimer */}
            <div className="p-3 bg-red-50 dark:bg-red-900/20 rounded-lg border border-red-200 dark:border-red-800">
              <p className="text-xs text-red-800 dark:text-red-200 font-semibold mb-1">
                ⚠️ Critical Disclaimer
              </p>
              <p className="text-xs text-red-700 dark:text-red-300 leading-tight">
                These are experimental educational probabilities based on statistical patterns.
                Earthquake prediction is NOT scientifically reliable. Never use for safety decisions.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

