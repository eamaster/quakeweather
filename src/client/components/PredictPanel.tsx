import {type ActivityArea, ACTIVITY_RADIUS_KM} from '../../shared/activity';
import {MODEL_CAPABILITY} from '../../shared/outlook';
import SequenceForecast from './SequenceForecast';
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
  catalogStatus:'loading'|'ready'|'error'; site?:QuakeFeature; updated:number;
  onShowHeatmap: (data: PredictResponse | null) => void;
  quakes: QuakeFeature[];
  onShowMetrics: () => void;
  viewportBBox?: [number, number, number, number] | null;
}

export default function PredictPanel({open,onOpen,areas,selectedArea,onSelectArea,catalogStatus,site,updated,onShowHeatmap, quakes, onShowMetrics, viewportBBox }: PredictPanelProps) {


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
  const health=useQuery({queryKey:['model-capabilities'],enabled:open && isEnabled,staleTime:300000,retry:false,
    queryFn:({signal})=>apiFetch<{features?:string[]}>('/api/health',{signal})});
  const compatible=health.data?.features?.includes(MODEL_CAPABILITY) === true;
  const active = compatible && open && isEnabled && !!viewportBBox && !overLimit;
  const {data:predictData,isLoading:predictLoading,error:predictError} = useQuery({
    queryKey:['predict',params.toString()],enabled:active,retry:false,staleTime:300000,refetchInterval:900000,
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
        <h3>Aftershock outlook</h3>
        <p className="outlook-meta">USGS · M4.5+ · past 30 days{updated>0 && ' · '+new Date(updated).toLocaleDateString()}</p>
        {site && <SequenceForecast key={site.id} site={site}/>}
        <div role="status">{catalogStatus==='error' ? 'Monthly catalog unavailable. Check your connection.' : catalogStatus==='loading' ? 'Loading the monthly USGS catalog…' : !viewportBBox ? 'Waiting for the map…' : !areas.length ? 'No M4.5+ events in this view in the monthly catalog. Zoom out to see nearby sites.' : null}</div>
        {areas.length>0 && <h3>Sites in this view</h3>}
        <ol>{areas.map((area,i)=><li key={area.id}><button aria-pressed={selectedArea===area.id} onClick={()=>onSelectArea(area.id)}>
          <b>{i+1}</b><span><strong>{area.place || 'Unnamed catalog location'}</strong><small>{area.count} events within {ACTIVITY_RADIUS_KM} km · strongest M{area.strongest.toFixed(1)}</small>
          {selectedArea===area.id && <small>{area.lat.toFixed(2)}°, {area.lon.toFixed(2)}° · selected map point</small>}</span>
        </button></li>)}</ol>
        <details><summary>How areas are ranked</summary><p>Pins mark observed earthquake locations. Sites with a USGS aftershock product appear first. Other sites are ranked by nearby magnitude, age and distance. Overlapping sites share one pin. Only USGS forecast products supply sequence probabilities. The sidebar filters the observation layer separately.</p></details>
        <details><summary>Experimental model heatmap</summary>
        <label><input type="checkbox" checked={isEnabled} onChange={handleToggle}/> Show model overlay</label>
        {isEnabled && !compatible && <p role="status">{health.isLoading ? 'Checking model availability…' : 'Model overlay unavailable on this Worker. The USGS outlook is available above.'}</p>}
        {isEnabled && compatible && <>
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
