import React, { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { PassengerButton, PassengerIcon, PassengerPage, passengerStyles as ui, usePassengerPalette } from '../components/ui';
import { AuthFeedback } from '../components/AuthAppearance';
import { useAuth } from '../data/AuthContext';
import { isServiceTrackingActive, requestServicePermissions, startServiceTracking, stopServiceTracking, supportsServiceTracking } from '../data/ServiceTracking';

/** @typedef {{id: string, nombre: string, codigo: string, sentido: string, origen: string, destino: string}} Recorrido */
/** @typedef {{servicio: (Recorrido & {recorridoId: string}) | null, recorridos: Recorrido[]}} EstadoServicio */

export default function ServiceScreen() {
  const { cuenta, serviceRequest } = useAuth();
  const [state, setState] = useState(/** @type {EstadoServicio | null} */ (null));
  const [selected, setSelected] = useState('');
  const [tracking, setTracking] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const action = useRef(false);
  const activeDriver = cuenta?.conductorEstado === 'activo';

  useFocusEffect(useCallback(() => {
    if (!activeDriver) return;
    let active = true;
    async function refresh() {
      try {
        const current = await serviceRequest('servicio');
        const registered = current.servicio ? await isServiceTrackingActive(current.servicio.id).catch(() => false) : false;
        if (!active) return;
        setState(current);
        setTracking(registered);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'No se pudo cargar el servicio.');
      } finally {
        if (active) setLoading(false);
      }
    }
    refresh();
    return () => { active = false; };
  }, [activeDriver, serviceRequest]));

  async function activate() {
    const current = state?.servicio;
    if (action.current || (!current && !selected)) return;
    action.current = true;
    setBusy(true);
    setError('');
    try {
      await requestServicePermissions();
      const { servicio, tokenUbicacion, creado } = await serviceRequest(
        'servicio/activar',
        current ? { servicioId: current.id } : { recorridoId: selected },
      );
      setState(previous => previous ? { ...previous, servicio } : previous);
      try {
        await startServiceTracking(servicio.id, tokenUbicacion);
      } catch {
        if (creado) {
          const ended = await serviceRequest('servicio/finalizar', { servicioId: servicio.id }).then(() => true, () => false);
          if (ended) setState(previous => previous ? { ...previous, servicio: null } : previous);
        }
        throw new Error('El teléfono no pudo iniciar la ubicación en segundo plano. Revisa los permisos e inténtalo otra vez.');
      }
      setTracking(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo iniciar la ubicación.');
      const refreshed = await serviceRequest('servicio').catch(() => null);
      if (refreshed) {
        setState(refreshed);
        setTracking(Boolean(refreshed.servicio && await isServiceTrackingActive(refreshed.servicio.id).catch(() => false)));
      }
    } finally {
      action.current = false;
      setBusy(false);
    }
  }

  async function finish() {
    if (action.current || !state?.servicio) return;
    action.current = true;
    setBusy(true);
    setError('');
    setTracking(false);
    try {
      await stopServiceTracking().catch(() => {});
      await serviceRequest('servicio/finalizar', { servicioId: state.servicio.id });
      setState({ ...state, servicio: null });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo finalizar el servicio. Vuelve a intentarlo.');
    } finally {
      setBusy(false);
      action.current = false;
    }
  }

  const current = state?.servicio;
  const palette = usePassengerPalette();
  const text = { color: palette.text };
  const muted = { color: palette.muted };
  const inset = { backgroundColor: palette.background, borderColor: palette.border };
  return <PassengerPage bottomInset>
    <View style={ui.between}>
      <Text accessibilityRole="header" style={[ui.heading, text]}>Servicio de conductor</Text>
      <PassengerButton title="Perfil" icon="volver" compact secondary disabled={busy} onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')} />
    </View>
    {!activeDriver && <Text style={[ui.copy, muted]}>Activa el rol de conductor para iniciar un servicio.</Text>}
    {activeDriver && loading && <ActivityIndicator color={palette.primary} accessibilityLabel="Cargando servicio" />}
    {activeDriver && !supportsServiceTracking && <Text style={[ui.copy, muted]}>
      Para publicar con la pantalla bloqueada, usa una compilación de desarrollo de Wayra en el teléfono.
    </Text>}
    {activeDriver && current && <View style={[ui.inset, styles.group, inset]}>
      <View style={ui.row}>
        <PassengerIcon name="trufi" color={palette.primary} />
        <Text style={[ui.title, ui.grow, text]}>{current.nombre} · {current.sentido}</Text>
      </View>
      <Text style={[ui.copy, muted]}>{current.origen} → {current.destino}</Text>
      <Text style={[ui.copy, muted]}>{tracking ? 'Ubicación activada en este teléfono.' : 'La ubicación está pausada en este teléfono.'}</Text>
      {!tracking && supportsServiceTracking && <PassengerButton title="Reanudar ubicación" icon="ubicacion" onPress={activate} disabled={busy} />}
      <PassengerButton title="Finalizar servicio" icon="confirmar" secondary onPress={finish} disabled={busy} />
    </View>}
    {activeDriver && state && !current && <View style={styles.group}>
      <Text style={[ui.copy, muted]}>Durante el servicio, los pasajeros a 1 km o menos podrán ver la ubicación aproximada del vehículo, incluso con la pantalla bloqueada.</Text>
      <Text style={[ui.title, text]}>Recorrido</Text>
      {state.recorridos.map(route => <Pressable key={route.id} accessibilityRole="radio"
        accessibilityState={{ checked: selected === route.id, disabled: busy }} disabled={busy}
        style={[ui.inset, inset, selected === route.id && { backgroundColor: palette.soft, borderColor: palette.primary }]}
        onPress={() => setSelected(route.id)}>
        <View style={ui.row}>
          <PassengerIcon name="trufi" size={18} color={palette.primary} />
          <Text style={[ui.title, ui.grow, text]}>{route.nombre} · {route.sentido}</Text>
        </View>
        <Text style={[ui.copy, muted]}>{route.origen} → {route.destino}</Text>
      </Pressable>)}
      {!state.recorridos.length && <Text style={[ui.copy, muted]}>Tu organización todavía no tiene recorridos activos.</Text>}
      {supportsServiceTracking && <PassengerButton title="Iniciar servicio y compartir ubicación" icon="ubicacion" onPress={activate} disabled={busy || !selected} />}
    </View>}
    <AuthFeedback error message={error} />
  </PassengerPage>;
}

const styles = StyleSheet.create({
  group: { gap: 9 },
});
