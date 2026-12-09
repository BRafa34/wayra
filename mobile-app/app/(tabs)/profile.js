import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PassengerButton, PassengerIcon, PassengerPage, passengerStyles as ui, usePassengerPalette } from '../../components/ui';
import { AuthButton, AuthFeedback, useAuthTheme } from '../../components/AuthAppearance';
import { useAuth } from '../../data/AuthContext';

export default function ProfileScreen() {
  const { cuenta, initials, requestPasswordReset, signOut } = useAuth();
  const { palette, dark, toggle } = useAuthTheme();
  const passenger = usePassengerPalette();
  const text = { color: passenger.text };
  const muted = { color: passenger.muted };
  const submitting = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [section, setSection] = useState('');
  const [sendingReset, setSendingReset] = useState(false);
  const [resetFeedback, setResetFeedback] = useState({ message: '', error: false });
  if (!cuenta) return null;
  const correo = cuenta.correo;

  /** @param {string} name */
  function expand(name) {
    setSection(current => current === name ? '' : name);
  }

  async function sendReset() {
    if (sendingReset) return;
    setSendingReset(true);
    setResetFeedback({ message: '', error: false });
    try {
      const result = await requestPasswordReset(correo);
      setResetFeedback({ message: result.mensaje, error: false });
    } catch (cause) {
      setResetFeedback({ message: cause instanceof Error ? cause.message : 'No se pudo solicitar el enlace.', error: true });
    } finally {
      setSendingReset(false);
    }
  }

  function openLogout() {
    setError('');
    setConfirming(true);
  }

  function closeLogout() {
    if (!submitting.current) setConfirming(false);
  }

  async function logout() {
    if (submitting.current) return;
    submitting.current = true;
    setError('');
    setBusy(true);
    try {
      await signOut();
      setConfirming(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cerrar la sesión.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <PassengerPage>
      <Text accessibilityRole="header" style={[ui.heading, text]}>Mi perfil</Text>
      <View style={styles.identity}>
        <View style={[styles.avatar, { backgroundColor: passenger.primary }]}>
          <Text style={{ color: passenger.onPrimary, fontSize: 20, fontWeight: '800' }}>{initials}</Text>
        </View>
        <View style={ui.grow}>
          <Text style={[ui.title, text]}>{cuenta.nombre}</Text>
          <Text style={[ui.copy, muted]}>{cuenta.correo}</Text>
        </View>
      </View>
      <View style={[styles.menu, { borderColor: passenger.border }]}>
        <Setting icon="perfil" label="Datos personales" expanded={section === 'personal'} onPress={() => expand('personal')} />
        {section === 'personal' && <View style={styles.section}>
          <Text style={[ui.caption, muted]}>Nombre</Text>
          <Text style={[ui.copy, text]}>{cuenta.nombre}</Text>
          <Text style={[ui.caption, muted]}>Correo electrónico</Text>
          <Text style={[ui.copy, text]}>{cuenta.correo}</Text>
          <Text style={[ui.caption, muted]}>Teléfono</Text>
          <Text style={[ui.copy, text]}>{cuenta.telefono || 'Sin teléfono registrado'}</Text>
        </View>}
        <Setting icon="telefono" label="Contacto de emergencia" pending expanded={section === 'emergency'} onPress={() => expand('emergency')} />
        {section === 'emergency' && <Text style={[styles.section, ui.copy, muted]}>El registro de contactos de emergencia está pendiente.</Text>}
        <Setting icon="tarifa" label="Mi tarifa" pending expanded={section === 'fare'} onPress={() => expand('fare')} />
        {section === 'fare' && <Text style={[styles.section, ui.copy, muted]}>La consulta de tarifas y la solicitud de acreditación están pendientes.</Text>}
        <Setting icon="corazon" label="Mis lugares favoritos" onPress={() => router.navigate('/places')} />
        <Setting icon="pago" label="Medios de pago" onPress={() => router.navigate('/trips?vista=historial&filtro=pagos')} />
        <Setting icon="seguridad" label="Seguridad" expanded={section === 'security'} onPress={() => expand('security')} />
        {section === 'security' && <View style={styles.section}>
          <PassengerButton title={sendingReset ? 'Enviando…' : 'Enviar enlace de restablecimiento'} secondary disabled={sendingReset} onPress={sendReset} />
          <AuthFeedback message={resetFeedback.message} error={resetFeedback.error} />
        </View>}
        <Setting icon="accesibilidad" label="Accesibilidad" expanded={section === 'appearance'} onPress={() => expand('appearance')} />
        {section === 'appearance' && <View style={styles.section}>
          <PassengerButton title={dark ? 'Usar tema claro' : 'Usar tema oscuro'} secondary onPress={toggle} />
        </View>}
        <Setting icon="informacion" label="Ayuda y soporte" expanded={section === 'help'} onPress={() => expand('help')} />
        {section === 'help' && <Text style={[styles.section, ui.copy, muted]}>Consulta las líneas en Rutas o elige un origen y un destino en el planificador.</Text>}
        <Setting icon="documento" label="Términos y privacidad" pending expanded={section === 'legal'} onPress={() => expand('legal')} />
        {section === 'legal' && <Text style={[styles.section, ui.copy, muted]}>La publicación de estos documentos está pendiente.</Text>}
        <Setting icon="papelera" label="Eliminar cuenta" pending expanded={section === 'deletion'} onPress={() => expand('deletion')} />
        {section === 'deletion' && <Text style={[styles.section, ui.copy, muted]}>La gestión de bajas desde el perfil está pendiente.</Text>}
      </View>
      <View style={[ui.inset, { backgroundColor: passenger.background, borderColor: passenger.border }]}>
        <Text style={[ui.copy, muted]}>{cuenta.conductorEstado
          ? `Rol de conductor: ${cuenta.conductorEstado}. Rol de pasajero: activo.`
          : 'Tu organización habilita el rol de conductor.'}</Text>
        {cuenta.conductorEstado === 'activo' && <PassengerButton title="Servicio de conductor" disabled={busy} onPress={() => router.push('/servicio')} />}
      </View>
      <Pressable accessibilityRole="button" onPress={openLogout}
        style={[styles.logoutTrigger, { backgroundColor: palette.errorBackground, borderColor: palette.error }]}>
        <PassengerIcon name="salir" size={17} color={palette.error} /><Text style={[ui.title, { color: palette.error }]}>Cerrar sesión</Text>
      </Pressable>
      <Modal visible={confirming} transparent onRequestClose={closeLogout}>
        <SafeAreaView style={styles.logoutBackdrop}>
          <ScrollView contentContainerStyle={styles.logoutCenter}>
            <View accessibilityViewIsModal style={[styles.logoutCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <Text accessibilityRole="header" style={[styles.logoutTitle, { color: palette.text }]}>¿Cerrar sesión?</Text>
              <Text style={[styles.logoutDescription, { color: palette.muted }]}>Volverás a la pantalla de inicio de sesión de Wayra.</Text>
              <AuthFeedback error message={error} />
              <View style={styles.logoutActions}>
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={closeLogout} style={[styles.logoutCancel, busy && styles.logoutBusy]}>
                  <Text style={[styles.logoutCancelText, { color: palette.primary }]}>Cancelar</Text>
                </Pressable>
                <AuthButton message={busy ? 'Cerrando sesión…' : 'Cerrar sesión'} disabled={busy} onPress={logout} />
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
  </PassengerPage>;
}

/** @param {{icon: import('../../data/PlaceIcons').IconName, label: string, onPress: () => void, expanded?: boolean, pending?: boolean}} props */
function Setting({ icon, label, onPress, expanded, pending }) {
  const palette = usePassengerPalette();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={pending ? 'Pendiente' : undefined} accessibilityState={expanded === undefined ? undefined : { expanded }}
    onPress={onPress} style={({ pressed }) => [styles.setting, { borderColor: palette.border, backgroundColor: pressed ? palette.soft : palette.card }]}>
    <View style={[ui.iconTile, { backgroundColor: palette.soft }]}><PassengerIcon name={icon} color={palette.primary} size={17} /></View>
    <Text style={[ui.title, ui.grow, { color: palette.text }]}>{label}</Text>
    {pending && <Text style={[ui.caption, { color: palette.muted }]}>Pendiente</Text>}
    <PassengerIcon name={expanded ? 'abajo' : 'siguiente'} color={palette.muted} size={16} />
  </Pressable>;
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  menu: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  setting: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 8, paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  section: { gap: 4, padding: 12, paddingLeft: 56 },
  logoutTrigger: { minHeight: 44, gap: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 10, borderRadius: 12, borderWidth: 1 },
  logoutBackdrop: { flex: 1, backgroundColor: '#120f2280' },
  logoutCenter: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },
  logoutCard: { width: '100%', maxWidth: 440, borderWidth: 1, borderRadius: 20, padding: 24 },
  logoutTitle: { fontSize: 26, fontWeight: '700', letterSpacing: -.4 },
  logoutDescription: { fontSize: 16, lineHeight: 24, marginTop: 4 },
  logoutActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 12, marginTop: 16 },
  logoutCancel: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  logoutCancelText: { fontSize: 16, fontWeight: '600', textDecorationLine: 'underline' },
  logoutBusy: { opacity: .68 },
});
