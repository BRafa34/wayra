import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { stopServiceTracking } from './ServiceTracking';

/** @typedef {{id: string, nombre: string, correo: string, telefono: string, conductorEstado: 'activo' | 'inactivo' | 'suspendido' | null}} Cuenta */
/** @typedef {{cuenta: Cuenta, venceEn: string, token?: string | null}} Session */
/** @typedef {{correo: string, contrasena: string}} Credentials */
/** @typedef {Credentials & {nombre: string, telefono: string}} Registration */
/** @typedef {{correoEnviado: boolean, resendWait?: number}} EmailDelivery */
/** @typedef {{mensaje: string}} PasswordResetRequest */
/** @typedef {'/places' | '/places?agregar=1' | '/trips' | '/trips?vista=qr' | '/profile' | '/routes'} SignInDestination */
/** @typedef {'rutas' | 'servicio' | 'servicio/activar' | 'servicio/finalizar' | 'servicio/qr' | 'servicio/ocupacion' | 'vehiculos-cercanos' | 'lugares' | 'lugares/actualizar' | 'lugares/eliminar' | 'lugares/importar' | 'historial' | 'historial/viajes' | 'qr/validar' | 'qr/confirmar' | 'qr/saldo-prueba' | 'perfil' | 'perfil/foto' | 'perfil/preferencias' | 'perfil/seguridad' | 'perfil/sesiones/cerrar' | 'perfil/cerrar' | 'perfil/acreditacion' | 'perfil/verificar'} ServicePath */
/** @typedef {{cuenta: Cuenta | null, initials: string, restoring: boolean, restoreError: string, signedOut: boolean, visiting: boolean, setVisiting: (visiting: boolean) => void, signInPrompt: boolean, setSignInPrompt: (visible: boolean) => void, signInDestination: SignInDestination | null, setSignInDestination: (destination: SignInDestination | null) => void, requestSignIn: (destination: SignInDestination) => void, dismissSignOutNotice: () => void, signUp: (data: Registration) => Promise<EmailDelivery>, signIn: (correo:string, contrasena:string, factor?:{reto:string,codigo:string}) => Promise<void>, confirmEmail: (data: Credentials & {codigo: string}) => Promise<void>, resendEmailCode: (data: Credentials) => Promise<EmailDelivery>, requestPasswordReset: (correo: string) => Promise<PasswordResetRequest>, signOut: () => Promise<void>, serviceRequest: (path: ServicePath, body?: object) => Promise<any>}} AuthState */
/** @typedef {{method?: 'GET' | 'POST', body?: object, token?: string | null, namespace?: 'auth' | 'publico'}} RequestOptions */

const AuthContext = createContext(/** @type {AuthState | null} */ (null));
const sessionKey = 'wayra.session';
const isWeb = Platform.OS === 'web';
const storageOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export class ApiError extends Error {
  /** @param {number} status @param {string} message @param {string} [code] @param {number} [resendWait] @param {string} [challenge] */
  constructor(status, message, code, resendWait, challenge) {
    super(message);
    this.status = status;
    this.code = code;
    this.resendWait = resendWait;
    this.challenge = challenge;
  }
}

/**
 * @param {'registro' | 'login' | 'sesion' | 'logout' | 'correo/verificar' | 'correo/reenviar' | 'contrasena/solicitar' | ServicePath} path
 * @param {RequestOptions} [options]
 */
