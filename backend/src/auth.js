import { createHash, createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Router, json } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AccountValidationError, activePassenger, emailConfirmed, hasRole, normalizeEmail, operationalOrganization, requiredText } from './accounts.js';
import { listActiveOrganizations, listAvailableLines, validId, vehicleDriverRole } from './drivers.js';
import { serviceRoutes } from './services.js';
import { placesRoutes } from './places.js';
import {
  OrganizationRequestError, enableOrganization, listOrganizationRequests, readOrganizationRequest, reviewOrganizationRequest,
  saveOrganizationRequest, validateOrganizationRequest,
} from './organization-requests.js';
import { inTransaction } from './db.js';
import { EmailVerificationError, invalidCredentials, pendingEmailCode } from './email-verification.js';
import { minimumPasswordLength, validNewPassword, validPassword, verifyPassword } from './password.js';
import { createPasswordReset, invalidResetLink, resetRequestedMessage } from './password-reset.js';

const cookieName = 'wayra_sesion';
const resendWaitHeader = 'X-Wayra-Espera-Reenvio';
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const accountFields = `cuenta.cuenta_id::text AS id, cuenta.nombre, cuenta.correo, cuenta.telefono,
  (SELECT conductor.estado FROM conductor
    WHERE conductor.cuenta_id = cuenta.cuenta_id AND EXISTS (
      SELECT 1 FROM vehiculo JOIN organizacion USING (organizacion_id)
      WHERE vehiculo.conductor_id = conductor.conductor_id AND vehiculo.estado = 'activo'
        AND ${operationalOrganization} AND ${vehicleDriverRole}
    )
  ) AS "conductorEstado"`;

function sessionHash(token) {
  return tokenPattern.test(token ?? '') ? createHash('sha256').update(token).digest('hex') : null;
}

function requestToken(req) {
  if (req.headers.authorization) return /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization)?.[1];
  const cookie = req.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));
  return cookie?.slice(cookieName.length + 1);
}

async function findSession(db, hash, lock = false) {
  if (!hash) return null;
  const { rows: [session] } = await db.query(`
    SELECT ${accountFields}, sesion_cuenta.vence_en
    FROM sesion_cuenta JOIN cuenta USING (cuenta_id)
    WHERE token_hash = $1 AND vence_en > now() AND ${activePassenger} AND ${emailConfirmed}
    ${lock ? 'FOR UPDATE OF cuenta, sesion_cuenta' : ''}
  `, [hash]);
  if (!session) return null;
  const { vence_en: venceEn, ...cuenta } = session;
  return { cuenta, venceEn };
}

function inactiveSession(res) {
  return res.status(401).json({ error: 'La sesión no está activa.' });
}

function upload(value, allowed, maxBytes) {
  if (!value || !allowed.includes(value.mime) || typeof value.base64 !== 'string' ||
    value.base64.length > Math.ceil(maxBytes / 3) * 4 || !/^[a-z0-9+/]+={0,2}$/iu.test(value.base64)) return null;
  const bytes = Buffer.from(value.base64,'base64');
  const signature = bytes.subarray(0,8).toString('hex');
  const expected = {'application/pdf':'255044462d','image/jpeg':'ffd8ff','image/png':'89504e470d0a1a0a'}[value.mime];
  return bytes.length <= maxBytes && signature.startsWith(expected) ? bytes : null;
}

function passengerPreferences(input = {}) {
  const result = {};
  for (const [key, choices] of Object.entries({texto:['normal','pequeno','grande'],idioma:['es','qu','en'],distancia:['km','mi']})) {
    if (choices.includes(input[key])) result[key] = input[key];
  }
  for (const key of ['reducirMovimiento','altoContraste','avisosVoz','menosCaminata','bloquearPagos']) {
    if (typeof input[key] === 'boolean') result[key] = input[key];
  }
  return result;
}

function sendOrganizationError(res, error) {
  if (!(error instanceof OrganizationRequestError)) throw error;
  const { status, field, index } = error;
  return res.status(status).json({ error: error.message, campo: field, indice: index });
}

