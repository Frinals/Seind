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

export function MapView({ friends, me, recenterTarget, onRecenter }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef(new Map<string, mapboxgl.Marker>());
  const meMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const { theme } = useAppTheme();
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [satellite, setSatellite] = useState(false);

  // Инициализация карты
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
    map.on('error', (e) => console.error('Mapbox error', e));

    // При изменении размера контейнера — обновляем карту
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    if (containerRef.current) resizeObserver.observe(containerRef.current);

    mapRef.current = map;

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      markersRef.current.clear();
      meMarkerRef.current = null;
    };
  }, []);

  // Смена стиля (тема / спутник)
  useEffect(() => {
    if (!mapRef.current || !mapReady) return;
    mapRef.current.setStyle(
      satellite ? LIGHT_STYLE : theme === 'dark' ? DARK_STYLE : 'mapbox://styles/mapbox/standard'
    );
  }, [theme, satellite, mapReady]);

  // Маркеры друзей
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const next = new Map<string, MapFriend>();
    friends.forEach((f) => next.set(f.profile.id, f));

    // Удаляем маркеры, которых больше нет
    for (const [id, marker] of markersRef.current) {
      if (!next.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }

    // Добавляем / обновляем
    for (const [id, friend] of next) {
      const lngLat: [number, number] = [friend.location.longitude, friend.location.latitude];
      const existing = markersRef.current.get(id);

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
          `<strong>${friend.profile.display_name}</strong><br/>@${friend.profile.username}`
        );

        const marker = new mapboxgl.Marker({ element: el })
          .setLngLat(lngLat)
          .setPopup(popup)
          .addTo(map);

        markersRef.current.set(id, marker);
      }
    }
  }, [friends, mapReady]);

  // Свой маркер
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !me) return;

    const lngLat: [number, number] = [me.longitude, me.latitude];

    if (meMarkerRef.current) {
      meMarkerRef.current.setLngLat(lngLat);
    } else {
      const el = document.createElement('div');
      el.className = 'me-marker';
      el.style.cssText =
        'width:18px;height:18px;border-radius:50%;background:#3b82f6;border:3px solid #fff;box-shadow:0 0 0 2px rgba(59,130,246,.4);';
      meMarkerRef.current = new mapboxgl.Marker({ element: el })
        .setLngLat(lngLat)
        .addTo(map);
    }
  }, [me, mapReady]);

  // Центрирование на выбранной точке
  useEffect(() => {
    if (!mapRef.current || !recenterTarget) return;
    mapRef.current.flyTo({
      center: [recenterTarget.longitude, recenterTarget.latitude],
      zoom: 14,
      essential: true,
    });
  }, [recenterTarget]);

  // Ошибка отсутствия токена
  if (mapError === 'missing-token') {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          padding: 24,
          textAlign: 'center',
          background: '#f5f5f5',
          color: '#333',
        }}
      >
        <h2 style={{ fontSize: 20, marginBottom: 8 }}>Карта недоступна</h2>
        <p style={{ maxWidth: 420, color: '#666' }}>
          Не задан токен Mapbox. Добавьте <code>VITE_MAPBOX_TOKEN</code> в секреты GitHub
          Actions, чтобы карта заработала.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100vh', // нативная высота экрана
        position: 'relative',
      }}
    />
  );
}
