import React, { createContext, useContext, useEffect, useState } from 'react';
import { loadPublicRoutes, useAuth } from './AuthContext';

/** @typedef {[number, number]} Point */
/** @typedef {{duration: string, walk: string, walkDetail: string, line: string, lineDetail: string, final: string}} DemoPlan */
/** @typedef {import('../map/planner.mjs').Route & {id:string,nombre:string,origen:string,destino:string,frecuenciaMinutos:number|null,cercaPlazaColon:boolean,planes:Record<string,DemoPlan>,recorridos?:import('../map/planner.mjs').Route[]}} CatalogRoute */
/** @typedef {{name:string, position:Point}} TripPoint */
/** @typedef {{origin:TripPoint, destination:TripPoint}} PlannedPoints */

const TripPointsContext = createContext(/** @type {{points:PlannedPoints | null, setPoints:(points:PlannedPoints) => void} | null} */ (null));

/** @param {{children: React.ReactNode}} props */
export function TripPointsProvider({ children }) {
  const [points, setPoints] = useState(/** @type {PlannedPoints | null} */ (null));
  return <TripPointsContext.Provider value={{ points, setPoints }}>{children}</TripPointsContext.Provider>;
}

export function useTripPoints() {
  const context = useContext(TripPointsContext);
  if (!context) throw new Error('Falta el contexto del planificador.');
  return context;
}

export function useRouteCatalog() {
  const { cuenta, serviceRequest } = useAuth();
  const signedIn = Boolean(cuenta);
  const [routes, setRoutes] = useState(/** @type {CatalogRoute[]} */ ([]));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const catalog = signedIn ? serviceRequest('rutas') : loadPublicRoutes();
    catalog.then(({ rutas }) => {
      if (active) setRoutes(rutas);
    }).catch(() => {
      if (active) setError('No se pudieron cargar las rutas.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [serviceRequest, signedIn]);
  return { routes, loading, error };
}

/** @typedef {{id:string,rutaId:string,recorridoId:string|null,codigo:string,detalle:string,fuente:string}} RouteAlert */
/** @typedef {import('../map/planner.mjs').VehiclePosition & {id:string,recorridoId:string,tipo:string,qr:boolean,nfc:boolean,ocupacion?:string,anterior?:import('../map/planner.mjs').VehiclePosition|null}} LineVehicle */

/** @param {string} path @param {AbortSignal} [signal] */
export async function publicService(path, signal) {
  const api = process.env.EXPO_PUBLIC_WAYRA_API_URL?.trim().replace(/\/+$/, '') ?? '';
  const response = await fetch(api + '/api/v1/' + path, {signal, cache:'no-store'});
  if (!response.ok) throw new Error('No se pudo consultar el servicio.');
  return response.json();
}

/** @param {import('../map/planner.mjs').TripPlan['lines'][number] | null} line */
export function useLineActivity(line) {
  const [data, setData] = useState(/** @type {{line:typeof line, vehicles:LineVehicle[], alerts:RouteAlert[], problem:string} | null} */ (null));
  useEffect(() => {
    if (!line?.rutaId || !line.recorridoId) return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const [positions, serviceAlerts] = await Promise.all([
          publicService('lineas/' + line?.rutaId + '/vehiculos?recorrido=' + line?.recorridoId, controller.signal),
          publicService('publico/avisos', controller.signal).catch(() => ({avisos:[]})),
        ]);
        if (!controller.signal.aborted) setData({line, vehicles:positions.vehiculos,
          alerts:serviceAlerts.avisos.filter((/** @type {RouteAlert} */ item) =>
            item.rutaId === line?.rutaId && (!item.recorridoId || item.recorridoId === line?.recorridoId)), problem:''});
      } catch {
        if (!controller.signal.aborted) setData({line,vehicles:[],alerts:[],problem:'No se pudo consultar la ubicación de las unidades.'});
      } finally { pending = false; }
    }
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [line]);
  return data?.line === line ? data : null;
}

