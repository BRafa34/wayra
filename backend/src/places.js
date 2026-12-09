import { createHash } from 'node:crypto';
import { Router, json } from 'express';

const icons = new Set(['general', 'casa', 'estudios', 'trabajo', 'compras', 'parque']);
const samplePlaces = new Set(['home', 'work', 'jorge', 'university']);
const placeFields = `lugar_id::text AS id, nombre AS name, direccion AS address, icono AS icon,
  CASE WHEN latitud IS NOT NULL THEN json_build_array(longitud, latitud) END AS position`;

function placeDetails(value) {
  const name = typeof value?.name === 'string' ? value.name.trim() : '';
  const address = typeof value?.address === 'string' ? value.address.trim() : '';
  const { position = null, icon = 'general' } = value ?? {};
  if (!name || name.length > 80 || !address || address.length > 180 || !icons.has(icon)) return null;
  if (position !== null && (!Array.isArray(position) || position.length !== 2 ||
    !position.every(Number.isFinite) || Math.abs(position[0]) > 180 || Math.abs(position[1]) > 90)) return null;
  return { name, address, icon, longitude: position?.[0] ?? null, latitude: position?.[1] ?? null };
}

function placeId(value) {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

export function placesRoutes(db, getSession) {
  const router = Router();
  router.use('/lugares', async (req, res, next) => {
    const session = await getSession(db, req);
    if (!session) return res.status(401).json({ error: 'La sesión no está activa.' });
    res.locals.accountId = session.cuenta.id;
    next();
  });
  router.use('/lugares', json({ limit: '96kb' }));

  router.get('/lugares', async (req, res) => {
    const { rows } = await db.query(`SELECT ${placeFields} FROM lugar_guardado
      WHERE cuenta_id = $1 ORDER BY lugar_id`, [res.locals.accountId]);
    res.json({ lugares: rows });
  });

  router.post('/lugares', async (req, res) => {
    const details = placeDetails(req.body);
    if (!details) return res.status(400).json({ error: 'Verifica el nombre, la referencia, el icono y el punto del lugar.' });
    const { name, address, longitude, latitude, icon } = details;
    const { rows: [lugar] } = await db.query(`INSERT INTO lugar_guardado (cuenta_id, nombre, direccion, longitud, latitud, icono)
      VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${placeFields}`,
    [res.locals.accountId, name, address, longitude, latitude, icon]);
    res.status(201).json({ lugar });
  });

  router.post('/lugares/actualizar', async (req, res) => {
    const id = req.body?.id;
    const details = placeDetails(req.body);
    if (!placeId(id) || !details) return res.status(400).json({ error: 'Verifica los datos del lugar.' });
    const { name, address, longitude, latitude, icon } = details;
    const { rows: [lugar] } = await db.query(`UPDATE lugar_guardado SET nombre = $3, direccion = $4,
      longitud = $5, latitud = $6, icono = $7 WHERE cuenta_id = $1 AND lugar_id = $2 RETURNING ${placeFields}`,
    [res.locals.accountId, id, name, address, longitude, latitude, icon]);
    if (!lugar) return res.status(404).json({ error: 'Este lugar ya no está guardado.' });
    res.json({ lugar });
  });

  router.post('/lugares/eliminar', async (req, res) => {
    if (!placeId(req.body?.id)) return res.status(400).json({ error: 'El lugar no es válido.' });
    await db.query('DELETE FROM lugar_guardado WHERE cuenta_id = $1 AND lugar_id = $2', [res.locals.accountId, req.body.id]);
    res.status(204).end();
  });

  router.post('/lugares/importar', async (req, res) => {
    const { lugares } = req.body ?? {};
    if (!Array.isArray(lugares) || lugares.length > 100) return res.status(400).json({ error: 'Lista local inválida.' });
    const places = new Map();
    for (const place of lugares) {
      const details = placeDetails(place);
      if (!details || typeof place.id !== 'string' || !place.id || place.id.length > 100) {
        return res.status(400).json({ error: 'Hay un lugar local con datos inválidos.' });
      }
      // Los ejemplos tenían los mismos IDs en todos los dispositivos. Conserva las
      // versiones que se editaron por separado y unifica las coordenadas de muestra.
      const key = samplePlaces.has(place.id) ? place.id + ':' + createHash('sha256').update(JSON.stringify([
        details.name, details.address, details.icon, details.longitude?.toFixed(4), details.latitude?.toFixed(4),
      ])).digest('hex') : place.id;
      places.set(key, { ...details, key });
    }
    await db.query(`WITH datos AS (
      SELECT * FROM jsonb_to_recordset($2::jsonb)
        AS d(key text, name text, address text, longitude numeric, latitude numeric, icon text)
    ), importados AS (
      INSERT INTO lugar_guardado_importado (cuenta_id, clave_local)
        SELECT $1, key FROM datos ORDER BY key ON CONFLICT DO NOTHING RETURNING clave_local
    ) INSERT INTO lugar_guardado (cuenta_id, nombre, direccion, longitud, latitud, icono)
      SELECT $1, name, address, longitude, latitude, icon FROM datos JOIN importados ON clave_local = key`,
    [res.locals.accountId, JSON.stringify([...places.values()])]);
    res.status(204).end();
  });

  return router;
}
