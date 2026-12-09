import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { RouteCard } from '../../components/RouteCard';
import { PassengerButton, PassengerPage, passengerStyles as ui, usePassengerPalette } from '../../components/ui';
import { useRouteCatalog } from '../../data/Routes';

export default function RoutesScreen() {
  const palette = usePassengerPalette();
  const { routes, loading, error } = useRouteCatalog();

  return <PassengerPage>
    <Text accessibilityRole="header" style={[ui.heading, { color: palette.text }]}>Rutas y avisos</Text>
    <Text style={[ui.copy, { color: palette.muted }]}>Consulta el catálogo de líneas de Cochabamba y sus recorridos. Los avisos de desvíos y cortes están pendientes.</Text>
    {routes.length ? <View style={{ gap: 8 }}>
      {routes.map(route => <RouteCard key={route.id}
        line={route.codigo} title={route.nombre} color={route.color ?? palette.primary}
        detail={route.origen + ' → ' + route.destino}
        note={route.demostracion
          ? 'Recorrido de demostración' + (route.frecuenciaMinutos ? ' · cada ' + route.frecuenciaMinutos + ' min (referencial)' : '')
          : undefined}
        onPress={() => router.navigate({ pathname: '/', params: { routeId: route.id } })} />)}
    </View> : <Text accessibilityLiveRegion="polite" style={[ui.copy, { color: palette.muted }]}>
      {error || (loading ? 'Cargando rutas…' : 'Todavía no hay rutas disponibles.')}
    </Text>}
    <PassengerButton title="Ir a planificar viaje" compact onPress={() => router.navigate({pathname:'/', params:{routeId:'', line:''}})} />
  </PassengerPage>;
}
