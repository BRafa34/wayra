import { readFile, readdir } from 'node:fs/promises';

const database = new URL('../../database/', import.meta.url);
const migrations = new URL('migrations/', database);

export async function migrateDatabase(pool) {
  const files = (await readdir(migrations)).filter((name) => /^\d{3}_.+\.sql$/u.test(name)).sort();
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(502614107)');
    const { rows: [{ existe }] } = await client.query(`
      SELECT to_regclass(format('%I.cuenta', current_schema())) IS NOT NULL AS existe
    `);
    if (!existe) await client.query(await readFile(new URL('schema.sql', database), 'utf8'));

    await client.query(`
      CREATE TABLE IF NOT EXISTS migracion_wayra (
        archivo TEXT PRIMARY KEY,
        aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    for (const file of files) {
      const applied = await client.query('SELECT 1 FROM migracion_wayra WHERE archivo = $1', [file]);
      if (applied.rowCount) continue;

      const sql = await readFile(new URL(file, migrations), 'utf8');
      // Las primeras migraciones incluyen su propio BEGIN y COMMIT.
      const statements = sql.replace(/^\s*BEGIN;/iu, '').replace(/COMMIT;\s*$/iu, '');
      await client.query('BEGIN');
      await client.query(statements);
      await client.query('INSERT INTO migracion_wayra (archivo) VALUES ($1)', [file]);
      await client.query('COMMIT');
    }
  } finally {
    // Cierra la sesión para liberar el bloqueo y revertir cualquier transacción fallida.
    client.release(true);
  }
}
