import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Link, router, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { toPosition, usePlaces } from '../data/PlacesContext';
import { getPlaceIcon } from '../data/PlaceIcons';
import { useLineActivity, useRouteCatalog, useTripPoints } from '../data/Routes';
import { canSearchStreets, cochabambaCenter, demoDestinations, queueStreetSearch, streetCatalogPath, suggestDestinations } from '../map/destinations.mjs';
import { arrivalMinutes, demoMaxWalk, demoWalkSpeed, mappedTripPlans, sortTripPlans, tripPriorities, withWalkingResults } from '../map/planner.mjs';
import MapPointPicker from '../components/MapPointPicker';
import WayraMap from '../components/WayraMap';
import { PassengerButton, PassengerChip, PassengerIcon, passengerStyles as ui, usePassengerPalette } from '../components/ui';

/** @typedef {import('../data/Routes').Point} Point */
/** @typedef {import('../map/destinations.mjs').Destination} Destination */
/** @typedef {import('../map/destinations.mjs').StreetSearch & {query: string}} StreetSearch */
/** @typedef {import('../map/planner.mjs').TripPlan} TripPlan */
/** @typedef {{id:string, destination:Destination, origin:Point, target:Point, originName:string, options:TripPlan[], plan:TripPlan|null, meters:(number|null)[]|null}} Journey */

const demoOrigin = { point: cochabambaCenter, name: 'Plaza Colón · origen de prueba' };

