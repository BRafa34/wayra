import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';
import { createPassenger, normalizeEmail } from './accounts.js';
import { inTransaction } from './db.js';

export const pendingEmailCode = 'CORREO_SIN_VERIFICAR';
export const invalidCredentials = 'El correo o la contraseña no son correctos.';

const codePattern = /^[0-9]{6}$/;
const maxAttempts = 5;
const resendWaitSeconds = 60;

export class EmailVerificationError extends Error {
  constructor(status, code, message, retryAfter) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

async function lockAccount(client, account) {
  const { rows: [current] } = await client.query(`
    SELECT correo_requiere_verificacion AND correo_verificado_en IS NULL AS pendiente
    FROM cuenta
    WHERE cuenta_id = $1 AND lower(correo) = $2 AND contrasena_hash = $3 AND estado = 'activa'
    FOR UPDATE
  `, [account.id, account.correo, account.contrasena_hash]);
  if (!current) throw new EmailVerificationError(401, 'CREDENCIALES_INVALIDAS', invalidCredentials);
  if (!current.pendiente) {
    throw new EmailVerificationError(409, 'CORREO_YA_HABILITADO', 'Esta cuenta ya puede iniciar sesión.');
  }
}

async function getChallenge(client, accountId) {
  const { rows: [challenge] } = await client.query(`
    SELECT codigo_hmac, intentos, vence_en <= clock_timestamp() AS vencido,
      CEIL(EXTRACT(EPOCH FROM emitido_en + make_interval(secs => ${resendWaitSeconds}) - clock_timestamp()))::int AS espera
    FROM verificacion_correo WHERE cuenta_id = $1
  `, [accountId]);
  return challenge;
}

export function createEmailVerification({ secret, send }) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
    throw new Error('WAYRA_EMAIL_CODE_SECRET debe tener al menos 32 bytes.');
  }

  function fingerprint(id, correo, code) {
    return createHmac('sha256', secret).update(JSON.stringify([id, correo, code])).digest('hex');
  }

  async function issueCode(client, id, correo, previousHash) {
    let code;
    let hash;
    do {
      code = randomInt(1_000_000).toString().padStart(6, '0');
      hash = fingerprint(id, correo, code);
    } while (hash === previousHash);

    const { rows: [{ emitido_en: issuedAt }] } = await client.query(`
      INSERT INTO verificacion_correo (cuenta_id, codigo_hmac, emitido_en, vence_en)
      VALUES ($1, $2, statement_timestamp(), statement_timestamp() + interval '15 minutes')
      ON CONFLICT (cuenta_id) DO UPDATE SET
        codigo_hmac = excluded.codigo_hmac, emitido_en = excluded.emitido_en,
        vence_en = excluded.vence_en, intentos = 0
      RETURNING emitido_en
    `, [id, hash]);
    return { code, issuedAt };
  }

  async function deliver(correo, { code, issuedAt }) {
    let correoEnviado = true;
    try {
      await send(correo, code);
    } catch {
      console.warn('No se pudo enviar el código de verificación de correo.');
      correoEnviado = false;
    }
    const remainingSeconds = Math.ceil((+issuedAt - Date.now()) / 1000 + resendWaitSeconds);
    const esperaReenvio = Math.max(0, Math.min(resendWaitSeconds, remainingSeconds));
    return { correoEnviado, esperaReenvio };
  }

  return {
    async resendWait(db, accountId) {
      return Math.max(0, (await getChallenge(db, accountId))?.espera ?? 0);
    },

    async register(db, input) {
      const correo = normalizeEmail(input.correo);
      const { id, challenge } = await inTransaction(db, async client => {
        const id = await createPassenger(client, input, { requiresEmailVerification: true });
        return { id, challenge: await issueCode(client, id, correo) };
      });
      return { id, ...await deliver(correo, challenge) };
    },

    async resend(db, account) {
      const { id, correo } = account;
      const challenge = await inTransaction(db, async client => {
        await lockAccount(client, account);
        const challenge = await getChallenge(client, id);
        if (challenge?.espera > 0) {
          throw new EmailVerificationError(429, 'REENVIO_EN_ESPERA',
            `Puedes reenviar el código en ${challenge.espera} s.`, challenge.espera);
        }
        return issueCode(client, id, correo, challenge?.codigo_hmac);
      });
      return deliver(correo, challenge);
    },

    async confirm(db, account, code) {
      if (typeof code !== 'string' || !codePattern.test(code)) {
        throw new EmailVerificationError(400, 'CODIGO_INVALIDO', 'Ingresa el código de seis dígitos.');
      }
      const { id, correo } = account;
      const failure = await inTransaction(db, async client => {
        await lockAccount(client, account);
        const challenge = await getChallenge(client, id);
        if (!challenge || challenge.vencido) return 'CODIGO_VENCIDO';
        if (challenge.intentos >= maxAttempts) return 'CODIGO_AGOTADO';

        const hash = fingerprint(id, correo, code);
        if (!timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(challenge.codigo_hmac, 'hex'))) {
          await client.query('UPDATE verificacion_correo SET intentos = intentos + 1 WHERE cuenta_id = $1', [id]);
          return challenge.intentos + 1 >= maxAttempts ? 'CODIGO_AGOTADO' : 'CODIGO_INCORRECTO';
        }
        await client.query('UPDATE cuenta SET correo_verificado_en = now() WHERE cuenta_id = $1', [id]);
        await client.query('DELETE FROM verificacion_correo WHERE cuenta_id = $1', [id]);
        return null;
      });
      if (failure) {
        const messages = {
          CODIGO_VENCIDO: 'El código venció. Solicita uno nuevo.',
          CODIGO_AGOTADO: 'Agotaste los intentos de este código. Solicita uno nuevo.',
          CODIGO_INCORRECTO: 'El código es incorrecto. Revisa tu correo y vuelve a intentarlo.',
        };
        throw new EmailVerificationError(422, failure, messages[failure]);
      }
    },
  };
}

