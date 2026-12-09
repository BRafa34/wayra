import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mappedTripPlan } from '../map/planner.mjs';

function recorrido(coordenadas, paradas, codigo = '1') {
  return { codigo, coordenadas, paradas, demostracion: true };
}

test('ofrece A → B y exige un trazado de vuelta para viajar de B a A', () => {
  const A = [0, 0];
  const B = [0.02, 0];
  const ida = recorrido([A, B], [[0, 'A'], [1, 'B']]);

  assert.deepEqual(mappedTripPlan([ida], A, B)?.segments.transit, [A, B]);
  assert.equal(mappedTripPlan([ida], B, A), null);

  const vuelta = recorrido([B, A], [[0, 'B'], [1, 'A']]);
  assert.deepEqual(mappedTripPlan([ida, vuelta], B, A)?.segments.transit, [B, A]);
});

test('en un circuito cruza el cierre en el sentido registrado', () => {
  const A = [0, 0];
  const B = [0.01, 0];
  const C = [0.01, 0.01];
  const D = [0, 0.01];
  const circular = recorrido([A, B, C, D, A], [[0, 'A'], [1, 'B'], [2, 'C'], [3, 'D']]);

  const viaje = mappedTripPlan([circular], D, B);
  assert.deepEqual(viaje?.segments.transit, [D, A, B]);
  assert.equal(viaje?.rideMinutes, 9);
});

test('elige la aparición de la parada que precede al destino al cruzarse el recorrido', () => {
  const origen = [0, 0];
  const centro = [0.0001, 0];
  const destino = [0.02, 0];
  const regreso = [0.02, 0.01];
  const cruce = recorrido(
    [centro, destino, regreso, origen, [-0.02, 0]],
    [[0, 'Cruce de ida'], [1, 'Destino'], [3, 'Cruce de vuelta']],
  );

  const viaje = mappedTripPlan([cruce], origen, destino);
  assert.equal(viaje?.walk, 'Hasta la parada de prueba Cruce de ida');
  assert.deepEqual(viaje?.segments.transit, [centro, destino]);
});

test('resuelve dos apariciones exactas de la misma parada sin cambiar el orden del trazo', () => {
  const A = [0, 0];
  const B = [0.02, 0];
  const C = [0.04, 0];
  const D = [0.04, 0.02];
  const compartido = recorrido([A, B, C, B, D], [[0, 'A'], [1, 'B ida'], [2, 'C'], [3, 'B vuelta'], [4, 'D']]);

  assert.deepEqual(mappedTripPlan([compartido], B, C)?.segments.transit, [B, C]);
  assert.deepEqual(mappedTripPlan([compartido], B, D)?.segments.transit, [B, D]);
});
