import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Crosshair, Layers } from 'lucide-react';
import type { Profile, LocationRow } from '../lib/types';
import { useAppTheme } from './ThemeToggle';

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;
const SATELLITE_STYLE = 'mapbox://styles/mapbox/standard-satellite';
const DARK_STYLE = 'mapbox://styles/mapbox/dark-v11';
const LIGHT_STYLE = 'mapbox://styles/mapbox/standard';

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
      style: LIGHT_STYLE,
      center: [37.6173, 55.7558], // Москва по умолчанию, если нет геолокации
      zoom: 11,
      attributionControl: false,
    });

    map.addControl(new mapboxgl.NavigationControl({ showZoom: true }), 'bottom-right');
    map.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-left');

    map.on('load', () => {
      setMapReady(true);
      map.resize();
    });

    map.on('error', (e) => console.error('Mapbox error', e));

    // В Mapbox GL JS используется resize(), а не invalidateSize()
    const resizeObserver = new ResizeObserver(() => {
      map.resize();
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
    const nextStyle = satellite
      ? SATELLITE_STYLE
      : theme === 'dark'
        ? DARK_STYLE
        : LIGHT_STYLE;

    mapRef.current.setStyle(nextStyle);
  }, [theme, satellite, mapReady]);

  // Маркеры друзей
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const next = new Map<string, MapFriend>();
    friends.forEach((f) => next.set(f.profile.id, f));

    // Удаляем пропавших друзей
    for (const [id, marker] of markersRef.current) {
      if (!next.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }

    // Добавляем или обновляем маркеры
    for (const [id, friend] of next) {
      const lngLat: [number, number] = [friend.location.longitude, friend.location.latitude];
      const existing = markersRef.current.get(id);

      if (existing) {
        existing.setLngLat(lngLat);
      } else {
        const el = document.createElement('div');
        const btn = document.createElement('button');
        btn.style.width = '36px';
        btn.style.height = '36px';
        btn.style.borderRadius = '50%';
        btn.style.border = '2px solid #fff';
        btn.style.boxShadow = '0 2px 8px rgba(0,0,0,0.35)';
        btn.style.backgroundColor = friend.profile.avatar_color || '#3b82f6';
        btn.style.color = '#fff';
        btn.style.fontWeight = '600';
        btn.style.fontSize = '13px';
        btn.style.cursor = 'pointer';
        btn.textContent = friend.profile.display_name
          .split(' ')
          .map((p) => p[0])
          .slice(0, 2)
          .join('')
          .toUpperCase();
        btn.title = friend.profile.display_name;
        el.appendChild(btn);

        const popupEl = document.createElement('div');
        popupEl.style.padding = '4px 6px';
        popupEl.style.fontFamily = 'system-ui, sans-serif';
        const nameEl = document.createElement('strong');
        nameEl.textContent = friend.profile.display_name;
        const userEl = document.createElement('div');
        userEl.textContent = `@${friend.profile.username}`;
        userEl.style.color = '#666';
        userEl.style.fontSize = '12px';
        popupEl.appendChild(nameEl);
        popupEl.appendChild(userEl);

        const popup = new mapboxgl.Popup({ offset: 32, closeButton: true }).setDOMContent(
          popupEl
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
      el.style.width = '18px';
      el.style.height = '18px';
      el.style.borderRadius = '50%';
      el.style.background = '#3b82f6';
      el.style.border = '3px solid #fff';
      el.style.boxShadow = '0 0 0 4px rgba(59,130,246,0.35)';
      meMarkerRef.current = new mapboxgl.Marker({ element: el }).setLngLat(lngLat).addTo(map);
    }
  }, [me, mapReady]);

  // Перелёт к выбранной точке
  useEffect(() => {
    if (!mapRef.current || !recenterTarget) return;
    mapRef.current.flyTo({
      center: [recenterTarget.longitude, recenterTarget.latitude],
      zoom: 14,
      essential: true,
    });
  }, [recenterTarget]);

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
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <h2 style={{ fontSize: 20, marginBottom: 8 }}>Карта недоступна</h2>
        <p style={{ maxWidth: 420, color: '#666' }}>
          Не задан токен Mapbox. Добавьте <code>VITE_MAPBOX_TOKEN</code> в секреты GitHub
          Actions.
        </p>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height: '100vh', position: 'relative' }}>
      <div
        ref={containerRef}
        style={{ width: '100%', height: '100%' }}
      />

      {/* Кнопки управления поверх карты */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          right: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          zIndex: 10,
        }}
      >
        <button
          type="button"
          onClick={onRecenter}
          title="Центрировать на мне"
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            border: 'none',
            background: '#fff',
            color: '#111',
            boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Crosshair size={20} />
        </button>

        <button
          type="button"
          onClick={() => setSatellite((s) => !s)}
          title="Переключить спутник"
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            border: 'none',
            background: satellite ? '#111' : '#fff',
            color: satellite ? '#fff' : '#111',
            boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Layers size={20} />
        </button>
      </div>
    </div>
  );
}
