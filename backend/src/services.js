import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Router, json } from 'express';
import { operationalOrganization, requiredText } from './accounts.js';
import { vehicleDriverRole } from './drivers.js';

const eligibleDriver = `conductor.estado = 'activo' AND vehiculo.estado = 'activo'
  AND EXISTS (SELECT 1 FROM organizacion WHERE organizacion_id = vehiculo.organizacion_id AND ${operationalOrganization})
  AND ${vehicleDriverRole}`;
const serviceInfo = `servicio.servicio_id::text AS id, servicio.recorrido_id::text AS "recorridoId",
  ruta.nombre, ruta.codigo, recorrido.sentido, recorrido.origen, recorrido.destino`;
const maxAgeMs = 90_000;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const qrPattern = /^WAYRA-DEMO:([a-f0-9]{32})$/u;

export class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validId(value) {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/u.test(value) && BigInt(value) <= 9223372036854775807n;
}

function validTripPoint(value) {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
    && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function demoWallet(db, account) {
  await db.query('INSERT INTO monedero_digital(cuenta_id) VALUES ($1) ON CONFLICT (cuenta_id) DO NOTHING', [account]);
  const {rows:[wallet]} = await db.query('SELECT monedero_id,estado FROM monedero_digital WHERE cuenta_id=$1 FOR UPDATE', [account]);
  if (wallet.estado !== 'activo') throw new ServiceError(403, 'El monedero de prueba está bloqueado.');
  return wallet.monedero_id;
}

async function walletBalance(db, account) {
  const {rows:[{saldo}]} = await db.query(`
    SELECT COALESCE(sum(monto * signo),0)::float8 AS saldo
    FROM movimiento_monedero JOIN monedero_digital USING(monedero_id)
    WHERE cuenta_id=$1 AND monedero_digital.estado='activo'
  `, [account]);
  return saldo;
}

function position(body) {
  const { latitud, longitud } = body ?? {};
  if (typeof latitud !== 'number' || Math.abs(latitud) > 90 || !Number.isFinite(latitud) ||
      typeof longitud !== 'number' || Math.abs(longitud) > 180 || !Number.isFinite(longitud)) {
    throw new ServiceError(400, 'La ubicaciÃ³n no es vÃ¡lida.');
  }
  return [Number(latitud.toFixed(3)), Number(longitud.toFixed(3))];
}

async function vehicleFor(db, accountId, lock = false) {
  const { rows: [vehicle] } = await db.query(`
    SELECT vehiculo_id, organizacion_id, conductor_id FROM vehiculo JOIN conductor USING (conductor_id)
    WHERE conductor.cuenta_id = $1 AND ${eligibleDriver}
    ${lock ? 'FOR UPDATE OF vehiculo' : ''}
  `, [accountId]);
  if (!vehicle) throw new ServiceError(403, 'Tu cuenta necesita un conductor y un vehÃ­culo activos.');
  return vehicle;
}

async function currentService(db, vehicleId, lock = false) {
  const { rows: [service] } = await db.query(`
    SELECT ${serviceInfo}, servicio.conductor_id AS "conductorId"
    FROM servicio JOIN recorrido USING (recorrido_id) JOIN ruta USING (ruta_id)
    JOIN vehiculo ON vehiculo.vehiculo_id = servicio.vehiculo_id AND vehiculo.organizacion_id = ruta.organizacion_id
    WHERE servicio.vehiculo_id = $1 AND servicio.estado = 'en_curso' ${lock ? 'FOR UPDATE OF servicio' : ''}
  `, [vehicleId]);
  return service ?? null;
}

function serviceForClient(service, driverId) {
  if (!service || service.conductorId !== driverId) return null;
  const { conductorId, ...response } = service;
  return response;
}

async function authenticated(db, sessionFor, req, lock = false) {
  const session = await sessionFor(db, req, lock);
  if (!session) throw new ServiceError(401, 'La sesiÃ³n no estÃ¡ activa.');
  return session.cuenta.id;
}

async function transaction(db, run) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function handle(run) {
  return async (req, res) => {
    try {
      await run(req, res);
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error;
      res.status(error.status).json({ error: error.message });
    }
  };
}

export async function readRouteCatalog(db) {
  const { rows } = await db.query(`
    WITH principales AS (
      SELECT DISTINCT ON (ruta_id) ruta_id, recorrido_id, origen, destino, es_demo FROM recorrido
      WHERE estado = 'activo'
      ORDER BY ruta_id, (variante = 'principal') DESC, recorrido_id
    ), trazados AS (
      SELECT recorrido_id,
        jsonb_agg(jsonb_build_array(longitud, latitud) ORDER BY orden) AS coordenadas,
        COALESCE(jsonb_agg(jsonb_build_array(indice, nombre) ORDER BY orden)
          FILTER (WHERE nombre IS NOT NULL), '[]'::jsonb) AS paradas
      FROM (
        SELECT recorrido_id, orden, longitud, latitud,
          (row_number() OVER (PARTITION BY recorrido_id ORDER BY orden) - 1)::int AS indice,
          COALESCE(parada_recorrido.nombre, CASE WHEN recorrido.es_demo THEN parada.nombre END) AS nombre
        FROM punto_trazado JOIN recorrido USING (recorrido_id)
        LEFT JOIN parada_demostracion parada USING (punto_trazado_id)
        LEFT JOIN parada_recorrido USING (punto_trazado_id)
        WHERE recorrido.estado = 'activo'
      ) AS puntos
      GROUP BY recorrido_id
    )
    SELECT ruta.ruta_id::text AS id, codigo, ruta.nombre, principales.origen, principales.destino, demo.color,
      demo.frecuencia_minutos AS "frecuenciaMinutos", COALESCE(demo.cerca_plaza_colon, false) AS "cercaPlazaColon",
      principales.es_demo AS demostracion, trazados.coordenadas, trazados.paradas,
      COALESCE((SELECT jsonb_object_agg(destino, datos) FROM plan_demostracion WHERE ruta_id = ruta.ruta_id), '{}'::jsonb) AS planes,
      variantes.recorridos
    FROM ruta JOIN organizacion USING (organizacion_id) JOIN principales USING (ruta_id)
    LEFT JOIN ruta_demostracion demo ON demo.ruta_id = ruta.ruta_id
    LEFT JOIN trazados ON trazados.recorrido_id = principales.recorrido_id
    CROSS JOIN LATERAL (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'recorridoId', recorrido.recorrido_id::text, 'codigo', ruta.codigo, 'sentido', recorrido.sentido,
        'origen', recorrido.origen, 'destino', recorrido.destino, 'demostracion', recorrido.es_demo,
        'coordenadas', trazo.coordenadas, 'paradas', trazo.paradas
      ) ORDER BY recorrido.recorrido_id), '[]'::jsonb) AS recorridos
      FROM recorrido JOIN trazados trazo USING (recorrido_id)
      WHERE recorrido.ruta_id = ruta.ruta_id AND recorrido.estado = 'activo'
    ) AS variantes
    WHERE ruta.estado = 'activa' AND ${operationalOrganization}
    ORDER BY ruta.ruta_id
  `);
  return { rutas: rows.map(route => ({ ...route, coordenadas: route.coordenadas ?? [], paradas: route.paradas ?? [] })) };
}

export async function readRouteAlerts(db) {
  const { rows } = await db.query(`
    SELECT aviso_id::text AS id, ruta_id::text AS "rutaId", codigo, ruta.nombre,
      recorrido_id::text AS "recorridoId", tipo, fuente, detalle, publicado_en AS "publicadoEn"
    FROM aviso_ruta JOIN ruta USING (ruta_id) JOIN organizacion USING (organizacion_id)
    WHERE ruta.estado = 'activa' AND retirado_en IS NULL AND publicado_en <= now()
      AND ${operationalOrganization}
    ORDER BY publicado_en DESC, aviso_id DESC LIMIT 100
  `);
  return { avisos: rows };
}

export async function readLineVehicles(db, lineId, traceId) {
  if (!validId(lineId) || (traceId !== undefined && !validId(traceId))) {
    throw new ServiceError(400, 'Selecciona una línea y un recorrido válidos.');
  }
  const { rows } = await db.query(`
    SELECT servicio.servicio_id::text AS id, servicio.recorrido_id::text AS "recorridoId",
      vehiculo.tipo, recorrido.sentido, recorrido.destino AS "hacia",
      ubicacion.latitud::float8, ubicacion.longitud::float8,
      ubicacion.observado_en AS "observadoEn",
      CASE WHEN servicio.ocupacion_en > now() - interval '5 minutes'
        THEN servicio.ocupacion_reportada || ' %' END AS ocupacion,
      anterior.posicion AS "anterior",
      EXISTS (SELECT 1 FROM qr_vehiculo_demo qr WHERE qr.vehiculo_id = vehiculo.vehiculo_id AND qr.revocado_en IS NULL) AS qr,
      EXISTS (SELECT 1 FROM validador_vehicular equipo WHERE equipo.vehiculo_id = vehiculo.vehiculo_id AND equipo.estado = 'activo') AS nfc
    FROM seguimiento_servicio JOIN servicio USING (servicio_id)
    JOIN ubicacion_servicio ubicacion ON ubicacion.ubicacion_id = seguimiento_servicio.ubicacion_id
    JOIN recorrido ON recorrido.recorrido_id = servicio.recorrido_id
    JOIN ruta ON ruta.ruta_id = recorrido.ruta_id
    JOIN vehiculo ON vehiculo.vehiculo_id = servicio.vehiculo_id AND vehiculo.organizacion_id = ruta.organizacion_id
    JOIN conductor ON conductor.conductor_id = vehiculo.conductor_id AND conductor.conductor_id = servicio.conductor_id
    JOIN cuenta USING (cuenta_id)
    JOIN sesion_cuenta ON sesion_cuenta.token_hash = seguimiento_servicio.sesion_hash AND sesion_cuenta.cuenta_id = cuenta.cuenta_id
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object('latitud', ant.latitud, 'longitud', ant.longitud, 'observadoEn', ant.observado_en) AS posicion
      FROM ubicacion_servicio ant
      WHERE ant.servicio_id = servicio.servicio_id AND ant.observado_en >= seguimiento_servicio.habilitado_en
        AND ant.observado_en BETWEEN ubicacion.observado_en - interval '60 seconds' AND ubicacion.observado_en - interval '5 seconds'
      ORDER BY ant.observado_en DESC, ant.ubicacion_id DESC LIMIT 1
    ) anterior ON true
    WHERE ruta.ruta_id = $1 AND ($2::bigint IS NULL OR recorrido.recorrido_id = $2)
      AND ruta.estado = 'activa' AND recorrido.estado = 'activo' AND servicio.estado = 'en_curso'
      AND servicio.inicio <= now() AND servicio.fin IS NULL AND cuenta.estado = 'activa' AND sesion_cuenta.vence_en > now()
      AND ${eligibleDriver}
      AND ubicacion.observado_en >= seguimiento_servicio.habilitado_en
      AND ubicacion.observado_en BETWEEN now() - interval '60 seconds' AND now()
      AND ubicacion.recibido_en >= now() - interval '60 seconds'
      AND NOT EXISTS (
        SELECT 1 FROM incidencia_vehiculo incidencia WHERE incidencia.servicio_id = servicio.servicio_id
          AND NOT incidencia.puede_continuar AND (incidencia.reanudado_en IS NULL OR ubicacion.observado_en < incidencia.reanudado_en)
      )
    ORDER BY ubicacion.observado_en DESC, servicio.servicio_id LIMIT 100
  `, [lineId, traceId ?? null]);
  return { vehiculos: rows };
}

export function serviceRoutes(db, sessionFor, requestHash) {
  const router = Router();
  const payload = json({ limit: '4kb' });

  router.get('/historial', handle(async (req, res) => {
    const cuenta = await authenticated(db, sessionFor, req);
    const [viajes, pagos] = await Promise.all([
      db.query(`
        SELECT plan_viaje_id::text AS id, origen, destino, detalle, creado_en AS fecha,
          CASE WHEN origen_latitud IS NOT NULL THEN jsonb_build_array(origen_longitud, origen_latitud) END AS "puntoOrigen",
          CASE WHEN destino_latitud IS NOT NULL THEN jsonb_build_array(destino_longitud, destino_latitud) END AS "puntoDestino"
        FROM plan_viaje WHERE cuenta_id = $1 ORDER BY creado_en DESC, plan_viaje_id DESC LIMIT 100
      `, [cuenta]),
      db.query(`
        SELECT pago_qr_id::text AS id, codigo AS linea, nombre, pago.monto::float8 AS monto,
          procesado_en AS fecha
        FROM pago_qr_demo pago JOIN servicio USING(servicio_id) JOIN recorrido USING(recorrido_id) JOIN ruta USING(ruta_id)
        WHERE pago.cuenta_id = $1 AND pago.estado = 'simulado'
        ORDER BY procesado_en DESC, pago_qr_id DESC LIMIT 100
      `, [cuenta]),
    ]);
    res.json({viajes:viajes.rows,pagos:pagos.rows});
  }));

  router.post('/historial/viajes', payload, handle(async (req, res) => {
    const cuenta = await authenticated(db, sessionFor, req);
    const { origen, destino, puntoOrigen, puntoDestino, lineas, minutos, referencia } = req.body ?? {};
    const from = requiredText(origen, 180);
    const to = requiredText(destino, 180);
    if (!from || !to || !validTripPoint(puntoOrigen) || !validTripPoint(puntoDestino) ||
      !Array.isArray(lineas) || lineas.length < 1 || lineas.length > 2 ||
      lineas.some(line => !requiredText(line, 20)) || !Number.isInteger(minutos) || minutos < 0 || minutos > 1440 ||
      (referencia != null && (typeof referencia !== 'string' || !uuidPattern.test(referencia)))) {
      throw new ServiceError(400, 'Verifica el origen, destino y recorrido del viaje.');
    }
    await db.query(`
      INSERT INTO plan_viaje(cuenta_id,origen,destino,origen_longitud,origen_latitud,
        destino_longitud,destino_latitud,detalle,referencia)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (cuenta_id,referencia) WHERE referencia IS NOT NULL DO NOTHING
    `, [cuenta,from,to,...puntoOrigen,...puntoDestino,{lineas,minutos},referencia ?? randomUUID()]);
    res.status(204).end();
  }));

  router.post('/servicio/ocupacion', payload, handle(async (req, res) => {
    const ocupacion = req.body?.ocupacion;
    if (!Number.isInteger(ocupacion) || ocupacion < 0 || ocupacion > 100) throw new ServiceError(400, 'Ingresa un porcentaje de 0 a 100.');
    await transaction(db, async client => {
      const cuenta = await authenticated(client, sessionFor, req, true);
      const unit = await vehicleFor(client, cuenta, true);
      const service = await currentService(client, unit.vehiculo_id, true);
      if (!service || service.conductorId !== String(unit.conductor_id)) throw new ServiceError(409, 'Inicia tu servicio para reportar la ocupación.');
      await client.query('UPDATE servicio SET ocupacion_reportada=$1, ocupacion_en=now() WHERE servicio_id=$2', [ocupacion,service.id]);
    });
    res.status(204).end();
  }));

  router.post('/servicio/qr', payload, handle(async (req, res) => {
    const code = randomBytes(16).toString('hex');
    await transaction(db, async client => {
      const cuenta = await authenticated(client, sessionFor, req, true);
      const unit = await vehicleFor(client, cuenta, true);
      const service = await currentService(client, unit.vehiculo_id, true);
      const {rows:[trace]} = service ? await client.query('SELECT es_demo FROM recorrido WHERE recorrido_id=$1', [service.recorridoId]) : {rows:[]};
      if (!service || service.conductorId !== String(unit.conductor_id) || !trace?.es_demo) {
        throw new ServiceError(409, 'El QR solo se emite para un servicio activo de demostración.');
      }
      await client.query('UPDATE qr_vehiculo_demo SET revocado_en=now() WHERE vehiculo_id=$1 AND revocado_en IS NULL', [unit.vehiculo_id]);
      await client.query('INSERT INTO qr_vehiculo_demo(vehiculo_id,referencia_hash) VALUES($1,$2)', [unit.vehiculo_id, digest(code)]);
    });
    res.json({ codigo:'WAYRA-DEMO:' + code });
  }));

  router.post('/qr/validar', payload, handle(async (req,res) => {
    const cuenta = await authenticated(db, sessionFor, req);
    const code = typeof req.body?.codigo === 'string' ? qrPattern.exec(req.body.codigo.trim())?.[1] : null;
    if (!code) throw new ServiceError(422, 'El código QR de prueba no es válido.');
    const { rows:[preview] } = await db.query(`
      SELECT qr.qr_vehiculo_id, servicio.servicio_id, codigo AS linea, ruta.nombre, tarifa.tarifa_id, tarifa.monto::float8
      FROM qr_vehiculo_demo qr JOIN servicio USING(vehiculo_id)
      JOIN recorrido USING(recorrido_id) JOIN ruta USING(ruta_id) JOIN organizacion USING(organizacion_id)
      JOIN publicacion_tarifaria ON documento_respaldo='WAYRA-PRUEBA-QR-016' AND publicacion_tarifaria.es_demo
      JOIN tarifa USING(publicacion_id)
      WHERE referencia_hash=$1 AND revocado_en IS NULL AND emitido_en BETWEEN now()-interval '8 hours' AND now()
        AND servicio.estado='en_curso' AND servicio.fin IS NULL AND recorrido.es_demo AND tarifa.activa
        AND ruta.estado='activa' AND ${operationalOrganization}
    `, [digest(code)]);
    if (!preview) throw new ServiceError(422, 'El QR está vencido o la unidad ya no presta un servicio de prueba.');
    const { rows:[intent] } = await db.query(`
      INSERT INTO intento_qr_wayra(id,cuenta_id,servicio_id,qr_vehiculo_id,tarifa_id)
      VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (cuenta_id,servicio_id) DO UPDATE
      SET qr_vehiculo_id=CASE WHEN intento_qr_wayra.pago_qr_id IS NULL THEN EXCLUDED.qr_vehiculo_id ELSE intento_qr_wayra.qr_vehiculo_id END
      RETURNING id,pago_qr_id::text AS "pagoId"
    `, [randomUUID(),cuenta,preview.servicio_id,preview.qr_vehiculo_id,preview.tarifa_id]);
    const saldo = await walletBalance(db, cuenta);
    res.json({intento:intent.id,pagoId:intent.pagoId,linea:preview.linea,nombre:preview.nombre,monto:preview.monto,saldo});
  }));

  router.post('/qr/saldo-prueba', payload, handle(async (req,res) => {
    const saldo = await transaction(db, async client => {
      const cuenta = await authenticated(client, sessionFor, req, true);
      const wallet = await demoWallet(client, cuenta);
      await client.query(`
        INSERT INTO movimiento_monedero(monedero_id,tipo,monto,signo,clave_idempotencia)
        VALUES ($1,'recarga_demo',10,1,$2)
        ON CONFLICT (clave_idempotencia) DO NOTHING
      `, [wallet,'credito-inicial-wayra:' + cuenta]);
      return walletBalance(client, cuenta);
    });
    res.json({saldo});
  }));

  router.post('/qr/confirmar', payload, handle(async (req,res) => {
    const id = req.body?.intento;
    if (typeof id !== 'string' || !uuidPattern.test(id)) throw new ServiceError(400, 'La referencia del pago no es válida.');
    const result = await transaction(db, async client => {
      const cuenta = await authenticated(client,sessionFor,req,true);
      const {rows:[intent]} = await client.query(`
        SELECT intento.servicio_id, intento.qr_vehiculo_id, intento.tarifa_id, intento.pago_qr_id::text AS "pagoId",
          servicio.vehiculo_id, tarifa.categoria_id, tarifa.monto,
          (servicio.estado='en_curso' AND servicio.fin IS NULL AND recorrido.es_demo AND qr.revocado_en IS NULL
            AND qr.emitido_en > now()-interval '8 hours') AS vigente
        FROM intento_qr_wayra intento JOIN servicio USING(servicio_id) JOIN recorrido USING(recorrido_id)
        JOIN qr_vehiculo_demo qr USING(qr_vehiculo_id) JOIN tarifa USING(tarifa_id)
        WHERE intento.id=$1 AND intento.cuenta_id=$2
        FOR UPDATE OF intento, servicio
      `, [id,cuenta]);
      if (!intent) throw new ServiceError(404, 'No se encontró el intento de pago.');
      if (intent.pagoId) return {pagoId:intent.pagoId,monto:Number(intent.monto)};
      if (!intent.vigente) throw new ServiceError(422, 'El servicio terminó o el QR fue reemplazado.');
      const wallet = await demoWallet(client, cuenta);
      if (await walletBalance(client, cuenta) < Number(intent.monto)) throw new ServiceError(409, 'Saldo de prueba insuficiente.');
      const {rows:[payment]} = await client.query(`
        INSERT INTO pago_qr_demo(cuenta_id,servicio_id,qr_vehiculo_id,vehiculo_id,monto,clave_idempotencia)
        VALUES ($1,$2,$3,$4,$5,$6) RETURNING pago_qr_id::text AS id
      `, [cuenta,intent.servicio_id,intent.qr_vehiculo_id,intent.vehiculo_id,intent.monto,'qr-wayra:' + id]);
      await client.query(`INSERT INTO pasaje_demo(pago_qr_id,categoria_id,tarifa_id,importe) VALUES($1,$2,$3,$4)`,
        [payment.id,intent.categoria_id,intent.tarifa_id,intent.monto]);
      await client.query(`
        INSERT INTO movimiento_monedero(monedero_id,tipo,monto,signo,pago_qr_id,clave_idempotencia)
        VALUES ($1,'pago_qr_demo',$2,-1,$3,$4)
      `, [wallet,intent.monto,payment.id,'debito-qr-wayra:' + id]);
      await client.query('UPDATE intento_qr_wayra SET pago_qr_id=$1 WHERE id=$2',[payment.id,id]);
      return {pagoId:payment.id,monto:Number(intent.monto)};
    });
    res.json(result);
  }));

  router.get('/rutas', handle(async (req, res) => {
    await authenticated(db, sessionFor, req);
    res.json(await readRouteCatalog(db));
  }));

  router.get('/servicio', handle(async (req, res) => {
    const accountId = await authenticated(db, sessionFor, req);
    const vehicle = await vehicleFor(db, accountId);
    const servicio = await currentService(db, vehicle.vehiculo_id);
    const { rows: recorridos } = await db.query(`
      SELECT recorrido_id::text AS id, codigo, nombre, sentido, origen, destino
      FROM recorrido JOIN ruta USING (ruta_id)
      WHERE organizacion_id = $1 AND ruta.estado = 'activa' AND recorrido.estado = 'activo'
      ORDER BY codigo, sentido, variante, recorrido_id
    `, [vehicle.organizacion_id]);
    res.json({ servicio: serviceForClient(servicio, vehicle.conductor_id), recorridos });
  }));

  router.post('/servicio/activar', payload, handle(async (req, res) => {
    const { recorridoId, servicioId } = req.body ?? {};
    if (!(validId(recorridoId) && servicioId === undefined) && !(validId(servicioId) && recorridoId === undefined)) {
      throw new ServiceError(400, 'Selecciona un recorrido o reanuda el servicio en curso.');
    }
    const data = await transaction(db, async (client) => {
      const accountId = await authenticated(client, sessionFor, req, true);
      const vehicle = await vehicleFor(client, accountId, true);
      let servicio = await currentService(client, vehicle.vehiculo_id, true);
      const creado = !servicio;
      if (servicio && servicio.conductorId !== vehicle.conductor_id) {
        throw new ServiceError(409, 'El vehÃ­culo ya tiene un servicio en curso asignado a otro conductor.');
      }
      if (servicio ? (servicioId ? servicio.id !== servicioId : servicio.recorridoId !== recorridoId) : servicioId) {
        throw new ServiceError(409, 'El servicio en curso cambiÃ³. Vuelve a cargar el perfil de conductor.');
      }
      if (!servicio) {
        const { rowCount } = await client.query(`
          INSERT INTO servicio (vehiculo_id, recorrido_id, inicio, estado)
          SELECT $1, recorrido_id, now(), 'en_curso' FROM recorrido JOIN ruta USING (ruta_id)
          WHERE recorrido_id = $2 AND organizacion_id = $3 AND ruta.estado = 'activa' AND recorrido.estado = 'activo'
          FOR SHARE OF ruta, recorrido
        `, [vehicle.vehiculo_id, recorridoId, vehicle.organizacion_id]);
        if (!rowCount) throw new ServiceError(400, 'El recorrido elegido no estÃ¡ disponible para tu organizaciÃ³n.');
        servicio = await currentService(client, vehicle.vehiculo_id);
      }
      const tokenUbicacion = randomBytes(32).toString('base64url');
      await client.query(`
        INSERT INTO seguimiento_servicio (servicio_id, sesion_hash, token_hash)
        VALUES ($1, $2, $3)
        ON CONFLICT (servicio_id) DO UPDATE
        SET sesion_hash = EXCLUDED.sesion_hash, token_hash = EXCLUDED.token_hash, habilitado_en = clock_timestamp()
      `, [servicio.id, requestHash(req), createHash('sha256').update(tokenUbicacion).digest('hex')]);
      return { servicio: serviceForClient(servicio, vehicle.conductor_id), tokenUbicacion, creado };
    });
    res.json(data);
  }));

  router.post('/servicio/finalizar', payload, handle(async (req, res) => {
    const servicioId = req.body?.servicioId;
    if (!validId(servicioId)) throw new ServiceError(400, 'Selecciona el servicio a finalizar.');
    await transaction(db, async (client) => {
      const accountId = await authenticated(client, sessionFor, req, true);
      const { rowCount } = await client.query(`
        UPDATE servicio SET estado = 'finalizado', fin = COALESCE(fin, now())
        FROM conductor JOIN vehiculo USING (conductor_id), recorrido JOIN ruta USING (ruta_id)
        WHERE servicio.servicio_id = $1 AND servicio.conductor_id = conductor.conductor_id
          AND servicio.vehiculo_id = vehiculo.vehiculo_id AND servicio.recorrido_id = recorrido.recorrido_id
          AND ruta.organizacion_id = vehiculo.organizacion_id AND ${eligibleDriver}
          AND conductor.cuenta_id = $2 AND servicio.estado IN ('en_curso', 'finalizado')
      `, [servicioId, accountId]);
      if (!rowCount) throw new ServiceError(404, 'Ese servicio no estÃ¡ disponible en tu cuenta.');
      await client.query('DELETE FROM seguimiento_servicio WHERE servicio_id = $1', [servicioId]);
    });
    res.status(204).end();
  }));

  router.post('/servicio/ubicacion', payload, handle(async (req, res) => {
    const hash = requestHash(req);
    if (!hash) throw new ServiceError(401, 'El seguimiento ya no estÃ¡ autorizado.');
    const point = position(req.body);
    const time = req.body?.observadoEn;
    if (typeof time !== 'number' || !Number.isSafeInteger(time)) throw new ServiceError(400, 'La fecha de ubicaciÃ³n no es vÃ¡lida.');
    await transaction(db, async (client) => {
      const { rows: [authorized] } = await client.query(`
        SELECT servicio_id, conductor.cuenta_id
        FROM seguimiento_servicio JOIN servicio USING (servicio_id) JOIN vehiculo USING (vehiculo_id)
        JOIN conductor ON conductor.conductor_id = vehiculo.conductor_id
          AND conductor.conductor_id = servicio.conductor_id
        JOIN cuenta USING (cuenta_id)
        JOIN sesion_cuenta ON sesion_cuenta.token_hash = seguimiento_servicio.sesion_hash
          AND sesion_cuenta.cuenta_id = cuenta.cuenta_id
        WHERE seguimiento_servicio.token_hash = $1 AND sesion_cuenta.vence_en > now()
          AND cuenta.estado = 'activa' AND servicio.estado = 'en_curso' AND ${eligibleDriver}
        FOR UPDATE OF servicio
      `, [hash]);
      if (!authorized) throw new ServiceError(401, 'El seguimiento ya no estÃ¡ autorizado.');
      const { rows: [tracking] } = await client.query(`
        SELECT servicio_id, ubicacion_id, habilitado_en FROM seguimiento_servicio
        WHERE servicio_id = $1 AND token_hash = $2 FOR UPDATE
      `, [authorized.servicio_id, hash]);
      if (!tracking) throw new ServiceError(401, 'El seguimiento ya no estÃ¡ autorizado.');
      const now = Date.now();
      if (time < now - maxAgeMs || time > now + 10_000 || time < +tracking.habilitado_en) return;
      if (tracking.ubicacion_id) {
        await client.query(`
          UPDATE ubicacion_servicio SET latitud = $1, longitud = $2, observado_en = $3, recibido_en = clock_timestamp()
          WHERE ubicacion_id = $4 AND observado_en < $3
        `, [...point, new Date(time), tracking.ubicacion_id]);
      } else {
        const { rows: [row] } = await client.query(`
          INSERT INTO ubicacion_servicio (latitud, longitud, observado_en, servicio_id, reportado_por)
          VALUES ($1, $2, $3, $4, $5) RETURNING ubicacion_id
        `, [...point, new Date(time), tracking.servicio_id, authorized.cuenta_id]);
        await client.query('UPDATE seguimiento_servicio SET ubicacion_id = $1 WHERE servicio_id = $2', [row.ubicacion_id, tracking.servicio_id]);
      }
    });
    res.status(204).end();
  }));

  router.post('/vehiculos-cercanos', payload, handle(async (req, res) => {
    const accountId = await authenticated(db, sessionFor, req);
    const point = position(req.body);
    const { rows } = await db.query(`
      WITH posiciones AS (
        SELECT servicio.servicio_id::text AS id, tipo, latitud::float8, longitud::float8,
          12742000 * asin(sqrt(least(1.0,
            power(sin(radians((latitud::float8 - $1::float8) / 2)), 2) +
            cos(radians($1::float8)) * cos(radians(latitud::float8)) *
            power(sin(radians((longitud::float8 - $2::float8) / 2)), 2)
          ))) AS distancia
        FROM seguimiento_servicio JOIN servicio USING (servicio_id)
        JOIN vehiculo USING (vehiculo_id)
        JOIN conductor ON conductor.conductor_id = vehiculo.conductor_id
          AND conductor.conductor_id = servicio.conductor_id
        JOIN cuenta USING (cuenta_id)
        JOIN sesion_cuenta ON sesion_cuenta.token_hash = seguimiento_servicio.sesion_hash
          AND sesion_cuenta.cuenta_id = cuenta.cuenta_id
        JOIN ubicacion_servicio ON ubicacion_servicio.ubicacion_id = seguimiento_servicio.ubicacion_id
        WHERE servicio.estado = 'en_curso' AND cuenta.estado = 'activa' AND ${eligibleDriver}
          AND conductor.cuenta_id <> $3 AND sesion_cuenta.vence_en > now()
          AND observado_en >= habilitado_en AND observado_en > now() - interval '90 seconds'
          AND recibido_en > now() - interval '90 seconds'
          AND NOT EXISTS (
            SELECT 1 FROM incidencia_vehiculo AS incidencia
            WHERE incidencia.servicio_id = servicio.servicio_id AND NOT incidencia.puede_continuar
              AND (incidencia.reanudado_en IS NULL OR observado_en < incidencia.reanudado_en)
          )
      )
      SELECT id, tipo, latitud, longitud FROM posiciones WHERE distancia <= 1000 ORDER BY distancia
    `, [...point, accountId]);
    res.json({ vehiculos: rows });
  }));

  return router;
}
