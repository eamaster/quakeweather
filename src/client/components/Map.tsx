import {REGIONS,type RegionId} from '../../shared/regions';
import {snapBBox} from '../../shared/grid';
import {normalizeBBox} from '../../shared/geo';
import type {ActivityArea} from '../../shared/activity';
import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';

import { QuakeCollection, QuakeFeature, PredictResponse, AftershockResponse } from '../types';
import PopupCard from './PopupCard';
import { addNowcastHeatmap, addAftershockRing, removePredictionLayers } from '../utils/predictionLayers';

// Mapbox token - set via environment variable
// IMPORTANT: Never commit actual tokens to Git. Use environment variables.
// For local dev: Create .env file with VITE_MAPBOX_TOKEN=your_token_here
// For production (GitHub Pages): Set VITE_MAPBOX_TOKEN as GitHub Actions secret
//   and ensure the workflow sets env.VITE_MAPBOX_TOKEN: ${{ secrets.VITE_MAPBOX_TOKEN }}
// Legacy/alternative: For Cloudflare Pages, set VITE_MAPBOX_TOKEN in Environment Variables
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || '';

// Only set access token if it exists
if (MAPBOX_TOKEN) {
  mapboxgl.accessToken = MAPBOX_TOKEN;
} else {
  console.error('VITE_MAPBOX_TOKEN environment variable is not set. Map will not load.');
}

interface MapProps {
  jump:{id:RegionId|"location"}|null;
  quakeData?:QuakeCollection;
  isLoading:boolean;
  error:boolean;
  areas:ActivityArea[];
  focusSite:ActivityArea|null;
  selectedArea:string|null;
  onSelectArea:(area:ActivityArea)=>void;
  onShowAftershock:(data:AftershockResponse|null)=>void;

  magnitudeRange: [number, number];
  predictionData?: PredictResponse | null;
  aftershockData?: AftershockResponse | null;
  onViewportChange?: (bbox: [number, number, number, number]) => void;
}

