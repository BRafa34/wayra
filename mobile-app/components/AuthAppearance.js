import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

const palettes = {
  light: {
    background: '#f6f3fa', card: '#ffffff', text: '#1b1424', muted: '#5a5068',
    primary: '#5a2d9c', onPrimary: '#ffffff', border: '#8b7fa0', focus: '#6d3fc0',
    success: '#17653a', successBackground: '#e8f0eb', error: '#b3261e', errorBackground: '#f7e9e9',
    brand: '#1b0e2f', hills: '#281445', foothills: '#301954', road: '#0c0615', roadLine: '#371c60',
  },
  dark: {
    background: '#0e0d14', card: '#181722', text: '#efeef8', muted: '#b0aec6',
    primary: '#a99bf0', onPrimary: '#120f22', border: '#77738f', focus: '#c4bbf7',
    success: '#6acb96', successBackground: '#203331', error: '#ff8f86', errorBackground: '#2f232c',
    brand: '#332f48', hills: '#4a446a', foothills: '#5b537d', road: '#171520', roadLine: '#686094',
  },
};

/** @typedef {typeof palettes.light} AuthPalette */
/** @typedef {'light' | 'dark'} Theme */
const themeKey = 'wayra-tema';
const AuthThemeContext = createContext(/** @type {{dark: boolean, palette: AuthPalette, toggle: () => void} | null} */ (null));