async function request(path, { method = 'GET', body, token, namespace = 'auth' } = {}) {
  const apiUrl = process.env.EXPO_PUBLIC_WAYRA_API_URL?.trim().replace(/\/+$/, '');
  if (!apiUrl) throw new Error('Configura la dirección de la API de Wayra.');

  const headers = new Headers({ Accept: 'application/json' });
  if (body) headers.set('Content-Type', 'application/json');
  if (path === 'login' && !isWeb) headers.set('X-Wayra-Client', 'mobile');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const controller = new AbortController();
  const sendsEmail = path === 'registro' || path === 'correo/reenviar';
  const timer = setTimeout(() => controller.abort(), sendsEmail ? 18000 : 8000);
  let response;
  try {
    response = await fetch(`${apiUrl}/api/v1/${namespace}/${path}`, {
      method, headers, credentials: isWeb && namespace === 'auth' ? 'include' : 'omit',
      body: body && JSON.stringify(body), signal: controller.signal,
    });
  } catch {
    throw new Error('No se pudo conectar con Wayra. Revisa la conexión e inténtalo de nuevo.');
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  const waitHeader = response.headers.get('X-Wayra-Espera-Reenvio') ?? response.headers.get('Retry-After');
  const seconds = waitHeader !== null ? Number(waitHeader) : NaN;
  const resendWait = Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : undefined;
  if (!response.ok || !data) {
    throw new ApiError(response.status, data?.error || 'El servidor de Wayra no respondió correctamente.', data?.codigo, resendWait, data?.reto);
  }
  return sendsEmail ? { ...data, resendWait } : data;
}

export function loadPublicRoutes() {
  return request('rutas', { namespace: 'publico' });
}

/** @param {'login' | 'sesion'} path @param {RequestOptions} [options] @returns {Promise<Session>} */
async function requestSession(path, options) {
  const data = await request(path, options);
  if (!data?.cuenta || !Number.isFinite(Date.parse(data.venceEn))) {
    throw new Error('El servidor de Wayra no respondió correctamente.');
  }
  return data;
}

async function clearStoredSession() {
  if (!isWeb) {
    await Promise.allSettled([stopServiceTracking(), SecureStore.deleteItemAsync(sessionKey, storageOptions)]);
  }
}

/** @param {{children: React.ReactNode}} props */
export function AuthProvider({ children }) {
  const [session, setSession] = useState(/** @type {Session | null} */ (null));
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState('');
  const [signedOut, setSignedOut] = useState(false);
  const [visiting, setVisiting] = useState(false);
  const [signInPrompt, setSignInPrompt] = useState(false);
  const [signInDestination, setSignInDestination] = useState(/** @type {SignInDestination | null} */ (null));
  const authVersion = useRef(0);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      try {
        const token = isWeb ? null : await SecureStore.getItemAsync(sessionKey, storageOptions);
        if (!isWeb && !token) return;
        const data = await requestSession('sesion', { token });
        if (!cancelled) setSession({ ...data, token });
      } catch (error) {
        if (!cancelled) {
          if (error instanceof ApiError && error.status === 401) await clearStoredSession().catch(() => {});
          else setRestoreError(error instanceof Error ? error.message : 'No se pudo recuperar la sesión.');
        }
      } finally {
        if (!cancelled) setRestoring(false);
      }
    }
    restore();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!session) return;
    let active = true;
    let invalidating = false;
    const { token, venceEn, cuenta } = session;
    async function invalidate() {
      if (!active || invalidating) return;
      invalidating = true;
      await clearStoredSession().catch(() => {});
      if (active) setSession(null);
    }
    async function checkSession() {
      try {
        const data = await requestSession('sesion', { token });
        if (active && data.cuenta.conductorEstado !== cuenta.conductorEstado) {
          setSession((current) => current === session ? { ...data, token } : current);
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) await invalidate();
      }
    }
    const timer = setTimeout(invalidate, Math.max(0, Date.parse(venceEn) - Date.now()));
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkSession();
    });
    return () => {
      active = false;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [session]);

  /** @param {Registration} body */
  async function signUp(body) {
    setRestoreError('');
    return request('registro', { method: 'POST', body });
  }

  /** @param {Credentials & {codigo: string}} body */
  async function confirmEmail(body) {
    await request('correo/verificar', { method: 'POST', body });
  }

  /** @param {Credentials} body */
  async function resendEmailCode(body) {
    return request('correo/reenviar', { method: 'POST', body });
  }

  /** @param {string} correo */
  async function requestPasswordReset(correo) {
    setRestoreError('');
    return request('contrasena/solicitar', { method: 'POST', body: { correo } });
  }

  /** @param {SignInDestination} destination */
  function requestSignIn(destination) {
    setSignInDestination(destination);
    setSignInPrompt(true);
  }

  /** @param {string} correo @param {string} contrasena @param {{reto:string,codigo:string}} [factor] */
  async function signIn(correo, contrasena, factor) {
    authVersion.current++;
    setRestoreError('');
    const previous = isWeb ? null : await SecureStore.getItemAsync(sessionKey, storageOptions);
    const data = await requestSession('login', { method: 'POST', body: { correo, contrasena, ...factor }, token: previous });
    if (!isWeb) {
      if (!data.token) throw new Error('El servidor de Wayra no devolvió el token de sesión.');
      try {
        await SecureStore.setItemAsync(sessionKey, data.token, storageOptions);
      } catch {
        await request('logout', { method: 'POST', token: data.token }).catch(() => {});
        throw new Error('No se pudo guardar la sesión en este dispositivo.');
      }
    }
    setSession(data);
  }

  async function signOut() {
    const version = authVersion.current;
    await request('logout', { method: 'POST', token: session?.token });
    if (version !== authVersion.current) return;
    await clearStoredSession().catch(() => {});
    if (version === authVersion.current) {
      setSignedOut(true);
      setSession(null);
    }
  }

  const token = session?.token;
  const serviceRequest = useCallback(
    /** @param {ServicePath} path @param {object} [body] */
    (path, body) => request(path, { method: body ? 'POST' : 'GET', body, token }),
    [token],
  );

  const cuenta = session?.cuenta ?? null;
  const initials = cuenta?.nombre.trim().split(/\s+/u).slice(0, 2)
    .map((word) => [...word][0]?.toUpperCase()).join('') ?? '';

  return (
    <AuthContext.Provider value={{
      cuenta, initials, restoring, restoreError, signedOut, dismissSignOutNotice: () => setSignedOut(false),
      visiting, setVisiting, signInPrompt, setSignInPrompt, signInDestination, setSignInDestination, requestSignIn,
      signUp, signIn, signOut, confirmEmail, resendEmailCode, requestPasswordReset, serviceRequest,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return auth;
}
