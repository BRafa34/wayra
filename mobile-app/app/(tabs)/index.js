import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapPointPicker from '../../components/MapPointPicker';
import WayraMap from '../../components/WayraMap';
import { toPosition, usePlaces } from '../../data/PlacesContext';
import { getPlaceIcon } from '../../data/PlaceIcons';
import { useNearbyVehicles } from '../../data/NearbyVehicles';
import { useRouteCatalog, useTripPoints } from '../../data/Routes';
import { useAuth } from '../../data/AuthContext';
import { PassengerButton, PassengerChip, PassengerIcon, passengerStyles as ui, usePassengerPalette } from '../../components/ui';
import { useAuthTheme } from '../../components/AuthAppearance';
import { canSearchStreets, cochabambaCenter, defaultPickerPlaces, filterSavedPlaces, queueStreetSearch, stopsForPicker, streetCatalogPath, suggestDestinations } from '../../map/destinations.mjs';

/** @typedef {import('../../components/MapMessages').MapMarker} MapMarker */
/** @typedef {import('../../components/MapMessages').MapCamera} MapCamera */
/** @typedef {import('../../map/destinations.mjs').Destination} Destination */
/** @typedef {import('../../data/Routes').TripPoint} TripPoint */
/** @typedef {'origen' | 'destino'} PickMode */
/** @type {Record<string, string>} */
const vehicleNames = { micro: 'Micro', trufi: 'Trufi', bus_electrico: 'Bus eléctrico', otro: 'Vehículo' };

