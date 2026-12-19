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
      setErrorMsg('Geolocation is not supported by this browser.');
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
          setErrorMsg('Location permission denied. Enable it in your browser settings.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setPermission('unavailable');
          setErrorMsg('Location is currently unavailable.');
        } else {
          setPermission('unavailable');
          setErrorMsg('Could not get your location. Try again.');
        }
        stopWatch();
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  }, [stopWatch]);

  const request = useCallback(() => {
    stopWatch();
    startWatch();
  }, [startWatch, stopWatch]);

  useEffect(() => {
    return () => stopWatch();
  }, [stopWatch]);

  return { position, permission, errorMsg, request };
}
