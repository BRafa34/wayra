import { activePassenger, createPassenger, emailConfirmed, normalizeEmail, operationalOrganization } from '../src/accounts.js';
import { createPool, inTransaction } from '../src/db.js';
import { registerDriver, validId, validateDriverRegistration } from '../src/drivers.js';

const [, , operation, ...args] = process.argv;
const pool = createPool();

async function grantDemoRole([email, role, organizationId, ...driverDetails]) {
  const correo = normalizeEmail(email);
  const global = role === 'administrador_wayra';
  const scoped = ['administrador_organizacion', 'control_ruta', 'conductor'].includes(role);
  if (!correo || !(global || scoped) || (global ? organizationId !== undefined : !validId(organizationId)) ||
      (role !== 'conductor' && driverDetails.length) || driverDetails.length > 5) {
    throw new Error('Indica un correo, un rol operativo y el ID de la organización cuando corresponda.');
  }
  const [rutaId, numeroLicencia, placa, tipo, capacidad] = driverDetails;
  const driver = driverDetails.length ? validateDriverRegistration({
    organizacionId: organizationId, rutaId, numeroLicencia, placa, tipo,
    capacidad: capacidad === undefined ? null : Number(capacidad),
  }) : null;
  await inTransaction(pool, async (client) => {
    const { rows: [account] } = await client.query(`
      SELECT cuenta_id AS id FROM cuenta
      WHERE lower(correo) = $1 AND ${activePassenger}
        AND ${emailConfirmed}
      FOR UPDATE
    `, [correo]);
    if (!account) throw new Error('La cuenta debe estar activa y tener el correo habilitado.');
    if (driver) {
      await registerDriver(client, account.id, driver);
      return;
    }
    if (role === 'conductor') {
      const { rowCount } = await client.query(`
        SELECT 1 FROM conductor JOIN vehiculo USING (conductor_id)
        WHERE cuenta_id = $1 AND organizacion_id = $2 AND vehiculo.estado = 'activo'
        FOR SHARE OF vehiculo
      `, [account.id, organizationId]);
      if (!rowCount) throw new Error('Indica los datos del vehículo o usa la organización de la asignación vigente.');
    }
    const { rows: [grant] } = await client.query(`
      SELECT rol_id FROM rol WHERE codigo = $1
        AND ($2::bigint IS NULL OR EXISTS (
          SELECT 1 FROM organizacion WHERE organizacion_id = $2 AND ${operationalOrganization}
        ))
    `, [role, organizationId ?? null]);
    if (!grant) throw new Error('Revisa que el rol exista y que la organización esté activa.');
    await client.query(`
      INSERT INTO cuenta_rol (cuenta_id, rol_id, organizacion_id) VALUES ($1, $2, $3)
      ON CONFLICT DO NOTHING
    `, [account.id, grant.rol_id, organizationId ?? null]);
    if (role === 'conductor') {
      await client.query('DELETE FROM cuenta_rol WHERE cuenta_id = $1 AND rol_id = $2 AND organizacion_id IS NULL',
        [account.id, grant.rol_id]);
    }
  });
  console.log('Rol habilitado para la cuenta de demostración.');
}

try {
  if (operation === '--rol') {
    await grantDemoRole(args);
  } else {
    const [correo, telefono] = args;
    const id = await createPassenger(pool, {
      nombre: operation?.trim(), correo, telefono: telefono?.trim(), contrasena: process.env.WAYRA_NUEVA_CONTRASENA,
    });
    console.log(`Cuenta de pasajero creada (ID ${id}).`);
  }
} catch (error) {
  if (error.code === '23505') console.error('Ya existe una cuenta con ese correo.');
  else if (error.code) console.error('No se pudo crear la cuenta en PostgreSQL.', error.code);
  else console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
