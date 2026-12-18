import {OUTLOOK_FEED,summaryUrl} from '../shared/outlook';
import {useQuery} from '@tanstack/react-query';
import {apiFetch} from './utils/api';
import {rankActivityAreas,type ActivityArea} from '../shared/activity';
import type {RegionId} from '../shared/regions';
import { useState, useEffect, useMemo, useCallback } from 'react';
import Map from './components/Map';
import Controls from './components/Controls';
import PredictPanel from './components/PredictPanel';
import MetricsDrawer from './components/MetricsDrawer';
import { FeedType, QuakeCollection, PredictResponse, AftershockResponse } from './types';

function App() {
  const [isDark, setIsDark] = useState(false);
  const [selectedFeed, setSelectedFeed] = useState<FeedType>('all_day');
  const [magnitudeRange, setMagnitudeRange] = useState<[number, number]>([0, 10]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showMetrics, setShowMetrics] = useState(false);
  const [outlook,setOutlook]=useState(false);
  const [selectedArea,setSelectedArea]=useState<ActivityArea|null>(null);
  const catalog=useQuery({queryKey:['quakes',selectedFeed],refetchInterval:60000,
    queryFn:({signal})=>apiFetch<QuakeCollection>('/api/quakes?feed='+selectedFeed,{signal})});
  const [jump,setJump] = useState<{id:RegionId|"location"} | null>(null);
  const [predictionData, setPredictionData] = useState<PredictResponse|null>(null);
  const [aftershockData, setAftershockData] = useState<AftershockResponse|null>(null);
  const [viewportBBox, setViewportBBox] = useState<[number, number, number, number] | null>(null);

  const history=useQuery({queryKey:['usgs',OUTLOOK_FEED],enabled:outlook,staleTime:300000,refetchInterval:300000,
    queryFn:async ({signal}):Promise<QuakeCollection>=>{
      const response=await fetch(summaryUrl(OUTLOOK_FEED),{signal});
      if(!response.ok) throw new Error('Monthly USGS catalog unavailable');
      const data=await response.json() as QuakeCollection;
      if(!Array.isArray(data.features) || !Number.isFinite(data.metadata?.generated)) throw new Error('Invalid USGS catalog');
      return data;
    }});
  const selectedId=selectedArea?.id;
  const areas=useMemo(()=>outlook && history.data && viewportBBox
    ? rankActivityAreas(history.data.features,viewportBBox,[0,Infinity],history.data.metadata.generated,true,selectedId) : [],
    [outlook,history.data,viewportBBox,selectedId]);

  const selectSite=useCallback((area:ActivityArea)=>{
    setSelectedArea({...area});
  },[]);
  const currentArea=areas.find(a=>a.id===selectedArea?.id) ?? areas[0];

  useEffect(() => {
    // Check system preference
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    setIsDark(prefersDark);
  }, []);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  return (
    <div className="app-shell w-full flex flex-col overflow-hidden bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <header className="shrink-0 bg-white dark:bg-gray-800 shadow-sm z-20">
        <div className="max-w-full px-2 py-1 sm:px-4 sm:py-2">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <div className="flex items-center gap-1 sm:gap-3">
              {/* Mobile menu button */}
              <button
                onClick={() => {setOutlook(false); setIsSidebarOpen(!isSidebarOpen);}}
                aria-controls="map-controls" aria-expanded={isSidebarOpen}
                className="lg:hidden p-2 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                aria-label="Toggle sidebar"
              >
                <svg className="w-5 h-5 text-gray-700 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              
              <div className="flex items-center sm:space-x-2">
                <svg
                  className="hidden sm:block w-8 h-8 text-primary-600 dark:text-primary-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <h1 className="text-base sm:text-2xl font-bold text-gray-900 dark:text-white">
                  Quake<wbr />Weather
                </h1>
              </div>
              <span className="hidden sm:inline-block px-2 py-1 text-xs font-medium bg-primary-100 dark:bg-primary-900 text-primary-800 dark:text-primary-200 rounded-full">
                Educational Tool
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button className="outlook-toggle" aria-controls="seismic-outlook" aria-expanded={outlook}
                onClick={()=>{setIsSidebarOpen(false); setOutlook(!outlook);}}>Seismic outlook</button>
            <button
              onClick={() => setIsDark(!isDark)}
              className="p-2 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
              aria-label="Toggle dark mode"
            >
              {isDark ? (
                <svg className="w-5 h-5 text-yellow-500" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z"
                    clipRule="evenodd"
                  />
                </svg>
              ) : (
                <svg className="w-5 h-5 text-gray-700" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
                </svg>
              )}
            </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main content */}
      <div className="min-h-0 flex-1 flex overflow-hidden relative">
        {/* Mobile overlay */}
        {isSidebarOpen && (
          <div 
            className="lg:hidden absolute inset-0 bg-black bg-opacity-50 z-30"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}

        {/* Controls sidebar */}
        <Controls onJump={id=>setJump({id})}
          selectedFeed={selectedFeed}
          onFeedChange={setSelectedFeed}
          magnitudeRange={magnitudeRange}
          onMagnitudeChange={setMagnitudeRange}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
        />

        {/* Map */}
        <div className="map-workspace min-w-0 min-h-0 flex-1 relative">
          <div className="map-pane min-w-0 min-h-0 flex-1 relative">
          <Map focusSite={selectedArea} jump={jump} areas={areas} selectedArea={currentArea?.id ?? null} onSelectArea={selectSite} quakeData={catalog.data} isLoading={catalog.isLoading} error={!!catalog.error} onShowAftershock={setAftershockData}
            magnitudeRange={magnitudeRange}
            predictionData={predictionData}
            aftershockData={aftershockData}
            onViewportChange={setViewportBBox}
          />
          
          </div>
          {/* Predict Panel */}
          <PredictPanel 
            open={outlook} onOpen={setOutlook} areas={areas} selectedArea={currentArea?.id ?? null} onSelectArea={selectSite}
            catalogStatus={history.error ? 'error' : history.isLoading ? 'loading' : 'ready'}
            site={history.data?.features.find(f=>f.id===currentArea?.id)} updated={history.data?.metadata.generated ?? 0}
            onShowHeatmap={setPredictionData} quakes={catalog.data?.features ?? []}
            onShowMetrics={() => setShowMetrics(true)}
            viewportBBox={viewportBBox}
          />
        </div>
      </div>
      
      {/* Metrics Drawer */}
      <MetricsDrawer 
        isOpen={showMetrics}
        onClose={() => setShowMetrics(false)}
      />
    </div>
  );
}

export default App;

