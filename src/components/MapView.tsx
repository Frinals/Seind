import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Crosshair, Layers, Maximize2 } from 'lucide-react';
import type { Profile, LocationRow } from '../lib/types';
import { useAppTheme } from './ThemeToggle';

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;

const LIGHT_STYLE = 'mapbox://styles/mapbox/standard-satellite';
const DARK_STYLE = 'mapbox://styles/mapbox/dark-v11';

export interface MapFriend {
  profile: Profile;
  location: LocationRow;
}

interface MapViewProps {
  friends: MapFriend[];
  me: { latitude: number; longitude: number } | null;
  onRecenter: () => void;
  recenterTarget: { latitude: number; longitude: number } | null;
}

export function MapView({ friends, me, recenterTarget }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef(new Map<string, mapboxgl.Marker>());
  const meMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const { theme } = useAppTheme();
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [satellite, setSatellite] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    if (!MAPBOX_TOKEN) {
      setMapError('missing-token');
      return;
    }
    mapboxgl.accessToken = MAPBOX_TOKEN;

    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: 'mapbox://styles/mapbox/standard',
      center: [-98, 39],
      zoom: 3,
      attributionControl: false,
    });

    map.addControl(new mapboxgl.NavigationControl({ showZoom: true }), 'bottom-right');
    map.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-left');

    map.on('load', () => setMapReady(true));
    map.on('error', (e) => {
      console.error('Mapbox error', e);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current.clear();
      meMarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !mapReady) return;
    mapRef.current.setStyle(satellite ? LIGHT_STYLE : theme === 'dark' ? DARK_STYLE : 'mapbox://styles/mapbox/standard');
  }, [theme, satellite, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const next = new Map<string, { profile: Profile; location: LocationRow }>();
    friends.forEach((f) => next.set(f.profile.id, f));

    for (const [id, marker] of markersRef.current) {
      if (!next.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }

    for (const [id, friend] of next) {
      const existing = markersRef.current.get(id);
      const lngLat: [number, number] = [friend.location.longitude, friend.location.latitude];
      if (existing) {
        existing.setLngLat(lngLat);
      } else {
        const el = document.createElement('div');
        el.className = 'map-marker';
        const btn = document.createElement('button');
        btn.style.backgroundColor = friend.profile.avatar_color;
        btn.textContent = friend.profile.display_name
          .split(' ')
          .map((p) => p[0])
          .slice(0, 2)
          .join('')
          .toUpperCase();
        btn.title = friend.profile.display_name;
        el.appendChild(btn);

        const popup = new mapboxgl.Popup({ offset: 36, closeButton: true }).setHTML(
          `<div class="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-4 min-w-[200px]">
            <p class="font-semibold text-slate-900 dark:text-slate-50">${friend.profile.display_name}</p>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">@${friend.profile.username}</p>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-2">Last updated ${new Date(friend.location.updated_at).toLocaleTimeString()}</p>
          </div>`
        );

        const marker = new mapboxgl.Marker({ element: el })
          .setLngLat(lngLat)
          .setPopup(popup)
          .addTo(map);
        markersRef.current.set(id, marker);
      }
    }
  }, [friends, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!me) {
      meMarkerRef.current?.remove();
      meMarkerRef.current = null;
      return;
    }
    const lngLat: [number, number] = [me.longitude, me.latitude];
    if (meMarkerRef.current) {
      meMarkerRef.current.setLngLat(lngLat);
    } else {
      const el = document.createElement('div');
      el.className = 'map-marker me relative';
      const btn = document.createElement('button');
      btn.style.backgroundColor = '#2563eb';
      btn.textContent = 'You';
      btn.title = 'Your location';
      el.appendChild(btn);
      meMarkerRef.current = new mapboxgl.Marker({ element: el }).setLngLat(lngLat).addTo(map);
    }
  }, [me, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !recenterTarget) return;
    map.flyTo({ center: [recenterTarget.longitude, recenterTarget.latitude], zoom: 15, duration: 1200 });
  }, [recenterTarget]);

  const fitAll = () => {
    const map = mapRef.current;
    if (!map) return;
    const points: [number, number][] = [];
    if (me) points.push([me.longitude, me.latitude]);
    friends.forEach((f) => points.push([f.location.longitude, f.location.latitude]));
    if (points.length === 0) return;
    if (points.length === 1) {
      map.flyTo({ center: points[0], zoom: 14, duration: 1200 });
      return;
    }
    const bounds = points.reduce(
      (b, p) => b.extend(p),
      new mapboxgl.LngLatBounds(points[0], points[0])
    );
    map.fitBounds(bounds, { padding: 80, duration: 1200, maxZoom: 15 });
  };

  const recenter = () => {
    const map = mapRef.current;
    if (map && me) {
      map.flyTo({ center: [me.longitude, me.latitude], zoom: 15, duration: 1200 });
    }
  };

  if (mapError === 'missing-token') {
    return (
      <div className="flex h-full w-full items-center justify-center bg-muted">
        <div className="max-w-sm rounded-2xl bg-card p-6 text-center shadow-soft">
          <Layers className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <h2 className="text-lg font-semibold">Map unavailable</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            A Mapbox access token is needed to show the map. Add your token as
            <code className="mx-1 rounded bg-muted px-1 py-0.5">VITE_MAPBOX_TOKEN</code>
            in the project settings, then reload.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />

      <div className="absolute right-4 top-4 z-10 flex flex-col gap-2">
        <button
          type="button"
          onClick={recenter}
          title="Recenter on me"
          className="glass flex h-11 w-11 items-center justify-center rounded-full shadow-soft transition-transform hover:scale-105 active:scale-95"
        >
          <Crosshair className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={fitAll}
          title="Fit all friends"
          className="glass flex h-11 w-11 items-center justify-center rounded-full shadow-soft transition-transform hover:scale-105 active:scale-95"
        >
          <Maximize2 className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => setSatellite((s) => !s)}
          title="Toggle satellite view"
          className="glass flex h-11 w-11 items-center justify-center rounded-full shadow-soft transition-transform hover:scale-105 active:scale-95"
        >
          <Layers className="h-5 w-5" />
        </button>
      </div>

      {!mapReady && !mapError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-muted">
          <div className="skeleton-shimmer h-full w-full absolute inset-0 opacity-60" />
          <div className="relative rounded-2xl bg-card/90 px-6 py-4 shadow-float">
            <p className="text-sm font-medium text-foreground">Loading map…</p>
          </div>
        </div>
      )}
    </div>
  );
}