/** @returns {Promise<Point | null>} */
async function getOrigin() {
  let timeout;
  try {
    if (Platform.OS !== 'web') {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) return null;
    }
    const cached = await Location.getLastKnownPositionAsync({ maxAge: 60000, requiredAccuracy: 200 }).catch(() => null);
    const current = cached ?? await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise(resolve => { timeout = setTimeout(() => resolve(null), 4500); }),
    ]);
    return current ? [current.coords.longitude, current.coords.latitude] : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export default function PlanScreen() {
  const { placeId, destino, editar, calcular } = useLocalSearchParams();
  const { points } = useTripPoints();
  const [plannedPoints] = useState(calcular === 'viaje' ? points : null);
  const palette = usePassengerPalette();
  const styles = usePlanStyles();
  const { places, ready, loadError, reloadPlaces } = usePlaces();
  const { routes, loading, error } = useRouteCatalog();
  const [query, setQuery] = useState('');
  const [streetSearch, setStreetSearch] = useState(/** @type {StreetSearch | null} */ (null));
  const [choice, setChoice] = useState(/** @returns {Destination | null} */ () => (
    plannedPoints?.destination ?? demoDestinations.find(place => place.name === destino) ?? null
  ));
  const [journey, setJourney] = useState(/** @type {Journey | null} */ (null));
  const [resultsMinimized, setResultsMinimized] = useState(false);
  const [priority, setPriority] = useState('time');
  const [details, setDetails] = useState(false);
  const [following, setFollowing] = useState(/** @type {number|null} */ (null));
  const [vehicleIndex, setVehicleIndex] = useState(0);
  const swipeStart = useRef(/** @type {number | null} */ (null));
  const followingLine = following === null ? null : journey?.plan?.lines[following] ?? null;
  const live = useLineActivity(followingLine);
  const [picking, setPicking] = useState(/** @type {'origen' | 'destino' | null} */ (editar === 'origen' ? 'origen' : null));
  const [planning, setPlanning] = useState(false);
  const [originChoice, setOriginChoice] = useState(/** @returns {{point: Point, name: string} | null} */ () => (
    plannedPoints ? { point: plannedPoints.origin.position, name: plannedPoints.origin.name } : null
  ));
  const autoPlan = useRef(false);
  const requestNumber = useRef(0);

  const saved = useMemo(/** @returns {Destination[]} */ () => places.map(place => ({ ...place, position: toPosition(place.coordinates) })), [places]);
  const initial = saved.find(place => place.id === placeId);
  const selected = choice ?? (placeId && !query ? initial : null);
  const search = query.trim();
  const results = streetSearch?.query === search ? streetSearch : null;
  const searchStreets = !picking && canSearchStreets(search);
  const suggestions = search ? suggestDestinations(search, saved, results?.streets) : saved;
  const popular = search ? [] : demoDestinations.filter(place => place.position).slice(0, 3);

  useEffect(() => {
    if (!searchStreets) return;
    const apiUrl = process.env.EXPO_PUBLIC_WAYRA_API_URL?.trim().replace(/\/+$/, '') || '';
    return queueStreetSearch(search, result => setStreetSearch({ query: search, ...result }), `${apiUrl}${streetCatalogPath}`);
  }, [search, searchStreets]);

  const planTrip = useCallback(/** @param {Destination} destination */ async (destination) => {
    if (!destination.position) return;
    const id = String(++requestNumber.current);
    setPlanning(true);
    const location = originChoice?.point ?? await getOrigin();
    if (String(requestNumber.current) !== id) return;
    const origin = location ?? cochabambaCenter;
    const target = destination.position;
    setResultsMinimized(false);
    setDetails(false);
    setFollowing(null);
    const options = mappedTripPlans(routes, origin, target);
    setJourney({
      id, destination, target, origin, originName: originChoice?.name ?? (location ? 'Tu ubicación aproximada' : demoOrigin.name),
      options, plan: options[0] ?? null, meters: null,
    });
    setPlanning(false);
  }, [originChoice, routes]);

  async function swapPoints() {
    if (!selected?.position || planning) return;
    const { position: target, name: targetName } = selected;
    const id = ++requestNumber.current;
    setPlanning(true);
    const point = originChoice?.point ?? await getOrigin();
    if (requestNumber.current !== id) return;
    const originName = originChoice?.name ?? (point ? 'Mi ubicación aproximada' : demoOrigin.name);
    setOriginChoice({ point: target, name: targetName });
    setChoice({ name: originName, position: point ?? demoOrigin.point });
    setQuery('');
    setPlanning(false);
  }

  useEffect(() => { reloadPlaces(); }, [reloadPlaces]);
  useEffect(() => {
    if (!plannedPoints || loading || autoPlan.current) return;
    autoPlan.current = true;
    planTrip(plannedPoints.destination);
  }, [loading, planTrip, plannedPoints]);
  useEffect(() => {
    if (autoPlan.current || loading || !initial || choice || query) return;
    const start = setTimeout(() => {
      if (autoPlan.current) return;
      autoPlan.current = true;
      if (initial.position) planTrip(initial);
    }, 0);
    return () => clearTimeout(start);
  }, [choice, initial, loading, planTrip, query]);
  useEffect(() => () => { requestNumber.current++; }, []);

  if (picking === 'origen') return <MapPointPicker initialPoint={originChoice?.point ?? null} onCancel={() => setPicking(null)}
    onConfirm={point => {
      setOriginChoice({ point, name: 'Punto marcado en el mapa' });
      setPicking(null);
    }} />;

  if (picking === 'destino') return <MapPointPicker initialPoint={selected?.position ?? null} initialCenter={selected?.mapHint} onCancel={() => setPicking(null)}
    onConfirm={point => {
      setChoice({ name: selected?.name || 'Punto en el mapa', address: 'Punto marcado en el mapa', position: point });
      setPicking(null);
    }} />;

  if (journey) {
    const { id, origin, target, originName, destination, plan, meters, options } = journey;
    const transit = plan?.segments.transitLines ?? [];
    const segments = plan?.segments.walk ?? [[origin, target]];
    const summary = plan && meters ? withWalkingResults(plan, meters.map(value => value === null ? null : ({ meters: value }))) : plan;
    const vehicles = live?.vehicles ?? [];
    const index = Math.min(vehicleIndex, Math.max(0, vehicles.length - 1));
    const unit = vehicles[index];
    const eta = unit && followingLine ? arrivalMinutes(followingLine, unit) : null;
    /** @type {import('../components/MapMessages').MapMarker[]} */
    const markers = [{ id: 'origin', point: origin, kind: 'position', title: originName },
      { id: 'target', point: target, kind: 'destination', title: destination.name, glyph: '📍' }];
    for (const vehicle of vehicles) {
      markers.push({id:'vehiculo-' + vehicle.id, point:[vehicle.longitud, vehicle.latitud], kind:'vehicle', title:'Unidad en servicio'});
    }
    return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <BackButton onPress={() => {
          if (following !== null) { setFollowing(null); return; }
          if (details) { setDetails(false); return; }
          if (plannedPoints) router.back();
          else { setJourney(null); setChoice(destination); }
        }} />
        <Text style={styles.screenTitle} numberOfLines={1}>{destination.name}</Text>
      </View>
      <View style={styles.map}>
        <WayraMap data={{
          camera: { id, points: [...transit.flat(), origin, target] },
          markers,
          lines: transit.map((points, leg) => ({ points, color: plan?.lines[leg]?.color || palette.primary })),
          walk: { id, segments },
        }} onMessage={message => {
          if (message.type === 'walk') setJourney(current => current?.id === message.id ? { ...current, meters: message.meters } : current);
          if (message.type === 'error') setJourney(current => current?.id === id ? { ...current, meters: segments.map(() => null) } : current);
        }} />
      </View>
      <View style={styles.resultSheet}>
        <Pressable accessibilityRole="button" accessibilityLabel={resultsMinimized ? 'Ampliar resultados' : 'Contraer resultados'}
          accessibilityState={{ expanded: !resultsMinimized }} onPress={() => setResultsMinimized(current => !current)}
          onTouchStart={event => {swipeStart.current = event.nativeEvent.pageY;}}
          onTouchEnd={event => {
            if (swipeStart.current === null) return;
            const delta = event.nativeEvent.pageY - swipeStart.current;
            swipeStart.current = null;
            if (Math.abs(delta) >= 45) setResultsMinimized(delta > 0);
          }} style={styles.resultHandle}>
          <Text style={styles.resultTitle}>{followingLine ? 'Seguir ruta · Línea ' + followingLine.codigo : 'Resultados de viaje'}</Text>
          <PassengerIcon name={resultsMinimized ? 'arriba' : 'abajo'} color={palette.primary} size={18} />
        </Pressable>
        {!resultsMinimized && <ScrollView style={styles.resultScroll} contentContainerStyle={styles.result} showsVerticalScrollIndicator>
          <Text style={styles.origin}>Desde {originName}</Text>
          {followingLine && plan ? <>
            <Text style={styles.place}>{followingLine.sentido}</Text>
            {plan.lines.length > 1 && <View style={ui.row}>
              {plan.lines.map((line, leg) => <PassengerChip key={leg} label={'Línea ' + line.codigo} selected={following === leg}
                onPress={() => {setFollowing(leg); setVehicleIndex(0);}} />)}
            </View>}
            <View style={ui.between}>
              <PassengerButton title="Anterior" compact secondary disabled={!index} onPress={() => setVehicleIndex(index - 1)} />
              <Text style={styles.place}>{unit ? 'Unidad ' + (index + 1) + ' de ' + vehicles.length : 'Sin unidades'}</Text>
              <PassengerButton title="Siguiente" compact secondary disabled={index + 1 >= vehicles.length} onPress={() => setVehicleIndex(index + 1)} />
            </View>
            <Text style={styles.note}>{live?.problem || (unit
              ? (eta === null ? 'Llegada estimada no disponible' : 'Llegada estimada · ≈ ' + eta + ' min') + ' · Último reporte ' + new Date(unit.observadoEn).toLocaleTimeString('es-BO', {hour:'2-digit',minute:'2-digit'})
              : live ? 'Sin posiciones recientes en este sentido.' : 'Buscando unidades…')}</Text>
            {unit && <Text style={styles.note}>{'Ocupación: ' + (unit.ocupacion ?? 'sin datos') + ' · Efectivo' + (unit.qr ? ' · QR de prueba' : '') + (unit.nfc ? ' · Validador NFC' : '')}</Text>}
            {live?.alerts.length ? live.alerts.map(alert => <Text key={alert.id} style={styles.note}>{alert.fuente === 'confirmado_linea' ? 'Confirmado' : 'Estimación'} · {alert.detalle}</Text>)
              : <Text style={styles.note}>Sin avisos activos.</Text>}
            <PassengerButton title="Terminar seguimiento" compact secondary onPress={() => setFollowing(null)} />
          </> : summary && details ? <>
            <Text style={styles.resultTitle}>{summary.duration}</Text>
            <JourneyStep title={summary.walk} detail={summary.walkDetail} />
            <JourneyStep title={summary.line} detail={summary.lineDetail} transit />
            <JourneyStep title={summary.finalStep} detail={summary.final} />
            <Text style={styles.note}>{summary.note}</Text>
            <PassengerButton title="Seguir ruta" icon="ubicacion" compact onPress={() => {setVehicleIndex(0); setFollowing(0);}} />
          </> : options.length ? <>
            <View style={ui.row}>
              {tripPriorities.map(item => <PassengerChip key={item.id} label={item.label} selected={priority === item.id} onPress={() => setPriority(item.id)} />)}
            </View>
            {sortTripPlans(options, priority).map(option => <Pressable key={option.id} accessibilityRole="button"
              style={styles.destination} onPress={() => {
                const key = String(++requestNumber.current);
                setJourney(current => current ? {...current,id:key,plan:option,meters:null} : current);
                setDetails(true);
              }}>
              <PassengerIcon name="rutas" color={palette.primary} />
              <View style={styles.destinationCopy}>
                <Text style={styles.place}>{option.transfers ? 'Con 1 transbordo' : 'Ruta directa'} · {option.duration}</Text>
                <Text style={styles.note}>{option.lines.map(line => 'Línea ' + line.codigo).join(' → ')} · {Math.round(option.walkMeters)} m a pie</Text>
              </View>
              <PassengerIcon name="siguiente" color={palette.primary} />
            </Pressable>)}
          </> : <>
            <Text style={styles.resultTitle}>{meters?.[0] != null ? 'Ruta a pie' : 'Sin línea directa de demostración'}</Text>
            <Text style={styles.note}>{error || ('No encontramos una línea directa con paradas a ' + demoMaxWalk + ' m o menos del origen y del destino.')}</Text>
            <Text style={styles.note}>{meters === null ? 'Buscando un camino por las calles…' : meters[0] === null
              ? 'No se pudo trazar una ruta a pie con este mapa.'
              : 'Aprox. ' + Math.ceil(meters[0] / demoWalkSpeed) + ' min · ' + Math.round(meters[0]) + ' m por calles'}</Text>
          </>}
        </ScrollView>}
      </View>
    </SafeAreaView>;
  }

  if (plannedPoints) return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <View style={styles.header}><BackButton onPress={() => router.back()} /><Text style={styles.screenTitle}>Buscando recorrido…</Text></View>
  </SafeAreaView>;

  return <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <View style={styles.header}><BackButton onPress={() => router.back()} /><Text style={styles.screenTitle}>Planifica tu viaje</Text></View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.form}>
        <Text style={styles.label}>DESDE</Text>
        <View style={styles.originRow}>
          <Text style={styles.place}>{originChoice?.name ?? 'Mi ubicación aproximada'}</Text>
          <Pressable accessibilityRole="button" disabled={planning} onPress={() => setOriginChoice(originChoice ? null : demoOrigin)} style={styles.inlineAction}>
            <Text style={styles.link}>{originChoice ? 'Usar mi ubicación' : 'Usar Plaza Colón'}</Text>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" disabled={planning} onPress={() => setPicking('origen')} style={styles.inlineAction}>
          <PassengerIcon name="mapa" size={16} color={palette.primary} /><Text style={styles.link}>Elegir origen en el mapa</Text>
        </Pressable>
        <Text style={styles.label}>HASTA</Text>
        <TextInput accessibilityLabel="Destino" value={query || selected?.name || ''} editable={!planning}
          onChangeText={value => { autoPlan.current = true; setChoice(null); setQuery(value); }}
          maxLength={100} placeholder="Busca una calle o un lugar" placeholderTextColor={palette.muted} style={styles.input} />
        <Pressable accessibilityRole="button" disabled={planning} onPress={() => { autoPlan.current = true; setPicking('destino'); }} style={styles.inlineAction}>
          <PassengerIcon name="mapa" size={16} color={palette.primary} /><Text style={styles.link}>{selected && !selected.position ? 'Marcar punto en el mapa' : 'Seleccionar en el mapa'}</Text>
        </Pressable>
        <PassengerButton title="Intercambiar origen y destino" icon="intercambio" compact secondary disabled={!selected?.position || planning} onPress={swapPoints} />
        {selected && !selected.position && <Text style={styles.note}>Marca este destino en el mapa para calcular el viaje.</Text>}
      </View>
      <PassengerButton title={planning ? 'Buscando ubicación…' : loading ? 'Cargando rutas…' : 'Planificar viaje'}
        disabled={!selected?.position || planning || loading} onPress={() => { if (selected) planTrip(selected); }} />
      {placeId && ready && !initial && !choice ? <Text style={styles.note}>Este lugar ya no aparece en tu cuenta.</Text> : null}
      {loadError && <Text style={styles.note}>No se pudieron cargar tus lugares.</Text>}
      {!!suggestions.length && <Text style={styles.section}>{search ? 'Resultados' : 'Tus lugares guardados'}</Text>}
      {suggestions.map((place, index) => <DestinationRow key={place.id ?? index} place={place} selected={selected === place || Boolean(place.id && selected?.id === place.id)}
        onPress={() => { autoPlan.current = true; setChoice(place); setQuery(''); }} disabled={planning} />)}
      {suggestions.some(place => place.source === 'openstreetmap') && <Link href="https://www.openstreetmap.org/copyright" style={styles.link}>© OpenStreetMap contributors</Link>}
      {searchStreets && !results && <Text style={styles.note} accessibilityLiveRegion="polite">Buscando calles en Cochabamba…</Text>}
      {results?.failed && <Text style={styles.note}>No se pudo consultar la búsqueda de calles. Puedes elegir el punto en el mapa.</Text>}
      {search.length >= 2 && !suggestions.length && (!searchStreets || (results && !results.failed)) && <Text style={styles.note}>Sin coincidencias. Puedes elegir el punto en el mapa.</Text>}
      {!!popular.length && <Text style={styles.section}>Destinos populares</Text>}
      {popular.map(place => <DestinationRow key={place.name} place={place} selected={selected === place}
        onPress={() => { autoPlan.current = true; setChoice(place); }} disabled={planning} />)}
    </ScrollView>
  </SafeAreaView>;
}

