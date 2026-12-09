import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import { AppState } from 'react-native';
import { useAuth } from './AuthContext';

/** @typedef {{id: string, tipo: string, latitud: number, longitud: number}} NearbyVehicle */
/** @typedef {{latitude: number, longitude: number}} Coordinates */

/** @param {Location.LocationObject | null} initialPosition @param {(coords: Coordinates) => void} showLocation */
export function useNearbyVehicles(initialPosition, showLocation) {
  const { cuenta, serviceRequest } = useAuth();
  const signedIn = Boolean(cuenta);
  const [vehicles, setVehicles] = useState(/** @type {NearbyVehicle[]} */ ([]));
  const [status, setStatus] = useState('');

  useFocusEffect(useCallback(() => {
    if (!signedIn || !initialPosition) return;
    let active = true;
    let pending = false;
    let position = /** @type {Location.LocationObject | null} */ (initialPosition);
    let watch = /** @type {Location.LocationSubscription | undefined} */ (undefined);
    async function refresh() {
      if (!active || pending || AppState.currentState !== 'active') return;
      if (!position || Date.now() - position.timestamp > 60_000) {
        setVehicles([]);
        setStatus('Buscando ubicación para ver vehículos cercanos…');
        return;
      }
      pending = true;
      try {
        const { latitude, longitude } = position.coords;
        const { vehiculos } = await serviceRequest('vehiculos-cercanos', { latitud: latitude, longitud: longitude });
        if (!active || AppState.currentState !== 'active') return;
        setVehicles(vehiculos);
        setStatus(vehiculos.length
          ? vehiculos.length + (vehiculos.length === 1 ? ' vehículo a 1 km o menos' : ' vehículos a 1 km o menos')
          : 'Sin vehículos a 1 km o menos');
      } catch {
        if (!active) return;
        setVehicles([]);
        setStatus('Vehículos cercanos temporalmente no disponibles');
      } finally {
        pending = false;
      }
    }
    const timer = setInterval(refresh, 10000);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
      else setVehicles([]);
    });
    refresh();
    Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 10000, distanceInterval: 0 }, (sample) => {
      if (!active || (position && sample.timestamp < position.timestamp)) return;
      const first = !position || Date.now() - position.timestamp > 60_000;
      position = sample;
      showLocation({ latitude: sample.coords.latitude, longitude: sample.coords.longitude });
      if (first) refresh();
    }, () => {
      if (!active) return;
      position = null;
      setVehicles([]);
      setStatus('Activa tu ubicación para ver vehículos cercanos');
    }).then((subscription) => {
      if (active) watch = subscription;
      else subscription.remove();
    }).catch(() => {
      if (active) setStatus('Activa tu ubicación para ver vehículos cercanos');
    });
    return () => {
      active = false;
      clearInterval(timer);
      appState.remove();
      watch?.remove();
      setVehicles([]);
    };
  }, [initialPosition, showLocation, serviceRequest, signedIn]));

  return { vehicles, status };
}
