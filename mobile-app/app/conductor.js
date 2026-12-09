import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { PassengerButton, PassengerIcon, PassengerPage, passengerStyles as ui, usePassengerPalette } from '../components/ui';
import { useAuth } from '../data/AuthContext';

export default function DriverScreen() {
  const { cuenta } = useAuth();
  const palette = usePassengerPalette();
  const estado = cuenta?.conductorEstado;

  return <PassengerPage bottomInset>
    <View style={ui.between}>
      <Text accessibilityRole="header" style={[ui.heading, { color: palette.text }]}>Habilitación de conductor</Text>
      <PassengerButton title="Perfil" icon="volver" compact secondary onPress={() => router.navigate('/profile')} />
    </View>
    <View style={[ui.inset, { backgroundColor: palette.background, borderColor: palette.border }]}>
      <PassengerIcon name="trufi" color={palette.primary} size={22} />
      <Text style={[ui.copy, { color: palette.text }]}>
        {estado ? 'Rol de conductor: ' + estado : 'Tu organización habilita el rol de conductor.'}
      </Text>
    </View>
  </PassengerPage>;
}
