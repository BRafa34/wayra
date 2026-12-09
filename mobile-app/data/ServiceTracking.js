import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import * as TaskManager from 'expo-task-manager';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

const taskName = 'wayra.service.location';
const storageOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
let lastSentAt = 0;
let sending = false;

export const supportsServiceTracking = Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient';

/** @returns {Promise<{ servicioId: string, token: string } | null>} */
async function readTracking() {
  if (!supportsServiceTracking) return null;
  const stored = await SecureStore.getItemAsync(taskName, storageOptions);
  return stored ? JSON.parse(stored) : null;
}

/** @param {string} [expectedToken] */
export async function stopServiceTracking(expectedToken) {
  if (!supportsServiceTracking) return;
  if (expectedToken && (await readTracking())?.token !== expectedToken) return;
  await SecureStore.deleteItemAsync(taskName, storageOptions);
  if (await Location.hasStartedLocationUpdatesAsync(taskName)) await Location.stopLocationUpdatesAsync(taskName);
  lastSentAt = 0;
}

/** @param {string} servicioId */
export async function isServiceTrackingActive(servicioId) {
  if ((await readTracking())?.servicioId !== servicioId) return false;
  const { granted } = await Location.getBackgroundPermissionsAsync();
  return granted && await Location.hasServicesEnabledAsync() && await Location.hasStartedLocationUpdatesAsync(taskName);
}

export async function requestServicePermissions() {
  if (!supportsServiceTracking || !(await TaskManager.isAvailableAsync())) {
    throw new Error('Para compartir con la pantalla bloqueada, abre una compilación de desarrollo de Wayra en tu teléfono.');
  }
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) throw new Error('Permite la ubicación mientras usas Wayra para iniciar el servicio.');
  const background = await Location.requestBackgroundPermissionsAsync();
  if (!background.granted) throw new Error('En los ajustes, permite que Wayra acceda a la ubicación en segundo plano.');
  if (!(await Location.hasServicesEnabledAsync())) throw new Error('Activa la ubicación del teléfono para iniciar el servicio.');
}

/** @param {Location.LocationObject} location @param {string} token */
async function reportLocation(location, token) {
  if (sending || Date.now() - lastSentAt < 10000) return;
  const baseUrl = process.env.EXPO_PUBLIC_WAYRA_API_URL?.trim().replace(/\/+$/, '');
  if (!baseUrl) return;
  sending = true;
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 8000);
  try {
    const { latitude, longitude } = location.coords;
    const response = await fetch(baseUrl + '/api/v1/auth/servicio/ubicacion', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ latitud: Number(latitude.toFixed(3)), longitud: Number(longitude.toFixed(3)), observadoEn: Math.trunc(location.timestamp) }),
      signal: abort.signal,
    });
    if (response.status === 401) await stopServiceTracking(token);
    if (response.ok) lastSentAt = Date.now();
  } catch {
    // La próxima muestra vuelve a intentarlo sin almacenar el trayecto.
  } finally {
    clearTimeout(timeout);
    sending = false;
  }
}

if (supportsServiceTracking) {
  TaskManager.defineTask(taskName, async ({ data, error }) => {
    if (error) return;
    const tracking = await readTracking().catch(() => null);
    const { locations } = /** @type {{locations?: Location.LocationObject[]}} */ (data ?? {});
    const location = locations?.length ? locations.reduce((latest, sample) => sample.timestamp > latest.timestamp ? sample : latest) : null;
    if (tracking && location) await reportLocation(location, tracking.token);
  });
}

/** @param {string} servicioId @param {string} token */
export async function startServiceTracking(servicioId, token) {
  await SecureStore.setItemAsync(taskName, JSON.stringify({ servicioId, token }), storageOptions);
  lastSentAt = 0;
  try {
    await Location.startLocationUpdatesAsync(taskName, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 10000,
      distanceInterval: 0,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Servicio de Wayra en curso',
        notificationBody: 'Compartiendo la ubicación aproximada del vehículo.',
      },
    });
  } catch (error) {
    await stopServiceTracking(token).catch(() => {});
    throw error;
  }
}
