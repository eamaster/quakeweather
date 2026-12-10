import {useQuery} from '@tanstack/react-query';
import {useEffect,useState} from 'react';
import {activeForecast,forecastUrl} from '../../shared/outlook';
import type {QuakeFeature} from '../types';

async function readJson(url:string, signal:AbortSignal) {
  const response=await fetch(url,{signal});
  if (!response.ok) throw new Error('USGS forecast unavailable');
  return response.json();
}

export default function SequenceForecast({site}:{site:QuakeFeature}) {
  const [period,setPeriod]=useState('');
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),30000);
    return ()=>clearInterval(timer);
  },[]);
  const published=site.properties.types?.split(',').includes('oaf') ?? false;
  const query=useQuery({queryKey:['usgs-oaf',site.id,site.properties.updated],enabled:published,
    staleTime:60000,refetchInterval:300000,retry:false,
    queryFn:async({signal})=>{
      const url=forecastUrl(await readJson(site.properties.detail,signal));
      return url ? await readJson(url,signal) : null;
    }});
  const windows=query.data ? activeForecastSafe(query.data,now) : [];
  const selected=windows?.find(w=>w.label===period) ?? windows?.[0];
  return <article className="sequence-card" aria-live="polite">
    <h3>{site.properties.place || 'Catalog location'}</h3>
    <small>{site.geometry.coordinates[1].toFixed(2)}°, {site.geometry.coordinates[0].toFixed(2)}° · observed M{site.properties.mag.toFixed(1)}</small>
    {!published ? <p>USGS lists no aftershock forecast for this event.</p> :
      query.isLoading ? <p>Loading the USGS forecast…</p> :
      query.error || windows===null ? <p>USGS forecast unavailable. <button onClick={()=>query.refetch()}>Retry</button></p> :
      !selected ? <p>No current forecast window in this bulletin.</p> :
      <><label>USGS forecast period <select value={selected.label} onChange={e=>setPeriod(e.target.value)}>
        {windows?.map(w=><option key={w.label}>{w.label}</option>)}</select></label>
        <p>Chance of one or more aftershocks in the USGS sequence region over the full stated period</p>
        <small>{new Date(selected.timeStart).toLocaleString()} – {new Date(selected.timeEnd).toLocaleString()}</small>
        <table><thead><tr><th>Magnitude</th><th>Probability</th></tr></thead><tbody>
          {selected.bins.map(bin=><tr key={bin.magnitude}><td>M{bin.magnitude}+ </td><td>{new Intl.NumberFormat(undefined,{style:'percent',maximumSignificantDigits:3}).format(bin.probability)}</td></tr>)}
        </tbody></table></>}
    <a href={site.properties.url} target="_blank" rel="noreferrer">USGS event and products ↗</a>
  </article>;
}

function activeForecastSafe(data:unknown,now:number) {
  try { return activeForecast(data,now); } catch { return null; }
}
