import React, { useEffect } from 'react';
import { router, Tabs } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PassengerIcon, usePassengerPalette } from '../../components/ui';
import { useAuth } from '../../data/AuthContext';

/** @typedef {import('../../data/AuthContext').SignInDestination} SignInDestination */
/** @typedef {{name: string, icon: React.ComponentProps<typeof PassengerIcon>['name'], title: string, destination?: SignInDestination}} PassengerTab */
/** @type {PassengerTab[]} */
const tabs = [
  { name: 'index', icon: 'inicio', title: 'Inicio' },
  { name: 'routes', icon: 'rutas', title: 'Rutas' },
  { name: 'qr', icon: 'qr', title: 'Pago QR de demostración', destination: '/trips?vista=qr' },
  { name: 'trips', icon: 'viajes', title: 'Viajes', destination: '/trips' },
  { name: 'profile', icon: 'perfil', title: 'Perfil', destination: '/profile' },
];

/** @param {Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0]} props */
function PassengerTabs({ state, navigateToTab, insets }) {
  const { cuenta, requestSignIn } = useAuth();
  const palette = usePassengerPalette();
  const current = state.routes[state.index];
  const params = /** @type {{vista?: string} | undefined} */ (current?.params);
  const currentName = current?.name === 'trips' && params?.vista === 'qr' ? 'qr' : current?.name;

  return <View style={[styles.bar, {
    paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right,
    backgroundColor: palette.card, borderColor: palette.border,
  }]}>
    {tabs.map(tab => {
      const selected = currentName === tab.name;
      const isQr = tab.name === 'qr';
      const color = isQr ? palette.onPrimary : selected ? palette.primary : palette.muted;
      const privateTab = !cuenta && Boolean(tab.destination);
      return <Pressable key={tab.name} accessibilityRole={privateTab ? 'button' : 'tab'} accessibilityLabel={tab.title}
        accessibilityHint={privateTab ? 'Requiere iniciar sesión' : undefined} accessibilityState={{ selected }}
        onPress={() => {
          if (!cuenta && tab.destination) return requestSignIn(tab.destination);
          if (isQr) return router.navigate('/trips?vista=qr');
          if (tab.name === 'trips') return router.navigate('/trips?vista=historial&filtro=todos');
          const route = state.routes.find(item => item.name === tab.name);
          if (route) navigateToTab(route.key);
        }}
        style={({ pressed }) => [
          styles.tab,
          !isQr && selected && { backgroundColor: palette.soft },
          isQr && [styles.qr, { backgroundColor: palette.primary }],
          pressed && styles.pressed,
        ]}>
        <PassengerIcon name={tab.icon} color={color} size={isQr ? 25 : 21} />
        {!isQr && <Text style={[styles.label, { color }]}>{tab.title}</Text>}
      </Pressable>;
    })}
  </View>;
}

export default function TabLayout() {
  const { cuenta, signInDestination, setSignInDestination } = useAuth();

  useEffect(() => {
    if (!cuenta || !signInDestination) return;
    router.replace(signInDestination);
    setSignInDestination(null);
  }, [cuenta, signInDestination, setSignInDestination]);

  return <Tabs tabBar={props => <PassengerTabs {...props} />} screenOptions={{ headerShown: false }}>
    <Tabs.Screen name="index" options={{ title: 'Inicio' }} />
    <Tabs.Screen name="routes" options={{ title: 'Rutas' }} />
    <Tabs.Protected guard={Boolean(cuenta)}>
      <Tabs.Screen name="places" options={{ title: 'Tus lugares' }} />
      <Tabs.Screen name="trips" options={{ title: 'Viajes' }} />
      <Tabs.Screen name="profile" options={{ title: 'Perfil' }} />
    </Tabs.Protected>
  </Tabs>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'stretch', borderTopWidth: 1, paddingTop: 5, paddingHorizontal: 5, gap: 2 },
  tab: { flex: 1, minHeight: 53, paddingHorizontal: 2, paddingVertical: 5, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 11 },
  qr: { flex: 1, minHeight: 48, maxWidth: 52, alignSelf: 'flex-start', borderRadius: 15, marginHorizontal: 7, marginTop: -9 },
  label: { fontSize: 11, fontWeight: '700', textAlign: 'center' },
  pressed: { opacity: .75 },
});
