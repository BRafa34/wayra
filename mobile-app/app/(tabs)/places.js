import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { toCoordinates, toPosition, usePlaces } from '../../data/PlacesContext';
import { getPlaceIcon, placeIcons } from '../../data/PlaceIcons';
import { PassengerButton, PassengerChip, PassengerIcon, passengerStyles as ui, usePassengerPalette } from '../../components/ui';
import WayraMap from '../../components/WayraMap';
import MapPointPicker from '../../components/MapPointPicker';

export default function PlacesScreen() {
  const { places, ready, loadError, saving, reloadPlaces, savePlace, removePlace } = usePlaces();
  const isFocused = useIsFocused();
  const { agregar } = useLocalSearchParams();
  const palette = usePassengerPalette();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('todos');
  const [modalVisible, setModalVisible] = useState(false);
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [coordinates, setCoordinates] = useState(/** @type {import('../../data/PlacesContext').Coordinates | null} */ (null));
  const [icon, setIcon] = useState(getPlaceIcon().id);
  const [editingId, setEditingId] = useState(/** @type {string | null} */ (null));
  const [formError, setFormError] = useState('');
  const [listError, setListError] = useState('');

  useFocusEffect(useCallback(() => { reloadPlaces(); }, [reloadPlaces]));

  const openPlace = useCallback(/** @param {import('../../data/PlacesContext').SavedPlace} [place] */ (place) => {
    setEditingId(place?.id ?? null);
    setName(place?.name ?? '');
    setAddress(place?.address ?? '');
    setCoordinates(place?.coordinates ?? null);
    setIcon(getPlaceIcon(place).id);
    setFormError('');
    setListError('');
    setModalVisible(true);
  }, []);

  useEffect(() => {
    if (!isFocused || !ready || agregar !== '1') return;
    const show = setTimeout(() => {
      router.setParams({agregar: ''});
      openPlace();
    }, 0);
    return () => clearTimeout(show);
  }, [agregar, isFocused, openPlace, ready]);

  const closePlace = () => {
    if (!saving) setModalVisible(false);
  };

  const submitPlace = async () => {
    const details = { name: name.trim(), address: address.trim(), coordinates, icon };
    if (!details.name || !details.address) {
      setFormError('Escribe el nombre y una dirección o referencia.');
      return;
    }
    setFormError('');
    try {
      await savePlace(details, editingId);
      setModalVisible(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'No se pudo guardar el lugar. Inténtalo de nuevo.');
    }
  };

  /** @param {string} id */
  const deletePlace = async (id) => {
    setListError('');
    try {
      await removePlace(id);
    } catch {
      setListError('No se pudo eliminar el lugar. Inténtalo de nuevo.');
    }
  };

  const mapData = useMemo(() => ({
    markers: places.flatMap(place => {
      const point = toPosition(place.coordinates);
      return point ? [{ id: place.id, point, title: place.name, glyph: getPlaceIcon(place).glyph }] : [];
    }),
  }), [places]);
  const search = normalize(query.trim());
  const visible = places.filter(place =>
    (category === 'todos' || getPlaceIcon(place).id === category) &&
    normalize(place.name + ' ' + place.address).includes(search),
  );
  const panel = { backgroundColor: palette.card, borderColor: palette.border };
  const text = { color: palette.text };
  const muted = { color: palette.muted };
  const input = [ui.input, text, { borderColor: palette.border, backgroundColor: palette.card }];

  return <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['top', 'left', 'right']}>
    <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={StyleSheet.absoluteFill}>{isFocused && !picking && <WayraMap data={mapData} />}</View>
      <View style={[styles.sheet, panel]}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={ui.between}>
            <Text accessibilityRole="header" style={[ui.heading, text]}>Tus lugares</Text>
            <View style={ui.row}>
              <PassengerButton title="Agregar" icon="mas" compact disabled={saving || !ready} onPress={() => openPlace()} />
              <PassengerButton title="Cerrar" icon="cerrar" compact secondary onPress={() => router.navigate('/')} />
            </View>
          </View>
          <TextInput accessibilityLabel="Buscar en tus lugares" value={query} onChangeText={setQuery}
            placeholder="Buscar en tus lugares…" placeholderTextColor={palette.muted} style={input} />
          <View style={ui.row} accessibilityLabel="Filtrar por categoría">
            <PassengerChip label="Todos" icon="todos" iconOnly selected={category === 'todos'} onPress={() => setCategory('todos')} />
            {placeIcons.map(option => <PassengerChip key={option.id} label={option.label}
              icon={option.id} iconOnly selected={category === option.id} onPress={() => setCategory(option.id)} />)}
          </View>
          {!ready && !loadError && <Text accessibilityLiveRegion="polite" style={[ui.copy, muted]}>Cargando lugares…</Text>}
          {loadError && <View style={[ui.inset, panel]}>
            <Text accessibilityRole="alert" style={[ui.copy, text]}>No se pudieron leer los lugares guardados.</Text>
            <PassengerButton title="Reintentar" secondary onPress={reloadPlaces} />
          </View>}
          {listError ? <Text accessibilityRole="alert" style={[ui.copy, text]}>{listError}</Text> : null}
          {visible.map(place => <View key={place.id} style={[styles.placeCard, panel]}>
            <Pressable accessibilityRole="button" accessibilityLabel={'Ir a ' + place.name}
              onPress={() => router.push({ pathname: '/plan', params: { placeId: place.id } })} style={styles.placeMain}>
              <View style={[ui.iconTile, { backgroundColor: palette.soft }]}><PassengerIcon name={getPlaceIcon(place).id} color={palette.primary} /></View>
              <View style={ui.grow}><Text style={[ui.title, text]} numberOfLines={1}>{place.name}</Text><Text style={[ui.caption, muted]} numberOfLines={1}>{place.address}</Text></View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Editar ${place.name}`} disabled={saving} onPress={() => openPlace(place)} style={styles.placeAction}>
              <PassengerIcon name="editar" color={palette.primary} size={17} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Eliminar ${place.name}`} disabled={saving} onPress={() => deletePlace(place.id)} style={styles.placeAction}>
              <PassengerIcon name="cerrar" color={palette.primary} size={17} />
            </Pressable>
          </View>)}
          {ready && !loadError && !visible.length && <View style={[ui.inset, { backgroundColor: palette.background, borderColor: palette.border, borderStyle: 'dashed' }]}>
            <Text style={[ui.copy, muted]}>{places.length ? 'No hay lugares que coincidan con los filtros.' : 'Todavía no guardaste lugares.'}</Text>
            {!places.length && <PassengerButton title="Guardar primer lugar" onPress={() => openPlace()} disabled={saving} />}
          </View>}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
    <Modal visible={modalVisible && isFocused} transparent animationType="fade" onRequestClose={picking ? () => setPicking(false) : closePlace}>
      {picking ? <MapPointPicker initialPoint={toPosition(coordinates)} glyph={getPlaceIcon({ icon }).glyph}
        onCancel={() => setPicking(false)} onConfirm={point => { setCoordinates(toCoordinates(point)); setPicking(false); }} /> :
        <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView style={[styles.form, panel]} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={ui.between}>
              <Text accessibilityRole="header" style={[ui.heading, text]}>{editingId ? 'Editar lugar' : 'Guardar lugar'}</Text>
              <PassengerButton title="Cancelar" compact secondary disabled={saving} onPress={closePlace} />
            </View>
            <Text style={[ui.caption, muted]}>Nombre</Text>
            <TextInput accessibilityLabel="Nombre" editable={!saving} value={name} onChangeText={setName} placeholder="Ej. Casa de Jorge"
              placeholderTextColor={palette.muted} style={input} maxLength={32} />
            <Text style={[ui.caption, muted]}>Dirección o referencia</Text>
            <View style={styles.addressRow}>
              <TextInput accessibilityLabel="Dirección o referencia" editable={!saving} value={address} onChangeText={setAddress}
                placeholder="Zona, calle o referencia" placeholderTextColor={palette.muted} style={[input, ui.grow]} maxLength={90} />
              <PassengerButton title="Mapa" icon={coordinates ? 'confirmar' : 'mapa'} compact secondary disabled={saving} onPress={() => setPicking(true)} />
            </View>
            <Text style={[ui.caption, muted]}>Icono del lugar</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="Icono del lugar" style={ui.row}>
              {placeIcons.map(option => <Pressable key={option.id} accessibilityRole="radio" accessibilityLabel={option.label}
                accessibilityState={{ checked: icon === option.id }} disabled={saving} onPress={() => setIcon(option.id)}
                style={[styles.iconOption, {
                  backgroundColor: icon === option.id ? palette.soft : palette.card,
                  borderColor: icon === option.id ? palette.primary : palette.border,
                }]}>
                <PassengerIcon name={option.id} color={palette.primary} />
                <Text style={[ui.caption, text]}>{option.label}</Text>
              </Pressable>)}
            </View>
            {formError ? <Text accessibilityRole="alert" style={[ui.copy, text]}>{formError}</Text> : null}
            <PassengerButton title={saving ? 'Guardando…' : 'Guardar lugar'} disabled={saving} onPress={submitPlace} />
          </ScrollView>
        </KeyboardAvoidingView>}
    </Modal>
  </SafeAreaView>;
}

/** @param {string} value */
function normalize(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  sheet: { position: 'absolute', bottom: 12, left: 12, right: 12, maxHeight: '72%', alignSelf: 'center', borderWidth: 1, borderRadius: 18, overflow: 'hidden', elevation: 5 },
  content: { padding: 14, gap: 10 },
  placeCard: { minHeight: 60, flexDirection: 'row', gap: 2, alignItems: 'center', borderWidth: 1, borderRadius: 14, padding: 6 },
  placeMain: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, flex: 1 },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  placeAction: { width: 38, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, padding: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#100e1480' },
  form: { width: '100%', flexGrow: 0, maxWidth: 440, maxHeight: '100%', borderRadius: 20, borderWidth: 1 },
  iconOption: { minWidth: 58, minHeight: 54, padding: 6, borderWidth: 1, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
