import {type ActivityArea, ACTIVITY_RADIUS_KM} from '../../shared/activity';
import type {FeedType} from '../types';
import {FEED_LABELS} from './Controls';
import {REGIONS} from '../../shared/regions';
import {computeGridDimensions,selectFittedCellDeg,ALLOWED_CELL_DEGS,MAX_GRID_CELLS} from '../../shared/grid';
import {groundExplanation} from '../../shared/grounding';
import {ApiError,apiFetch} from '../utils/api';
import type {QuakeFeature} from '../types';
import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PredictResponse, ExplainResponse } from '../types';

interface PredictPanelProps {
  open:boolean; onOpen:(open:boolean)=>void; areas:ActivityArea[];
  selectedArea:string|null; onSelectArea:(id:string)=>void;
  catalogStatus:'loading'|'ready'|'error'; feed:FeedType; updated:number;
  onShowHeatmap: (data: PredictResponse | null) => void;
  quakes: QuakeFeature[];
  onShowMetrics: () => void;
  viewportBBox?: [number, number, number, number] | null;
}

export default function PredictPanel({open,onOpen,areas,selectedArea,onSelectArea,catalogStatus,feed,updated,onShowHeatmap, quakes, onShowMetrics, viewportBBox }: PredictPanelProps) {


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
  const active = open && isEnabled && !!viewportBBox && !overLimit;
  const {data:predictData,isLoading:predictLoading,error:predictError} = useQuery({
    queryKey:['predict',params.toString()],enabled:active,staleTime:300000,refetchInterval:900000,
    queryFn:async({signal})=>{
      const data=await apiFetch<PredictResponse>('/api/predict?'+params,{signal});
      if(!data.model_region || !data.model_source || !Array.isArray(data.cells)) throw new Error('The deployed model API needs an update. Catalog areas are still available.');
      return data;
    },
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

  return <>
    <button className="outlook-toggle" aria-expanded={open} aria-controls="seismic-outlook" onClick={()=>onOpen(!open)}>
      {open ? 'Close outlook' : 'Seismic outlook'}
    </button>
    {open && <section id="seismic-outlook" aria-label="Seismic outlook" className="outlook-panel">
      <header><h2>Seismic outlook</h2><button aria-label="Close seismic outlook" onClick={()=>onOpen(false)}>×</button></header>
      <div className="outlook-body">
        <h3>Recent activity clusters</h3>
        <p>Numbered map points mark areas with nearby earthquakes. Their order reflects recent seismic activity. Future epicenters are unknown.</p>
        <p className="outlook-meta">USGS · {FEED_LABELS[feed]}{updated>0 && ' · Updated '+new Date(updated).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</p>
        <div aria-live="polite">{catalogStatus==='error' ? 'Earthquake feed unavailable.' : catalogStatus==='loading' ? 'Loading earthquake feed…' : !viewportBBox ? 'Waiting for the map viewport…' : !areas.length ? 'No clusters match this view. Try a wider region or a longer feed.' : null}</div>
        <ol>{areas.map((area,i)=><li key={area.id}><button aria-pressed={selectedArea===area.id} onClick={()=>onSelectArea(area.id)}>
          <b>{i+1}</b><span><strong>{area.place || 'Unnamed catalog location'}</strong><small>{area.count} events within {ACTIVITY_RADIUS_KM} km · strongest M{area.strongest.toFixed(1)}</small>
          {selectedArea===area.id && <small>{area.lat.toFixed(2)}°, {area.lon.toFixed(2)}° · selected map point</small>}</span>
        </button></li>)}</ol>
        <details><summary>How areas are ranked</summary><p>The ETAS-style score weights earthquake magnitude, age and distance. Each area needs two distinct events. Ranks depend on your feed, magnitude filter and map view. They are relative scores, not calibrated probabilities.</p></details>
        <details><summary>Experimental model heatmap</summary>
        <label><input type="checkbox" checked={isEnabled} onChange={handleToggle}/> Show model overlay</label>
        {isEnabled && <>
          <label>Horizon (days) <select value={horizon} onChange={e=>setHorizon(+e.target.value)}>{Array.from({length:7},(_,i)=><option key={i}>{i+1}</option>)}</select></label>
          <label>Recent-event magnitude filter <select value={M0} onChange={e=>setM0(+e.target.value)}>{[3,3.5,4,4.5,5,5.5].map(m=><option key={m}>{m}</option>)}</select></label>
          <label>Preferred grid <select value={gridSize} onChange={e=>setGridSize(+e.target.value)}>{ALLOWED_CELL_DEGS.map(d=><option key={d} value={d}>{d}°</option>)}</select></label>
          <label><input type="checkbox" checked={autoFit} onChange={e=>setAutoFit(e.target.checked)}/> Fit grid to this view</label>
          <p>{dims.rows} × {dims.cols} cells at {cellDeg}°</p>
          {overLimit && <p role="alert">Enable grid fitting or zoom in to fit {MAX_GRID_CELLS} cells.</p>}
          {active && predictLoading && <p>Computing model overlay…</p>}
          {predictError && <p role="alert">{predictError.message}</p>}
          {active && !predictError && predictData && <><p>{predictData.model_region} · v{predictData.model_version} · {predictData.model_source} · trained {new Date(predictData.model_trained).toLocaleDateString()}</p>
          <p>{predictData.horizon_days} days · M{predictData.M0_threshold} recent-event filter · maximum model score {(predictData.max_probability*100).toPrecision(3)}%</p><p>Heatmap color shows relative seismic intensity in this view.</p><p>{predictData.disclaimer}</p>
          <button onClick={handleExplainClick}>{showExplanation?'Hide explanation':'Explain model result'}</button>
          {showExplanation && <p>{cohereNotConfigured?'AI explanations are unavailable.':explainError?explainErrorObject.message:explainLoading?'Loading explanation…':explainData?.explanation}</p>}</>}
        </>}
        <button onClick={onShowMetrics}>View archived model metrics</button>
        </details>
      </div>
    </section>}
  </>;
}
