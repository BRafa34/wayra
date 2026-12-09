import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';
import { getPlaceIcon } from './PlaceIcons';

/** @typedef {{latitude: number, longitude: number}} Coordinates */
/** @typedef {import('./Routes').Point} Point */
/** @typedef {{name: string, address: string, icon: string}} PlaceLabels */
/** @typedef {PlaceLabels & {coordinates: Coordinates | null}} PlaceDetails */
/** @typedef {PlaceDetails & {id: string}} SavedPlace */
/** @typedef {PlaceLabels & {id: string, position: Point | null}} ApiPlace */
/** @typedef {{places: SavedPlace[], ready: boolean, loadError: boolean, saving: boolean, reloadPlaces: () => Promise<void>, savePlace: (details: PlaceDetails, id: string | null) => Promise<void>, removePlace: (id: string) => Promise<void>}} PlacesState */

const PlacesContext = createContext(/** @type {PlacesState | null} */ (null));
const samplePoints = new Map([
  ['home', { latitude: -17.3678, longitude: -66.1636 }],
  ['work', { latitude: -17.391, longitude: -66.15 }],
  ['jorge', { latitude: -17.3785, longitude: -66.1506 }],
  ['university', { latitude: -17.3934, longitude: -66.145 }],
]);

/** @param {Coordinates | null} coordinates @returns {Point | null} */
export function toPosition(coordinates) {
  return coordinates ? [coordinates.longitude, coordinates.latitude] : null;
}

/** @param {Point | null} position @returns {Coordinates | null} */
export function toCoordinates(position) {
  return position ? { longitude: position[0], latitude: position[1] } : null;
}

/** @param {ApiPlace} place @returns {SavedPlace} */
function fromApi({ position, ...place }) {
  return { ...place, coordinates: toCoordinates(position) };
}

/** @param {{accountId?: string, children: React.ReactNode}} props */
export function PlacesProvider({ accountId, children }) {
  const { serviceRequest } = useAuth();
  const [places, setPlaces] = useState(/** @type {SavedPlace[]} */ ([]));
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const loading = useRef(false);
  const version = useRef(0);
  const storageKey = accountId ? `wayra-saved-places:${accountId}` : null;

  const reloadPlaces = useCallback(async () => {
    if (!storageKey || loading.current || writing.current) return;
    loading.current = true;
    const loadVersion = version.current;
    setLoadError(false);
    try {
      const stored = await AsyncStorage.getItem(storageKey).catch(() => null);
      if (loadVersion !== version.current) return;
      if (stored !== null) {
        const parsed = /** @type {SavedPlace[]} */ (JSON.parse(stored));
        if (!Array.isArray(parsed)) throw new Error('Lista de lugares inválida');
        const local = parsed.map(({ coordinates, ...place }) => ({
          ...place,
          icon: getPlaceIcon(place).id,
          position: toPosition(coordinates === undefined ? (samplePoints.get(place.id) ?? null) : coordinates),
        }));
        for (let index = 0; index < local.length; index += 100) {
          if (loadVersion !== version.current) return;
          await serviceRequest('lugares/importar', { lugares: local.slice(index, index + 100) });
        }
        if (loadVersion !== version.current) return;
        if (await AsyncStorage.getItem(storageKey) === stored) await AsyncStorage.removeItem(storageKey);
      }
      const { lugares } = await serviceRequest('lugares');
      if (loadVersion === version.current) {
        setPlaces(lugares.map(fromApi));
        setReady(true);
      }
    } catch {
      if (loadVersion === version.current) setLoadError(true);
    } finally {
      if (loadVersion === version.current) loading.current = false;
    }
  }, [serviceRequest, storageKey]);

  useEffect(() => {
    if (!storageKey) return;
    reloadPlaces();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') reloadPlaces();
    });
    return () => {
      version.current++;
      loading.current = false;
      writing.current = false;
      subscription.remove();
    };
  }, [reloadPlaces, storageKey]);

  /** @param {'lugares' | 'lugares/actualizar' | 'lugares/eliminar'} path @param {object} body @param {(current: SavedPlace[], place: ApiPlace) => SavedPlace[]} change */
  async function writePlace(path, body, change) {
    if (!ready || writing.current) throw new Error('Guardado no disponible.');
    const writeVersion = ++version.current;
    writing.current = true;
    loading.current = false;
    setSaving(true);
    try {
      const result = await serviceRequest(path, body);
      if (writeVersion === version.current) setPlaces(current => change(current, result?.lugar));
    } finally {
      if (writeVersion === version.current) {
        writing.current = false;
        setSaving(false);
        reloadPlaces();
      }
    }
  }

  /** @type {PlacesState['savePlace']} */
  const savePlace = ({ coordinates, ...details }, id) => writePlace(id ? 'lugares/actualizar' : 'lugares',
    { ...details, id, position: toPosition(coordinates) }, (current, place) => id
      ? current.map(item => item.id === id ? fromApi(place) : item)
      : [...current, fromApi(place)]);

  /** @type {PlacesState['removePlace']} */
  const removePlace = (id) => writePlace('lugares/eliminar', { id }, current => current.filter(place => place.id !== id));

  return <PlacesContext.Provider value={{
    places, ready, loadError, saving, reloadPlaces, savePlace, removePlace,
  }}>{children}</PlacesContext.Provider>;
}

export function usePlaces() {
  const value = useContext(PlacesContext);
  if (!value) throw new Error('usePlaces debe usarse dentro de PlacesProvider');
  return value;
}
