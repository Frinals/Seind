import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoPermissionState } from '../lib/types';

export interface Coords {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  timestamp: number;
}

interface UseGeolocationResult {
  position: Coords | null;
  permission: GeoPermissionState;
  errorMsg: string | null;
  request: () => void;
}

// Если геолокация недоступна, показываем центр Москвы, чтобы карта не была пустой
const FALLBACK_COORDS: Coords = {
  latitude: 55.7558,
  longitude: 37.6173,
  accuracy: null,
  timestamp: Date.now(),
};

export function useGeolocation(): UseGeolocationResult {
  const [position, setPosition] = useState<Coords | null>(null);
  const [permission, setPermission] = useState<GeoPermissionState>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const startWatch = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setPermission('unavailable');
      setErrorMsg('Геолокация не поддерживается браузером.');
      setPosition(FALLBACK_COORDS);
      return;
    }

    setPermission('loading');
    setErrorMsg(null);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setPermission('granted');
        setErrorMsg(null);
        setPosition({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: pos.timestamp,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setPermission('denied');
          setErrorMsg('Доступ к геолокации запрещён. Разрешите его в настройках браузера.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setPermission('unavailable');
          setErrorMsg('Местоположение сейчас недоступно.');
        } else {
          setPermission('unavailable');
          setErrorMsg('Не удалось определить местоположение.');
        }
        setPosition(FALLBACK_COORDS);
        stopWatch();
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  }, [stopWatch]);

  const request = useCallback(() => {
    stopWatch();
    startWatch();
  }, [startWatch, stopWatch]);

  useEffect(() => () => stopWatch(), [stopWatch]);

  return { position, permission, errorMsg, request };
}
