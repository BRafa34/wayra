import { cochabambaCenter } from './destinations.mjs';
import { calculateWalkingPaths } from './walking.mjs';
import { iconFromGlyph, webIcon } from './iconos.js';

const status = document.getElementById('status');
const dark = new URLSearchParams(window.location.search).get('tema') === 'oscuro';
document.documentElement.dataset.theme = dark ? 'dark' : 'light';
const palette = dark
  ? { ground:'#131118', block:'#191620', building:'#221e2c', park:'#16241e', water:'#152232', street:'#262230', avenue:'#4a3e28', casing:'#393342', label:'#a79eb7', walk:'#fbbf86' }
  : { ground:'#f1eef6', block:'#eae5f2', building:'#ddd7e8', park:'#dff0e4', water:'#d6e9f8', street:'#fff', avenue:'#fde68a', casing:'#d6cfe2', label:'#5c556b', walk:'#a44429' };
let map;
let parentOrigin;
let payload;
let cameraId;
let walkId;
let walking = [];
const markers = new Map();

function send(message) {
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message));
  else if (window.parent !== window) window.parent.postMessage({ wayraMap: message }, parentOrigin || '*');
}

function displayError() {
  status.textContent = 'No se pudo cargar el mapa. Revisa tu conexión.';
  status.hidden = false;
  send({ type: 'error' });
}

function drawLines() {
  const lines = [...(payload?.lines ?? []), ...walking];
  map.getSource('wayra-lines').setData({ type: 'FeatureCollection', features: lines.map(({ points, color, dashed }) => ({
    type: 'Feature', properties: { color, dashed: Boolean(dashed) }, geometry: { type: 'LineString', coordinates: points },
  })) });
}

function drawMarkers(items) {
  const next = new Set();
  for (const item of items) {
    next.add(item.id);
    const signature = JSON.stringify(item);
    const current = markers.get(item.id);
    if (current?.signature === signature) continue;
    current?.marker.remove();
    const element = document.createElement(item.action ? 'button' : 'div');
    element.className = `wayra-marker ${item.kind ?? ''}`;
    element.title = item.title;
    element.setAttribute('aria-label', item.title);
    if (item.glyph) element.append(webIcon(iconFromGlyph(item.glyph), 18));
    if (item.action) element.addEventListener('click', event => {
      event.stopPropagation();
      send({ type: 'marker', id: item.id });
    });
    const marker = new globalThis.maplibregl.Marker({ element }).setLngLat(item.point).addTo(map);
    markers.set(item.id, { marker, signature });
  }
  for (const [id, { marker }] of markers) {
    if (next.has(id)) continue;
    marker.remove();
    markers.delete(id);
  }
}

function applyPayload(next) {
  payload = next;
  if (!map?.getSource('wayra-lines')) return;
  drawMarkers(next.markers ?? []);
  if (!next.camera) cameraId = undefined;
  if (next.camera && cameraId !== next.camera.id) {
    const { id, points } = next.camera;
    cameraId = id;
    if (points.length === 1) map.jumpTo({ center: points[0], zoom: 15 });
    else if (points.length > 1) {
      const bounds = new globalThis.maplibregl.LngLatBounds();
      points.forEach(point => bounds.extend(point));
      map.fitBounds(bounds, { padding: 48, maxZoom: 17, duration: 0 });
    }
  }
  if (walkId !== next.walk?.id) {
    walking = [];
    walkId = next.walk?.id;
    if (next.walk) {
      const { id, segments } = next.walk;
      calculateWalkingPaths(map, segments, () => walkId === id).catch(() => []).then(paths => {
        if (walkId !== id) return;
        walking = paths.filter(path => path?.coordinates.length >= 2)
          .map(path => ({ points: path.coordinates, color: palette.walk, dashed: true }));
        drawLines();
        send({ type: 'walk', id, meters: segments.map((_, index) => paths[index]?.meters ?? null) });
      });
    }
  }
  drawLines();
}

window.updateWayraMap = applyPayload;
window.addEventListener('message', event => {
  if (event.source !== window.parent || window.parent === window || !event.data?.wayraUpdate) return;
  parentOrigin = event.origin;
  applyPayload(event.data.wayraUpdate);
});

function paintMap() {
  for (const layer of map.getStyle().layers) {
    const { id, type } = layer;
    const source = layer['source-layer'];
    if (type === 'background') map.setPaintProperty(id, 'background-color', palette.ground);
    if (type === 'fill' && ['landuse', 'landcover', 'park'].includes(source)) {
      const green = source === 'park' || /wood|grass|pitch|cemetery/.test(id);
      map.setPaintProperty(id, 'fill-color', green ? palette.park : palette.block);
    }
    if (id === 'building') map.setPaintProperty(id, 'fill-color', palette.building);
    if (id === 'building-3d') map.setLayoutProperty(id, 'visibility', 'none');
    if (source === 'water' && type === 'fill') map.setPaintProperty(id, 'fill-color', palette.water);
    if (source === 'waterway' && type === 'line') map.setPaintProperty(id, 'line-color', palette.water);
    if (source === 'transportation' && type === 'line' && !id.includes('rail')) {
      const color = id.endsWith('_casing') ? palette.casing
        : /trunk|motorway/.test(id) ? palette.avenue : palette.street;
      map.setPaintProperty(id, 'line-color', color);
    }
    if (type === 'symbol' && layer.layout?.['text-field']) {
      map.setPaintProperty(id, 'text-color', palette.label);
      map.setPaintProperty(id, 'text-halo-color', palette.ground);
    }
  }
}

try {
  map = new globalThis.maplibregl.Map({
    container: 'map', center: cochabambaCenter, zoom: 14.5,
    style: 'https://tiles.openfreemap.org/styles/liberty', attributionControl: { compact: true },
    locale: {
      'Map.Title': 'Mapa',
      'AttributionControl.ToggleAttribution': 'Mostrar atribución del mapa',
      'NavigationControl.ZoomIn': 'Acercar mapa',
      'NavigationControl.ZoomOut': 'Alejar mapa',
    },
    dragRotate: false, pitchWithRotate: false,
  });
  const loadTimeout = setTimeout(displayError, 12000);
  map.addControl(new globalThis.maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  map.once('style.load', paintMap);
  map.touchZoomRotate.disableRotation();
  map.on('click', ({ lngLat }) => {
    if (payload?.picking) send({ type: 'pick', point: [lngLat.wrap().lng, lngLat.lat] });
  });
  map.once('load', () => {
    clearTimeout(loadTimeout);
    status.hidden = true;
    map.addSource('wayra-lines', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    for (const dashed of [false, true]) {
      map.addLayer({ id: dashed ? 'walking' : 'transit', type: 'line', source: 'wayra-lines',
        filter: ['==', ['get', 'dashed'], dashed], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': dashed ? 4 : 6, ...(dashed ? { 'line-dasharray': [0.25, 1.5] } : {}) },
      });
    }
    if (payload) applyPayload(payload);
    send({ type: 'ready' });
  });
} catch {
  displayError();
}