/** @param {{onPress: () => void}} props */
function BackButton({ onPress }) {
  const palette = usePassengerPalette();
  const styles = usePlanStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={onPress} style={styles.inlineAction}><PassengerIcon name="volver" size={16} color={palette.primary} /><Text style={styles.link}>Volver</Text></Pressable>;
}

/** @param {{place: Destination, selected: boolean, onPress: () => void, disabled: boolean}} props */
function DestinationRow({ place, selected, onPress, disabled }) {
  const palette = usePassengerPalette();
  const styles = usePlanStyles();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} disabled={disabled} onPress={onPress} style={[styles.destination, selected && styles.selected]}>
    <PassengerIcon name={place.id ? getPlaceIcon(place).id : 'general'} color={palette.primary} />
    <View style={styles.destinationCopy}><Text style={styles.place}>{place.name}</Text><Text style={styles.note}>{place.address}</Text></View>
    <PassengerIcon name="siguiente" size={15} color={palette.primary} />
  </Pressable>;
}

/** @param {{title: string, detail: string, transit?: boolean}} props */
function JourneyStep({ title, detail, transit }) {
  const palette = usePassengerPalette();
  const styles = usePlanStyles();
  return <View style={styles.step}>
    <PassengerIcon name={transit ? 'trufi' : 'caminar'} color={palette.primary} />
    <View style={styles.destinationCopy}><Text style={styles.place}>{title}</Text><Text style={styles.note}>{detail}</Text></View>
  </View>;
}

