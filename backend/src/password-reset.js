import { createHash, randomBytes } from 'node:crypto';
import { activePassenger } from './accounts.js';
import { inTransaction } from './db.js';
import { hashPassword, minimumPasswordLength } from './password.js';
import { iconPaths } from '../../mobile-app/data/PlaceIcons.js';

const expirationMinutes = 15;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

export const resetRequestedMessage = 'Si hay una cuenta habilitada con ese correo, te enviaremos un enlace para restablecer tu contraseña.';
export const invalidResetLink = 'El enlace venció, ya se usó o no es válido. Solicita uno nuevo para continuar.';

function tokenHash(token) {
  return typeof token === 'string' && tokenPattern.test(token)
    ? createHash('sha256').update(token).digest('hex')
    : null;
}

function normalizeOrigin(value) {
  if (!URL.canParse(value ?? '')) return null;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || url.pathname !== '/' || url.search || url.hash) return null;
  return url.origin;
}

async function findAccount(db, hash) {
  if (!hash) return null;
  const { rows: [account] } = await db.query(`
    SELECT cuenta.cuenta_id::text AS id
    FROM restablecimiento_contrasena JOIN cuenta USING (cuenta_id)
    WHERE token_hash = $1 AND vence_en > clock_timestamp() AND ${activePassenger}
  `, [hash]);
  return account ?? null;
}

export function createPasswordReset({ origin, send } = {}) {
  const resetOrigin = normalizeOrigin(origin);
  return {
    origin: resetOrigin,
    canSend: Boolean(resetOrigin && send),

    async request(db, correo) {
      const token = randomBytes(32).toString('base64url');
      const hash = tokenHash(token);
      const issued = await inTransaction(db, async client => {
        const { rows: [account] } = await client.query(`
          SELECT cuenta_id FROM cuenta WHERE lower(correo) = $1 AND ${activePassenger}
          FOR UPDATE
        `, [correo]);
        if (!account) return false;
        const { rowCount } = await client.query(`
          INSERT INTO restablecimiento_contrasena (cuenta_id, token_hash, emitido_en, vence_en)
          VALUES ($1, $2, statement_timestamp(), statement_timestamp() + $3::int * interval '1 minute')
          ON CONFLICT (cuenta_id) DO UPDATE SET
            token_hash = excluded.token_hash, emitido_en = excluded.emitido_en, vence_en = excluded.vence_en
          WHERE restablecimiento_contrasena.emitido_en <= statement_timestamp() - interval '60 seconds'
        `, [account.cuenta_id, hash, expirationMinutes]);
        return rowCount === 1;
      });
      if (!issued) return;
      const link = new URL('/restablecer', resetOrigin);
      link.hash = new URLSearchParams({ token }).toString();
      await send({
        correo,
        subject: 'Restablece tu contraseña de Wayra',
        text: `Hola,\n\nRecibimos una solicitud para restablecer tu contraseña de Wayra. Abre este enlace para elegir una nueva:\n\n${link.href}\n\nEl enlace vence en ${expirationMinutes} minutos y se puede usar una sola vez. Si no solicitaste el cambio, puedes ignorar este correo.\n\nEquipo Wayra`,
      });
    },

    async check(db, token) {
      return Boolean(await findAccount(db, tokenHash(token)));
    },

    async confirm(db, token, password) {
      const hash = tokenHash(token);
      const account = await findAccount(db, hash);
      if (!account) return false;
      const passwordHash = await hashPassword(password);
      return inTransaction(db, async client => {
        const { rowCount: active } = await client.query(`
          SELECT cuenta_id FROM cuenta WHERE cuenta_id = $1 AND ${activePassenger}
          FOR UPDATE
        `, [account.id]);
        if (!active) return false;
        const { rowCount: used } = await client.query(`
          DELETE FROM restablecimiento_contrasena
          WHERE cuenta_id = $1 AND token_hash = $2 AND vence_en > clock_timestamp()
        `, [account.id, hash]);
        if (!used) return false;
        await client.query('UPDATE cuenta SET contrasena_hash = $2 WHERE cuenta_id = $1', [account.id, passwordHash]);
        await client.query('DELETE FROM sesion_cuenta WHERE cuenta_id = $1', [account.id]);
        return true;
      });
    },
  };
}

