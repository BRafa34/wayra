import { createApp } from './app.js';
import { createPool } from './db.js';
import { createSmtpEmailVerification, createSmtpSender } from './email-verification.js';
import { createPasswordReset } from './password-reset.js';
import { loadStreetCatalog } from './street-catalog.js';

const pool = createPool();
try {
  await pool.query('DELETE FROM sesion_cuenta WHERE vence_en <= now()');
} catch (error) {
  console.error('No se pudo iniciar Wayra. Revisa DATABASE_URL y ejecuta npm run db:init.', error.code ?? error.name);
  await pool.end();
  process.exit(1);
}

const cleanup = setInterval(() => {
  pool.query('DELETE FROM sesion_cuenta WHERE vence_en <= now()')
    .catch((error) => console.error('No se pudieron limpiar las sesiones vencidas.', error.code ?? error.name));
}, 60 * 60 * 1000);
cleanup.unref();

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? '3000');
const sendMail = createSmtpSender();
const webOrigin = process.env.WEB_ORIGIN;
const app = createApp(pool, {
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  webOrigin,
  expoWebOrigin: process.env.EXPO_WEB_ORIGIN,
  emailVerification: createSmtpEmailVerification(process.env, sendMail),
  sendAccountMail: sendMail,
  loginSecret: process.env.WAYRA_EMAIL_CODE_SECRET,
  passwordReset: createPasswordReset({
    origin: process.env.WAYRA_PASSWORD_RESET_ORIGIN || webOrigin || `http://localhost:${port}`,
    send: sendMail,
  }),
});
const server = app.listen(port, host);
server.on('listening', () => {
  console.log(`Wayra disponible en http://${host}:${port}`);
  loadStreetCatalog().catch(error => console.warn(error.message));
});
server.on('error', async (error) => {
  console.error('No se pudo abrir el servidor HTTP.', error.code ?? error.name);
  clearInterval(cleanup);
  await pool.end();
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    clearInterval(cleanup);
    server.close(() => pool.end());
  });
}
