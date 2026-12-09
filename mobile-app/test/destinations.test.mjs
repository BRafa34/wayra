import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canSearchStreets, defaultPickerPlaces, filterSavedPlaces, queueStreetSearch, searchStreetCatalog, stopsForPicker, streetCatalogPath, suggestDestinations } from '../map/destinations.mjs';

const point = [-66.15, -17.39];
const way = (name, area = '', aliases = []) => ({ name, area, aliases, mapHint: point });

test('el selector conserva las coordenadas publicadas de las paradas y separa los lugares de la cuenta', () => {
  const stops = stopsForPicker([
    { codigo: '121', coordenadas: [point], paradas: [[0, 'Plaza Colón'], [9, 'Sin coordenadas']] },
    { codigo: '14', coordenadas: [[-66.17, -17.4]], paradas: [[0, 'Plaza Colon']] },
  ]);
  assert.deepEqual(stops, [{ name: 'Plaza Colón', position: point, address: 'Línea 121' }]);
  assert.deepEqual(defaultPickerPlaces(stops).filter(place => place.name === 'Plaza Colón'), stops);
  const saved = [{ id: '1', name: 'Casa', address: 'Av. América', position: point }];
  assert.deepEqual(filterSavedPlaces('casa america', saved), saved);
  assert.deepEqual(filterSavedPlaces('plaza colon', saved), []);
});

test('busca en el catálogo completo y reconoce un nombre corto sin tildes', () => {
  const avenues = Array.from({ length: 45 }, (_, index) => way('Avenida Primera ' + index));
  const index = [...avenues, way('Calle San Martín'), way('Avenida General José de San Martín'), way('Calle Caigua', 'Valle Hermoso', ['Pasaje Norte'])];
  assert.equal(canSearchStreets('av'), false);
  assert.equal(searchStreetCatalog('Av.San Martin', index)[0].name, 'Avenida General José de San Martín');
  assert.equal(searchStreetCatalog('pasaje nor', index)[0].name, 'Calle Caigua');
  const [street] = searchStreetCatalog('caig', index);
  assert.equal(street.address, 'Valle Hermoso · Cochabamba');
  assert.deepEqual(street.mapHint, point);
  assert.equal(street.position, undefined);
});

test('descarga el catálogo una vez y conserva los lugares guardados', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    streets: [way('Avenida América', 'Zona norte'), way('Avenida América', 'Zona norte'), way('Avenida América', 'Queru Queru')],
  }));
  const search = name => new Promise(resolve => { queueStreetSearch(name, resolve); });
  const [result, second] = await Promise.all([search('Av. Amé'), search('america')]);
  assert.equal(fetch.mock.calls.length, 1);
  assert.equal(fetch.mock.calls[0].arguments[0], streetCatalogPath);
  assert.equal(result.failed, false);
  assert.deepEqual(result.streets, second.streets);
  const saved = { id: '1', name: 'Casa', address: 'Av. América', position: point };
  const suggestions = suggestDestinations('Av. Amé', [saved], result.streets);
  assert.equal(suggestions[0], saved);
  assert.deepEqual(suggestions.slice(1).map(place => place.address), ['Zona norte · Cochabamba', 'Queru Queru · Cochabamba']);
});
