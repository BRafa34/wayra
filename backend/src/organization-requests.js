import { activePassenger, emailConfirmed, hasRole, normalizeEmail, requiredText } from './accounts.js';
import { validId } from './drivers.js';

export class OrganizationRequestError extends Error {
  constructor(message, { status = 400, field, index } = {}) {
    super(message);
    this.status = status;
    this.field = field;
    this.index = index;
  }
}

const reviewDecisions = ['aprobada', 'correccion', 'rechazada'];
const requestSummary = `solicitud.solicitud_id::text AS id,
  nombre_organizacion AS "nombreOrganizacion", creada_en AS "creadaEn"`;

export async function listOrganizationRequests(db, { reviewed = false, representativeId = null } = {}) {
  if (!reviewed && representativeId === null) {
    const { rows } = await db.query(`
      SELECT ${requestSummary}
      FROM solicitud_organizacion AS solicitud
      WHERE organizacion_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM revision_organizacion WHERE solicitud_id = solicitud.solicitud_id)
      ORDER BY creada_en, solicitud.solicitud_id
    `);
    return rows;
  }

  const { rows } = await db.query(`
    SELECT ${requestSummary}, COALESCE(ultima.decision, 'pendiente') AS estado, ultima.detalle,
      CASE WHEN $1::bigint IS NOT NULL AND ultima.decision = 'aprobada' AND EXISTS (
        SELECT 1 FROM organizacion JOIN cuenta_rol USING (organizacion_id) JOIN rol USING (rol_id)
        WHERE organizacion.organizacion_id = solicitud.organizacion_id AND organizacion.estado = 'activa'
          AND cuenta_rol.cuenta_id = $1 AND rol.codigo = 'administrador_organizacion'
      ) THEN solicitud.organizacion_id::text END AS "organizacionId"
    FROM solicitud_organizacion AS solicitud
    LEFT JOIN LATERAL (
      SELECT decision, detalle FROM revision_organizacion
      WHERE solicitud_id = solicitud.solicitud_id ORDER BY revision_id DESC LIMIT 1
    ) AS ultima ON true
    WHERE ($1::bigint IS NOT NULL AND representante_id = $1)
       OR ($1::bigint IS NULL AND ultima.decision IS NOT NULL)
    ORDER BY creada_en DESC, solicitud.solicitud_id DESC
  `, [representativeId]);
  return rows;
}

function assertRequestId(id) {
  if (!validId(id)) throw new OrganizationRequestError('El folio de la solicitud no es válido.');
}

export async function readOrganizationRequest(db, id) {
  assertRequestId(id);
  const { rows: [request] } = await db.query(`
    SELECT ${requestSummary}, cuenta.nombre AS representante, contacto AS "correoContacto",
      string_to_array(lineas_declaradas, chr(10)) AS lineas,
      referencia_representacion AS "referenciaRepresentacion", solicitud.organizacion_id::text AS "organizacionId",
      historial.revisiones, COALESCE(historial.revisiones -> 0 ->> 'decision', 'pendiente') AS estado
    FROM solicitud_organizacion AS solicitud
    JOIN cuenta ON cuenta.cuenta_id = solicitud.representante_id
    CROSS JOIN LATERAL (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', revision_id::text, 'decision', decision, 'detalle', detalle,
        'revisor', revisor.nombre, 'revisadaEn', revisada_en
      ) ORDER BY revision_id DESC), '[]'::jsonb) AS revisiones
      FROM revision_organizacion JOIN cuenta AS revisor ON revisor.cuenta_id = revisada_por
      WHERE solicitud_id = solicitud.solicitud_id
    ) AS historial
    WHERE solicitud.solicitud_id = $1
  `, [id]);
  if (!request) throw new OrganizationRequestError('No se encontró la solicitud.', { status: 404 });
  return request;
}

async function latestOrganizationReview(db, id) {
  const { rows: [review] } = await db.query(`
    SELECT revision_id::text AS id, revisada_por::text AS revisor, decision, detalle
    FROM revision_organizacion WHERE solicitud_id = $1 ORDER BY revision_id DESC LIMIT 1
  `, [id]);
  return review;
}

export async function reviewOrganizationRequest(client, id, reviewerId, input) {
  assertRequestId(id);
  const { decision, detalle } = input ?? {};
  if (!reviewDecisions.includes(decision)) throw new OrganizationRequestError('Selecciona una decisión válida.', { field: 'decision' });
  const detail = typeof detalle === 'string' ? detalle.replace(/\r\n?/gu, '\n').trim() : '';
  if ((detalle != null && typeof detalle !== 'string') || (decision !== 'aprobada' && !detail)
      || [...detail].length > 1000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(detail)) {
    throw new OrganizationRequestError('Escribe un motivo válido de hasta 1000 caracteres.', { field: 'detalle' });
  }

  const { rows: [request] } = await client.query(`
    SELECT organizacion_id FROM solicitud_organizacion WHERE solicitud_id = $1 FOR UPDATE
  `, [id]);
  if (!request) throw new OrganizationRequestError('No se encontró la solicitud.', { status: 404 });

  const latest = await latestOrganizationReview(client, id);
  if (latest?.revisor === reviewerId && latest.decision === decision && latest.detalle === (detail || null)) {
    return { id: latest.id, estado: decision, created: false };
  }
  if (latest || request.organizacion_id) {
    throw new OrganizationRequestError('Esta solicitud ya fue revisada.', { status: 409 });
  }

  const { rows: [review] } = await client.query(`
    INSERT INTO revision_organizacion (solicitud_id, revisada_por, decision, detalle)
    VALUES ($1, $2, $3, $4) RETURNING revision_id::text AS id
  `, [id, reviewerId, decision, detail || null]);
  return { id: review.id, estado: decision, created: true };
}

