import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import WayraMap from './WayraMap';
import { PassengerButton, PassengerIcon, usePassengerPalette } from './ui';

/** @typedef {import('../data/Routes').Point} Point */

/** @param {{initialPoint: Point | null, initialCenter?: Point, glyph?: string, title?: string, confirmLabel?: string, onCancel: () => void, onConfirm: (point: Point) => void}} props */
export default function MapPointPicker({ initialPoint, initialCenter, glyph = '📍', title = 'Seleccionar en el mapa', confirmLabel = 'Confirmar punto', onCancel, onConfirm }) {
  const palette = usePassengerPalette();
  const [point, setPoint] = useState(initialPoint);
  const center = initialPoint ?? initialCenter;
  const marker = point ? [{ id: 'selected', point, glyph, title: 'Punto seleccionado' }] : [];
  return <SafeAreaView style={[styles.screen, { backgroundColor: palette.card }]} edges={['top', 'bottom']}>
    <View style={[styles.header, { borderColor: palette.border }]}>
      <Pressable accessibilityRole="button" onPress={onCancel} style={styles.back}><PassengerIcon name="volver" size={16} color={palette.primary} /><Text style={[styles.backText, { color: palette.primary }]}>Volver</Text></Pressable>
      <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
    </View>
    <View style={styles.map}>
      <WayraMap data={{ markers: marker, picking: true, camera: center && { id: 'initial', points: [center] } }}
        onMessage={message => { if (message.type === 'pick') setPoint(message.point); }} />
    </View>
    <View style={styles.footer}>
      <Text style={[styles.hint, { color: palette.muted }]}>{point ? 'Punto marcado. Toca otro punto para cambiarlo.' : 'Desplaza el mapa y toca el punto que quieres elegir.'}</Text>
      <PassengerButton title={confirmLabel} icon="confirmar" disabled={!point} onPress={() => { if (point) onConfirm(point); }} />
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 16, minHeight: 56, flexDirection: 'row', gap: 14, alignItems: 'center' },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontWeight: '700' },
  title: { fontSize: 17, fontWeight: '800' },
  map: { flex: 1 },
  footer: { padding: 16, gap: 8 },
  hint: { fontSize: 13 },
});