export default function HomeScreen() {
  const { cuenta, requestSignIn, setVisiting } = useAuth();
  const palette = usePassengerPalette();
  const { dark, toggle } = useAuthTheme();
  const params = useLocalSearchParams();
  const { places, reloadPlaces } = usePlaces();
  const { routes, loading } = useRouteCatalog();
  const { setPoints } = useTripPoints();
  const [userLocation, setUserLocation] = useState(/** @type {import('../../data/PlacesContext').Coordinates | null} */ (null));
  const [camera, setCamera] = useState(/** @type {MapCamera | null} */ (null));
  const [locationSample, setLocationSample] = useState(/** @type {Location.LocationObject | null} */ (null));
  const [locating, setLocating] = useState(false);
  const [plannerMinimized, setPlannerMinimized] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [pickerMode, setPickerMode] = useState(/** @type {PickMode | null} */ (null));
  const [origin, setOrigin] = useState(/** @type {TripPoint | null} */ ({name:'Plaza Colón', position:cochabambaCenter}));
  const [destination, setDestination] = useState(/** @type {TripPoint | null} */ (null));
  const [plannerError, setPlannerError] = useState('');
  const { vehicles, status: nearbyStatus } = useNearbyVehicles(locationSample, setUserLocation);

  useFocusEffect(useCallback(() => { reloadPlaces(); }, [reloadPlaces]));

  const selected = routes.find(route => route.id === params.routeId || (!params.routeId && route.codigo === params.line));
  const routePoints = selected?.coordenadas ?? [];
  const userPoint = toPosition(userLocation);
  /** @type {MapMarker[]} */
  const markers = places.flatMap(place => {
    const point = toPosition(place.coordinates);
    return point ? [{ id: place.id, point, title: 'Ir a ' + place.name, glyph: getPlaceIcon(place).glyph, action: true }] : [];
  });
  if (userPoint) markers.push({ id: 'position', point: userPoint, kind: 'position', title: 'Tu ubicación aproximada' });
  for (const vehicle of vehicles) {
    markers.push({
      id: 'vehicle-' + vehicle.id, point: [vehicle.longitud, vehicle.latitud], kind: 'vehicle',
      title: (vehicleNames[vehicle.tipo] || 'Vehículo') + ' · ubicación aproximada',
    });
  }

  /** @returns {Promise<import('../../data/Routes').Point | null>} */
  const locateUser = async () => {
    if (locating) return null;
    setLocating(true);
    setLocationError('');
    let timeout;
    try {
      if (!(await Location.hasServicesEnabledAsync())) {
        setLocationError('Activa la ubicación del dispositivo y vuelve a intentarlo.');
        return null;
      }
      if (Platform.OS !== 'web') {
        const { granted, canAskAgain } = await Location.requestForegroundPermissionsAsync();
        if (!granted) {
          setLocationError(canAskAgain ? 'Permite acceder a tu ubicación para mostrarla en el mapa.'
            : 'Permite el acceso a la ubicación en los ajustes de la app.');
          return null;
        }
      }

      const cached = await Location.getLastKnownPositionAsync({ maxAge: 30_000 }).catch(() => null);
      const sample = cached ?? await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise(resolve => { timeout = setTimeout(() => resolve(null), 10_000); }),
      ]);
      if (!sample) {
        setLocationError('La ubicación tardó en responder. Inténtalo de nuevo.');
        return null;
      }

      const { latitude, longitude } = sample.coords;
      if (params.routeId || params.line) router.setParams({ routeId: '', line: '' });
      setUserLocation({ latitude, longitude });
      setLocationSample(sample);
      setCamera({ id: 'location-' + Date.now(), points: [[longitude, latitude]] });
      return [longitude, latitude];
    } catch (error) {
      const webPermissionDenied = Platform.OS === 'web' && /** @type {{code?: number} | null} */ (error)?.code === 1;
      setLocationError(webPermissionDenied ? 'Permite acceder a la ubicación en tu navegador.' : 'No se pudo obtener tu ubicación. Inténtalo de nuevo.');
      return null;
    } finally {
      clearTimeout(timeout);
      setLocating(false);
    }
  };

  const mapStatus = locating ? 'Buscando tu ubicación…' : locationError || nearbyStatus;
  const panel = { backgroundColor: palette.card, borderColor: palette.border };
  const text = { color: palette.text };
  const originLabel = origin?.name ?? 'Seleccionar origen';
  const destinationLabel = destination?.name ?? 'Seleccionar destino';
  const saved = useMemo(() => places.map(place => ({...place, position: toPosition(place.coordinates)})), [places]);
  const stops = useMemo(() => stopsForPicker(routes), [routes]);

  function plan() {
    if (!origin || !destination) {
      setPlannerError(origin ? 'Selecciona un destino para continuar.' : 'Selecciona un origen para continuar.');
      return;
    }
    setPlannerError('');
    setPoints({origin, destination});
    router.push({ pathname: '/plan', params: { calcular: 'viaje' } });
  }

  return <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['top', 'left', 'right']}>
    <View style={styles.safe}>
      <WayraMap data={{
        markers,
        lines: routePoints.length >= 2 ? [{ points: routePoints, color: selected?.color || palette.primary }] : [],
        camera: selected && routePoints.length >= 2 ? { id: 'route-' + selected.id, points: routePoints } : camera,
      }} onMessage={message => {
        if (message.type !== 'marker') return;
        const place = saved.find(item => item.id === message.id);
        if (place?.position) {
          setDestination({name:place.name, position:place.position});
          setPlannerMinimized(false);
          setPlannerError('');
        }
      }} />
      <View pointerEvents="box-none" style={styles.overlay}>
        <View style={[styles.panel, panel]}>
          {!plannerMinimized && <View style={ui.between}>
            <Text accessibilityRole="header" style={[ui.title, ui.grow, text]}>Planifica tu viaje</Text>
            {!cuenta && <PassengerChip label="Iniciar sesión" onPress={() => setVisiting(false)} />}
            <Text style={[ui.badge, { backgroundColor: palette.soft, color: palette.primary }]}>Cercado</Text>
          </View>}
          {plannerMinimized ? <Pressable accessibilityRole="button" onPress={() => setPlannerMinimized(false)} style={[styles.field, panel]}>
            <Text numberOfLines={1} style={[styles.fieldValue, ui.grow, text]}>{originLabel} → {destinationLabel}</Text>
            <Text style={[ui.badge, { backgroundColor: palette.soft, color: palette.primary }]}>Editar</Text>
          </Pressable> : <>
            <View style={styles.quickFields}>
              <View style={styles.rail} aria-hidden>
                <View style={[styles.dot, { backgroundColor: palette.success }]} />
                <View style={[styles.connector, { backgroundColor: palette.border }]} />
                <PassengerIcon name="general" size={16} color={palette.primary} />
              </View>
              <View style={[ui.grow, styles.inputs]}>
                <PlannerField label={originLabel} accessibilityLabel="Seleccionar origen" filled={Boolean(origin)} onPress={() => setPickerMode('origen')}
                  onClear={() => { setOrigin(null); setPlannerError(''); }} />
                <PlannerField label={destinationLabel} accessibilityLabel="Seleccionar destino" filled={Boolean(destination)} onPress={() => setPickerMode('destino')}
                  onClear={() => { setDestination(null); setPlannerError(''); }} />
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Intercambiar origen y destino" disabled={!origin || !destination}
                onPress={() => { setOrigin(destination); setDestination(origin); setPlannerError(''); }}
                style={[styles.swap, { backgroundColor: palette.soft, borderColor: palette.border, opacity: origin && destination ? 1 : .45 }]}>
                <PassengerIcon name="intercambio" color={palette.primary} size={17} />
              </Pressable>
            </View>
            {plannerError ? <Text accessibilityRole="alert" style={[ui.copy, {color: palette.primary}]}>{plannerError}</Text> : null}
            <PassengerButton title={loading ? 'Cargando rutas…' : 'Planificar viaje'} icon="flecha" compact disabled={loading} onPress={plan} />
          </>}
          <Pressable accessibilityRole="button" accessibilityLabel={plannerMinimized ? 'Ampliar planificador' : 'Contraer planificador'}
            accessibilityState={{ expanded: !plannerMinimized }} onPress={() => setPlannerMinimized(current => !current)} style={styles.handle}>
            <View style={[styles.handleBar, { backgroundColor: palette.border }]} />
          </Pressable>
        </View>
        <Pressable accessibilityRole="switch" accessibilityLabel="Modo oscuro" accessibilityState={{ checked: dark }}
          onPress={toggle} style={[styles.theme, panel]}>
          <PassengerIcon name={dark ? 'sol' : 'luna'} color={palette.primary} />
        </Pressable>
      </View>
      {pickerMode && <TripPlacePicker mode={pickerMode} stops={stops} places={saved} signedIn={Boolean(cuenta)}
        initialPoint={(pickerMode === 'origen' ? origin : destination)?.position}
        locate={locateUser} onCancel={() => setPickerMode(null)}
        onSelect={point => {
          if (pickerMode === 'origen') setOrigin(point);
          else setDestination(point);
          setPickerMode(null);
          setPlannerError('');
        }}
        onAdd={() => {
          setPickerMode(null);
          if (cuenta) router.navigate('/places?agregar=1');
          else requestSignIn('/places?agregar=1');
        }} />}
      <Pressable accessibilityRole="button" accessibilityLabel="Centrar en mi ubicación" accessibilityState={{ busy: locating, disabled: locating }}
        disabled={locating} onPress={locateUser} style={[styles.locate, panel]}>
        {locating ? <ActivityIndicator size="small" color={palette.primary} /> : <PassengerIcon name="ubicacion" color={palette.primary} />}
      </Pressable>
      <View style={[styles.mapStatus, panel]} pointerEvents="none">
        <Text accessibilityLiveRegion="polite" style={[styles.label, text]}>
          {mapStatus || (selected ? selected.nombre + (selected.demostracion ? ' · recorrido de demostración' : '')
            : userPoint ? 'Tu ubicación aproximada' : 'Ubicación no disponible')}
        </Text>
      </View>
    </View>
  </SafeAreaView>;
}

