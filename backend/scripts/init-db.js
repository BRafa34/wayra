import { createPool } from '../src/db.js';
import { migrateDatabase } from '../src/migrations.js';

const pool = createPool();
try {
  await migrateDatabase(pool);
  console.log('Esquema y migraciones de Wayra preparados.');
} catch (error) {
  console.error('No se pudo inicializar la base de datos.', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