export default function Map({ focusSite,jump, quakeData,isLoading,error,areas,selectedArea,onSelectArea,onShowAftershock, magnitudeRange, predictionData, aftershockData, onViewportChange }: MapProps) {
  const [mapUnavailable,setMapUnavailable]=useState(!MAPBOX_TOKEN);
  const [ready,setReady]=useState(false);
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  // const popup = useRef<mapboxgl.Popup | null>(null);
  const [selectedQuake, setSelectedQuake] = useState<QuakeFeature | null>(null);
  const quakeByIdRef = useRef(new globalThis.Map<string,QuakeFeature>());

  useEffect(()=>{
    const current=map.current;
    if (!ready || !current) return;
    const markers=areas.map((area,index)=>{
      const button=document.createElement('button');
      button.className='area-pin';
      button.type='button';
      button.textContent=String(index+1);
      button.setAttribute('aria-label',`Area ${index+1}, ${area.place || 'unnamed location'}`);
      button.setAttribute('aria-pressed',String(area.id===selectedArea));
      button.onclick=e=>{e.stopPropagation();setSelectedQuake(null);onSelectArea(area);};
      return new mapboxgl.Marker({element:button}).setLngLat([area.lon,area.lat]).addTo(current);
    });
    return ()=>markers.forEach(marker=>marker.remove());
  },[ready,areas,selectedArea,onSelectArea]);
  useEffect(()=>{
    if (!ready || !map.current || !focusSite) return;
    setSelectedQuake(null);
    map.current.easeTo({center:[focusSite.lon,focusSite.lat]});
  },[ready,focusSite]);

  // Initialize map
  useEffect(() => {
    if (!mapContainer.current || map.current) return;
    
    // Don't initialize map if token is missing
    if (!MAPBOX_TOKEN) {
      console.error('Cannot initialize map: VITE_MAPBOX_TOKEN is not set');
      return;
    }

    try {
      map.current = new mapboxgl.Map({
        container: mapContainer.current,
        style: 'mapbox://styles/mapbox/streets-v12',
        center: [20, 15],
        zoom: 2,
      });
    } catch {
      setMapUnavailable(true);
      return;
    }

    map.current.addControl(new mapboxgl.NavigationControl(), 'top-right');
    map.current.addControl(
      new mapboxgl.GeolocateControl({
        positionOptions: {
          enableHighAccuracy: true,
        },
        trackUserLocation: true,
      }),
      'top-right'
    );

    map.current.once('load',()=>setReady(true));
    const observer=new ResizeObserver(()=>map.current?.resize());
    observer.observe(mapContainer.current);
    // Clean up on unmount
    return () => {
      observer.disconnect();
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(()=>{
    const current = map.current;
    if (!current) return;
    let cancelled=false;
    if (jump && jump.id !== 'location') {
      const [w,s,e,n]=REGIONS[jump.id].bbox;
      current.fitBounds([[w,s],[e<w ? e+360:e,n]],{padding:32});
    } else {
      const locate=()=>navigator.geolocation?.getCurrentPosition(p=>{
        if (!cancelled) current.flyTo({center:[p.coords.longitude,p.coords.latitude],zoom:5});
      },()=>{}, {timeout:8000,maximumAge:60000});
      if (jump) locate();
      else navigator.permissions?.query({name:'geolocation'}).then(p=>{
        if (p.state==='granted' && !cancelled) locate();
      }).catch(()=>{});
    }
    return ()=>{cancelled=true;};
  },[jump]);

  // Set up event handlers once when map is ready
  useEffect(() => {
    if (!map.current || !MAPBOX_TOKEN) return;

    const currentMap = map.current;

    let timer:ReturnType<typeof setTimeout>;
    const updateViewportBounds = () => {
      if (!currentMap || !onViewportChange) return;
      const bounds = currentMap.getBounds();
      if (!bounds) return;
      const bbox: [number, number, number, number] = [
        bounds.getWest(),
        bounds.getSouth(),
        bounds.getEast(),
        bounds.getNorth(),
      ];
      clearTimeout(timer);
      timer=setTimeout(()=>onViewportChange(snapBBox(normalizeBBox(bbox),0.1)),600);
    };

    // Click handler for clusters
    const onClusterClick = (e: mapboxgl.MapLayerMouseEvent) => {
      if (!currentMap) return;
      const features = currentMap.queryRenderedFeatures(e.point, {
        layers: ['earthquake-clusters'],
      });
      if (!features[0]) return;
      
      const clusterId = features[0].properties?.cluster_id;
      const source = currentMap.getSource('earthquakes') as mapboxgl.GeoJSONSource;
      
      
      source.getClusterExpansionZoom(clusterId, (err, zoom) => {
        if (err || !currentMap || zoom === undefined || zoom === null) return;
        currentMap.easeTo({
          center: (features[0].geometry as any).coordinates,
          zoom: zoom,
        });
      });
    };

    // Click handler for individual points
    const onEarthquakeClick = (e: mapboxgl.MapLayerMouseEvent) => {
      if (!e.features || !e.features[0]) return;
      const feature = e.features[0] as any;
      
      const quake = quakeByIdRef.current.get(String(feature.properties.usgsId));
      if (quake) setSelectedQuake(quake);
    };

    // Cursor handlers
    const onEarthquakeEnter = () => {
      if (currentMap) currentMap.getCanvas().style.cursor = 'pointer';
    };
    const onEarthquakeLeave = () => {
      if (currentMap) currentMap.getCanvas().style.cursor = '';
    };
    const onClusterEnter = () => {
      if (currentMap) currentMap.getCanvas().style.cursor = 'pointer';
    };
    const onClusterLeave = () => {
      if (currentMap) currentMap.getCanvas().style.cursor = '';
    };

    const attach=()=>{
      updateViewportBounds();
      currentMap.on('click', 'earthquake-clusters', onClusterClick);
      currentMap.on('click', 'earthquakes', onEarthquakeClick);
      currentMap.on('mouseenter', 'earthquakes', onEarthquakeEnter);
      currentMap.on('mouseleave', 'earthquakes', onEarthquakeLeave);
      currentMap.on('mouseenter', 'earthquake-clusters', onClusterEnter);
      currentMap.on('mouseleave', 'earthquake-clusters', onClusterLeave);
      currentMap.on('moveend', updateViewportBounds);
    };
    if (currentMap.loaded()) attach();
    else currentMap.once("load",attach);
    // Cleanup event listeners
    return () => {
      clearTimeout(timer);
      currentMap.off('load',attach);
      if (currentMap) {
        currentMap.off('click', 'earthquake-clusters', onClusterClick);
        currentMap.off('click', 'earthquakes', onEarthquakeClick);
        currentMap.off('mouseenter', 'earthquakes', onEarthquakeEnter);
        currentMap.off('mouseleave', 'earthquakes', onEarthquakeLeave);
        currentMap.off('mouseenter', 'earthquake-clusters', onClusterEnter);
        currentMap.off('mouseleave', 'earthquake-clusters', onClusterLeave);
        currentMap.off('moveend', updateViewportBounds);
      }
    };
  }, []); // Only run once when map is initialized

  // Update map data when quakes change
  useEffect(() => {
    if (!ready || !quakeData) return;
    updateMapData();

    function updateMapData() {
      if (!map.current || !quakeData) return;

      // Filter by magnitude
      const filteredFeatures = quakeData.features.filter(
        (f) =>
          f.properties.mag >= magnitudeRange[0] && f.properties.mag <= magnitudeRange[1]
      );

      // Store original data for popup access
      quakeByIdRef.current = new globalThis.Map(filteredFeatures.map(q=>[q.id,q]));

      const geojson = {
        type: 'FeatureCollection' as const,
        features: filteredFeatures.map(q=>({...q,properties:{...q.properties,usgsId:q.id}})),
      };

      const source = map.current.getSource('earthquakes') as mapboxgl.GeoJSONSource | undefined;
      if (source) { source.setData(geojson); return; }
      // Add source
      map.current.addSource('earthquakes', {
        type: 'geojson',
        data: geojson,
        promoteId: 'usgsId',
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 50,
      });

      // Add cluster layer
      map.current.addLayer({
        id: 'earthquake-clusters',
        type: 'circle',
        source: 'earthquakes',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': [
            'step',
            ['get', 'point_count'],
            '#22c55e',
            10,
            '#eab308',
            30,
            '#ea580c',
            50,
            '#dc2626',
          ],
          'circle-radius': ['step', ['get', 'point_count'], 20, 10, 30, 30, 40, 50, 50],
          'circle-opacity': 0.8,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#fff',
        },
      });

      // Add cluster count
      map.current.addLayer({
        id: 'cluster-count',
        type: 'symbol',
        source: 'earthquakes',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': '{point_count_abbreviated}',
          'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'],
          'text-size': 12,
        },
        paint: {
          'text-color': '#ffffff',
        },
      });

      // Add unclustered points
      map.current.addLayer({
        id: 'earthquakes',
        type: 'circle',
        source: 'earthquakes',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': [
            'case',
            ['>=', ['get', 'mag'], 6],
            '#9333ea',
            ['>=', ['get', 'mag'], 5],
            '#dc2626',
            ['>=', ['get', 'mag'], 4],
            '#ea580c',
            ['>=', ['get', 'mag'], 3],
            '#eab308',
            '#22c55e',
          ],
          'circle-radius': ['interpolate', ['linear'], ['get', 'mag'], 0, 4, 10, 34],
          'circle-opacity': 0.8,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#fff',
        },
      });
    }
  }, [ready,quakeData, magnitudeRange]);

  // Handle prediction layers
  useEffect(() => {
    if (!ready || !map.current) return;
    removePredictionLayers(map.current);
    if (predictionData) addNowcastHeatmap(map.current,predictionData);
    if (aftershockData) addAftershockRing(map.current,aftershockData);
  },[ready,predictionData,aftershockData]);

  // Show error if Mapbox token is missing
  useEffect(()=>{
    if (mapUnavailable && jump?.id !== 'location') onViewportChange?.(REGIONS[jump?.id ?? 'global'].bbox);
  },[mapUnavailable,jump,onViewportChange]);

  if (mapUnavailable) return <div role="status" className="p-5 text-gray-800 dark:text-gray-100">
    <h2 className="font-semibold">Interactive map unavailable</h2>
    <p>Select a region and open Seismic outlook to explore earthquake locations and published forecasts.</p>
  </div>;

  return (
    <div className="relative w-full h-full">
      <div ref={mapContainer} className="absolute inset-0" />
      
      {/* Loading indicator */}
      {isLoading && (
        <div className="absolute top-4 left-4 bg-white dark:bg-gray-800 rounded-lg shadow-lg px-4 py-2">
          <div className="flex items-center space-x-2">
            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary-600"></div>
            <span className="text-sm text-gray-700 dark:text-gray-300">Loading earthquakes...</span>
          </div>
        </div>
      )}

      {/* Error indicator */}
      {error && (
        <div className="absolute top-4 left-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg shadow-lg px-4 py-2">
          <p className="text-sm text-red-700 dark:text-red-300">
            Failed to load earthquake data. Please try again.
          </p>
        </div>
      )}

      {/* Stats */}
      {quakeData && (
        <div className="absolute bottom-4 left-4 bg-white dark:bg-gray-800 rounded-lg shadow-lg px-4 py-2">
          <p className="text-sm text-gray-700 dark:text-gray-300">
            <span className="font-semibold">{quakeData.features.length}</span> earthquakes
          </p>
        </div>
      )}

      {/* Popup card */}
      {selectedQuake && (
        <PopupCard key={selectedQuake.id} ringActive={!!aftershockData} onShowAftershock={onShowAftershock} quake={selectedQuake} onClose={() => setSelectedQuake(null)} />
      )}
    </div>
  );
}

