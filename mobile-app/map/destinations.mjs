/** @typedef {import('./planner.mjs').Point} Point */
/** @typedef {{name: string, address?: string, position?: Point | null, mapHint?: Point, id?: string, icon?: string, source?: 'openstreetmap'}} Destination */
/** @typedef {{streets: Destination[], failed: boolean}} StreetSearch */
/** @typedef {{name: string, aliases: string[], area: string, mapHint: Point}} Street */

/** @type {Point} */
export const cochabambaCenter = [-66.1558, -17.3880];
/** @type {Destination[]} */
export const demoDestinations = [
  // Referencias cartográficas contrastadas con OpenStreetMap y la Tabla D3 de SDSN Bolivia.
  { name: 'Plaza 14 de Septiembre', address: 'Centro · Cochabamba', position: [-66.15693, -17.39381] },
  { name: 'Terminal de Buses de Cochabamba', address: 'Av. Ayacucho · Cochabamba', position: [-66.15801, -17.40237] },
  { name: 'Aeropuerto Jorge Wilstermann', address: 'Terminal de pasajeros · Cochabamba', position: [-66.17898, -17.41439] },
  { name: 'Plaza Colón', address: 'Centro · Cochabamba', position: cochabambaCenter },
  { name: 'Universidad Mayor de San Simón', address: 'Campus central · Cochabamba', position: [-66.14572, -17.39375] },
  { name: 'Estadio Félix Capriles', address: 'Cochabamba', position: [-66.16284, -17.37992] },
  { name: 'Mercado La Cancha', address: 'Av. Ayacucho · Cochabamba', position: [-66.15630, -17.40602] },
];

/** @param {string} value */
function normalizeDestination(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\bav(?:da)?(?:\.\s*|\s+)/g, 'avenida ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** @param {string} value */
function streetName(value) {
  return normalizeDestination(value).replace(/^(?:av|avda|avenida|calle|pasaje|pje)(?:\s+|$)/, '');
}

/** @param {string} query */
export function canSearchStreets(query) {
  const name = streetName(query);
  return name.length > 0;
}

/** @param {string} query @param {Destination[]} savedPlaces @param {Destination[]} [streets] */
export function suggestDestinations(query, savedPlaces, streets = []) {
  const search = normalizeDestination(query);
  if (!search) return [];

  const words = search.split(' ');
  const seen = new Set();
  const local = [...savedPlaces, ...demoDestinations].flatMap((place) => {
    const name = normalizeDestination(place.name);
    const address = normalizeDestination(place.address || '');
    const key = `${name}:${address}`;
    if (seen.has(key) || !words.every((word) => `${name} ${address}`.includes(word))) return [];
    seen.add(key);
    const rank = name === search ? 0 : name.startsWith(search) ? 1 : name.includes(search) ? 2 : 3;
    return [{ place, rank }];
  }).sort((a, b) => a.rank - b.rank).map(({ place }) => place);
  return [...local.slice(0, streets.length ? 3 : 8), ...streets].slice(0, 8);
}

/** @param {Iterable<Pick<import('../data/Routes').CatalogRoute, 'codigo' | 'coordenadas' | 'paradas'>>} routes */
export function stopsForPicker(routes) {
  const stops = new Map();
  for (const route of routes) {
    for (const [index, name] of route.paradas ?? []) {
      const position = route.coordenadas[index];
      const key = normalizeDestination(name);
      if (key && position && !stops.has(key)) stops.set(key, { name, position, address: 'Línea ' + route.codigo });
    }
  }
  return /** @type {Destination[]} */ ([...stops.values()]);
}

/** @param {Destination[]} stops */
export function defaultPickerPlaces(stops) {
  const places = new Map();
  for (const place of [...stops, ...demoDestinations]) {
    const key = normalizeDestination(place.name);
    if (!places.has(key)) places.set(key, place);
  }
  return [...places.values()].slice(0, 8);
}

/** @param {string} query @param {Destination[]} savedPlaces */
export function filterSavedPlaces(query, savedPlaces) {
  const words = normalizeDestination(query).split(' ');
  return savedPlaces.filter(place => {
    const text = normalizeDestination(place.name + ' ' + (place.address ?? ''));
    return words.every(word => text.includes(word));
  });
}

export const streetCatalogPath = '/wayra-map/calles.json';
/** @type {Map<string, Promise<Street[]>>} */
const catalogs = new Map();

/** @param {string} query @param {(result: StreetSearch) => void} onResult @param {string} [catalogUrl] */
export function queueStreetSearch(query, onResult, catalogUrl = streetCatalogPath) {
  let active = true;
  if (!catalogs.has(catalogUrl)) {
    catalogs.set(catalogUrl, fetchCatalog(catalogUrl).catch(error => {
      catalogs.delete(catalogUrl);
      throw error;
    }));
  }
  catalogs.get(catalogUrl)?.then(
    catalog => { if (active) onResult({ streets: searchStreetCatalog(query, catalog), failed: false }); },
    () => { if (active) onResult({ streets: [], failed: true }); },
  );
  return () => { active = false; };
}

/** @param {string} url @returns {Promise<Street[]>} */
async function fetchCatalog(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 125000);
  try {
    const response = await fetch(url, { credentials: 'omit', signal: controller.signal });
    if (!response.ok) throw new Error('No se pudo cargar el catálogo de calles.');
    const { streets } = await response.json();
    if (!Array.isArray(streets) || !streets.length) throw new Error('El catálogo de calles está vacío.');
    return streets;
  } finally {
    clearTimeout(timeout);
  }
}

