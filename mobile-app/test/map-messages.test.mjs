import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMapMessageSource } from '../components/MapMessages.js';

test('Android acepta el origen del mapa y la URL completa de la vista web anterior', () => {
  const mapUrl = 'http://192.168.0.10:3000/wayra-map/';
  assert.equal(isMapMessageSource('http://192.168.0.10:3000', mapUrl, true), true);
  assert.equal(isMapMessageSource('http://192.168.0.10:3000/', mapUrl, true), true);
  assert.equal(isMapMessageSource(mapUrl, mapUrl, true), true);
  assert.equal(isMapMessageSource('https://wayra.example', 'https://wayra.example:443/wayra-map/', true), true);
});

test('el puente rechaza otras páginas y respeta la URL completa en iOS', () => {
  const mapUrl = 'http://192.168.0.10:3000/wayra-map/';
  assert.equal(isMapMessageSource('http://192.168.0.10:3001', mapUrl, true), false);
  assert.equal(isMapMessageSource('http://192.168.0.10:3000/otra-pagina', mapUrl, true), false);
  assert.equal(isMapMessageSource('http://192.168.0.10:3000', mapUrl, false), false);
  assert.equal(isMapMessageSource(mapUrl, mapUrl, false), true);
});
