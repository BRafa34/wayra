import { hashPassword, minimumPasswordLength, validNewPassword } from './password.js';

export class AccountValidationError extends Error {}
export const activePassenger = `cuenta.estado = 'activa' AND EXISTS (
  SELECT 1 FROM cuenta_rol JOIN rol USING (rol_id)
  WHERE cuenta_rol.cuenta_id = cuenta.cuenta_id AND cuenta_rol.organizacion_id IS NULL
    AND rol.codigo = 'pasajero'
)`;
export const emailConfirmed = '(NOT cuenta.correo_requiere_verificacion OR cuenta.correo_verificado_en IS NOT NULL)';
export const operationalOrganization = `organizacion.estado = 'activa' AND NOT EXISTS (
  SELECT 1 FROM solicitud_organizacion AS alta
  WHERE alta.organizacion_id = organizacion.organizacion_id AND (
    SELECT decision FROM revision_organizacion
    WHERE solicitud_id = alta.solicitud_id ORDER BY revision_id DESC LIMIT 1
  ) IS DISTINCT FROM 'aprobada'
)`;

export async function hasRole(db, accountId, role, organizationId = null) {
  const { rowCount } = await db.query(`
    SELECT 1 FROM cuenta_rol JOIN rol USING (rol_id)
    LEFT JOIN organizacion USING (organizacion_id)
    WHERE cuenta_id = $1 AND codigo = $2
      AND cuenta_rol.organizacion_id IS NOT DISTINCT FROM $3::bigint
      AND ($3::bigint IS NULL OR (${operationalOrganization}))
  `, [accountId, role, organizationId]);
  return rowCount > 0;
}

export function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && !/[\x00-\x1f\x7f]/u.test(email) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) ? email : null;
}

export function requiredText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const clean = value.trim();
  return clean && [...clean].length <= maxLength && !/[\x00-\x1f\x7f]/u.test(clean) ? clean : null;
}

export async function createPassenger(db, input, { requiresEmailVerification = false } = {}) {
  const { contrasena } = input;
  const nombre = requiredText(input.nombre, 120);
  const correo = normalizeEmail(input.correo);
  const telefono = requiredText(input.telefono, 30);
  if (!nombre || !correo || !telefono) {
    throw new AccountValidationError('Ingresa un nombre de hasta 120 caracteres, un correo válido y un teléfono de hasta 30 caracteres.');
  }
  if (!validNewPassword(contrasena)) {
    throw new AccountValidationError(`Usa una contraseña de ${minimumPasswordLength} caracteres como mínimo y hasta 1024 bytes.`);
  }

  const hash = await hashPassword(contrasena);
  const { rows: [account] } = await db.query(`
    WITH nuevo_pasajero AS (
      INSERT INTO cuenta (nombre, correo, telefono, contrasena_hash, correo_requiere_verificacion)
      SELECT $1, $2, $3, $4, $5 FROM rol WHERE codigo = 'pasajero'
      RETURNING cuenta_id
    )
    INSERT INTO cuenta_rol (cuenta_id, rol_id)
    SELECT nuevo_pasajero.cuenta_id, rol.rol_id
    FROM nuevo_pasajero CROSS JOIN rol
    WHERE rol.codigo = 'pasajero'
    RETURNING cuenta_id AS id
  `, [nombre, correo, telefono, hash, requiresEmailVerification]);
  if (!account) throw new Error('Falta el rol pasajero. Revisa la inicialización de la base de datos.');
  return account.id;
}