export function createSmtpSender(env = process.env) {
  const host = env.SMTP_HOST?.trim();
  const from = env.SMTP_FROM?.trim();
  const port = Number(env.SMTP_PORT || 587);
  const user = env.SMTP_USER;
  const pass = env.SMTP_PASSWORD;
  if (!host && !from && !user && !pass) return null;
  if (!host || !from
    || !Number.isInteger(port) || port < 1 || port > 65535 || Boolean(user) !== Boolean(pass)) {
    console.warn('Configuración SMTP incompleta de Wayra.');
    return null;
  }

  const secure = env.SMTP_SECURE === undefined ? port === 465 : env.SMTP_SECURE === 'true';
  const transporter = nodemailer.createTransport({
    host, port, secure,
    requireTLS: !secure && env.SMTP_REQUIRE_TLS !== 'false',
    auth: user ? { user, pass } : undefined,
    connectionTimeout: 3500,
    greetingTimeout: 3500,
    socketTimeout: 6000,
  });
  return async ({ correo, subject, text }) => {
    const result = await transporter.sendMail({ from, to: { address: correo, name: '' }, subject, text });
    if (!result.accepted?.length) throw new Error('El servidor SMTP no aceptó el mensaje.');
  };
}

export function createSmtpEmailVerification(env = process.env, sendMail = createSmtpSender(env)) {
  if (!sendMail) return null;
  const secret = env.WAYRA_EMAIL_CODE_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    console.warn('Configuración incompleta del correo de verificación de Wayra.');
    return null;
  }

  return createEmailVerification({
    secret,
    send(correo, code) {
      return sendMail({
        correo,
        subject: 'Verifica tu correo en Wayra',
        text: `Tu código de verificación de Wayra es ${code}.\nVence en 15 minutos y solo se puede usar una vez.\nSi no registraste una cuenta en Wayra, ignora este mensaje.`,
      });
    },
  });
}
