import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { pointOnStreet } from '../src/map-streets.js';
import { searchStreetCatalog } from '../../mobile-app/map/destinations.mjs';

test('el catálogo incluido encuentra avenidas reales y todas sus referencias están en Cercado', async () => {
  const { streets } = JSON.parse(await readFile(new URL('../geo/calles-iniciales.json', import.meta.url)));
  assert.ok(streets.length > 3000);
  for (const street of streets) assert.deepEqual(pointOnStreet([street.mapHint]), street.mapHint);
  const result = searchStreetCatalog('av san martin', streets);
  assert.ok(result.some(place => place.name === 'Avenida General José de San Martín'));
});

test('recorta tramos en el límite y excluye huecos del municipio', () => {
  const square = (a, b) => [[a,a], [b,a], [b,b], [a,b], [a,a]];
  const rings = [square(0, 5), square(2, 3)];
  assert.equal(pointOnStreet([[-2, 2], [-1, 2]], rings), null);
  assert.equal(pointOnStreet([[2.5, 2.5]], rings), null);
  assert.deepEqual(pointOnStreet([[-1,1], [6,1]], rings), [2.5, 1]);
});
