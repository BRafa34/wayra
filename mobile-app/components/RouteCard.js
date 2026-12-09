import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PassengerIcon, passengerStyles as ui, usePassengerPalette } from './ui';

/** @param {{line: string, title: string, detail: string, note?: string, color: string, onPress: () => void}} props */
export function RouteCard({ line, title, detail, note, color, onPress }) {
  const palette = usePassengerPalette();
  return <View style={[styles.card, { borderColor: palette.border, backgroundColor: palette.card }]}>
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.content, pressed && { opacity: .75 }]}>
      <View style={[ui.iconTile, { backgroundColor: color }]}><Text style={styles.badgeText}>{line}</Text></View>
      <View style={ui.grow}>
        <Text style={[ui.title, { color: palette.text }]}>{title}</Text>
        <Text style={[ui.caption, { color: palette.muted }]}>{detail}</Text>
        {note && <Text style={[ui.caption, { color: palette.muted }]}>{note}</Text>}
      </View>
      <PassengerIcon name="siguiente" color={palette.muted} size={16} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 10, borderWidth: 1, borderRadius: 14 },
  content: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  badgeText: { color: '#fff', fontSize: 13, fontWeight: '800' },
});
