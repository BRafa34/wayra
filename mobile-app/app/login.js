import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AuthBrand, AuthButton, AuthFeedback, AuthThemeSwitch, useAuthTheme } from '../components/AuthAppearance';
import { PassengerIcon } from '../components/ui';
import { ApiError, useAuth } from '../data/AuthContext';

/** @typedef {React.ComponentRef<typeof TextInput>} Input */
/** @typedef {'login' | 'registration' | 'verification' | 'password-reset'} Mode */

const forms = {
  login: { title: 'Inicia sesión', subtitle: 'Usa tu correo para continuar.', action: 'Iniciar sesión', pending: 'Iniciando sesión…' },
  registration: { title: 'Crea tu cuenta de pasajero', subtitle: 'Completa tus datos para registrarte.', action: 'Crear cuenta', pending: 'Creando cuenta…' },
  'password-reset': { title: 'Restablece tu contraseña', subtitle: 'Ingresa el correo de tu cuenta para solicitar un enlace.', action: 'Enviar enlace', pending: 'Solicitando enlace…' },
};
const defaultResendWait = 60;
const failedDelivery = 'No pudimos enviar el código. Reinténtalo cuando el botón de reenvío esté disponible.';

export default function LoginScreen() {
  const { signUp, signIn, confirmEmail, resendEmailCode, requestPasswordReset, restoreError, signedOut, dismissSignOutNotice, setVisiting, setSignInDestination } = useAuth();
  const { palette } = useAuthTheme();
  const { width, height } = useWindowDimensions();
  const wide = width > 900;
  const sceneHeight = wide ? (height > 720 ? Math.max(200, height * .44) : 0) : (height > 619 ? 116 : 0);
  const emailInput = useRef(/** @type {Input | null} */ (null));
  const phoneInput = useRef(/** @type {Input | null} */ (null));
  const passwordInput = useRef(/** @type {Input | null} */ (null));
  const submitting = useRef(false);
  const [mode, setMode] = useState(/** @type {Mode} */ ('login'));
  const creatingAccount = mode === 'registration';
  const verifyingEmail = mode === 'verification';
  const resettingPassword = mode === 'password-reset';
  const [nombre, setNombre] = useState('');
  const [correo, setCorreo] = useState('');
  const [telefono, setTelefono] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [codigo, setCodigo] = useState('');
  const [challenge, setChallenge] = useState('');
  const [visible, setVisible] = useState(false);
  const [pendingAction, setPendingAction] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [resendSeconds, setResendSeconds] = useState(0);
  const busy = Boolean(pendingAction);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [focused, setFocused] = useState('');
  const inputColors = { backgroundColor: palette.card, color: palette.text, borderColor: palette.border };

  useEffect(() => {
    if (!verifyingEmail || !resendAt) return;
    let timer = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined);
    function tick() {
      const seconds = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setResendSeconds(seconds);
      if (seconds) timer = setTimeout(tick, 1000);
    }
    tick();
    return () => clearTimeout(timer);
  }, [verifyingEmail, resendAt]);

  /** @param {number} seconds */
  function startVerificationWait(seconds) {
    setResendSeconds(seconds);
    setResendAt(Date.now() + seconds * 1000);
  }

  /** @param {Mode} nextMode */
  function changeForm(nextMode) {
    if (submitting.current) return;
    setMode(nextMode);
    setContrasena('');
    setCodigo('');
    setVisible(false);
    setError('');
    setNotice('');
    dismissSignOutNotice();
  }

  function switchForm() {
    changeForm(mode === 'login' ? 'registration' : 'login');
  }

  /** @param {boolean} [sent] @param {number} [resendWait] */
  function showVerification(sent, resendWait = sent === undefined ? 0 : defaultResendWait) {
    setMode('verification');
    setVisible(false);
    setCodigo('');
    startVerificationWait(resendWait);
    setNotice(sent === true ? 'Te enviamos un código de verificación.' : '');
    setError(sent === false ? failedDelivery : '');
  }

  async function submitVerification(resend = false) {
    if (submitting.current || (resend && Date.now() < resendAt)) return;
    setNotice('');
    if (!resend && !/^\d{6}$/.test(codigo)) {
      setError('Ingresa el código de seis dígitos.');
      return;
    }
    submitting.current = true;
    setPendingAction(resend ? 'resend' : 'submit');
    setError('');
    const credentials = { correo: correo.trim(), contrasena };
    try {
      if (resend) {
        const result = await resendEmailCode(credentials);
        startVerificationWait(result.resendWait ?? defaultResendWait);
        setCodigo('');
        if (result.correoEnviado) setNotice('Te enviamos un nuevo código.');
        else setError(failedDelivery);
      } else {
        await confirmEmail({ ...credentials, codigo });
        setMode('login');
        setContrasena('');
        setCodigo('');
        setNotice('Correo verificado. Ya puedes iniciar sesión.');
      }
    } catch (cause) {
      if (resend && cause instanceof ApiError && cause.code === 'REENVIO_EN_ESPERA') {
        startVerificationWait(cause.resendWait ?? defaultResendWait);
      } else {
        setError(cause instanceof Error ? cause.message : 'No se pudo completar la verificación.');
      }
    } finally {
      submitting.current = false;
      setPendingAction('');
    }
  }

  async function submit() {
    if (submitting.current) return;
    setNotice('');
    dismissSignOutNotice();
    if (!correo.trim() || (!resettingPassword && !contrasena)) {
      setError(resettingPassword ? 'Escribe tu correo electrónico.' : 'Ingresa tu correo y contraseña.');
      return;
    }
    if (creatingAccount && (!nombre.trim() || !telefono.trim() || [...contrasena].length < 12)) {
      setError('Ingresa tu nombre completo, teléfono y una contraseña de al menos 12 caracteres.');
      return;
    }
    submitting.current = true;
    setPendingAction('submit');
    setError('');
    try {
      if (resettingPassword) {
        const result = await requestPasswordReset(correo.trim());
        setNotice(result.mensaje);
      } else if (creatingAccount) {
        const result = await signUp({ nombre: nombre.trim(), correo: correo.trim(), telefono: telefono.trim(), contrasena });
        setNombre('');
        setTelefono('');
        showVerification(result.correoEnviado, result.resendWait);
      } else {
        await signIn(correo.trim(), contrasena, challenge ? {reto:challenge,codigo} : undefined);
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'SEGUNDO_FACTOR' && cause.challenge) {
        setChallenge(cause.challenge);
        setCodigo('');
        setNotice(cause.message);
      } else if (cause instanceof ApiError && cause.code === 'CORREO_SIN_VERIFICAR') showVerification(undefined, cause.resendWait);
      else setError(cause instanceof Error ? cause.message : 'No se pudo completar la solicitud.');
    } finally {
      submitting.current = false;
      setPendingAction('');
    }
  }

  const form = mode === 'verification' ? forms.login : forms[mode];
  const title = verifyingEmail ? 'Verifica tu correo' : form.title;
  const subtitle = verifyingEmail ? `Ingresa el código de seis dígitos para ${correo.trim()}.` : form.subtitle;
  const resendLabel = pendingAction === 'resend' ? 'Enviando…'
    : resendSeconds ? `Reenviar en ${resendSeconds} s` : 'Reenviar código';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.brand }]} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={{ backgroundColor: palette.background }}
          contentContainerStyle={[styles.container, wide && styles.containerWide]}
          keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={false}
        >
          <AuthBrand wide={wide} sceneHeight={sceneHeight} panelWidth={wide ? width / 2 : width} />
          <SafeAreaView style={[styles.content, wide && styles.contentWide]} edges={['bottom']}>
            <View style={[styles.card, wide && styles.cardWide, { backgroundColor: palette.card, borderColor: palette.border + '66' }]}>
              <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text>
              <Text style={[styles.subtitle, { color: palette.muted }]}>{subtitle}</Text>
              <AuthFeedback message={notice || (signedOut ? 'Sesión cerrada.' : '')} />
              {verifyingEmail ? <>
                <Text style={[styles.label, { color: palette.text }]}>Código de verificación</Text>
                <TextInput
                  style={[styles.input, inputColors, focused === 'code' && { borderColor: palette.focus, borderWidth: 2 }]}
                  onFocus={() => setFocused('code')} onBlur={() => setFocused('')}
                  accessibilityLabel="Código de verificación"
                  accessibilityHint="El código vence 15 minutos después del envío."
                  value={codigo} onChangeText={(value) => setCodigo(value.replace(/[^0-9]/g, ''))}
                  inputMode="numeric" autoComplete="one-time-code" maxLength={6} editable={!busy}
                  returnKeyType="go" onSubmitEditing={() => submitVerification()}
                />
                <Text style={[styles.hint, { color: palette.muted }]}>El código vence 15 minutos después del envío.</Text>
                <AuthFeedback error message={error} />
                <View style={styles.submit}>
                  <AuthButton message={pendingAction === 'submit' ? 'Confirmando…' : 'Confirmar correo'} disabled={busy} onPress={() => submitVerification()} />
                </View>
                <View style={styles.switchRow}>
                  <Pressable accessibilityRole="button" disabled={busy || resendSeconds > 0} onPress={() => submitVerification(true)} style={styles.switchButton}>
                    <Text style={[styles.link, { color: resendSeconds ? palette.muted : palette.primary }]}>{resendLabel}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={busy} onPress={switchForm} style={styles.switchButton}>
                    <Text style={[styles.link, { color: palette.primary }]}>Volver al inicio de sesión</Text>
                  </Pressable>
                </View>
              </> : <>
                {creatingAccount ? <>
                  <Text style={[styles.label, { color: palette.text }]}>Nombre completo</Text>
                  <TextInput
                    style={[styles.input, inputColors, focused === 'name' && { borderColor: palette.focus, borderWidth: 2 }]}
                    onFocus={() => setFocused('name')} onBlur={() => setFocused('')}
                    accessibilityLabel="Nombre completo" value={nombre} onChangeText={setNombre}
                    autoComplete="name" autoCapitalize="words" editable={!busy} maxLength={120}
                    returnKeyType="next" onSubmitEditing={() => emailInput.current?.focus()}
                  />
                </> : null}
                <Text style={[styles.label, { color: palette.text }]}>Correo electrónico</Text>
                <TextInput
                  ref={emailInput}
                  style={[styles.input, inputColors, focused === 'email' && { borderColor: palette.focus, borderWidth: 2 }]}
                  onFocus={() => setFocused('email')} onBlur={() => setFocused('')}
                  accessibilityLabel="Correo electrónico" value={correo} onChangeText={setCorreo}
                  autoCapitalize="none" autoCorrect={false} autoComplete={mode === 'login' ? 'username' : 'email'} keyboardType="email-address"
                  placeholder="nombre@correo.com" placeholderTextColor={palette.muted} editable={!busy} maxLength={254}
                  returnKeyType={resettingPassword ? 'go' : 'next'}
                  onSubmitEditing={() => {
                    if (resettingPassword) submit();
                    else (creatingAccount ? phoneInput : passwordInput).current?.focus();
                  }}
                />
                {creatingAccount ? <>
                  <Text style={[styles.label, { color: palette.text }]}>Teléfono</Text>
                  <TextInput
                    ref={phoneInput}
                    style={[styles.input, inputColors, focused === 'phone' && { borderColor: palette.focus, borderWidth: 2 }]}
                    onFocus={() => setFocused('phone')} onBlur={() => setFocused('')}
                    accessibilityLabel="Teléfono" value={telefono} onChangeText={setTelefono}
                    autoComplete="tel" keyboardType="phone-pad" editable={!busy} maxLength={30}
                    returnKeyType="next" onSubmitEditing={() => passwordInput.current?.focus()}
                  />
                </> : null}
                {!resettingPassword ? <>
                  <Text style={[styles.label, { color: palette.text }]}>Contraseña</Text>
                  <View style={styles.passwordRow}>
                    <TextInput
                      ref={passwordInput}
                      style={[styles.input, styles.password, inputColors, focused === 'password' && { borderColor: palette.focus, borderWidth: 2 }]}
                      onFocus={() => setFocused('password')} onBlur={() => setFocused('')}
                      accessibilityLabel="Contraseña"
                      accessibilityHint={creatingAccount ? 'Usa al menos 12 caracteres.' : undefined}
                      value={contrasena} onChangeText={setContrasena} secureTextEntry={!visible} autoCapitalize="none"
                      autoComplete={creatingAccount ? 'new-password' : 'current-password'} editable={!busy} maxLength={1024} returnKeyType="go" onSubmitEditing={submit}
                    />
                    <Pressable style={styles.passwordToggle} accessibilityRole="button" accessibilityLabel={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} onPress={() => setVisible(!visible)}>
                      <PassengerIcon name={visible ? 'ocultar' : 'ojo'} color={palette.primary} size={21} />
                    </Pressable>
                  </View>
                </> : null}
                {creatingAccount ? <Text style={[styles.hint, { color: palette.muted }]}>Usa al menos 12 caracteres.</Text> : null}
                {mode === 'login' && challenge ? <>
                  <Text style={[styles.label, {color:palette.text}]}>Código de inicio de sesión</Text>
                  <TextInput accessibilityLabel="Código de inicio de sesión" value={codigo} onChangeText={setCodigo}
                    autoComplete="one-time-code" keyboardType="number-pad" maxLength={6} style={[styles.input,inputColors]} onSubmitEditing={submit} />
                  <Pressable accessibilityRole="button" onPress={() => {setChallenge('');setCodigo('');setNotice('');setError('');}}>
                    <Text style={[styles.link,{color:palette.primary}]}>Solicitar otro código</Text>
                  </Pressable>
                </> : null}
                {mode === 'login' ? (
                  <Pressable accessibilityRole="button" disabled={busy} onPress={() => changeForm('password-reset')} style={styles.forgotPassword}>
                    <Text style={[styles.link, { color: palette.primary }]}>¿Olvidaste tu contraseña?</Text>
                  </Pressable>
                ) : null}
                <AuthFeedback error message={error || restoreError} />
                <View style={styles.submit}>
                  <AuthButton
                    message={busy ? form.pending : form.action}
                    disabled={busy} onPress={submit}
                  />
                </View>
                <View style={styles.switchRow}>
                  {!resettingPassword ? <Text style={[styles.switchPrompt, { color: palette.muted }]}>{creatingAccount ? '¿Ya tienes cuenta?' : '¿Eres pasajero nuevo?'}</Text> : null}
                  <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={switchForm} style={styles.switchButton}>
                    <Text style={[styles.link, { color: palette.primary }]}>{creatingAccount ? 'Iniciar sesión' : resettingPassword ? 'Volver a iniciar sesión' : 'Crear cuenta de pasajero'}</Text>
                  </Pressable>
                </View>
                {mode === 'login' ? (
                  <Pressable accessibilityRole="button" disabled={busy} style={[styles.switchButton, styles.visitor]}
                    onPress={() => {
                      if (submitting.current) return;
                      dismissSignOutNotice();
                      setSignInDestination(null);
                      setVisiting(true);
                    }}>
                    <Text style={[styles.link, { color: palette.primary }]}>Continuar como visitante</Text>
                  </Pressable>
                ) : null}
              </>}
            </View>
          </SafeAreaView>
        </ScrollView>
        <AuthThemeSwitch compact={!wide} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flexGrow: 1 },
  containerWide: { flexDirection: 'row' },
  content: { alignItems: 'center', paddingTop: 24, paddingHorizontal: 16, paddingBottom: 28 },
  contentWide: { width: '50%', justifyContent: 'center', paddingTop: 72, paddingHorizontal: 24, paddingBottom: 32 },
  card: { width: '100%', maxWidth: 440, borderWidth: 1, borderRadius: 20, paddingVertical: 20, paddingHorizontal: 18 },
  cardWide: { paddingHorizontal: 32, paddingVertical: 32 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -.4 },
  subtitle: { fontSize: 16, lineHeight: 23, marginTop: 4, marginBottom: 5 },
  label: { fontSize: 16, fontWeight: '600', marginBottom: 6, marginTop: 16 },
  input: { minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, fontSize: 16 },
  passwordRow: { justifyContent: 'center' },
  password: { paddingRight: 56 },
  passwordToggle: { position: 'absolute', alignSelf: 'flex-end', right: 4, minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  link: { fontSize: 16, fontWeight: '600', textDecorationLine: 'underline', textAlign: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', columnGap: 6, marginTop: 12 },
  switchPrompt: { fontSize: 15 },
  switchButton: { minHeight: 44, justifyContent: 'center', flexShrink: 1 },
  visitor: { alignSelf: 'center' },
  forgotPassword: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginTop: 6 },
  hint: { marginTop: 6, fontSize: 14, lineHeight: 20 },
  submit: { marginTop: 20 },
});