/** @type {WeakMap<Street[], {street: Street, names: {full: string, core: string, parts: string[]}[]}[]>} */
const searchIndexes = new WeakMap();

/** @param {Street[]} streets */
function indexStreets(streets) {
  let index = searchIndexes.get(streets);
  if (!index) {
    index = streets.map(street => ({
      street,
      names: [street.name, ...street.aliases].map(name => {
        const core = streetName(name);
        return { full: normalizeDestination(name), core, parts: core.split(' ') };
      }),
    }));
    searchIndexes.set(streets, index);
  }
  return index;
}

/** @param {string} query @param {Street[]} streets @returns {Destination[]} */
export function searchStreetCatalog(query, streets) {
  const search = streetName(query);
  if (!canSearchStreets(query)) return [];
  const words = search.split(' ');
  const normalizedQuery = normalizeDestination(query);
  const type = normalizedQuery === search ? '' : normalizedQuery.split(' ')[0];
  const matches = [];
  for (const { street, names } of indexStreets(streets)) {
    let rank = Infinity;
    for (const { full, core, parts } of names) {
      if (full === normalizedQuery) { rank = -1; break; }
      if (!words.every(word => parts.some(part => part.startsWith(word)))) continue;
      const typePenalty = type && !full.startsWith(`${type} `) ? 4 : 0;
      const score = core === search ? 0 : core.startsWith(search) ? 1 : core.includes(search) ? 2 : 3;
      rank = Math.min(rank, typePenalty + score);
    }
    if (Number.isFinite(rank)) matches.push({ street, rank });
  }
  matches.sort((a, b) => a.rank - b.rank || a.street.name.localeCompare(b.street.name, 'es'));

  /** @type {Destination[]} */
  const results = [];
  for (const { street } of matches) {
    const { name, area, mapHint } = street;
    const address = area ? `${area} · Cochabamba` : 'Cochabamba';
    if (results.some(place => place.name === name && place.address === address &&
      place.mapHint?.every((coordinate, index) => Math.abs(coordinate - mapHint[index]) < 0.006))) continue;
    results.push({ name, address, mapHint, source: 'openstreetmap' });
    if (results.length === 8) break;
  }
  return results;
}
