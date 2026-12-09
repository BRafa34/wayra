import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';

import { downloadMapStreets } from './map-streets.js';

const directory = new URL('../data/', import.meta.url);
const file = new URL('calles-liberty-cercado.json', directory);
const initialFile = new URL('../geo/calles-iniciales.json', import.meta.url);

export async function refreshStreetCatalog() {
  const catalog = await downloadMapStreets();
  await mkdir(directory, { recursive: true });
  const temporary = new URL(`calles-${randomUUID()}.tmp`, directory);
  try {
    await writeFile(temporary, JSON.stringify(catalog));
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
  return catalog;
}

let snapshot;
let update;

export async function loadStreetCatalog() {
  if (!snapshot) {
    snapshot = readFile(file, 'utf8').then(JSON.parse).catch(async error => {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
      const initial = JSON.parse(await readFile(initialFile, 'utf8'));
      if (!update) {
        update = refreshStreetCatalog().then(catalog => { snapshot = Promise.resolve(catalog); })
          .catch(error => console.warn('Se usa el catálogo incluido de Cercado.', error.cause?.code || error.message));
      }
      return initial;
    });
  }
  return snapshot;
}
