import { refreshStreetCatalog } from '../src/street-catalog.js';

try {
  const { streets } = await refreshStreetCatalog();
  console.log(`Catálogo actualizado con ${streets.length} tramos de vías con nombre.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