/** @param {{label:string, accessibilityLabel:string, filled:boolean, onPress:()=>void, onClear:()=>void}} props */
function PlannerField({ label, accessibilityLabel, filled, onPress, onClear }) {
  const palette = usePassengerPalette();
  return <View style={[styles.field, { backgroundColor: palette.card, borderColor: palette.border }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={styles.fieldTrigger}>
      <Text numberOfLines={1} style={[styles.fieldValue, { color: filled ? palette.text : palette.muted }]}>{label}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel.replace('Seleccionar', 'Limpiar')}
      disabled={!filled} onPress={onClear} style={[styles.square, {backgroundColor:palette.background, opacity:filled ? 1 : .45}]}>
      <PassengerIcon name="cerrar" size={14} color={palette.muted} />
    </Pressable>
  </View>;
}

/** @param {{mode:PickMode, stops:Destination[], places:Destination[], signedIn:boolean, initialPoint?:TripPoint['position'], locate:()=>Promise<TripPoint['position'] | null>, onSelect:(point:TripPoint)=>void, onCancel:()=>void, onAdd:()=>void}} props */
function TripPlacePicker({ mode, stops, places, signedIn, initialPoint, locate, onSelect, onCancel, onAdd }) {
  const palette = usePassengerPalette();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(/** @type {(import('../../map/destinations.mjs').StreetSearch & {query:string}) | null} */ (null));
  const [mapChoice, setMapChoice] = useState(/** @type {Destination | null} */ (null));
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const search = query.trim();
  const streetResult = result?.query === search ? result : null;
  const hasStreetQuery = !mapChoice && canSearchStreets(search);
  const suggestions = search ? suggestDestinations(search, stops, streetResult?.streets) : defaultPickerPlaces(stops);
  const saved = filterSavedPlaces(search, places);
  const title = mode === 'origen' ? 'Seleccionar origen' : 'Seleccionar destino';
  const panel = { backgroundColor: palette.card, borderColor: palette.border };
  const muted = { color: palette.muted };
  useEffect(() => {
    if (!hasStreetQuery) return;
    const api = process.env.EXPO_PUBLIC_WAYRA_API_URL?.trim().replace(/\/+$/, '') || '';
    return queueStreetSearch(search, value => setResult({query:search, ...value}), api + streetCatalogPath);
  }, [hasStreetQuery, search]);

  /** @param {Destination} place */
  function choose(place) {
    if (place.position) onSelect({name:place.name, position:place.position});
    else setMapChoice(place);
  }

  async function useLocation() {
    setLocating(true);
    setLocationError('');
    const position = await locate();
    setLocating(false);
    if (position) onSelect({name:'Tu ubicación aproximada', position});
    else setLocationError('No se pudo obtener tu ubicación. Revisa los permisos e inténtalo otra vez.');
  }

  return <Modal transparent={!mapChoice} onRequestClose={() => mapChoice ? setMapChoice(null) : onCancel()}>
    {mapChoice ? <MapPointPicker key={mode} initialPoint={null} initialCenter={mapChoice.mapHint ?? initialPoint}
      title={mode === 'origen' ? 'Elegir origen' : 'Elegir destino'}
      confirmLabel={mode === 'origen' ? 'Confirmar origen' : 'Confirmar destino'}
      onCancel={() => setMapChoice(null)} onConfirm={position => onSelect({name:mapChoice.name, position})} />
      : <KeyboardAvoidingView style={styles.pickerBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={[styles.picker, panel]} contentContainerStyle={styles.pickerContent}
          accessibilityViewIsModal keyboardShouldPersistTaps="handled">
          <View style={ui.row}>
            <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={onCancel} style={[styles.pickerBack, panel]}>
              <PassengerIcon name="volver" color={palette.text} />
            </Pressable>
            <View style={[styles.pickerSearch, panel, {borderColor:palette.primary}]}>
              <PassengerIcon name="buscar" size={17} color={palette.muted} />
              <TextInput accessibilityLabel={title} placeholder={title} placeholderTextColor={palette.muted} value={query}
                onChangeText={setQuery} maxLength={100} autoFocus style={[styles.pickerInput, {color:palette.text}]} />
              <Pressable accessibilityRole="button" accessibilityLabel="Limpiar búsqueda" disabled={!query} onPress={() => setQuery('')}
                style={[styles.square, {backgroundColor:palette.background, opacity:query ? 1 : .45}]}>
                <PassengerIcon name="cerrar" size={14} color={palette.muted} />
              </Pressable>
            </View>
          </View>
          <View style={[styles.pickerGroup, panel]}>
            <PickerRow title="Tu ubicación aproximada" detail={locating ? 'Buscando tu ubicación…' : 'Usar la ubicación del dispositivo'}
              icon="ubicacion" onPress={useLocation} disabled={locating} />
            <PickerRow title="Elegir en el mapa" detail="Toca cualquier calle o parada en Cercado" icon="mapa"
              onPress={() => setMapChoice({name:'Punto en el mapa'})} last />
          </View>
          {locationError ? <Text accessibilityLiveRegion="polite" style={[ui.copy, muted]}>{locationError}</Text> : null}
          <Text accessibilityRole="header" style={[styles.pickerSection, muted]}>Zonas y paradas de Cochabamba</Text>
          <View style={[styles.pickerGroup, panel]}>
            {suggestions.length ? suggestions.map((place, index) => <PickerRow key={index} title={place.name} detail={place.address}
              icon="general" onPress={() => choose(place)} last={index === suggestions.length - 1} />)
              : <Text style={[styles.pickerEmpty, muted]}>{hasStreetQuery && !streetResult ? 'Buscando calles en Cochabamba…' : 'No se encontraron coincidencias. Puedes elegir en el mapa.'}</Text>}
          </View>
          {suggestions.some(place => place.source === 'openstreetmap') ? <Text style={[ui.caption, muted]}>© OpenStreetMap contributors</Text> : null}
          <View style={ui.between}>
            <Text accessibilityRole="header" style={[styles.pickerSection, muted]}>Tus lugares guardados</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Agregar lugar" onPress={onAdd} style={styles.pickerAdd}>
              <PassengerIcon name="mas" size={14} color={palette.primary} /><Text style={[ui.caption, {color:palette.primary}]}>Agregar lugar</Text>
            </Pressable>
          </View>
          <View style={[styles.pickerGroup, panel]}>
            {saved.length ? saved.map((place, index) => <PickerRow key={place.id} title={place.name} detail={place.address}
              icon={getPlaceIcon(place).id} onPress={() => choose(place)} last={index === saved.length - 1} />)
              : <Text style={[styles.pickerEmpty, muted]}>{signedIn ? places.length ? 'Ningún lugar guardado coincide.' : 'Todavía no guardaste lugares.' : 'Inicia sesión para guardar tus lugares.'}</Text>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>}
  </Modal>;
}

/** @param {{title:string, detail?:string, icon:import('../../data/PlaceIcons').IconName, onPress:()=>void, disabled?:boolean, last?:boolean}} props */
function PickerRow({ title, detail, icon, onPress, disabled, last }) {
  const palette = usePassengerPalette();
  const color = icon === 'mapa' ? palette.success : palette.primary;
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={[styles.pickerRow, { borderColor: palette.border, borderBottomWidth: last ? 0 : 1 }]}>
    <View style={[styles.pickerIcon, { backgroundColor: icon === 'general' ? palette.background : icon === 'mapa' ? palette.successSoft : palette.soft }]}>
      <PassengerIcon name={icon} size={18} color={color} />
    </View>
    <View style={ui.grow}>
      <Text style={[ui.title, { color: palette.text }]}>{title}</Text>
      {detail ? <Text style={[ui.caption, { color: palette.muted }]}>{detail}</Text> : null}
    </View>
    <PassengerIcon name="siguiente" size={15} color={palette.muted} />
  </Pressable>;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  overlay: { position: 'absolute', top: 12, left: 12, right: 12, gap: 8 },
  panel: { width: '100%', maxWidth: 460, padding: 12, gap: 8, borderWidth: 1, borderRadius: 18, elevation: 4 },
  quickFields: { flexDirection: 'row', gap: 8 },
  rail: { width: 20, alignItems: 'center', paddingVertical: 13 },
  dot: { width: 11, height: 11, borderRadius: 6 },
  connector: { flex: 1, width: 2, marginVertical: 4 },
  inputs: { gap: 6 },
  field: { minHeight: 43, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderWidth: 1, borderRadius: 12 },
  fieldTrigger: { flex: 1, minHeight: 42, justifyContent: 'center' },
  fieldValue: { fontSize: 13, fontWeight: '600' },
  handle: { minHeight: 30, marginBottom: -8, alignItems: 'center', justifyContent: 'center' },
  handleBar: { width: 36, height: 4, borderRadius: 2 },
  square: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  swap: { width: 42, height: 42, alignSelf: 'center', borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  theme: { width: 44, height: 44, alignSelf: 'flex-end', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 12 },
  locate: { position: 'absolute', bottom: 112, right: 9, width: 44, height: 44, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  mapStatus: { position: 'absolute', bottom: 34, left: 12, maxWidth: '72%', borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  label: { fontSize: 12, fontWeight: '700' },
  pickerBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14, backgroundColor: '#100e1485' },
  picker: { width: '100%', maxWidth: 460, maxHeight: '88%', flexGrow: 0, borderWidth: 1, borderRadius: 24 },
  pickerContent: { padding: 18, gap: 12 },
  pickerBack: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pickerSearch: { flex: 1, minWidth: 0, minHeight: 44, borderWidth: 2, borderRadius: 12, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, gap: 8 },
  pickerInput: { flex: 1, minWidth: 0, padding: 0, fontSize: 15 },
  pickerSection: { paddingHorizontal: 4, fontSize: 12, fontWeight: '800' },
  pickerGroup: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  pickerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  pickerIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pickerEmpty: { padding: 14, fontSize: 13 },
  pickerAdd: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 },
});