/** @param {{children: React.ReactNode}} props */
export function AuthThemeProvider({ children }) {
  const systemTheme = useColorScheme();
  const [preference, setPreference] = useState(/** @type {Theme | null} */ (null));
  const theme = preference ?? (systemTheme === 'dark' ? 'dark' : 'light');

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(themeKey).then((saved) => {
      if (active && (saved === 'light' || saved === 'dark')) {
        setPreference((current) => current ?? saved);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  function toggle() {
    const next = theme === 'light' ? 'dark' : 'light';
    setPreference(next);
    AsyncStorage.setItem(themeKey, next).catch(() => {});
  }

  return (
    <AuthThemeContext.Provider value={{ dark: theme === 'dark', palette: palettes[theme], toggle }}>
      {children}
    </AuthThemeContext.Provider>
  );
}

export function useAuthTheme() {
  const value = useContext(AuthThemeContext);
  if (!value) throw new Error('useAuthTheme debe usarse dentro de AuthThemeProvider');
  return value;
}

/** @param {{compact: boolean}} props */
export function AuthThemeSwitch({ compact }) {
  const { dark, palette, toggle } = useAuthTheme();
  return (
    <Pressable
      accessibilityRole="switch" accessibilityLabel="Modo oscuro" aria-checked={dark}
      onPress={toggle} style={[styles.theme, compact && styles.themeCompact, { backgroundColor: palette.card, borderColor: palette.border }]}
    >
      <View style={[styles.track, { backgroundColor: dark ? palette.primary : palette.border, alignItems: dark ? 'flex-end' : 'flex-start' }]}>
        <View style={[styles.thumb, { backgroundColor: dark ? palette.onPrimary : palette.card }]} />
      </View>
      <Text style={[styles.themeText, { color: palette.text }]}>Modo oscuro</Text>
    </Pressable>
  );
}

/** @param {{message: string, error?: boolean}} props */
export function AuthFeedback({ message, error = false }) {
  const { palette } = useAuthTheme();
  if (!message) return null;
  const color = error ? palette.error : palette.success;
  return (
    <View style={[styles.feedback, { borderColor: color, backgroundColor: error ? palette.errorBackground : palette.successBackground }]}>
      <Text accessibilityRole={error ? 'alert' : 'text'} accessibilityLiveRegion="polite" style={[styles.feedbackText, { color }]}>
        {message}
      </Text>
    </View>
  );
}

/** @param {{message: string, onPress: () => void, disabled?: boolean}} props */
export function AuthButton({ message, onPress, disabled = false }) {
  const { palette } = useAuthTheme();
  return (
    <Pressable
      accessibilityRole="button" aria-disabled={disabled} aria-busy={disabled}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        styles.button, { backgroundColor: palette.primary }, (pressed || disabled) && styles.dimmed,
      ]}
    >
      <Text style={[styles.buttonText, { color: palette.onPrimary }]}>{message}</Text>
    </Pressable>
  );
}

/** @param {{wide: boolean, sceneHeight: number, panelWidth: number}} props */
export function AuthBrand({ wide, sceneHeight, panelWidth }) {
  const { palette } = useAuthTheme();
  return (
    <View style={[styles.brand, wide && styles.brandWide, { backgroundColor: palette.brand }]}>
      <View style={[styles.logo, wide && styles.logoWide]}>
        <Svg viewBox="0 0 32 32" width={wide ? 40 : 32} height={wide ? 40 : 32} accessible={false}>
          <Path d="M4 12h15a4 4 0 1 0-4-4M4 19h21a4 4 0 1 1-4 4M4 26h9" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" fill="none" />
        </Svg>
        <View style={styles.logoCopy}>
          <Text style={[styles.logotype, wide && styles.logotypeWide]}>Wayra</Text>
          {wide ? <Text style={styles.brandSmall}>Transporte público de Cochabamba</Text> : null}
        </View>
      </View>
      {wide ? (
        <View style={styles.hero}>
          <Text style={styles.headline}>Muévete por Cochabamba.</Text>
          <Text style={styles.heroCopy}>Ingresa con tu cuenta de Wayra. Lo que ves depende de tu perfil y de su habilitación.</Text>
        </View>
      ) : null}
      {sceneHeight > 0 ? <AuthScene height={sceneHeight} panelWidth={panelWidth} palette={palette} /> : null}
    </View>
  );
}

/** @param {{height: number, panelWidth: number, palette: AuthPalette}} props */
function AuthScene({ height, panelWidth, palette }) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 2400, easing: Easing.bezier(.2, .7, .2, 1),
      useNativeDriver: Platform.OS !== 'web',
    });
    let active = true;
    /** @param {boolean} reduce */
    function updateMotion(reduce) {
      if (!active) return;
      if (reduce) {
        animation.stop();
        progress.setValue(1);
      } else {
        animation.start();
      }
    }
    if (Platform.OS === 'web') {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      /** @param {MediaQueryListEvent} event */
      const onChange = (event) => updateMotion(event.matches);
      query.addEventListener('change', onChange);
      updateMotion(query.matches);
      return () => {
        animation.stop();
        query.removeEventListener('change', onChange);
      };
    }
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', updateMotion);
    AccessibilityInfo.isReduceMotionEnabled().then(updateMotion).catch(() => updateMotion(true));
    return () => {
      active = false;
      animation.stop();
      subscription.remove();
    };
  }, [progress]);

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-panelWidth, 0] });
  const viewWidth = Math.max(480, (174 * panelWidth) / height);
  const viewHeight = Math.max(174, (480 * height) / panelWidth);
  const viewBox = `${300 - viewWidth / 2} ${240 - viewHeight} ${viewWidth} ${viewHeight}`;
  return (
    <View style={[styles.scene, { height, backgroundColor: palette.brand }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio="xMidYMax meet">
        <Path fill={palette.hills} d="M-400 170L-100 150L40 120L120 138L220 96L300 120L380 80L470 118L560 100L700 130L1000 150V240H-400Z" />
        <Path fill={palette.foothills} d="M-400 210V190C-200 180 20 170 80 152C120 138 175 134 215 150C270 168 400 182 1000 192V240H-400Z" />
        <Path fill={palette.hills} d="M210 206V192H226V184H244V194H262V180H284V190H300V196H322V186H340V192H362V182H384V190H402V176H424V188H446V194H470V184H492V192H516V180H538V190H560V196H590V188H620V196H640V188H664V198H690V190H720V200H760V194H800V204H1000V206Z" />
        <Rect x={-400} y={206} width={1400} height={40} fill={palette.road} />
        <Path d="M-400 228H1000" stroke={palette.roadLine} strokeWidth={2} strokeDasharray="14 12" />
        <G fill="#e9e1fa">
          <Circle cx={150} cy={77} r={5.5} />
          <Path d="M144 83H156L160 124H140ZM144.5 85L112 94V99L145 93ZM155.5 85L188 94V99L155 93Z" />
          <Rect x={137} y={124} width={26} height={18} rx={1} />
          <Rect x={133} y={138} width={34} height={4} />
        </G>
      </Svg>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: progress, transform: [{ translateX }] }]}>
        <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio="xMidYMax meet">
          <Path d="M326 176H366M342 188H378" stroke="#cdb8f5" strokeWidth={2} strokeLinecap="round" opacity={.5} />
          <Path fill="#b9a3f0" d="M382 204V172Q382 160 394 160H468Q478 160 484 170L498 190Q500 194 500 198V204Z" />
          <Path fill="#2b1a4a" d="M392 166H410V180H392ZM414 166H432V180H414ZM436 166H454V180H436ZM458 166H468L482 182H458Z" />
          <Rect x={382} y={186} width={118} height={4} fill="#2b1a4a" opacity={.55} />
          <Rect x={428} y={153} width={26} height={7} rx={2} fill="#e9e1fa" />
          <G fill="#120d1c"><Circle cx={404} cy={205} r={9} /><Circle cx={478} cy={205} r={9} /></G>
          <G fill="#b9a3f0"><Circle cx={404} cy={205} r={3} /><Circle cx={478} cy={205} r={3} /></G>
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { minHeight: 64 },
  brandWide: { width: '50%', overflow: 'hidden' },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 14, marginStart: 20, marginTop: 12, minHeight: 44, alignSelf: 'flex-start' },
  logoWide: { marginStart: 48, marginTop: 48 },
  logoCopy: { flexShrink: 1 },
  logotype: { color: '#fff', fontSize: 21, fontWeight: '700', letterSpacing: -.2 },
  logotypeWide: { fontSize: 26 },
  brandSmall: { color: '#ffffffcc', fontSize: 14 },
  hero: { flexGrow: 1, justifyContent: 'center', padding: 48 },
  headline: { color: '#fff', fontSize: 52, lineHeight: 55, fontWeight: '700', letterSpacing: -1.3, maxWidth: 340 },
  heroCopy: { color: '#ffffffd1', fontSize: 16, lineHeight: 24, maxWidth: 320, marginTop: 16 },
  scene: { width: '100%', overflow: 'hidden' },
  theme: { position: 'absolute', top: 12, right: 12, zIndex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingStart: 10, paddingEnd: 16, borderWidth: 1.5, borderRadius: 99, maxWidth: '46%' },
  themeCompact: { right: 10, paddingEnd: 10, gap: 7, maxWidth: '57%' },
  track: { width: 40, height: 24, padding: 3, borderRadius: 99 },
  thumb: { width: 18, height: 18, borderRadius: 9 },
  themeText: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  feedback: { paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderRadius: 12, marginTop: 12 },
  feedbackText: { fontSize: 15, lineHeight: 21 },
  button: { minHeight: 52, justifyContent: 'center', alignItems: 'center', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14 },
  buttonText: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  dimmed: { opacity: .68 },
});
