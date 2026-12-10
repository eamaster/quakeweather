import {REGIONS,type RegionId} from '../../shared/regions';
import { FeedType } from '../types';

interface ControlsProps {
  onJump: (id:RegionId|"location")=>void;
  selectedFeed: FeedType;
  onFeedChange: (feed: FeedType) => void;
  magnitudeRange: [number, number];
  onMagnitudeChange: (range: [number, number]) => void;
  isOpen?: boolean;
  onClose?: () => void;
}

const FEED_OPTIONS: { value: FeedType; label: string; description: string }[] = [
  { value: 'all_hour', label: 'Past Hour', description: 'All earthquakes in the last hour' },
  { value: 'all_day', label: 'Past Day', description: 'All earthquakes in the last 24 hours' },
  { value: '2.5_day', label: 'M2.5+ (Day)', description: 'Magnitude 2.5+ in the last day' },
  { value: '4.5_week', label: 'M4.5+ (Week)', description: 'Magnitude 4.5+ in the last week' },
  {
    value: 'significant_month',
    label: 'Significant (Month)',
    description: 'Significant earthquakes in the last month',
  },
];

export const FEED_LABELS = Object.fromEntries(FEED_OPTIONS.map(f=>[f.value,f.label]));

export default function Controls({
  selectedFeed, onJump,
  onFeedChange,
  magnitudeRange,
  onMagnitudeChange,
  isOpen = false,
  onClose,
}: ControlsProps) {
  return (
    <aside id="map-controls" className={`
      w-80 max-w-full shrink-0 bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 overflow-y-auto custom-scrollbar
      lg:relative lg:block lg:z-auto
      absolute inset-y-0 left-0 z-40 overscroll-contain
      ${isOpen ? 'block' : 'hidden'}
    `}>
      <div className="p-4 space-y-4">
        <label className="block text-gray-900 dark:text-gray-100">Quick-jump region
          <select className="block w-full rounded border p-2 bg-white dark:bg-gray-900" value="" onChange={e=>{onJump(e.target.value as RegionId|"location");onClose?.();}}>
            <option value="" disabled>Choose a location</option><option value="location">My Location</option>
            {Object.entries(REGIONS).map(([id,region])=><option key={id} value={id}>{region.name}</option>)}
          </select>
        </label>
        <fieldset>
          <legend className="mb-2 font-semibold text-gray-700 dark:text-gray-200">Time window</legend>
          <div className="grid gap-2">
            {FEED_OPTIONS.map(option=><button key={option.value} type="button" aria-pressed={selectedFeed===option.value}
              className="feed-card" onClick={()=>{onFeedChange(option.value);onClose?.();}}>
              <strong>{option.label}</strong><small>{option.description}</small>
            </button>)}
          </div>
        </fieldset>

        {/* Magnitude filter */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">
            Magnitude Range: {magnitudeRange[0].toFixed(1)} - {magnitudeRange[1].toFixed(1)}
          </label>
          <div className="space-y-4">
            <div>
              <label htmlFor="min-mag" className="block text-xs text-gray-600 dark:text-gray-400 mb-1">
                Minimum
              </label>
              <input
                id="min-mag" type="range"
                min="0"
                max="10"
                step="0.1"
                value={magnitudeRange[0]}
                onChange={(e) =>
                  onMagnitudeChange([parseFloat(e.target.value), magnitudeRange[1]])
                }
                className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-primary-600"
              />
            </div>
            <div>
              <label htmlFor="max-mag" className="block text-xs text-gray-600 dark:text-gray-400 mb-1">
                Maximum
              </label>
              <input
                id="max-mag" type="range"
                min="0"
                max="10"
                step="0.1"
                value={magnitudeRange[1]}
                onChange={(e) =>
                  onMagnitudeChange([magnitudeRange[0], parseFloat(e.target.value)])
                }
                className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-primary-600"
              />
            </div>
          </div>
        </div>

        {/* Legend */}
        <div>
          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">
            Magnitude Legend
          </h3>
          <div className="space-y-2">
            {[
              { range: '< 3.0', color: 'bg-green-500', label: 'Minor' },
              { range: '3.0 - 4.0', color: 'bg-yellow-500', label: 'Light' },
              { range: '4.0 - 5.0', color: 'bg-orange-500', label: 'Moderate' },
              { range: '5.0 - 6.0', color: 'bg-red-500', label: 'Strong' },
              { range: '6.0+', color: 'bg-purple-600', label: 'Major' },
            ].map((item) => (
              <div key={item.range} className="flex items-center space-x-3">
                <div className={`w-4 h-4 rounded-full ${item.color}`} />
                <div className="text-sm">
                  <span className="font-medium text-gray-900 dark:text-white">{item.label}</span>
                  <span className="text-gray-500 dark:text-gray-400 ml-2">{item.range}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Data attribution */}
        <div className="pt-4 border-t border-gray-200 dark:border-gray-700">
          <h3 className="text-xs font-semibold text-gray-600 dark:text-gray-400 mb-2">
            Data Sources
          </h3>
          <ul className="text-xs text-gray-500 dark:text-gray-400 space-y-1">
            <li>• Earthquake data: USGS</li>
            <li>• Weather data: OpenWeather</li>
            <li>• Maps: Mapbox</li>
          </ul>
        </div>
      </div>
    </aside>
  );
}

