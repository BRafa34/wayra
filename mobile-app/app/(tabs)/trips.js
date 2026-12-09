import React, { useCallback, useRef, useState } from 'react';
import { Modal, Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as LocalAuthentication from 'expo-local-authentication';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../data/AuthContext';
import { useTripPoints } from '../../data/Routes';
import { PassengerButton, PassengerChip, PassengerIcon, PassengerPage, passengerStyles as ui, usePassengerPalette } from '../../components/ui';

/** @typedef {import('../../data/Routes').Point} Point */
/** @typedef {{id:string,origen:string,destino:string,puntoOrigen:Point|null,puntoDestino:Point|null,fecha:string,detalle:{lineas:string[],minutos:number}|null}} Travel */
/** @typedef {{id:string,linea:string,nombre:string,monto:number,fecha:string}} Receipt */
/** @typedef {{intento:string,pagoId:string|null,linea:string,nombre:string,monto:number,saldo:number}} QrIntent */
const filters = [{id:'todos',label:'Todos'}, {id:'pagos',label:'Pagos'}, {id:'viajes',label:'Viajes'}];
const demoLabel = 'DEMO / NO VÁLIDO';
const money = new Intl.NumberFormat('es-BO',{style:'currency',currency:'BOB'});
const dates = new Intl.DateTimeFormat('es-BO',{dateStyle:'short',timeStyle:'short'});

/** @param {Receipt} item */
function receiptText(item) {
  return demoLabel + '\nWayra · Comprobante ' + item.id + '\nLínea ' + item.linea + '\n' +
    dates.format(new Date(item.fecha)) + '\nImporte de prueba: ' + money.format(item.monto);
}

export default function TripsScreen() {
  const { serviceRequest } = useAuth();
  const { setPoints } = useTripPoints();
  const { vista, filtro } = useLocalSearchParams();
  const isQr = vista === 'qr';
  const filter = filtro === 'pagos' || filtro === 'viajes' ? filtro : 'todos';
  const palette = usePassengerPalette();
  const panel = {borderColor:palette.border,backgroundColor:palette.card};
  const text = {color:palette.text};
  const muted = {color:palette.muted};
  const badge = {color:palette.primary,backgroundColor:palette.soft};
  const [history, setHistory] = useState(/** @type {{viajes:Travel[],pagos:Receipt[]}} */ ({viajes:[],pagos:[]}));
  const [activity, setActivity] = useState(/** @type {({kind:'viaje',item:Travel}|{kind:'pago',item:Receipt}) | null} */ (null));
  const [intent, setIntent] = useState(/** @type {QrIntent | null} */ (null));
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const [locked, setLocked] = useState(true);
  const [password, setPassword] = useState('');
  const [, requestCameraPermission] = useCameraPermissions();
  const running = useRef(false);
  const generation = useRef(0);

  useFocusEffect(useCallback(() => {
    const revision = ++generation.current;
    if (isQr) {
      serviceRequest('perfil').then(({perfil}) => {
        if (revision !== generation.current) return;
        if (!perfil.preferencias?.bloquearPagos) setLocked(false);
      }).catch(() => {
        if (revision === generation.current) setMessage('No se pudieron consultar las preferencias de seguridad.');
      });
    } else {
      serviceRequest('historial').then(rows => {
        if (revision === generation.current) setHistory(rows);
      }).catch(error => { if (revision === generation.current) setMessage(error.message); });
    }
    return () => { generation.current++; setCamera(false); setLocked(true); setMessage(''); };
  },[isQr,serviceRequest]));

  async function unlock() {
    try {
      if (Platform.OS !== 'web' && await LocalAuthentication.getEnrolledLevelAsync() > LocalAuthentication.SecurityLevel.NONE) {
        const auth = await LocalAuthentication.authenticateAsync({promptMessage:'Confirmar acceso a pagos',biometricsSecurityLevel:'strong'});
        if (auth.success) {setLocked(false); return;}
      }
      if (!password) { setMessage('Ingresa la contraseña de Wayra para continuar.'); return; }
      await serviceRequest('perfil/verificar',{contrasena:password});
      setLocked(false);
      setPassword('');
      setMessage('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'No se pudo verificar tu identidad.'); }
  }

  /** @param {string} value */
  async function validate(value) {
    if (running.current || locked) return;
    running.current = true;
    const revision = generation.current;
    setCamera(false);
    setBusy(true);
    setMessage('Validación pendiente…');
    try {
      const data = await serviceRequest('qr/validar',{codigo:value.trim()});
      if (revision === generation.current) {setIntent(data); setMessage('');}
    } catch (error) { if (revision === generation.current) setMessage(error instanceof Error ? error.message : 'No se pudo validar el QR.'); }
    finally { running.current = false; setBusy(false); }
  }

  async function startCamera() {
    const permission = await requestCameraPermission();
    if (permission.granted) {
      setMessage('');
      setCamera(true);
    } else setMessage('Permite el acceso a la cámara o ingresa el código de prueba.');
  }

  async function confirm() {
    if (running.current || !intent || locked) return;
    running.current = true;
    setBusy(true);
    setMessage('Validación pendiente…');
    const revision = generation.current;
    try {
      const {pagoId} = await serviceRequest('qr/confirmar',{intento:intent.intento});
      if (revision === generation.current) {setIntent({...intent,pagoId}); setMessage('');}
    } catch (error) { if (revision === generation.current) setMessage(error instanceof Error ? error.message : 'No se pudo validar el pago.'); }
    finally { running.current = false; setBusy(false); }
  }

  async function credit() {
    if (running.current || !intent) return;
    running.current = true;
    setBusy(true);
    try {
      const {saldo} = await serviceRequest('qr/saldo-prueba',{});
      setIntent(current => current ? {...current,saldo} : current);
      setMessage(saldo < intent.monto ? 'Saldo de prueba insuficiente.' : '');
    } catch (error) {setMessage(error instanceof Error ? error.message : 'No se pudo cargar el saldo.');}
    finally {running.current = false; setBusy(false);}
  }

  function reset() {
    setIntent(null);
    setCode('');
    setCamera(false);
    setMessage('');
  }

  /** @param {Travel} item */
  function replan(item) {
    if (!item.puntoOrigen || !item.puntoDestino) return;
    setActivity(null);
    setPoints({origin:{name:item.origen,position:item.puntoOrigen},destination:{name:item.destino,position:item.puntoDestino}});
    router.push({pathname:'/plan',params:{calcular:'viaje'}});
  }

  /** @param {Receipt} item */
  async function share(item) {
    try { await Share.share({title:'Comprobante de prueba',message:receiptText(item)}); }
    catch { setMessage('No se pudo compartir el comprobante.'); }
  }

  /** @param {Receipt} item */
  function save(item) {
    if (Platform.OS !== 'web') { void share(item); return; }
    const url = URL.createObjectURL(new Blob([receiptText(item)],{type:'text/plain;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'wayra-prueba-' + item.id + '.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }

  /** @type {({kind:'viaje',item:Travel}|{kind:'pago',item:Receipt})[]} */
  const rows = [
    ...(filter === 'pagos' ? [] : history.viajes.map(item => ({kind:/** @type {const} */ ('viaje'),item}))),
    ...(filter === 'viajes' ? [] : history.pagos.map(item => ({kind:/** @type {const} */ ('pago'),item}))),
  ];
  rows.sort((a,b) => Date.parse(b.item.fecha)-Date.parse(a.item.fecha));

  return <PassengerPage>
    {isQr ? <>
      <View style={ui.between}>
        <Text accessibilityRole="header" style={[ui.heading,text]}>Pago QR</Text>
        <Text style={[ui.badge,badge]}>{demoLabel}</Text>
      </View>
      {locked ? <View style={[ui.inset,panel]}>
        <Text style={[ui.title,text]}>Confirma tu identidad</Text>
        <TextInput accessibilityLabel="Contraseña de Wayra" secureTextEntry value={password} onChangeText={setPassword}
          placeholder="Contraseña de Wayra" placeholderTextColor={palette.muted} style={[ui.input,text,{borderColor:palette.border}]} />
        <PassengerButton title="Desbloquear" onPress={unlock} />
      </View> : !intent ? <View style={[styles.scanner,panel]}>
        {camera ? <CameraView facing="back" style={styles.camera} barcodeScannerSettings={{barcodeTypes:['qr']}}
          onBarcodeScanned={({data})=>validate(data)} /> : <PassengerIcon name="qr" color={palette.primary} size={70}/>}
        <PassengerButton title={camera ? 'Cerrar cámara' : 'Abrir cámara'} secondary onPress={camera ? ()=>setCamera(false) : startCamera} />
        <TextInput accessibilityLabel="Código de prueba" value={code} onChangeText={setCode} maxLength={48}
          autoCapitalize="none" placeholder="Código de prueba" placeholderTextColor={palette.muted}
          style={[styles.code,ui.input,text,{borderColor:palette.border}]} />
        <PassengerButton title="Validar código" disabled={busy || !code.trim()} onPress={() => validate(code)} />
      </View> : <>
        <View style={[ui.inset,panel]}>
          <Text style={[ui.title,text]}>Línea {intent.linea} · {intent.nombre}</Text>
          <Text style={[ui.copy,muted]}>Importe de prueba {money.format(intent.monto)}</Text>
          <Text style={[ui.copy,muted]}>{intent.pagoId ? 'Pago de prueba aprobado' : 'Saldo de prueba ' + money.format(intent.saldo)}</Text>
        </View>
        {intent.pagoId ? <PassengerButton title="Ver historial de pagos" onPress={() => router.navigate('/trips?vista=historial&filtro=pagos')} /> : <>
          {intent.saldo < intent.monto && <PassengerButton title="Cargar saldo de prueba" secondary disabled={busy} onPress={credit} />}
          <PassengerButton title="Confirmar pago de prueba" disabled={busy} onPress={confirm} />
        </>}
        <PassengerButton title={intent.pagoId ? 'Nuevo escaneo' : 'Cancelar'} secondary disabled={busy} onPress={reset} />
      </>}
    </> : <>
      <Text accessibilityRole="header" style={[ui.heading,text]}>Historial de actividad</Text>
      <View style={ui.row} accessibilityLabel="Filtrar historial">
        {filters.map(item => <PassengerChip key={item.id} label={item.label} selected={filter===item.id}
          onPress={() => router.setParams({filtro:item.id})} />)}
      </View>
      {rows.length ? <View style={styles.list}>
        {rows.map(entry => <Pressable key={entry.kind + entry.item.id} accessibilityRole="button" onPress={() => setActivity(entry)}
          style={[styles.item,panel]}>
          <View style={[ui.iconTile,{backgroundColor:palette.soft}]}>
            <PassengerIcon name={entry.kind==='pago'?'pago':'trufi'} color={palette.primary} size={17}/>
          </View>
          <View style={ui.grow}>
            <Text style={[ui.title,text]}>{entry.kind==='pago'?'Pago QR · Línea '+entry.item.linea:entry.item.origen+' → '+entry.item.destino}</Text>
            <Text style={[ui.caption,muted]}>{dates.format(new Date(entry.item.fecha))}</Text>
          </View>
          <Text style={[ui.badge,badge]}>{entry.kind==='pago'?money.format(entry.item.monto):'Viaje'}</Text>
          <PassengerIcon name="siguiente" color={palette.muted} size={14} />
        </Pressable>)}
      </View> : <Text style={[ui.copy,muted]}>Todavía no hay actividad para mostrar.</Text>}
      <PassengerButton title="Planificar viaje" secondary onPress={() => router.navigate('/')} />
    </>}
    {message ? <Text accessibilityLiveRegion="polite" style={[ui.copy,text]}>{message}</Text> : null}
    <Modal visible={Boolean(activity)} transparent onRequestClose={() => setActivity(null)}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={[styles.detail,panel]}>
          {activity?.kind === 'pago' ? <>
            <Text style={[ui.heading,text]}>Comprobante QR</Text>
            <Text style={[ui.copy,muted]}>{receiptText(activity.item)}</Text>
            <PassengerButton title="Guardar comprobante" secondary onPress={() => save(activity.item)}/>
            <PassengerButton title="Compartir comprobante" onPress={() => share(activity.item)}/>
          </> : activity?.kind === 'viaje' ? <>
            <Text style={[ui.heading,text]}>{activity.item.origen} → {activity.item.destino}</Text>
            <Text style={[ui.copy,muted]}>{activity.item.detalle?.lineas.join(' → ')} · {dates.format(new Date(activity.item.fecha))}</Text>
            <PassengerButton title="Volver a planificar" onPress={() => replan(activity.item)} disabled={!activity.item.puntoOrigen || !activity.item.puntoDestino}/>
          </> : null}
          <PassengerButton title="Cerrar" secondary onPress={() => setActivity(null)} />
        </View>
      </View>
    </Modal>
  </PassengerPage>;
}

const styles = StyleSheet.create({
  scanner:{padding:18,gap:12,alignItems:'center',borderRadius:18,borderWidth:1},
  camera:{width:'100%',minHeight:245,borderRadius:12,overflow:'hidden'},
  code:{width:'100%'},
  list:{gap:8},
  item:{flexDirection:'row',gap:10,alignItems:'center',minHeight:60,padding:10,borderWidth:1,borderRadius:14},
  backdrop:{flex:1,justifyContent:'center',alignItems:'center',padding:18,backgroundColor:'#100e1480'},
  detail:{width:'100%',maxWidth:420,borderRadius:20,padding:18,borderWidth:1,gap:12},
});