function usePlanStyles() {
  const palette = usePassengerPalette();
  return useMemo(() => StyleSheet.create({
    safe: { flex: 1, minWidth: 0, overflow: 'hidden', backgroundColor: palette.card },
    header: { paddingHorizontal: 16, minHeight: 56, flexDirection: 'row', gap: 14, alignItems: 'center', borderBottomWidth: 1, borderColor: palette.border },
    screenTitle: { color: palette.text, fontSize: 18, fontWeight: '800', flexShrink: 1 },
    content: { padding: 16, paddingBottom: 28, gap: 8, width: '100%', maxWidth: 680, alignSelf: 'center' },
    form: { backgroundColor: palette.background, borderColor: palette.border, borderWidth: 1, borderRadius: 16, padding: 14 },
    originRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
    origin: { color: palette.muted, fontSize: 12, marginBottom: 4 },
    label: { color: palette.muted, fontSize: 11, fontWeight: '800', marginBottom: 3 },
    place: { color: palette.text, fontSize: 14, fontWeight: '700' },
    inlineAction: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
    link: { color: palette.primary, fontWeight: '700', fontSize: 13 },
    input: { minHeight: 44, paddingHorizontal: 10, marginTop: 4, borderRadius: 9, backgroundColor: palette.card, color: palette.text, fontSize: 14 },
    section: { color: palette.text, fontSize: 16, fontWeight: '800', marginTop: 24, marginBottom: 8 },
    destination: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 56, padding: 10, marginBottom: 6, borderRadius: 12, borderWidth: 1, borderColor: palette.border },
    selected: { borderColor: palette.primary, backgroundColor: palette.soft },
    destinationCopy: { flex: 1 },
    map: { flex: 1 },
    resultSheet: { flexGrow: 0, maxHeight: '42%', borderTopWidth: 1, borderColor: palette.border, backgroundColor: palette.card },
    resultHandle: { minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    resultScroll: { flexGrow: 0, flexShrink: 1 },
    result: { paddingHorizontal: 16, paddingBottom: 16, gap: 5 },
    resultTitle: { fontSize: 19, fontWeight: '800', color: palette.text, marginBottom: 5 },
    step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginBottom: 4 },
    note: { color: palette.muted, fontSize: 12, lineHeight: 17 },
  }), [palette]);
}