export function passwordResetPage(_req, res) {
  const nonce = randomBytes(16).toString('base64');
  res.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
  }).type('html').send(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>Restablecer contraseña · Wayra</title>
  <style nonce="${nonce}">
    :root{color-scheme:light;--bg:#f7f3fb;--card:#fff;--text:#211833;--muted:#645775;--primary:#50238a;--on:#fff;--line:#c4b6d4;--error:#9c2c28;--error-bg:#fff0ee}
    @media(prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#141019;--card:#221b2d;--text:#fbf6ff;--muted:#d9cee3;--primary:#cbb0fa;--on:#27133d;--line:#867695;--error:#ffb3aa;--error-bg:#431f24}}
    *{box-sizing:border-box}
    body{margin:0;min-height:100dvh;display:grid;align-items:center;padding:24px;background:var(--bg);color:var(--text);font:1rem/1.5 system-ui,sans-serif}
    main{width:min(100%,460px);margin:auto;padding:clamp(20px,5vw,36px);border:1px solid var(--line);border-radius:20px;background:var(--card)}
    a{color:var(--primary);text-underline-offset:3px}
    .brand{display:inline-flex;align-items:center;gap:8px;font-weight:750;font-size:1.15rem;margin-bottom:16px}
    h1{font-size:clamp(1.55rem,5vw,2rem);line-height:1.2;margin:0}
    p{color:var(--muted);margin:10px 0 18px;overflow-wrap:anywhere}
    label{display:block;margin:16px 0 6px;font-weight:620}
    input,button{min-height:48px;width:100%;font:inherit;border-radius:10px}
    input{padding:10px 12px;background:var(--card);color:var(--text);border:1px solid var(--line)}
    button{margin-top:16px;padding:10px 14px;color:var(--on);background:var(--primary);border:none;font-weight:700;cursor:pointer}
    button:disabled{opacity:.65;cursor:wait}
    button.link{background:none;color:var(--primary);text-decoration:underline}
    small{display:block;color:var(--muted);margin-top:6px}
    #error{border-radius:10px;padding:12px;background:var(--error-bg);color:var(--error)}
    :focus-visible{outline:2px solid var(--primary);outline-offset:3px}
  </style>
</head>
<body>
  <main aria-labelledby="title">
    <a class="brand" href="/"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="${iconPaths.marca}"/></svg>Wayra</a>
    <h1 id="title" tabindex="-1">Restablece tu contraseña</h1>
    <p id="description">Ingresa el correo de tu cuenta para solicitar un enlace.</p>
    <p id="error" role="alert" hidden></p>
    <form id="request" novalidate>
      <label for="email">Correo electrónico</label>
      <input id="email" type="email" autocomplete="email" maxlength="254" required>
      <button type="submit">Enviar enlace</button>
    </form>
    <form id="confirm" novalidate hidden>
      <label for="password">Nueva contraseña</label>
      <input id="password" type="password" autocomplete="new-password" minlength="${minimumPasswordLength}" maxlength="1024" aria-describedby="password-hint" required>
      <small id="password-hint">Usa al menos ${minimumPasswordLength} caracteres.</small>
      <label for="confirmation">Confirma tu nueva contraseña</label>
      <input id="confirmation" type="password" autocomplete="new-password" maxlength="1024" required>
      <button type="submit">Guardar contraseña</button>
      <button type="button" class="link" data-request>Solicitar otro enlace</button>
    </form>
    <div id="expired" hidden><button class="link" type="button" data-request>Solicitar otro enlace</button></div>
    <p id="back"><a href="/">Volver a iniciar sesión</a></p>
    <noscript><p>Activa JavaScript para restablecer tu contraseña.</p></noscript>
  </main>
  <script nonce="${nonce}">
    (() => {
      const byId = (id) => document.getElementById(id);
      const request = byId('request');
      const confirm = byId('confirm');
      const email = byId('email');
      const password = byId('password');
      const confirmation = byId('confirmation');
      const error = byId('error');
      let token = null;

      function showError(message = '') {
        error.textContent = message;
        error.hidden = !message;
      }

      function showView(view, title, description) {
        request.hidden = view !== 'request';
        confirm.hidden = view !== 'confirm';
        byId('expired').hidden = view !== 'expired';
        byId('title').textContent = title;
        byId('description').textContent = description;
        showError();
        byId('title').focus();
      }

      async function auth(path, body) {
        let response;
        try {
          response = await fetch('/api/v1/auth/contrasena/' + path, {
            method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
            signal: AbortSignal.timeout(8000),
          });
        } catch {
          throw new Error('No se pudo conectar con Wayra. Vuelve a intentarlo.');
        }
        if (response.status === 204) return null;
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) {
          const failure = new Error(data?.error || 'El servidor de Wayra no respondió correctamente.');
          failure.status = response.status;
          throw failure;
        }
        return data;
      }

      async function submit(form, work) {
        const button = form.querySelector('button[type="submit"]');
        if (button.disabled) return;
        const label = button.textContent;
        button.disabled = true;
        button.textContent = 'Procesando…';
        showError();
        try {
          await work();
        } catch (failure) {
          if (failure.status === 422) expireLink(failure.message);
          else showError(failure.message);
        } finally {
          button.disabled = false;
          button.textContent = label;
        }
      }

      function expireLink(message) {
        token = null;
        confirm.reset();
        showView('expired', 'El enlace ya no está disponible', message);
      }

      document.querySelectorAll('[data-request]').forEach(button => {
        button.addEventListener('click', () => {
          if (confirm.querySelector('button[type="submit"]').disabled) return;
          token = null;
          confirm.reset();
          showView('request', 'Solicita un nuevo enlace', 'Ingresa el correo de tu cuenta de Wayra.');
          email.focus();
        });
      });

      request.addEventListener('submit', event => {
        event.preventDefault();
        if (!email.value.trim() || !email.validity.valid) {
          showError('Escribe un correo electrónico válido.');
          email.focus();
          return;
        }
        submit(request, async () => {
          const result = await auth('solicitar', {correo: email.value.trim()});
          showView('requested', 'Revisa tu correo', result.mensaje);
        });
      });

      confirm.addEventListener('submit', event => {
        event.preventDefault();
        if ([...password.value].length < ${minimumPasswordLength}) {
          showError('Usa al menos ${minimumPasswordLength} caracteres para la nueva contraseña.');
          password.focus();
          return;
        }
        if (password.value !== confirmation.value) {
          showError('Las contraseñas deben coincidir.');
          confirmation.focus();
          return;
        }
        submit(confirm, async () => {
          await auth('restablecer', {token, contrasena: password.value, confirmacion: confirmation.value});
          token = null;
          confirm.reset();
          showView('done', 'Contraseña actualizada', 'Ya puedes iniciar sesión en Wayra con tu nueva contraseña.');
        });
      });

      function openLink() {
        const nextToken = new URLSearchParams(location.hash.slice(1)).get('token');
        if (nextToken === null) return;
        history.replaceState(null, '', location.pathname);
        token = nextToken;
        confirm.reset();
        showView('checking', 'Comprobando enlace', 'Espera un momento.');
        auth('comprobar', {token: nextToken}).then(() => {
          if (token !== nextToken) return;
          showView('confirm', 'Crea una nueva contraseña', 'Al actualizarla se cerrarán tus sesiones abiertas.');
          password.focus();
        }).catch(failure => {
          if (token !== nextToken) return;
          if (failure.status === 422) expireLink(failure.message);
          else {
            showView('confirm', 'Crea una nueva contraseña', 'Al actualizarla se cerrarán tus sesiones abiertas.');
            showError(failure.message);
          }
        });
      }

      window.addEventListener('hashchange', openLink);
      openLink();
    })();
  </script>
</body>
</html>`);
}
