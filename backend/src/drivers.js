import { operationalOrganization } from './accounts.js';

export class DriverRegistrationError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const vehicleDriverRole = `EXISTS (
  SELECT 1 FROM cuenta_rol JOIN rol USING (rol_id)
  WHERE cuenta_rol.cuenta_id = conductor.cuenta_id AND rol.codigo = 'conductor'
    AND (cuenta_rol.organizacion_id = vehiculo.organizacion_id OR (
      cuenta_rol.organizacion_id IS NULL AND EXISTS (
        SELECT 1 FROM conductor_ruta JOIN ruta USING (ruta_id)
        WHERE conductor_ruta.conductor_id = conductor.conductor_id AND ruta.organizacion_id = vehiculo.organizacion_id
      )
    ))
)`;

const vehicleTypes = new Set(['micro', 'trufi', 'bus_electrico', 'otro']);
const availableLine = `ruta.estado = 'activa'
  AND EXISTS (SELECT 1 FROM recorrido WHERE recorrido.ruta_id = ruta.ruta_id AND recorrido.estado = 'activo')`;

export function validId(value) {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/u.test(value) && BigInt(value) <= 9223372036854775807n;
}

export function validateDriverRegistration(input) {
  const { organizacionId, rutaId, tipo, capacidad = null } = input ?? {};
  const numeroLicencia = typeof input?.numeroLicencia === 'string' ? input.numeroLicencia.trim() : '';
  const placa = typeof input?.placa === 'string' ? input.placa.trim() : '';
  if (!numeroLicencia || /[\x00-\x1f\x7f]/u.test(numeroLicencia)) {
    throw new DriverRegistrationError(400, 'Ingresa un número de licencia válido.');
  }
  if (!placa || [...placa].length > 20 || /[\x00-\x1f\x7f]/u.test(placa)) {
    throw new DriverRegistrationError(400, 'Ingresa una placa de hasta 20 caracteres.');
  }
  if (!vehicleTypes.has(tipo)) {
    throw new DriverRegistrationError(400, 'Selecciona el tipo de vehículo.');
  }
  if (!validId(organizacionId)) {
    throw new DriverRegistrationError(400, 'Selecciona una organización activa.');
  }
  if (!validId(rutaId)) throw new DriverRegistrationError(400, 'Selecciona la línea en la que vas a trabajar.');
  if (capacidad !== null && (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > 2147483647)) {
    throw new DriverRegistrationError(400, 'La capacidad debe ser un número entero positivo de hasta 2147483647.');
  }
  return { organizacionId, rutaId, tipo, capacidad, numeroLicencia, placa };
}

export async function listActiveOrganizations(db) {
  const { rows } = await db.query(`
    SELECT organizacion_id::text AS id, nombre
    FROM organizacion WHERE ${operationalOrganization} ORDER BY nombre, organizacion_id
  `);
  return rows;
}

export async function listAvailableLines(db) {
  const { rows } = await db.query(`
    SELECT ruta_id::text AS id, ruta.codigo, ruta.nombre, organizacion_id::text AS "organizacionId"
    FROM ruta JOIN organizacion USING (organizacion_id)
    WHERE ${operationalOrganization} AND ${availableLine}
    ORDER BY ruta.codigo, ruta_id
  `);
  return rows;
}

export async function driverLines(db, { conductor_id, organizacion_id }) {
  const { rows } = await db.query(`
    SELECT ruta.ruta_id::text AS id, ruta.codigo, ruta.nombre, conductor_ruta.ruta_id IS NOT NULL AS inscrita
    FROM ruta LEFT JOIN conductor_ruta ON conductor_ruta.ruta_id = ruta.ruta_id AND conductor_ruta.conductor_id = $1
    WHERE ruta.organizacion_id = $2 AND ${availableLine}
    ORDER BY ruta.codigo, ruta.ruta_id
  `, [conductor_id, organizacion_id]);
  const inscritas = [];
  const disponibles = [];
  for (const { inscrita, ...line } of rows) (inscrita ? inscritas : disponibles).push(line);
  return { inscritas, disponibles };
}

export async function registerDriverLine(client, { conductor_id, organizacion_id }, rutaId) {
  if (!validId(rutaId)) throw new DriverRegistrationError(400, 'Selecciona la línea en la que vas a trabajar.');
  const { rowCount } = await client.query(`
    SELECT 1 FROM ruta WHERE ruta_id = $1 AND organizacion_id = $2 AND ${availableLine} FOR SHARE OF ruta
  `, [rutaId, organizacion_id]);
  if (!rowCount) throw new DriverRegistrationError(400, 'Elige una línea activa con recorrido disponible en la organización de tu vehículo.');

  await client.query(`
    INSERT INTO conductor_ruta (conductor_id, ruta_id) VALUES ($1, $2) ON CONFLICT DO NOTHING
  `, [conductor_id, rutaId]);
}

export async function registerDriver(client, accountId, { organizacionId, rutaId, tipo, capacidad, numeroLicencia, placa }) {
  const { rowCount } = await client.query(`
    SELECT 1 FROM organizacion WHERE organizacion_id = $1 AND ${operationalOrganization} FOR SHARE
  `, [organizacionId]);
  if (!rowCount) throw new DriverRegistrationError(400, 'La organización elegida ya no está disponible.');

  const { rows: [driver] } = await client.query(`
    INSERT INTO conductor (cuenta_id, numero_licencia) VALUES ($1, $2)
    ON CONFLICT (cuenta_id) DO NOTHING RETURNING conductor_id, estado
  `, [accountId, numeroLicencia]);
  if (!driver) throw new DriverRegistrationError(409, 'Esta cuenta ya tiene un registro de conductor.');

  const vehicle = await client.query(`
    INSERT INTO vehiculo (organizacion_id, conductor_id, placa, tipo, capacidad)
    VALUES ($1, $2, $3, $4, $5) ON CONFLICT (placa) DO NOTHING
  `, [organizacionId, driver.conductor_id, placa, tipo, capacidad]);
  if (!vehicle.rowCount) throw new DriverRegistrationError(409, 'La placa ya está registrada.');
  await registerDriverLine(client, { conductor_id: driver.conductor_id, organizacion_id: organizacionId }, rutaId);

  await client.query(`
    INSERT INTO cuenta_rol (cuenta_id, rol_id, organizacion_id)
    VALUES ($1, (SELECT rol_id FROM rol WHERE codigo = 'conductor'), $2)
    ON CONFLICT (cuenta_id, rol_id, organizacion_id) WHERE organizacion_id IS NOT NULL DO NOTHING
  `, [accountId, organizacionId]);
  return driver.estado;
}