export async function enableOrganization(client, id) {
  assertRequestId(id);
  // Conserva el orden cuenta → solicitud que usan la presentación y la revisión.
  const { rows: [representative] } = await client.query(`
    SELECT cuenta.cuenta_id::text AS id, (${activePassenger} AND ${emailConfirmed}) AS habilitable
    FROM solicitud_organizacion JOIN cuenta ON cuenta.cuenta_id = representante_id
    WHERE solicitud_id = $1 FOR NO KEY UPDATE OF cuenta
  `, [id]);
  if (!representative) throw new OrganizationRequestError('No se encontró la solicitud.', { status: 404 });

  const { rows: [request] } = await client.query(`
    SELECT organizacion_id::text AS "organizacionId", nombre_organizacion AS nombre
    FROM solicitud_organizacion WHERE solicitud_id = $1 AND representante_id = $2 FOR UPDATE
  `, [id, representative.id]);
  if (!request || (await latestOrganizationReview(client, id))?.decision !== 'aprobada') {
    throw new OrganizationRequestError('Solo se puede habilitar una solicitud aprobada.', { status: 409 });
  }
  if (!representative.habilitable) {
    throw new OrganizationRequestError('El representante debe tener una cuenta activa con el correo habilitado.', { status: 409 });
  }
  if (request.organizacionId) {
    if (!(await hasRole(client, representative.id, 'administrador_organizacion', request.organizacionId))) {
      throw new OrganizationRequestError('La solicitud ya está vinculada a una organización. Revisa sus permisos actuales.', { status: 409 });
    }
    return { organizacionId: request.organizacionId, created: false };
  }

  const { rows: [organization] } = await client.query(`
    INSERT INTO organizacion (nombre, estado) VALUES ($1, 'activa') RETURNING organizacion_id::text AS id
  `, [request.nombre]);
  const grant = await client.query(`
    INSERT INTO cuenta_rol (cuenta_id, rol_id, organizacion_id)
    SELECT $1, rol_id, $2 FROM rol WHERE codigo = 'administrador_organizacion'
  `, [representative.id, organization.id]);
  if (!grant.rowCount) throw new Error('Falta el rol de administrador de organización.');
  await client.query('UPDATE solicitud_organizacion SET organizacion_id = $1 WHERE solicitud_id = $2', [organization.id, id]);
  return { organizacionId: organization.id, created: true };
}

export function validateOrganizationRequest(input) {
  const name = requiredText(input?.nombreOrganizacion, 120);
  if (!name) {
    throw new OrganizationRequestError('Ingresa el nombre de la organización (hasta 120 caracteres).', { field: 'nombreOrganizacion' });
  }

  const contact = normalizeEmail(input?.correoContacto);
  if (!contact) {
    throw new OrganizationRequestError('Ingresa un correo de contacto válido.', { field: 'correoContacto' });
  }

  if (!Array.isArray(input?.lineas) || input.lineas.length < 1 || input.lineas.length > 20) {
    throw new OrganizationRequestError('Ingresa entre 1 y 20 líneas.', { field: 'lineas' });
  }

  const seen = new Set();
  const lines = input.lineas.map((value, index) => {
    const line = requiredText(value, 80);
    if (!line || /[\u2028\u2029]/u.test(line)) {
      throw new OrganizationRequestError('Ingresa un código o nombre de hasta 80 caracteres en esta fila.', { field: 'lineas', index });
    }
    const key = line.normalize('NFC').replace(/\s+/gu, ' ').toLowerCase();
    if (seen.has(key)) {
      throw new OrganizationRequestError('Ya agregaste esta línea.', { field: 'lineas', index });
    }
    seen.add(key);
    return line;
  });
  return { name, contact, lines: lines.join('\n') };
}

export async function saveOrganizationRequest(db, readSubmission) {
  const client = await db.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    // La cuenta queda bloqueada antes de consultar solicitudes, incluso entre sesiones distintas.
    const submission = await readSubmission(client);
    if (!submission) {
      await client.query('ROLLBACK');
      return null;
    }

    const { representativeId, data: { name, contact, lines } } = submission;
    const values = [representativeId, name, contact, lines];
    const { rows: [existing] } = await client.query(`
      SELECT solicitud_id::text AS id
      FROM solicitud_organizacion AS solicitud
      WHERE representante_id = $1 AND nombre_organizacion = $2 AND contacto = $3 AND lineas_declaradas = $4
        AND organizacion_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM revision_organizacion WHERE solicitud_id = solicitud.solicitud_id)
      ORDER BY solicitud_id
      LIMIT 1
    `, values);
    const result = existing ?? (await client.query(`
      INSERT INTO solicitud_organizacion (representante_id, nombre_organizacion, contacto, lineas_declaradas)
      VALUES ($1, $2, $3, $4)
      RETURNING solicitud_id::text AS id
    `, values)).rows[0];
    await client.query('COMMIT');
    return { id: result.id, created: !existing };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
