import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useAuthTheme } from './AuthAppearance';
import { iconPaths } from '../data/PlaceIcons';

export const colors = {
  ink: '#172f35',
  muted: '#75858a',
  teal: '#146b65',
  mint: '#e8f5ed',
  coral: '#f27e65',
  paper: '#f5f5f1',
  line: '#e9eeeb',
  white: '#ffffff',
};

/** @param {{title: string, subtitle?: string}} props */
export function PageHeading({ title, subtitle }) {
  return (
    <View style={styles.heading}>
      <Text style={styles.headingTitle}>{title}</Text>
      {subtitle ? <Text style={styles.headingSubtitle}>{subtitle}</Text> : null}
    </View>
  );
}

/** @param {{title: string, onPress: () => void, disabled?: boolean}} props */
export function PrimaryButton({ title, onPress, disabled = false }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.primary, (pressed || disabled) && styles.pressed]}>
      <Text style={styles.primaryText}>{title}</Text>
    </Pressable>
  );
}

/** @param {{children: React.ReactNode}} props */
export function Notice({ children }) {
  return <View style={styles.notice}><Text style={styles.noticeText}>{children}</Text></View>;
}

const styles = StyleSheet.create({
  heading: { marginBottom: 18 },
  headingTitle: { color: colors.ink, fontSize: 25, fontWeight: '800', letterSpacing: -0.7 },
  headingSubtitle: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  primary: { minHeight: 48, borderRadius: 14, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, marginTop: 16 },
  primaryText: { color: colors.white, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.82 },
  notice: { padding: 11, borderRadius: 11, backgroundColor: colors.mint, marginTop: 12 },
  noticeText: { color: colors.teal, fontSize: 12, fontWeight: '700' },
});

const passengerPalettes = {
  light: { background: '#f7f5fa', card: '#ffffff', text: '#17131f', muted: '#716b7c', primary: '#6d28d9', onPrimary: '#ffffff', soft: '#ede9fe', border: '#e7e2ed', success: '#047857', successSoft: '#d1fae5' },
  dark: { background: '#100e14', card: '#1b1822', text: '#f6f3fa', muted: '#b7aec4', primary: '#a78bfa', onPrimary: '#100e14', soft: '#33284d', border: '#393342', success: '#34d399', successSoft: '#203331' },
};

export function usePassengerPalette() {
  const { dark } = useAuthTheme();
  return passengerPalettes[dark ? 'dark' : 'light'];
}

export const passengerStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 0 },
  heading: { fontSize: 19, fontWeight: '800', letterSpacing: -.3 },
  copy: { fontSize: 13, lineHeight: 19 },
  title: { fontSize: 14, fontWeight: '700' },
  caption: { fontSize: 12, lineHeight: 17 },
  input: { minHeight: 42, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 14 },
  inset: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 5 },
  badge: { alignSelf: 'flex-start', borderRadius: 16, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4, fontSize: 11, fontWeight: '700' },
  iconTile: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});

/** @param {{name: keyof typeof iconPaths, color: string, size?: number, filled?: boolean}} props */
export function PassengerIcon({ name, color, size = 20, filled = false }) {
  return <Svg viewBox="0 0 24 24" width={size} height={size} accessible={false}>
    <Path d={iconPaths[name]} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill={filled ? color : 'none'} />
  </Svg>;
}

/** @param {{children: React.ReactNode, bottomInset?: boolean}} props */
export function PassengerPage({ children, bottomInset = false }) {
  const palette = usePassengerPalette();
  return <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={bottomInset ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']}>
    <ScrollView contentContainerStyle={passengerPageStyles.scroll} keyboardShouldPersistTaps="handled">
      <View style={[passengerPageStyles.panel, { backgroundColor: palette.card, borderColor: palette.border }]}>{children}</View>
    </ScrollView>
  </SafeAreaView>;
}

/** @param {{title: string, onPress: () => void, disabled?: boolean, secondary?: boolean, compact?: boolean, icon?: keyof typeof iconPaths}} props */
export function PassengerButton({ title, onPress, disabled = false, secondary = false, compact = false, icon }) {
  const palette = usePassengerPalette();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [
      passengerPageStyles.button,
      compact && passengerPageStyles.compact,
      { backgroundColor: secondary ? palette.card : palette.primary, borderColor: secondary ? palette.border : palette.primary },
      (pressed || disabled) && styles.pressed,
    ]}>
    {icon && <PassengerIcon name={icon} size={16} color={secondary ? palette.primary : palette.onPrimary} />}
    <Text style={[passengerPageStyles.buttonText, { color: secondary ? palette.text : palette.onPrimary }]}>{title}</Text>
  </Pressable>;
}

/** @param {{label: string, onPress: () => void, selected?: boolean, icon?: keyof typeof iconPaths, iconOnly?: boolean}} props */
export function PassengerChip({ label, onPress, selected, icon, iconOnly = false }) {
  const palette = usePassengerPalette();
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
    style={({ pressed }) => [
      passengerPageStyles.chip,
      { backgroundColor: selected ? palette.soft : palette.card, borderColor: selected ? palette.primary : palette.border },
      pressed && styles.pressed,
    ]}>
    {icon && <PassengerIcon name={icon} size={16} color={selected ? palette.primary : palette.muted} />}
    {!iconOnly && <Text style={[passengerPageStyles.chipText, { color: selected ? palette.primary : palette.muted }]}>{label}</Text>}
  </Pressable>;
}

const passengerPageStyles = StyleSheet.create({
  scroll: { padding: 14, paddingBottom: 24, alignItems: 'center' },
  panel: { width: '100%', maxWidth: 680, borderWidth: 1, borderRadius: 18, padding: 18, gap: 14 },
  button: { minHeight: 44, flexDirection: 'row', gap: 6, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 13, paddingVertical: 8, borderWidth: 1, borderRadius: 12 },
  compact: { minHeight: 40 },
  buttonText: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  chip: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 5, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderRadius: 22 },
  chipText: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
});