function emailDeliveryResponse(res, status, { esperaReenvio, ...delivery }) {
  return res.set(resendWaitHeader, String(esperaReenvio)).status(status).json(delivery);
}

export function authRoutes(db, {
  cookieSecure = false, webOrigin, expoWebOrigin, emailVerification, passwordReset = createPasswordReset(),
  sendAccountMail = null, loginSecret = randomBytes(32),
} = {}) {
  const router = Router();
  const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: cookieSecure, path: '/api/v1' };
  const authJson = json({ limit: '8kb' });
  const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Demasiados intentos. Vuelve a intentarlo en unos minutos.' },
  });
  const registrationLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Has intentado crear una cuenta demasiadas veces. Vuelve a intentarlo en unos minutos.' },
  });
  const verificationLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Demasiados intentos de verificación. Vuelve a intentarlo en unos minutos.' },
  });
  const resetRequestLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Demasiadas solicitudes de restablecimiento. Vuelve a intentarlo en unos minutos.' },
  });
  const resetAttemptLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Demasiados intentos de restablecimiento. Vuelve a intentarlo en unos minutos.' },
  });

  function requireEmailVerification(_req, res, next) {
    if (emailVerification) return next();
    return res.status(503).json({ error: 'La verificación de correo no está disponible en este momento.' });
  }

  function allowRead(role, read) {
    return async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const session = await findSession(db, sessionHash(requestToken(req)));
      if (!session) return inactiveSession(res);
      const organizationId = req.params.organizacionId ?? null;
      if ((organizationId !== null && !validId(organizationId)) ||
          !(await hasRole(db, session.cuenta.id, role, organizationId))) {
        return res.status(403).json({ error: 'No tienes permiso para consultar este recurso.' });
      }
      try {
        res.json(await read(session.cuenta.id, organizationId, req));
      } catch (error) {
        sendOrganizationError(res, error);
      }
    };
  }

  async function authenticate(body, res) {
    const correo = normalizeEmail(body?.correo);
    const contrasena = body?.contrasena;
    if (!correo || !validPassword(contrasena)) {
      res.status(400).json({ error: 'Ingresa un correo válido y tu contraseña.' });
      return null;
    }
    const { rows: [account] } = await db.query(`
      SELECT cuenta_id::text AS id, contrasena_hash, ${emailConfirmed} AS correo_habilitado,
        segundo_factor_correo, avisar_inicio
      FROM cuenta
      WHERE lower(correo) = $1 AND ${activePassenger}
    `, [correo]);
    if (!(await verifyPassword(contrasena, account?.contrasena_hash))) {
      res.status(401).json({ error: invalidCredentials });
      return null;
    }
    return { ...account, correo };
  }

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('origin');
    const expectedOrigin = webOrigin ?? `${req.protocol}://${req.get('host')}`;
    const isExpoWeb = expoWebOrigin && origin === expoWebOrigin;
    if (req.get('sec-fetch-site') === 'cross-site'
      || (origin && origin !== expectedOrigin && origin !== passwordReset.origin && !isExpoWeb)) {
      return res.status(403).json({ error: 'Origen de solicitud no autorizado.' });
    }
    res.vary('Origin');
    if (isExpoWeb) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Credentials', 'true');
      res.set('Access-Control-Expose-Headers', `${resendWaitHeader}, Retry-After`);
      if (req.method === 'OPTIONS') {
        return res.set({
          'Access-Control-Allow-Methods': 'GET, POST',
          'Access-Control-Allow-Headers': 'Content-Type',
        }).status(204).end();
      }
    }
    next();
  });

  router.post('/registro', registrationLimit, requireEmailVerification, authJson, async (req, res) => {
    try {
      emailDeliveryResponse(res, 201, await emailVerification.register(db, req.body ?? {}));
    } catch (error) {
      if (error instanceof AccountValidationError) {
        return res.status(400).json({ error: error.message });
      }
      if (error.code === '23505' && ['cuenta_correo_key', 'uq_cuenta_correo_normalizado'].includes(error.constraint)) {
        return res.status(409).json({ error: 'Ya existe una cuenta con ese correo. Puedes iniciar sesión.' });
      }
      throw error;
    }
  });

  function verificationHandler(action) {
    return async (req, res) => {
      const account = await authenticate(req.body, res);
      if (!account) return;
      try {
        if (action === 'resend') return emailDeliveryResponse(res, 200, await emailVerification.resend(db, account));
        await emailVerification.confirm(db, account, req.body?.codigo);
        res.status(204).end();
      } catch (error) {
        if (!(error instanceof EmailVerificationError)) throw error;
        if (error.retryAfter) res.set('Retry-After', String(error.retryAfter));
        return res.status(error.status).json({ error: error.message, codigo: error.code });
      }
    };
  }

  router.post('/correo/verificar', verificationLimit, requireEmailVerification, authJson, verificationHandler('confirm'));
  router.post('/correo/reenviar', verificationLimit, requireEmailVerification, authJson, verificationHandler('resend'));

  router.post('/contrasena/solicitar', resetRequestLimit, authJson, (req, res) => {
    const correo = normalizeEmail(req.body?.correo);
    if (!correo) return res.status(400).json({ error: 'Escribe un correo electrónico válido.' });
    if (!passwordReset.canSend) {
      return res.status(503).json({ error: 'El restablecimiento de contraseña no está disponible en este momento.' });
    }
    res.status(202).json({ mensaje: resetRequestedMessage });
    // El envío se realiza después de responder para mantener el mismo resultado para cualquier correo.
    passwordReset.request(db, correo).catch(() => console.warn('No se pudo completar el envío de restablecimiento de Wayra.'));
  });

  router.post('/contrasena/comprobar', resetAttemptLimit, authJson, async (req, res) => {
    if (!(await passwordReset.check(db, req.body?.token))) {
      return res.status(422).json({ error: invalidResetLink });
    }
    res.status(204).end();
  });

  router.post('/contrasena/restablecer', resetAttemptLimit, authJson, async (req, res) => {
    const { token, contrasena, confirmacion } = req.body ?? {};
    if (!validNewPassword(contrasena)) {
      return res.status(400).json({ error: `Usa una contraseña de ${minimumPasswordLength} caracteres como mínimo y hasta 1024 bytes.` });
    }
    if (contrasena !== confirmacion) return res.status(400).json({ error: 'Las contraseñas deben coincidir.' });
    if (!(await passwordReset.confirm(db, token, contrasena))) {
      return res.status(422).json({ error: invalidResetLink });
    }
    res.status(204).end();
  });

  router.post('/login', loginLimit, authJson, async (req, res) => {
    const account = await authenticate(req.body, res);
    if (!account) return;
    if (!account.correo_habilitado) {
      if (emailVerification) {
        res.set(resendWaitHeader, String(await emailVerification.resendWait(db, account.id)));
      }
      return res.status(403).json({
        error: 'Verifica tu correo antes de iniciar sesión.',
        codigo: pendingEmailCode,
      });
    }

    const {reto, codigo} = req.body ?? {};
    const hashCode = (challenge, digits) => createHmac('sha256', loginSecret).update(challenge + ':' + digits).digest('hex');
    if (account.segundo_factor_correo && !reto) {
      if (!sendAccountMail) return res.status(503).json({error:'El envío de códigos de inicio no está disponible.'});
      const challenge = randomBytes(32).toString('base64url');
      const hash = sessionHash(challenge);
      const digits = String(randomInt(100000,1000000));
      const saved = await db.query(`
        INSERT INTO segundo_factor_inicio(cuenta_id,referencia_hash,codigo_hash,vence_en)
        VALUES ($1,$2,$3,now()+interval '5 minutes')
        ON CONFLICT (cuenta_id) DO UPDATE SET referencia_hash=EXCLUDED.referencia_hash,
          codigo_hash=EXCLUDED.codigo_hash, vence_en=EXCLUDED.vence_en, intentos=0
        WHERE segundo_factor_inicio.vence_en < now()+interval '4 minutes'
      `, [account.id,hash,hashCode(challenge,digits)]);
      if (!saved.rowCount) return res.status(429).json({error:'Espera un minuto antes de solicitar otro código.'});
      try {
        await sendAccountMail({correo:account.correo,subject:'Código de inicio de sesión de Wayra',
          text:'Tu código es ' + digits + '. Vence en 5 minutos.'});
      } catch {
        await db.query('DELETE FROM segundo_factor_inicio WHERE cuenta_id=$1 AND referencia_hash=$2',[account.id,hash]);
        return res.status(503).json({error:'No se pudo enviar el código de inicio de sesión.'});
      }
      return res.status(403).json({error:'Ingresa el código que enviamos a tu correo.', codigo:'SEGUNDO_FACTOR', reto:challenge});
    }
    let hash = null;
    let proof = null;
    if (account.segundo_factor_correo) {
      hash = typeof reto === 'string' ? sessionHash(reto) : null;
      if (!hash || typeof codigo !== 'string' || !/^\d{6}$/u.test(codigo)) {
        return res.status(403).json({error:'Escribe el código de seis dígitos.',codigo:'SEGUNDO_FACTOR_INVALIDO'});
      }
      proof = hashCode(reto,codigo);
      await db.query(`
        UPDATE segundo_factor_inicio SET intentos = intentos + 1 WHERE cuenta_id=$1 AND referencia_hash=$2
          AND codigo_hash<>$3 AND vence_en>now() AND intentos<5
      `, [account.id,hash,proof]);
    }
    const token = randomBytes(32).toString('base64url');
    const client = req.get('x-wayra-client') === 'mobile' ? 'movil' : 'web';
    const { rows: [session] } = await db.query(`
      WITH elegible AS (
        SELECT cuenta_id FROM cuenta
        WHERE cuenta_id = $2 AND contrasena_hash = $3 AND ${activePassenger} AND ${emailConfirmed}
        FOR UPDATE
      ), prueba AS (
        DELETE FROM segundo_factor_inicio
        WHERE cuenta_id IN (SELECT cuenta_id FROM elegible) AND referencia_hash=$5 AND codigo_hash=$6
          AND vence_en > now() AND intentos < 5
        RETURNING cuenta_id
      ), nueva AS (
        INSERT INTO sesion_cuenta (token_hash, cuenta_id, vence_en, cliente)
        SELECT $1, cuenta_id, now() + interval '7 days', $7 FROM elegible
        WHERE NOT (SELECT segundo_factor_correo FROM cuenta WHERE cuenta_id=elegible.cuenta_id)
          OR EXISTS (SELECT 1 FROM prueba)
        RETURNING cuenta_id, vence_en
      ), anterior AS (
        DELETE FROM sesion_cuenta WHERE token_hash = $4 AND EXISTS (SELECT 1 FROM nueva)
      )
      SELECT ${accountFields}, nueva.vence_en FROM nueva JOIN cuenta USING (cuenta_id)
    `, [sessionHash(token), account.id, account.contrasena_hash, sessionHash(requestToken(req)),hash,proof,client]);
    if (!session) {
      if (account.segundo_factor_correo) return res.status(403).json({error:'Código incorrecto, agotado o vencido.',codigo:'SEGUNDO_FACTOR_INVALIDO'});
      return res.status(401).json({ error: invalidCredentials });
    }

    const { vence_en: venceEn, ...cuenta } = session;
    if (sendAccountMail && account.avisar_inicio) void sendAccountMail({
      correo:account.correo, subject:'Nuevo inicio de sesión en Wayra',
      text:'Se abrió una sesión desde ' + (client === 'web' ? 'un navegador' : 'la app móvil') + '. Revisa tus sesiones desde Perfil si no reconoces este acceso.',
    }).catch(() => console.warn('No se pudo enviar el aviso de inicio de sesión.'));
    if (req.get('x-wayra-client') === 'mobile') return res.json({ cuenta, venceEn, token });
    res.cookie(cookieName, token, { ...cookieOptions, expires: venceEn }).json({ cuenta, venceEn });
  });

  router.get('/sesion', async (req, res) => {
    const session = await findSession(db, sessionHash(requestToken(req)));
    if (!session) return inactiveSession(res);
    res.json(session);
  });

  const mediaJson = json({limit:'1.5mb'});
  const accountOnly = run => async (req,res) => {
    const hash = sessionHash(requestToken(req));
    const session = await findSession(db, hash);
    if (!session) return inactiveSession(res);
    return run(req,res,session.cuenta.id,hash);
  };

  router.get('/perfil', accountOnly(async (_req,res,id,hash) => {
    const [details, sessions, tariffs] = await Promise.all([
      db.query(`SELECT nombre,correo,telefono,fecha_nacimiento::text AS "fechaNacimiento",
        contacto_nombre AS "contactoNombre",contacto_telefono AS "contactoTelefono",avatar_jpeg IS NOT NULL AS "foto",
        replace(encode(avatar_jpeg,'base64'),chr(10),'') AS "fotoBase64",
        preferencias_pasajero AS preferencias, segundo_factor_correo AS "segundoFactor",avisar_inicio AS "avisarInicio"
        FROM cuenta WHERE cuenta_id=$1`, [id]),
      db.query(`SELECT creada_en AS "desde",vence_en AS "venceEn",cliente,token_hash=$2 AS actual
        FROM sesion_cuenta WHERE cuenta_id=$1 AND vence_en>now() ORDER BY actual DESC, creada_en DESC`, [id,hash]),
      db.query(`SELECT categoria.nombre, categoria.codigo, acreditacion.estado,
        acreditacion.solicitada_en AS "solicitadaEn"
        FROM acreditacion_categoria acreditacion JOIN categoria_pasajero categoria USING(categoria_id) JOIN perfil_viajero USING(perfil_id)
        WHERE perfil_viajero.cuenta_id=$1 ORDER BY acreditacion.solicitada_en DESC LIMIT 15`, [id]),
    ]);
    res.json({perfil:details.rows[0],sesiones:sessions.rows,acreditaciones:tariffs.rows,correoSeguridad:Boolean(sendAccountMail)});
  }));

  router.post('/perfil', authJson, accountOnly(async (req,res,id) => {
    const {nombre,telefono,fechaNacimiento,contactoNombre,contactoTelefono} = req.body ?? {};
    const persona = requiredText(nombre,120);
    const phone = requiredText(telefono,30);
    const contact = contactoNombre ? requiredText(contactoNombre,120) : null;
    const contactPhone = contactoTelefono ? requiredText(contactoTelefono,30) : null;
    let date = null;
    if (fechaNacimiento) {
      const time = Date.parse(fechaNacimiento);
      if (typeof fechaNacimiento !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(fechaNacimiento) ||
        !Number.isFinite(time) || new Date(time).toISOString().slice(0,10) !== fechaNacimiento || time > Date.now()) {
        return res.status(400).json({error:'La fecha de nacimiento no es válida.'});
      }
      date = fechaNacimiento;
    }
    if (!persona || !phone || Boolean(contactoNombre) !== Boolean(contact) ||
      Boolean(contactoTelefono) !== Boolean(contactPhone) || Boolean(contact) !== Boolean(contactPhone)) {
      return res.status(400).json({error:'Verifica el nombre, teléfono y datos del contacto.'});
    }
    await db.query(`UPDATE cuenta SET nombre=$2,telefono=$3,fecha_nacimiento=$4,contacto_nombre=$5,
      contacto_telefono=$6,actualizado_en=now() WHERE cuenta_id=$1`,[id,persona,phone,date,contact,contactPhone]);
    res.status(204).end();
  }));

  router.get('/perfil/foto', accountOnly(async (_req,res,id) => {
    const {rows:[account]} = await db.query('SELECT avatar_jpeg FROM cuenta WHERE cuenta_id=$1',[id]);
    if (!account?.avatar_jpeg) return res.status(404).end();
    res.type('image/jpeg').send(account.avatar_jpeg);
  }));
  router.post('/perfil/foto', mediaJson, accountOnly(async (req,res,id) => {
    const image = req.body?.eliminar === true ? null : upload(req.body,['image/jpeg'],524288);
    if (!image && req.body?.eliminar !== true) return res.status(400).json({error:'La foto debe ser JPEG y pesar hasta 512 KB.'});
    await db.query('UPDATE cuenta SET avatar_jpeg=$2 WHERE cuenta_id=$1',[id,image]);
    res.status(204).end();
  }));

  router.post('/perfil/preferencias',authJson,accountOnly(async (req,res,id) => {
    await db.query(`UPDATE cuenta SET preferencias_pasajero=preferencias_pasajero || $2::jsonb WHERE cuenta_id=$1`,
      [id,passengerPreferences(req.body?.preferencias ?? {})]);
    res.status(204).end();
  }));

  const verifyCurrent = async (req,id,dbClient = db) => {
    const password = req.body?.contrasena;
    if (!validPassword(password)) return false;
    const {rows:[account]} = await dbClient.query('SELECT contrasena_hash FROM cuenta WHERE cuenta_id=$1',[id]);
    return verifyPassword(password,account?.contrasena_hash);
  };
  router.post('/perfil/verificar',loginLimit,authJson,accountOnly(async (req,res,id) => {
    if (!(await verifyCurrent(req,id))) return res.status(403).json({error:'La contraseña es incorrecta.'});
    res.status(204).end();
  }));
  router.post('/perfil/seguridad',loginLimit,authJson,accountOnly(async (req,res,id) => {
    const {segundoFactor,avisarInicio} = req.body ?? {};
    if (typeof segundoFactor !== 'boolean' || typeof avisarInicio !== 'boolean') return res.status(400).json({error:'Revisa las opciones de seguridad.'});
    if (!(await verifyCurrent(req,id))) return res.status(403).json({error:'La contraseña es incorrecta.'});
    if ((segundoFactor || avisarInicio) && !sendAccountMail) return res.status(503).json({error:'El correo de seguridad no está configurado.'});
    await db.query('UPDATE cuenta SET segundo_factor_correo=$2,avisar_inicio=$3 WHERE cuenta_id=$1',[id,segundoFactor,avisarInicio]);
    res.status(204).end();
  }));
  router.post('/perfil/sesiones/cerrar',authJson,accountOnly(async (_req,res,id,hash) => {
    await db.query('DELETE FROM sesion_cuenta WHERE cuenta_id=$1 AND token_hash<>$2',[id,hash]);
    res.status(204).end();
  }));
  router.post('/perfil/cerrar',loginLimit,authJson,accountOnly(async (req,res,id) => {
    if (!(await verifyCurrent(req,id))) return res.status(403).json({error:'La contraseña es incorrecta.'});
    const closed = await inTransaction(db, async client => {
      await client.query('SELECT cuenta_id FROM cuenta WHERE cuenta_id=$1 FOR UPDATE',[id]);
      const active = await client.query(`SELECT 1 FROM servicio JOIN conductor USING(conductor_id)
        WHERE conductor.cuenta_id=$1 AND servicio.estado='en_curso' LIMIT 1`,[id]);
      if (active.rowCount) return false;
      await client.query(`UPDATE cuenta SET estado='cerrada',avatar_jpeg=NULL,contacto_nombre=NULL,contacto_telefono=NULL
        WHERE cuenta_id=$1`,[id]);
      await client.query('DELETE FROM sesion_cuenta WHERE cuenta_id=$1',[id]);
      return true;
    });
    if (!closed) return res.status(409).json({error:'Finaliza el servicio de conductor antes de cerrar tu cuenta.'});
    res.clearCookie(cookieName,cookieOptions);
    res.status(204).end();
  }));

  router.post('/perfil/acreditacion',mediaJson,accountOnly(async (req,res,id) => {
    const {categoria,documento} = req.body ?? {};
    const bytes = upload(documento,['application/pdf','image/jpeg','image/png'],1048576);
    if (!['estudiante','adulto_mayor','discapacidad'].includes(categoria) || !bytes) {
      return res.status(400).json({error:'Elige una categoría y adjunta un respaldo PDF, JPEG o PNG de hasta 1 MB.'});
    }
    const result = await inTransaction(db, async client => {
      await client.query('SELECT cuenta_id FROM cuenta WHERE cuenta_id=$1 FOR UPDATE',[id]);
      const {rows:[profile]} = await client.query(`
        INSERT INTO perfil_viajero(cuenta_id,nombre) SELECT cuenta_id,nombre FROM cuenta WHERE cuenta_id=$1
        ON CONFLICT(cuenta_id) DO UPDATE SET nombre=EXCLUDED.nombre RETURNING perfil_id
      `, [id]);
      const pending = await client.query(`SELECT 1 FROM acreditacion_categoria JOIN categoria_pasajero USING(categoria_id)
        WHERE perfil_id=$1 AND codigo=$2 AND estado IN ('pendiente','aprobada')`,[profile.perfil_id,categoria]);
      if (pending.rowCount) return null;
      const {rows:[accreditation]} = await client.query(`
        INSERT INTO acreditacion_categoria(perfil_id,categoria_id,solicitada_por,fecha_nacimiento)
        SELECT $1,categoria_id,cuenta_id,fecha_nacimiento FROM categoria_pasajero CROSS JOIN cuenta
        WHERE codigo=$2 AND cuenta_id=$3 RETURNING acreditacion_id::text AS id
      `, [profile.perfil_id,categoria,id]);
      await client.query(`INSERT INTO acreditacion_documento(acreditacion_id,tipo,referencia_archivo,contenido,mime)
        VALUES ($1,$2,$3,$4,$5)`, [accreditation.id,categoria==='estudiante'?'constancia_estudios':'cedula',
        'archivo-privado:' + randomUUID(),bytes,documento.mime]);
      return accreditation;
    });
    if (!result) return res.status(409).json({error:'Ya tienes una solicitud pendiente o aprobada para esta categoría.'});
    res.status(201).json({solicitud:result.id,estado:'pendiente'});
  }));

  router.get('/organizaciones', async (req, res) => {
    if (!(await findSession(db, sessionHash(requestToken(req))))) return inactiveSession(res);
    const [organizaciones, lineas] = await Promise.all([listActiveOrganizations(db), listAvailableLines(db)]);
    res.json({ organizaciones, lineas });
  });

  router.get('/organizaciones/:organizacionId/lineas', allowRead('administrador_organizacion', async (_accountId, organizationId) => {
    const { rows } = await db.query(`
      SELECT ruta_id::text AS id, codigo, nombre, estado FROM ruta
      WHERE organizacion_id = $1 ORDER BY codigo, ruta_id
    `, [organizationId]);
    return { lineas: rows };
  }));

  router.get('/organizaciones/:organizacionId/puntos-control', allowRead('control_ruta', async (accountId, organizationId) => {
    const { rows } = await db.query(`
      SELECT punto_control_id::text AS id, punto_control.nombre, tipo, ruta_id::text AS "rutaId"
      FROM asignacion_control JOIN punto_control USING (punto_control_id)
      WHERE cuenta_id = $1 AND organizacion_id = $2 AND retirada_en IS NULL
        AND asignada_en <= now() AND punto_control.activo
      ORDER BY punto_control.nombre, punto_control_id
    `, [accountId, organizationId]);
    return { puntos: rows };
  }));

  router.get('/solicitudes-organizacion', allowRead('administrador_wayra', async () =>
    ({ solicitudes: await listOrganizationRequests(db) })));
  router.get('/solicitudes-organizacion/revisadas', allowRead('administrador_wayra', async () =>
    ({ solicitudes: await listOrganizationRequests(db, { reviewed: true }) })));
  router.get('/solicitudes-organizacion/:solicitudId', allowRead('administrador_wayra', async (cuentaId, _, req) =>
    ({ cuentaId, solicitud: await readOrganizationRequest(db, req.params.solicitudId) })));
  router.get('/mis-solicitudes-organizacion', allowRead('pasajero', async accountId =>
    ({ solicitudes: await listOrganizationRequests(db, { representativeId: accountId }) })));

  router.post('/solicitudes-organizacion/:solicitudId/revisiones', authJson, async (req, res) => {
    const hash = sessionHash(requestToken(req));
    if (!hash) return inactiveSession(res);
    try {
      const result = await inTransaction(db, async client => {
        const session = await findSession(client, hash, true);
        if (!session) return null;
        const { id: accountId } = session.cuenta;
        if (!(await hasRole(client, accountId, 'administrador_wayra'))) {
          throw new OrganizationRequestError('No tienes permiso para revisar solicitudes.', { status: 403 });
        }
        const displayedAccount = req.get('X-Wayra-Cuenta');
        if (displayedAccount && displayedAccount !== accountId) {
          throw new OrganizationRequestError('La sesión cambió. Vuelve a consultar la solicitud.', { status: 409 });
        }
        return reviewOrganizationRequest(client, req.params.solicitudId, accountId, req.body);
      });
      if (!result) return inactiveSession(res);
      const { id, estado, created } = result;
      res.status(created ? 201 : 200).json({ id, estado });
    } catch (error) {
      sendOrganizationError(res, error);
    }
  });

  router.post('/solicitudes-organizacion/:solicitudId/habilitacion', authJson, async (req, res) => {
    const hash = sessionHash(requestToken(req));
    if (!hash) return inactiveSession(res);
    try {
      const result = await inTransaction(db, async client => {
        const session = await findSession(client, hash);
        if (!session) return null;
        const { id: accountId } = session.cuenta;
        if (!(await hasRole(client, accountId, 'administrador_wayra'))) {
          throw new OrganizationRequestError('No tienes permiso para habilitar organizaciones.', { status: 403 });
        }
        const displayedAccount = req.get('X-Wayra-Cuenta');
        if (displayedAccount && displayedAccount !== accountId) {
          throw new OrganizationRequestError('La sesión cambió. Vuelve a consultar la solicitud.', { status: 409 });
        }
        return enableOrganization(client, req.params.solicitudId);
      });
      if (!result) return inactiveSession(res);
      const { organizacionId, created } = result;
      res.status(created ? 201 : 200).json({ organizacionId });
    } catch (error) {
      sendOrganizationError(res, error);
    }
  });

  router.post('/solicitudes-organizacion', authJson, async (req, res) => {
    const hash = sessionHash(requestToken(req));
    if (!hash) return inactiveSession(res);
    try {
      const result = await saveOrganizationRequest(db, async client => {
        const session = await findSession(client, hash, true);
        if (!session) return null;
        const displayedAccount = req.get('X-Wayra-Cuenta');
        if (displayedAccount && displayedAccount !== session.cuenta.id) {
          throw new OrganizationRequestError('La sesión cambió. Abre una nueva solicitud.', { status: 409 });
        }
        return { representativeId: session.cuenta.id, data: validateOrganizationRequest(req.body) };
      });
      if (!result) return inactiveSession(res);
      const { id, created } = result;
      res.status(created ? 201 : 200).json({ id, estado: 'pendiente' });
    } catch (error) {
      sendOrganizationError(res, error);
    }
  });

  router.post('/conductor', async (req, res) => {
    if (!(await findSession(db, sessionHash(requestToken(req))))) return inactiveSession(res);
    res.status(403).json({ error: 'La habilitación de conductor corresponde a tu organización.' });
  });

  router.post('/logout', async (req, res) => {
    const hash = sessionHash(requestToken(req));
    if (hash) await db.query('DELETE FROM sesion_cuenta WHERE token_hash = $1', [hash]);
    if (!req.headers.authorization) res.clearCookie(cookieName, cookieOptions);
    res.status(204).end();
  });

  router.use(serviceRoutes(db, (connection, req, lock) => findSession(connection, sessionHash(requestToken(req)), lock),
    (req) => sessionHash(requestToken(req))));
  router.use(placesRoutes(db, (connection, req) => findSession(connection, sessionHash(requestToken(req)))));
  return router;
}
