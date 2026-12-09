import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

export const libertyUrl = 'https://tiles.openfreemap.org/styles/liberty';
const boundary = JSON.parse(await readFile(new URL('../geo/cercado.geojson', import.meta.url), 'utf8')).geometry.coordinates;

function inside([x, y], rings) {
  let contained = false;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = ring[i - 1], [c, d] = ring[i];
      if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) contained = !contained;
    }
  }
  return contained;
}

// Recorta también segmentos que entran y salen del municipio sin tener un vértice dentro.
export function pointOnStreet(line, rings = boundary) {
  for (const point of line) if (inside(point, rings)) return point;
  for (let i = 1; i < line.length; i++) {
    const [x, y] = line[i - 1];
    const dx = line[i][0] - x, dy = line[i][1] - y;
    const cuts = [0, 1];
    for (const ring of rings) {
      for (let j = 1; j < ring.length; j++) {
        const [a, b] = ring[j - 1], ex = ring[j][0] - a, ey = ring[j][1] - b;
        const det = dx * ey - dy * ex;
        if (!det) continue;
        const t = ((a - x) * ey - (b - y) * ex) / det;
        const u = ((a - x) * dy - (b - y) * dx) / det;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
      }
    }
    cuts.sort((a, b) => a - b);
    for (let j = 1; j < cuts.length; j++) {
      const t = (cuts[j] + cuts[j - 1]) / 2;
      const point = [x + t * dx, y + t * dy];
      if (inside(point, rings)) return point;
    }
  }
  return null;
}

function tilesForBoundary(z) {
  const scale = 2 ** z;
  const points = boundary[0].map(([lon, lat]) => [
    Math.floor((lon + 180) / 360 * scale),
    Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * scale),
  ]);
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const tiles = [];
  const lon = x => x / scale * 360 - 180;
  const lat = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / scale))) * 180 / Math.PI;
  for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const corners = [[lon(x), lat(y)], [lon(x + 1), lat(y)], [lon(x + 1), lat(y + 1)], [lon(x), lat(y + 1)]];
      if (points.some(([px, py]) => px === x && py === y) || pointOnStreet([...corners, corners[0]])) tiles.push([x, y]);
    }
  }
  return tiles;
}

async function get(url) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (response.ok) return response;
    if (attempt >= 2 || (response.status !== 429 && response.status < 500)) throw new Error(`HTTP ${response.status} al descargar ${url}`);
    await response.body?.cancel();
    const seconds = Math.min(30, Number(response.headers.get('Retry-After')) || 2 ** attempt);
    await new Promise(resolve => setTimeout(resolve, seconds * 1000));
  }
}

export async function downloadMapStreets() {
  const style = await (await get(libertyUrl)).json();
  const absolute = url => new URL(url, libertyUrl).href.replace(/%7B/gi, '{').replace(/%7D/gi, '}');
  if (style.glyphs) style.glyphs = absolute(style.glyphs);
  if (typeof style.sprite === 'string') style.sprite = absolute(style.sprite);
  if (Array.isArray(style.sprite)) style.sprite = style.sprite.map(sprite => ({ ...sprite, url: absolute(sprite.url) }));
  const labels = style.layers.filter(layer => layer['source-layer'] === 'transportation_name' && layer.type === 'symbol');
  if (!labels.length) throw new Error('Liberty no contiene la capa de nombres de vías.');
  const source = style.sources[labels[0].source];
  const metadata = source.url ? await (await get(new URL(source.url, libertyUrl))).json() : source;
  const templates = metadata.tiles?.map(url => new URL(url, source.url ? absolute(source.url) : libertyUrl).href.replace(/%7B/gi, '{').replace(/%7D/gi, '}'));
  const template = templates?.[0], zoom = metadata.maxzoom;
  if (!template?.includes('{x}') || !Number.isInteger(zoom) || zoom < 12 || zoom > 16) throw new Error('Metadatos de mosaicos incompatibles.');
  // El mapa usa el mismo conjunto de mosaicos y el mismo nombre principal que el índice.
  delete source.url;
  Object.assign(source, { tiles: templates, maxzoom: zoom, attribution: metadata.attribution });
  for (const label of labels) {
    const field = JSON.stringify(label.layout?.['text-field'] ?? '');
    if (field.includes('name')) label.layout['text-field'] = ['coalesce', ['get', 'name'], ['get', 'name:latin'], ['get', 'name_en']];
  }
  const [{ default: vectorTile }, { default: Pbf }] = await Promise.all([import('../vendor/map-readers/vector-tile/index.js'), import('../vendor/map-readers/pbf/index.js')]);
  const tiles = tilesForBoundary(zoom);
  const streets = [];
  let next = 0;
  async function worker() {
    while (next < tiles.length) {
      const [x, y] = tiles[next++];
      const url = template.replace('{z}', zoom).replace('{x}', x).replace('{y}', y);
      const response = await get(url);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length) continue;
      const data = bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes;
      const layer = new vectorTile.VectorTile(new Pbf(data)).layers.transportation_name;
      for (let i = 0; i < (layer?.length ?? 0); i++) {
        const feature = layer.feature(i);
        if (feature.type !== 2) continue;
        const p = feature.properties;
        if (['rail', 'transit', 'aerialway', 'ferry'].includes(p.class)) continue;
        const name = p.name || p['name:latin'] || p.name_en;
        if (!name) continue;
        const geometry = feature.toGeoJSON(x, y, zoom).geometry;
        const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
        for (const line of lines) {
          const point = pointOnStreet(line);
          if (!point) continue;
          const aliases = [...new Set([p['name:es'], p['name:latin'], p.name_en].filter(v => v && v !== name))];
          streets.push({ name, aliases, area: '', mapHint: point.map(v => +v.toFixed(7)) });
          break;
        }
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  if (!streets.length) throw new Error('Los mosaicos no devolvieron calles de Cercado.');
  streets.sort((a, b) => a.name.localeCompare(b.name, 'es') || a.mapHint[0] - b.mapHint[0] || a.mapHint[1] - b.mapHint[1]);
  return { streets, style, tileCount: tiles.length, source: template };
}
