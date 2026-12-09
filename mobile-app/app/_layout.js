import React from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AuthButton, AuthThemeProvider, useAuthTheme } from '../components/AuthAppearance';
import { PlacesProvider } from '../data/PlacesContext';
import { TripPointsProvider } from '../data/Routes';
import { AuthProvider, useAuth } from '../data/AuthContext';

function Navigation() {
  const { cuenta, restoring, visiting, setVisiting, signInPrompt, setSignInPrompt, setSignInDestination } = useAuth();
  const { dark, palette } = useAuthTheme();
  if (restoring) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: palette.background }}>
        <ActivityIndicator accessibilityLabel="Verificando sesión" color={palette.primary} />
      </View>
    );
  }

  function cancelSignIn() {
    setSignInPrompt(false);
    setSignInDestination(null);
  }

  return (
    <PlacesProvider key={cuenta?.id ?? 'invitado'} accountId={cuenta?.id}>
      <TripPointsProvider>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background } }}>
          <Stack.Protected guard={!cuenta && !visiting}>
            <Stack.Screen name="login" />
          </Stack.Protected>
          <Stack.Protected guard={Boolean(cuenta) || visiting}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="plan" options={{ presentation: 'card' }} />
          </Stack.Protected>
          <Stack.Protected guard={Boolean(cuenta)}>
            <Stack.Screen name="conductor" />
          </Stack.Protected>
          <Stack.Protected guard={cuenta?.conductorEstado === 'activo'}>
            <Stack.Screen name="servicio" />
          </Stack.Protected>
        </Stack>
        <Modal visible={visiting && !cuenta && signInPrompt} transparent onRequestClose={cancelSignIn}>
          <SafeAreaView style={styles.promptBackdrop}>
            <View accessibilityViewIsModal style={[styles.promptCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <Text accessibilityRole="header" style={[styles.promptTitle, { color: palette.text }]}>
                Inicia sesión para usar esta opción.
              </Text>
              <View style={styles.promptActions}>
                <Pressable accessibilityRole="button" style={styles.promptCancel} onPress={cancelSignIn}>
                  <Text style={{ color: palette.primary, fontWeight: '600' }}>Cancelar</Text>
                </Pressable>
                <AuthButton message="Iniciar sesión" onPress={() => {
                  setSignInPrompt(false);
                  setVisiting(false);
                }} />
              </View>
            </View>
          </SafeAreaView>
        </Modal>
      </TripPointsProvider>
    </PlacesProvider>
  );
}

const styles = StyleSheet.create({
  promptBackdrop: { flex: 1, backgroundColor: '#120f2280', alignItems: 'center', justifyContent: 'center', padding: 16 },
  promptCard: { width: '100%', maxWidth: 440, borderWidth: 1, borderRadius: 20, padding: 20 },
  promptTitle: { fontSize: 20, fontWeight: '700' },
  promptActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 12, marginTop: 16 },
  promptCancel: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
});

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AuthThemeProvider>
          <Navigation />
        </AuthThemeProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
