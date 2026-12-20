import { useCallback, useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import {
  Crosshair,
  Layers,
  Users,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import type { Profile, LocationRow } from '../lib/types';
import { useAppTheme } from './ThemeToggle';

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;

const LIGHT_STYLE = 'mapbox://styles/mapbox/streets-v12';
const DARK_STYLE = 'mapbox://styles/mapbox/dark-v11';
const SATELLITE_STYLE = 'mapbox://styles/mapbox/satellite-streets-v12';

export interface MapFriend {
  profile: Profile;
  location: LocationRow | null;
}

interface MapViewProps {
  friends: MapFriend[];
  me: { latitude: number; longitude: number; accuracy?: number | null } | null;
  onRecenter: () => void;
  recenterTarget: { latitude: number; longitude: number } | null;
}

const ONLINE_THRESHOLD_MS = 5 * 60 * 1000;

function isOnline(updatedAt?: string | null): boolean {
  if (!updatedAt) return false;
  const t = new Date(updatedAt).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t < ONLINE_THRESHOLD_MS;
}

function formatLastSeen(updatedAt?: string | null): string {
  if (!updatedAt) return 'нет данных';
  const t = new Date(updatedAt).getTime();
  if (Number.isNaN(t)) return 'нет данных';
  const diffSec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (diffSec < 60) return 'только что';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} мин назад`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} ч назад`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} дн назад`;
}

function haversineMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const R = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} м`;
  return `${(meters / 1000).toFixed(1)} км`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return parts
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function createCirclePolygon(
  center: [number, number],
  radiusMeters: number,
  points = 32
): GeoJSON.Feature<GeoJSON.Polygon> {
  const [lng, lat] = center;
  const latRad = (lat * Math.PI) / 180;
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * Math.cos(latRad) || 1;

  const ring: [number, number][] = [];
  for (let i = 0; i <= points; i++) {
    const angle = (i / points) * (2 * Math.PI);
    const dLat = (radiusMeters * Math.sin(angle)) / metersPerDegLat;
    const dLng = (radiusMeters * Math.cos(angle)) / metersPerDegLng;
    ring.push([lng + dLng, lat + dLat]);
  }

  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [ring],
    },
  };
}

export default function MapView({
  friends,
  me,
  onRecenter,
  recenterTarget,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<Map<string, mapboxgl.Marker>>(new Map());
  const meMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const meDataRef = useRef(me);
  const hasAutoCenteredRef = useRef(false);
  const styleNameRef = useRef<string>('');

  const { theme } = useAppTheme();

  const [mapReady, setMapReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);
  const [satellite, setSatellite] = useState(false);

  meDataRef.current = me;

  const updateAccuracyLayer = useCallback((map: mapboxgl.Map) => {
    const currentMe = meDataRef.current;
    if (!map.isStyleLoaded()) return;

    const sourceId = 'me-accuracy-source';
    const layerId = 'me-accuracy-layer';

    if (!currentMe || !currentMe.accuracy || currentMe.accuracy <= 0) {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
      return;
    }

    const radius = Math.min(Math.max(currentMe.accuracy, 15), 2000);
    const feature = createCirclePolygon(
      [currentMe.longitude, currentMe.latitude],
      radius
    );

    const existingSource = map.getSource(sourceId) as
      | mapboxgl.GeoJSONSource
      | undefined;

    if (existingSource) {
      existingSource.setData(feature);
    } else {
      map.addSource(sourceId, {
        type: 'geojson',
        data: feature,
      });
    }

    if (!map.getLayer(layerId)) {
      map.addLayer({
        id: layerId,
        type: 'fill',
        source: sourceId,
        paint: {
          'fill-color': '#3b82f6',
          'fill-opacity': 0.14,
          'fill-outline-color': '#3b82f6',
        },
      });
    }
  }, []);

  // Инициализация карты
  useEffect(() => {
    if (!containerRef.current) return;

    if (!MAPBOX_TOKEN) {
      setMapError('missing-token');
      setLoading(false);
      return;
    }

    mapboxgl.accessToken = MAPBOX_TOKEN;

    const initialCenter: [number, number] = meDataRef.current
      ? [meDataRef.current.longitude, meDataRef.current.latitude]
      : [37.6173, 55.7558];

    const initialStyle =
      theme === 'dark' ? DARK_STYLE : LIGHT_STYLE;
    styleNameRef.current = initialStyle;

    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: initialStyle,
      center: initialCenter,
      zoom: meDataRef.current ? 14 : 11,
      attributionControl: false,
      pitchWithRotate: true,
      dragRotate: true,
      touchPitch: true,
    });

    map.addControl(
      new mapboxgl.NavigationControl({ showZoom: true, showCompass: true }),
      'bottom-right'
    );
    map.addControl(
      new mapboxgl.AttributionControl({ compact: true }),
      'bottom-left'
    );

    const handleLoad = () => {
      setMapReady(true);
      setLoading(false);
      map.resize();
      updateAccuracyLayer(map);
    };

    const handleStyleLoad = () => {
      updateAccuracyLayer(map);
    };

    const handleError = (e: mapboxgl.ErrorEvent & { error?: Error }) => {
      console.error('Mapbox error:', e);
      const message = e.error?.message ?? 'Ошибка загрузки карты';
      if (
        message.toLowerCase().includes('token') ||
        message.toLowerCase().includes('unauthorized')
      ) {
        setMapError('invalid-token');
      } else if (!map.isStyleLoaded()) {
        setMapError(message);
      }
    };

    map.on('load', handleLoad);
    map.on('style.load', handleStyleLoad);
    map.on('error', handleError);

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(containerRef.current);

    const handleWindowResize = () => {
      map.resize();
    };
    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('orientationchange', handleWindowResize);

    mapRef.current = map;

    return () => {
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('orientationchange', handleWindowResize);
      resizeObserver.disconnect();
      map.off('load', handleLoad);
      map.off('style.load', handleStyleLoad);
      map.off('error', handleError);
      map.remove();
      mapRef.current = null;
      markersRef.current.clear();
      meMarkerRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updateAccuracyLayer]);

  // Автоцентрирование при первом получении геолокации
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !me || hasAutoCenteredRef.current) return;
    hasAutoCenteredRef.current = true;
    map.flyTo({
      center: [me.longitude, me.latitude],
      zoom: 14,
      essential: true,
    });
  }, [me, mapReady]);

  // Смена стиля: тема / спутник
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const nextStyle = satellite
      ? SATELLITE_STYLE
      : theme === 'dark'
        ? DARK_STYLE
        : LIGHT_STYLE;

    if (styleNameRef.current === nextStyle) return;
    styleNameRef.current = nextStyle;
    map.setStyle(nextStyle);
  }, [theme, satellite, mapReady]);

  // Свой маркер + круг точности
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!me) {
      if (meMarkerRef.current) {
        meMarkerRef.current.remove();
        meMarkerRef.current = null;
      }
      updateAccuracyLayer(map);
      return;
    }

    const lngLat: [number, number] = [me.longitude, me.latitude];

    if (meMarkerRef.current) {
      meMarkerRef.current.setLngLat(lngLat);
    } else {
      const el = document.createElement('div');
      el.style.cssText = `
        position: relative;
        width: 22px;
        height: 22px;
        display: flex;
        align-items: center;
        justify-content: center;
      `;

      const pulse = document.createElement('span');
      pulse.style.cssText = `
        position: absolute;
        inset: -8px;
        border-radius: 9999px;
        background: rgba(59, 130, 246, 0.28);
        animation: seind-me-pulse 2s ease-out infinite;
      `;

      const dot = document.createElement('span');
      dot.style.cssText = `
        position: relative;
        width: 18px;
        height: 18px;
        border-radius: 9999px;
        background: #3b82f6;
        border: 3px solid #ffffff;
        box-shadow: 0 2px 10px rgba(37, 99, 235, 0.5);
      `;

      el.appendChild(pulse);
      el.appendChild(dot);

      meMarkerRef.current = new mapboxgl.Marker({ element: el })
        .setLngLat(lngLat)
        .addTo(map);
    }

    updateAccuracyLayer(map);
  }, [me, mapReady, updateAccuracyLayer]);

  // Маркеры друзей
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const withLoc = new Map<string, MapFriend & { location: LocationRow }>();
    friends.forEach((f) => {
      if (f.location) {
        withLoc.set(f.profile.id, {
          ...f,
          location: f.location,
        });
      }
    });

    // Удаляем тех, кто пропал или скрыл локацию
    for (const [id, marker] of markersRef.current) {
      if (!withLoc.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }

    for (const [id, friend] of withLoc) {
      const lngLat: [number, number] = [
        friend.location.longitude,
        friend.location.latitude,
      ];
      const existing = markersRef.current.get(id);

      if (existing) {
        existing.setLngLat(lngLat);
        continue;
      }

      const online = isOnline(friend.location.updated_at);

      const wrapper = document.createElement('div');
      wrapper.style.cssText = `
        position: relative;
        width: 44px;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      `;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = friend.profile.display_name;
      btn.style.cssText = `
        position: relative;
        width: 40px;
        height: 40px;
        border-radius: 9999px;
        border: 2.5px solid #ffffff;
        background-color: ${friend.profile.avatar_color || '#3b82f6'};
        color: #ffffff;
        font-weight: 700;
        font-size: 14px;
        font-family: system-ui, -apple-system, sans-serif;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.32);
        cursor: pointer;
        transition: transform 0.15s ease;
        padding: 0;
      `;
      btn.textContent = getInitials(friend.profile.display_name);

      btn.addEventListener('mouseenter', () => {
        btn.style.transform = 'scale(1.08)';
      });
      btn.addEventListener('mouseleave', () => {
        btn.style.transform = 'scale(1)';
      });

      if (online) {
        const badge = document.createElement('span');
        badge.style.cssText = `
          position: absolute;
          right: 0;
          bottom: 2px;
          width: 11px;
          height: 11px;
          border-radius: 9999px;
          background: #22c55e;
          border: 2px solid #ffffff;
          box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.25);
        `;
        wrapper.appendChild(badge);
      }

      wrapper.appendChild(btn);

      // Popup
      const popupEl = document.createElement('div');
      popupEl.style.cssText = `
        padding: 10px 12px;
        font-family: system-ui, -apple-system, sans-serif;
        min-width: 190px;
      `;

      const headerRow = document.createElement('div');
      headerRow.style.cssText = `
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 4px;
      `;

      const statusDot = document.createElement('span');
      statusDot.style.cssText = `
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: ${online ? '#22c55e' : '#9ca3af'};
        flex-shrink: 0;
      `;

      const nameEl = document.createElement('strong');
      nameEl.textContent = friend.profile.display_name;
      nameEl.style.cssText = 'font-size: 14px; color: #111827; line-height: 1.2;';

      headerRow.appendChild(statusDot);
      headerRow.appendChild(nameEl);

      const userEl = document.createElement('div');
      userEl.textContent = `@${friend.profile.username}`;
      userEl.style.cssText = 'font-size: 12px; color: #6b7280; margin-bottom: 6px;';

      const metaEl = document.createElement('div');
      metaEl.style.cssText = 'font-size: 11px; color: #6b7280; margin-bottom: 8px;';

      const lastSeenText = formatLastSeen(friend.location.updated_at);
      let metaText = online ? 'В сети' : `Был(а) ${lastSeenText}`;
      if (me) {
        const dist = haversineMeters(me, friend.location);
        metaText += ` • ${formatDistance(dist)}`;
      }
      metaEl.textContent = metaText;

      const centerBtn = document.createElement('button');
      centerBtn.type = 'button';
      centerBtn.textContent = 'Показать на карте';
      centerBtn.style.cssText = `
        width: 100%;
        padding: 6px 10px;
        border-radius: 8px;
        border: none;
        background: #111827;
        color: #ffffff;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      `;
      centerBtn.addEventListener('click', () => {
        map.flyTo({
          center: lngLat,
          zoom: Math.max(map.getZoom(), 14),
          essential: true,
        });
      });

      popupEl.appendChild(headerRow);
      popupEl.appendChild(userEl);
      popupEl.appendChild(metaEl);
      popupEl.appendChild(centerBtn);

      const popup = new mapboxgl.Popup({
        offset: 28,
        closeButton: true,
        maxWidth: '240px',
      }).setDOMContent(popupEl);

      const marker = new mapboxgl.Marker({ element: wrapper })
        .setLngLat(lngLat)
        .setPopup(popup)
        .addTo(map);

      markersRef.current.set(id, marker);
    }
  }, [friends, me, mapReady]);

  // Перелёт к выбранной точке
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !recenterTarget) return;

    map.flyTo({
      center: [recenterTarget.longitude, recenterTarget.latitude],
      zoom: 14,
      essential: true,
    });
  }, [recenterTarget, mapReady]);

  // Показать всех друзей
  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const points: [number, number][] = [];
    friends.forEach((f) => {
      if (f.location) {
        points.push([f.location.longitude, f.location.latitude]);
      }
    });
    if (me) {
      points.push([me.longitude, me.latitude]);
    }

    if (points.length === 0) return;

    if (points.length === 1) {
      map.flyTo({ center: points[0], zoom: 14, essential: true });
      return;
    }

    const bounds = new mapboxgl.LngLatBounds();
    points.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, {
      padding: { top: 110, bottom: 140, left: 60, right: 80 },
      maxZoom: 15,
      duration: 800,
    });
  };

  const hasFriendsOnMap = friends.some((f) => Boolean(f.location));

  if (mapError === 'missing-token' || mapError === 'invalid-token') {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100dvh',
          padding: 24,
          textAlign: 'center',
          background: '#0f172a',
          color: '#f8fafc',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <AlertTriangle size={36} color="#f59e0b" style={{ marginBottom: 12 }} />
        <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
          Карта недоступна
        </h2>
        <p style={{ maxWidth: 420, color: '#cbd5e1', fontSize: 14, lineHeight: 1.5 }}>
          {mapError === 'missing-token'
            ? 'Не задан токен Mapbox. Добавьте VITE_MAPBOX_TOKEN в секреты GitHub Actions (Settings → Secrets and variables → Actions).'
            : 'Токен Mapbox недействителен или не имеет доступа. Проверьте VITE_MAPBOX_TOKEN в секретах репозитория.'}
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full min-h-[100dvh] w-full overflow-hidden">
      <style>{`
        @keyframes seind-me-pulse {
          0% { transform: scale(0.65); opacity: 0.85; }
          70% { transform: scale(1.6); opacity: 0; }
          100% { transform: scale(1.6); opacity: 0; }
        }
        .mapboxgl-ctrl-bottom-right {
          margin-bottom: max(76px, calc(env(safe-area-inset-bottom) + 68px));
        }
        .mapboxgl-ctrl-bottom-left {
          margin-bottom: max(76px, calc(env(safe-area-inset-bottom) + 68px));
        }
        .mapboxgl-popup-content {
          border-radius: 14px !important;
          padding: 0 !important;
          box-shadow: 0 10px 30px rgba(0,0,0,0.22) !important;
        }
      `}</style>

      <div
        ref={containerRef}
        className="h-full min-h-[100dvh] w-full"
      />

      {/* Загрузка карты */}
      {loading && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-background/70 backdrop-blur-sm">
          <div className="flex items-center gap-2 rounded-full bg-background/95 px-4 py-2 text-sm font-medium shadow-lg">
            <Loader2 className="h-4 w-4 animate-spin" />
            Загрузка карты…
          </div>
        </div>
      )}

      {/* Ошибка загрузки стиля/сети */}
      {mapError && mapError !== 'missing-token' && mapError !== 'invalid-token' && (
        <div className="pointer-events-none absolute inset-x-4 top-24 z-20 flex items-center gap-2 rounded-2xl bg-destructive/90 px-4 py-2.5 text-sm text-destructive-foreground shadow-lg">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{mapError}</span>
        </div>
      )}

      {/* Кнопки управления */}
      <div
        className="absolute right-4 z-10 flex flex-col gap-2"
        style={{
          top: 'max(6rem, calc(env(safe-area-inset-top) + 5rem))',
        }}
      >
        <button
          type="button"
          onClick={onRecenter}
          disabled={!me}
          title={me ? 'Центрировать на мне' : 'Геолокация недоступна'}
          className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border/50 bg-background/90 text-foreground shadow-lg backdrop-blur-md transition hover:bg-background active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Crosshair className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => setSatellite((s) => !s)}
          title={satellite ? 'Переключить на схему' : 'Переключить на спутник'}
          className={`flex h-11 w-11 items-center justify-center rounded-2xl border border-border/50 shadow-lg backdrop-blur-md transition active:scale-95 ${
            satellite
              ? 'bg-foreground text-background'
              : 'bg-background/90 text-foreground hover:bg-background'
          }`}
        >
          <Layers className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={handleFitAll}
          disabled={!hasFriendsOnMap && !me}
          title="Показать всех друзей"
          className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border/50 bg-background/90 text-foreground shadow-lg backdrop-blur-md transition hover:bg-background active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Users className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
