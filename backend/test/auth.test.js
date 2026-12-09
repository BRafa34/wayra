import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { createPassenger } from '../src/accounts.js';
import { createEmailVerification } from '../src/email-verification.js';
import { migrateDatabase } from '../src/migrations.js';
import { hashPassword } from '../src/password.js';
import { createPasswordReset } from '../src/password-reset.js';
import { mappedTripPlan } from '../../mobile-app/map/planner.mjs';

const connectionString = process.env.WAYRA_TEST_DATABASE_URL;
const runCommand = promisify(execFile);

function grantRole(db, ...args) {
  const database = new URL(connectionString);
  database.searchParams.set('options', db.options.options);
  return runCommand(process.execPath, [
    fileURLToPath(new URL('../scripts/create-account.js', import.meta.url)), '--rol', ...args,
  ], { env: { ...process.env, DATABASE_URL: database.href } });
}

test('calcula un recorrido desde dos puntos sin buscar el nombre del lugar', () => {
  const origin = [-66.16, -17.388];
  const destination = [-66.15, -17.395];
  const coordinates = [origin, [-66.155, -17.39], destination];
  const routes = [{ codigo: '121', coordenadas: coordinates, paradas: [[0, 'Primera'], [2, 'Última']], demostracion: true }];
  const plan = mappedTripPlan(routes, origin, destination);
  assert.equal(plan.line, 'Línea 121 · Baja en Última');
  assert.deepEqual(plan.segments.transit, coordinates);
  assert.equal(mappedTripPlan(routes, destination, origin), null);
  const reverse = { ...routes[0], coordenadas: [...coordinates].reverse(), paradas: [[0, 'Última'], [2, 'Primera']] };
  assert.deepEqual(mappedTripPlan([...routes, reverse], destination, origin).segments.transit, [...coordinates].reverse());
  assert.equal(mappedTripPlan(routes, origin, [-66.15, -17.46]), null);
});

async function createTestDatabase(t, { beforeMigrate } = {}) {
  const schema = `wayra_test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Pool({ connectionString });
  t.after(() => admin.end());
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = new pg.Pool({ connectionString, options: `-c search_path=${schema}` });
  t.after(async () => {
    await db.end();
    // Esta conexión solo borra el esquema aleatorio creado por esta prueba.
    const cleanup = new pg.Client({ connectionString });
    await cleanup.connect();
    try { await cleanup.query(`DROP SCHEMA ${schema} CASCADE`); } finally { await cleanup.end(); }
  });
  await beforeMigrate?.(db);
  await migrateDatabase(db);
  return db;
}

test('solicitud de organización con PostgreSQL', { skip: !connectionString && 'Falta WAYRA_TEST_DATABASE_URL' }, async (t) => {
  const db = await createTestDatabase(t);
  const [representativeId, otherId] = await Promise.all(['representante', 'otra-cuenta'].map(cuenta => createPassenger(db, {
    nombre: 'Cuenta de demostración', correo: `${cuenta}@wayra.test`, telefono: '70000000', contrasena: 'Contraseña temporal 123',
  })));
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const auth = (path, body, headers) => fetch(`${origin}/api/v1/auth/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, ...headers }, body: JSON.stringify(body),
  });
  async function cookie(correo) {
    const response = await auth('login', { correo, contrasena: 'Contraseña temporal 123' });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }

  const first = await cookie('representante@wayra.test');
  const second = await cookie('representante@wayra.test');
  const other = await cookie('otra-cuenta@wayra.test');
  const submit = (body, session = first, headers) => auth('solicitudes-organizacion', body, { Cookie: session, ...headers });
  const sample = {
    nombreOrganizacion: ' Organización ficticia ', correoContacto: ' Contacto@Wayra.test ', lineas: [' U ', 'Línea demo 2'],
    representanteId: otherId,
  };
  assert.equal((await submit(sample, '')).status, 401);
  assert.equal((await submit(sample, first, { Origin: 'https://otro.example' })).status, 403);
  assert.equal((await submit(sample, other, { 'X-Wayra-Cuenta': representativeId })).status, 409);

  for (const [invalid, expected] of [
    [{ nombreOrganizacion: ' ' }, { campo: 'nombreOrganizacion' }],
    [{ nombreOrganizacion: 'X'.repeat(121) }, { campo: 'nombreOrganizacion' }],
    [{ correoContacto: 'sin-arroba' }, { campo: 'correoContacto' }],
    [{ lineas: 'U' }, { campo: 'lineas' }],
    [{ lineas: [] }, { campo: 'lineas' }],
    [{ lineas: Array.from({ length: 21 }, (_, index) => String(index)) }, { campo: 'lineas' }],
    [{ lineas: [' U ', 'u'] }, { campo: 'lineas', indice: 1 }],
    [{ lineas: ['\n'] }, { campo: 'lineas', indice: 0 }],
    [{ lineas: ['U\nL'] }, { campo: 'lineas', indice: 0 }],
    [{ lineas: ['X'.repeat(81)] }, { campo: 'lineas', indice: 0 }],
  ]) {
    const response = await submit({ ...sample, ...invalid });
    assert.equal(response.status, 400);
    const { error, ...fields } = await response.json();
    assert.ok(error);
    assert.deepEqual(fields, expected);
  }

  const concurrent = await Promise.all([submit(sample), submit(sample, second)]);
  assert.deepEqual(concurrent.map(response => response.status).sort(), [200, 201]);
  const [receipt, retry] = await Promise.all(concurrent.map(response => response.json()));
  assert.match(receipt.id, /^\d+$/u);
  assert.deepEqual(retry, { id: receipt.id, estado: 'pendiente' });

  const otherResponse = await submit(sample, other);
  assert.equal(otherResponse.status, 201);
  const otherReceipt = await otherResponse.json();
  assert.notEqual(otherReceipt.id, receipt.id);

  const { rows } = await db.query(`
    SELECT solicitud_id::text AS id, representante_id::text, nombre_organizacion, contacto, lineas_declaradas,
      organizacion_id, referencia_representacion
    FROM solicitud_organizacion ORDER BY solicitud_id
  `);
  const saved = {
    nombre_organizacion: 'Organización ficticia', contacto: 'contacto@wayra.test', lineas_declaradas: 'U\nLínea demo 2',
    organizacion_id: null, referencia_representacion: null,
  };
  assert.deepEqual(rows, [
    { ...saved, id: receipt.id, representante_id: representativeId },
    { ...saved, id: otherReceipt.id, representante_id: otherId },
  ]);

  const { rows: [counts] } = await db.query(`
    SELECT (SELECT count(*)::int FROM organizacion) AS organizations,
      (SELECT count(*)::int FROM ruta) AS routes,
      (SELECT count(*)::int FROM cuenta_rol) AS roles,
      (SELECT count(*)::int FROM revision_organizacion) AS reviews
  `);
  assert.deepEqual(counts, { organizations: 0, routes: 0, roles: 2, reviews: 0 });

  await db.query(`
    UPDATE sesion_cuenta SET creada_en = now() - interval '2 days', vence_en = now() - interval '1 day'
    WHERE cuenta_id = $1
  `, [representativeId]);
  assert.equal((await submit(sample)).status, 401);
});

test('bandeja de Wayra, decisiones e historial de solicitudes', { skip: !connectionString && 'Falta WAYRA_TEST_DATABASE_URL' }, async (t) => {
  const db = await createTestDatabase(t);
  const password = 'Contraseña temporal 123';
  const people = [['representante', 'Representante Demo'], ['otra', 'Otra cuenta'], ['admin', 'Revisión Demo'], ['segundo', 'Otro revisor']];
  await Promise.all(people.map(([key, nombre]) => createPassenger(db, {
    nombre, correo: `${key}@wayra.test`, telefono: '70000000', contrasena: password,
  })));
  await grantRole(db, 'admin@wayra.test', 'administrador_wayra');
  await grantRole(db, 'segundo@wayra.test', 'administrador_wayra');
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const path = 'solicitudes-organizacion';
  const request = (route, cookie, body) => fetch(`${origin}/api/v1/auth/${route}`, {
    method: body ? 'POST' : 'GET', headers: { Origin: origin, Cookie: cookie ?? '', 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const signIn = async key => {
    const response = await request('login', null, { correo: `${key}@wayra.test`, contrasena: password });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const [representative, other, firstAdmin, secondAdmin] = await Promise.all(people.map(([key]) => signIn(key)));
  const receipts = [];
  for (const nombreOrganizacion of ['Primera Demo', 'Segunda Demo', 'Tercera Demo']) {
    const response = await request(path, representative, { nombreOrganizacion, correoContacto: 'contacto@wayra.test', lineas: ['U', 'Demo'] });
    assert.equal(response.status, 201);
    receipts.push((await response.json()).id);
  }
  const [first, second, third] = receipts.map(id => `${path}/${id}`);
  const correction = { decision: 'correccion', detalle: 'Aclara la línea Demo.\nConfirma el correo.' };
  for (const route of [path, `${path}/revisadas`, first]) {
    assert.equal((await request(route)).status, 401);
    assert.equal((await request(route, representative)).status, 403);
  }
  assert.equal((await request(`${first}/revisiones`, representative, correction)).status, 403);
  assert.equal((await request(`${first}/revisiones`, null, correction)).status, 401);
  assert.equal((await request(`${first}/revisiones`, firstAdmin, { decision: 'correccion' })).status, 400);
  assert.equal((await request(`${second}/revisiones`, firstAdmin, { decision: 'rechazada', detalle: ' ' })).status, 400);
  assert.equal((await request(`${second}/revisiones`, firstAdmin, { decision: 'pendiente' })).status, 400);
  assert.equal((await request(`${path}/999/revisiones`, firstAdmin, correction)).status, 404);

  const saved = await request(`${first}/revisiones`, firstAdmin, correction);
  assert.equal(saved.status, 201);
  const receipt = await saved.json();
  const retry = await request(`${first}/revisiones`, firstAdmin, correction);
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), receipt);
  assert.equal((await request(`${first}/revisiones`, secondAdmin, correction)).status, 409);
  assert.equal((await request(`${second}/revisiones`, firstAdmin, { decision: 'rechazada', detalle: 'Datos incompletos' })).status, 201);
  const concurrent = await Promise.all([
    request(`${third}/revisiones`, firstAdmin, { decision: 'aprobada' }),
    request(`${third}/revisiones`, secondAdmin, { decision: 'aprobada' }),
  ]);
  assert.deepEqual(concurrent.map(response => response.status).sort(), [201, 409]);

  assert.deepEqual(await (await request(path, firstAdmin)).json(), { solicitudes: [] });
  const archived = (await (await request(`${path}/revisadas`, firstAdmin)).json()).solicitudes;
  assert.deepEqual(archived.map(item => item.estado), ['aprobada', 'rechazada', 'correccion']);
  const { solicitud } = await (await request(first, firstAdmin)).json();
  assert.equal(solicitud.representante, 'Representante Demo');
  assert.equal(solicitud.correoContacto, 'contacto@wayra.test');
  assert.deepEqual(solicitud.lineas, ['U', 'Demo']);
  const [{ revisadaEn, ...entry }] = solicitud.revisiones;
  assert.ok(Number.isFinite(Date.parse(revisadaEn)));
  assert.deepEqual(solicitud.revisiones.length, 1);
  assert.deepEqual(entry, { ...correction, id: receipt.id, revisor: 'Revisión Demo' });
  const own = (await (await request('mis-solicitudes-organizacion', representative)).json()).solicitudes;
  assert.deepEqual(own.map(item => item.estado), ['aprobada', 'rechazada', 'correccion']);
  assert.equal(own[2].detalle, correction.detalle);
  assert.equal('revisor' in own[2], false);
  assert.deepEqual(await (await request('mis-solicitudes-organizacion', other)).json(), { solicitudes: [] });
  const { rows: [counts] } = await db.query(`
    SELECT (SELECT count(*)::int FROM revision_organizacion) AS revisiones,
      (SELECT count(*)::int FROM organizacion) AS organizaciones,
      (SELECT count(*)::int FROM cuenta_rol WHERE organizacion_id IS NOT NULL) AS permisos
  `);
  assert.deepEqual(counts, { revisiones: 3, organizaciones: 0, permisos: 0 });
});

test('primer administrador solo para un folio aprobado y bloqueo operativo de solicitudes pendientes', {
  skip: !connectionString && 'Falta WAYRA_TEST_DATABASE_URL',
}, async (t) => {
  const db = await createTestDatabase(t);
  const password = 'Contraseña temporal 123';
  const [representativeId] = await Promise.all(['representante', 'wayra', 'personal'].map(key => createPassenger(db, {
    nombre: `${key} de prueba`, correo: `${key}@wayra.test`, telefono: '70000000', contrasena: password,
  })));
  await grantRole(db, 'wayra@wayra.test', 'administrador_wayra');
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = (path, session, body, headers) => fetch(`${origin}/api/v1/auth/${path}`, {
    method: body ? 'POST' : 'GET', headers: { Cookie: session ?? '', Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: body && JSON.stringify(body),
  });
  const signIn = async key => {
    const response = await request('login', null, { correo: `${key}@wayra.test`, contrasena: password });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const [representative, admin, anotherSession, outsider] = await Promise.all(
    ['representante', 'wayra', 'wayra', 'personal'].map(signIn),
  );
  const submit = async nombreOrganizacion => {
    const response = await request('solicitudes-organizacion', representative, {
      nombreOrganizacion, correoContacto: 'contacto@wayra.test', lineas: ['Línea Demo'],
    });
    assert.equal(response.status, 201);
    return (await response.json()).id;
  };
  const approvedId = await submit('Aprobada Demo');
  const pendingId = await submit('Pendiente Demo');
  const rejectedId = await submit('Rechazada Demo');
  const correctionId = await submit('Corrección Demo');
  const enable = (id, session, headers) => request(`solicitudes-organizacion/${id}/habilitacion`, session, {}, headers);
  const decide = (id, decision, detalle) => request(`solicitudes-organizacion/${id}/revisiones`, admin, { decision, detalle });

  assert.equal((await enable(approvedId, admin)).status, 409);
  assert.equal((await decide(rejectedId, 'rechazada', 'Datos incompletos')).status, 201);
  assert.equal((await decide(correctionId, 'correccion', 'Falta una línea')).status, 201);
  assert.equal((await enable(rejectedId, admin)).status, 409);
  assert.equal((await enable(correctionId, admin)).status, 409);

  // Un folio pendiente vinculado por datos previos tampoco debe operar si existen rutas o roles cargados.
  const { rows: [legacy, blocked] } = await db.query(`
    INSERT INTO organizacion (nombre) VALUES ('Legada Demo'), ('Pendiente vinculada') RETURNING organizacion_id::text AS id
  `);
  await db.query('UPDATE solicitud_organizacion SET organizacion_id = $1 WHERE solicitud_id = $2', [blocked.id, pendingId]);
  await db.query(`
    INSERT INTO cuenta_rol (cuenta_id, rol_id, organizacion_id)
    SELECT $1, rol_id, $2 FROM rol WHERE codigo = 'administrador_organizacion'
  `, [representativeId, blocked.id]);
  const { rows: [blockedRoute] } = await db.query(`
    INSERT INTO ruta (organizacion_id, codigo, nombre) VALUES ($1, 'X', 'Bloqueada'), ($2, 'L', 'Legada')
    RETURNING ruta_id::text AS id
  `, [blocked.id, legacy.id]);
  await db.query(`
    INSERT INTO recorrido (ruta_id, sentido, origen, destino, es_demo)
    SELECT ruta_id, 'ida', 'Origen Demo', 'Destino Demo', true FROM ruta
  `);
  const catalog = await (await fetch(`${origin}/api/v1/publico/rutas`)).json();
  assert.deepEqual(catalog.rutas.map(route => route.codigo), ['L']);
  assert.equal((await request(`organizaciones/${blocked.id}/lineas`, representative)).status, 403);
  assert.equal((await enable(pendingId, admin)).status, 409);
  await assert.rejects(grantRole(db, 'personal@wayra.test', 'control_ruta', blocked.id));
  await assert.rejects(grantRole(db, 'personal@wayra.test', 'conductor', blocked.id, blockedRoute.id,
    'LIC-DEMO', 'PLACA-DEMO', 'trufi'), /La organización elegida ya no está disponible/);
  assert.equal((await db.query('SELECT count(*)::int AS total FROM conductor')).rows[0].total, 0);

  assert.equal((await decide(approvedId, 'aprobada')).status, 201);
  assert.equal((await enable(approvedId)).status, 401);
  assert.equal((await enable(approvedId, representative)).status, 403);
  assert.equal((await enable(approvedId, admin, { 'X-Wayra-Cuenta': representativeId })).status, 409);
  assert.equal((await db.query('SELECT organizacion_id FROM solicitud_organizacion WHERE solicitud_id = $1', [approvedId])).rows[0].organizacion_id, null);
  await db.query("UPDATE cuenta SET estado = 'suspendida' WHERE cuenta_id = $1", [representativeId]);
  assert.equal((await enable(approvedId, admin)).status, 409);
  await db.query("UPDATE cuenta SET estado = 'activa' WHERE cuenta_id = $1", [representativeId]);

  const parallel = await Promise.all([enable(approvedId, admin), enable(approvedId, anotherSession)]);
  assert.deepEqual(parallel.map(response => response.status).sort(), [200, 201]);
  const [first, retry] = await Promise.all(parallel.map(response => response.json()));
  assert.match(first.organizacionId, /^\d+$/u);
  assert.deepEqual(first, retry);
  const { rows: [grant] } = await db.query(`
    SELECT organizacion.nombre, organizacion.estado, cuenta_rol.cuenta_id::text, rol.codigo
    FROM organizacion JOIN cuenta_rol USING (organizacion_id) JOIN rol USING (rol_id)
    WHERE organizacion_id = $1
  `, [first.organizacionId]);
  assert.deepEqual(grant, { nombre: 'Aprobada Demo', estado: 'activa', cuenta_id: representativeId, codigo: 'administrador_organizacion' });
  const linesPath = `organizaciones/${first.organizacionId}/lineas`;
  assert.deepEqual(await (await request(linesPath, representative)).json(), { lineas: [] });
  assert.equal((await request(linesPath, outsider)).status, 403);
  assert.equal((await request(`organizaciones/${legacy.id}/lineas`, representative)).status, 403);
  const own = (await (await request('mis-solicitudes-organizacion', representative)).json()).solicitudes;
  assert.equal(own.find(item => item.id === approvedId).organizacionId, first.organizacionId);
  assert.equal(own.find(item => item.id === pendingId).organizacionId, null);
  await db.query("UPDATE organizacion SET estado = 'inactiva' WHERE organizacion_id = $1", [first.organizacionId]);
  assert.equal((await enable(approvedId, admin)).status, 409);
  assert.equal((await request(linesPath, representative)).status, 403);
});

test('autenticación web y móvil con PostgreSQL', { skip: !connectionString && 'Falta WAYRA_TEST_DATABASE_URL' }, async (t) => {
  const db = await createTestDatabase(t);
  await migrateDatabase(db);

  const credentials = { correo: 'qa@wayra.test', contrasena: 'Contraseña temporal 123' };
  const profile = { nombre: 'Pasajera de prueba', telefono: '+591 70000000' };
  const id = await createPassenger(db, { ...credentials, ...profile });
  await assert.rejects(createPassenger(db, { ...credentials, ...profile, correo: 'QA@wayra.test' }), { code: '23505' });

  const mailbox = new Map();
  const emailVerification = createEmailVerification({
    secret: 'secreto-ficticio-para-pruebas-de-wayra',
    send: (correo, code) => mailbox.set(correo, code),
  });
  const server = createApp(db, { expoWebOrigin: 'http://localhost:8081', emailVerification }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const url = `http://127.0.0.1:${server.address().port}`;
  const request = (path, options) => fetch(`${url}/api/v1/auth/${path}`, options);
  const login = (payload, headers) => request('login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload),
  });
  const session = (headers) => request('sesion', { headers });
  const logout = (headers) => request('logout', { method: 'POST', headers });

  assert.equal((await fetch(url)).status, 200);
  assert.equal((await fetch(`${url}/api/v1/salud`)).status, 200);
  assert.equal((await fetch(`${url}/backend/.env`)).status, 404);
  const map = await fetch(`${url}/wayra-map/`);
  assert.equal(map.status, 200);
  assert.match(map.headers.get('content-security-policy'), /frame-ancestors 'self' http:\/\/localhost:8081/);
  assert.match((await fetch(`${url}/wayra-map/planner.mjs`)).headers.get('content-type'), /javascript/);
  assert.equal((await session()).status, 401);
  assert.equal((await login({ correo: credentials.correo })).status, 400);
  const wrong = await login({ ...credentials, contrasena: 'Clave incorrecta' });
  const absent = await login({ ...credentials, correo: 'desconocido@wayra.test' });
  assert.equal(wrong.status, 401);
  assert.equal(absent.status, 401);
  assert.deepEqual(await wrong.json(), await absent.json());
  assert.equal((await login(credentials, { Origin: 'https://otro.example' })).status, 403);

  const web = await login({ ...credentials, correo: ' QA@Wayra.Test ' }, { Origin: url });
  assert.equal(web.status, 200);
  assert.equal(web.headers.get('cache-control'), 'no-store');
  const cookie = web.headers.get('set-cookie');
  assert.match(cookie, /^wayra_sesion=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const webHeaders = { Cookie: cookie.split(';')[0] };
  const expectedAccount = { id, correo: credentials.correo, ...profile, conductorEstado: null };
  const webBody = await web.json();
  assert.deepEqual(webBody.cuenta, expectedAccount);
  assert.equal(webBody.token, undefined);
  assert.ok(Date.parse(webBody.venceEn) > Date.now());
  assert.deepEqual((await (await session(webHeaders)).json()).cuenta, expectedAccount);

  const mobile = await login(credentials, { 'X-Wayra-Client': 'mobile' });
  assert.equal(mobile.status, 200);
  assert.equal(mobile.headers.get('set-cookie'), null);
  const mobileBody = await mobile.json();
  assert.match(mobileBody.token, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(mobileBody.cuenta, expectedAccount);
  const tokenHash = createHash('sha256').update(mobileBody.token).digest('hex');
  const { rows } = await db.query('SELECT token_hash FROM sesion_cuenta WHERE cuenta_id = $1', [id]);
  assert.equal(rows.length, 2);
  assert.ok(rows.some((row) => row.token_hash === tokenHash));
  const mobileHeaders = { Authorization: `Bearer ${mobileBody.token}` };
  assert.equal((await session(mobileHeaders)).status, 200);

  const writePlace = (path, body, headers) => request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const listPlaces = async (headers) => (await (await request('lugares', { headers })).json()).lugares;
  const local = { id: 'browser-place-1', name: 'Biblioteca', address: 'Centro', icon: 'estudios', position: [-66.15, -17.39] };
  const legacy = { lugares: [local] };
  assert.equal((await request('lugares')).status, 401);
  const imported = await Promise.all([writePlace('lugares/importar', legacy, webHeaders), writePlace('lugares/importar', legacy, mobileHeaders)]);
  assert.deepEqual(imported.map(response => response.status), [204, 204]);
  const [stored, ...duplicates] = await listPlaces(mobileHeaders);
  assert.deepEqual(duplicates, []);
  assert.deepEqual(stored, { ...local, id: stored.id });
  const edited = { ...stored, name: 'Biblioteca central', position: null };
  assert.equal((await writePlace('lugares/actualizar', edited, mobileHeaders)).status, 200);
  assert.deepEqual(await listPlaces(webHeaders), [edited]);
  assert.equal((await writePlace('lugares', { ...edited, position: [-181, 0] }, webHeaders)).status, 400);
  const added = await writePlace('lugares', local, mobileHeaders);
  assert.equal(added.status, 201);
  const { lugar } = await added.json();
  assert.deepEqual(await listPlaces(webHeaders), [edited, lugar]);
  assert.equal((await writePlace('lugares/eliminar', { id: stored.id }, webHeaders)).status, 204);
  assert.equal((await writePlace('lugares/importar', legacy, mobileHeaders)).status, 204);
  assert.deepEqual(await listPlaces(mobileHeaders), [lugar]);
  const defaultHome = { id: 'home', name: 'Casa', address: 'Cala Cala', icon: 'casa', position: [-66.16364, -17.36781] };
  assert.equal((await writePlace('lugares/importar', { lugares: [defaultHome] }, webHeaders)).status, 204);
  assert.equal((await writePlace('lugares/importar', { lugares: [
    { ...defaultHome, position: [-66.1636, -17.3678] }, { ...defaultHome, name: 'Casa de prueba' },
  ] }, mobileHeaders)).status, 204);
  assert.deepEqual((await listPlaces(webHeaders)).map(place => place.name), [lugar.name, 'Casa', 'Casa de prueba']);

  await db.query('UPDATE cuenta SET nombre = $1 WHERE cuenta_id = $2', ['Nombre actualizado', id]);
  assert.equal((await (await session(mobileHeaders)).json()).cuenta.nombre, 'Nombre actualizado');
  const closed = await logout(webHeaders);
  assert.equal(closed.status, 204);
  assert.match(closed.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/);
  assert.equal((await session(webHeaders)).status, 401);
  assert.equal((await session(mobileHeaders)).status, 200);
  assert.equal((await logout(mobileHeaders)).status, 204);
  assert.equal((await session(mobileHeaders)).status, 401);
  assert.equal((await logout(mobileHeaders)).status, 204);

  const expired = await (await login(credentials, { 'X-Wayra-Client': 'mobile' })).json();
  await db.query("UPDATE sesion_cuenta SET creada_en = now() - interval '2 days', vence_en = now() - interval '1 day'");
  assert.equal((await session({ Authorization: `Bearer ${expired.token}` })).status, 401);
  const active = await (await login(credentials, { 'X-Wayra-Client': 'mobile' })).json();
  await db.query("UPDATE cuenta SET estado = 'suspendida' WHERE cuenta_id = $1", [id]);
  assert.equal((await session({ Authorization: `Bearer ${active.token}` })).status, 401);
  assert.equal((await login(credentials)).status, 401);

  const preflight = await request('login', { method: 'OPTIONS', headers: { Origin: 'http://localhost:8081' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:8081');

  const register = (payload, headers) => request('registro', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload),
  });
  const signup = {
    nombre: ' Persona nueva ', correo: ' Nuevo@Wayra.Test ', telefono: ' +591 70000001 ',
    contrasena: 'Otra contraseña válida 123',
  };
  assert.equal((await register({ ...signup, nombre: 42 })).status, 400);
  assert.equal((await register({ ...signup, contrasena: 'corta' })).status, 400);
  assert.equal((await register(signup, { Origin: 'https://otro.example' })).status, 403);
  const created = await register({ ...signup, rol: 'conductor', organizacion_id: 1 }, { Origin: url });
  assert.equal(created.status, 201);
  assert.equal(created.headers.get('set-cookie'), null);
  const { id: newId, correoEnviado } = await created.json();
  assert.equal(correoEnviado, true);
  assert.equal((await register({ ...signup, correo: 'nuevo@wayra.test' })).status, 409);
  const { rows: roles } = await db.query(`
    SELECT rol.codigo, cuenta_rol.organizacion_id
    FROM cuenta_rol JOIN rol USING (rol_id) WHERE cuenta_id = $1
  `, [newId]);
  assert.deepEqual(roles, [{ codigo: 'pasajero', organizacion_id: null }]);

  const verified = await request('correo/verificar', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url },
    body: JSON.stringify({ ...signup, codigo: mailbox.get('nuevo@wayra.test') }),
  });
  assert.equal(verified.status, 204);
  const newSession = await login(signup, { 'X-Wayra-Client': 'mobile' });
  assert.equal(newSession.status, 200);
  const { cuenta: newAccount, token: newToken } = await newSession.json();
  assert.deepEqual(newAccount, { id: newId, nombre: 'Persona nueva', correo: 'nuevo@wayra.test', telefono: '+591 70000001', conductorEstado: null });

  const newMobileHeaders = { Authorization: `Bearer ${newToken}` };
  assert.deepEqual(await listPlaces(newMobileHeaders), []);
  assert.equal((await writePlace('lugares/actualizar', { ...lugar, name: 'Ajeno' }, newMobileHeaders)).status, 404);
  const newWebSession = await login(signup);
  const newWebHeaders = { Cookie: newWebSession.headers.get('set-cookie').split(';')[0] };
  const enroll = (payload, headers) => request('conductor', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload),
  });
  assert.equal((await request('organizaciones')).status, 401);
  assert.deepEqual(await (await request('organizaciones', { headers: newMobileHeaders })).json(), { organizaciones: [], lineas: [] });
  const { rows: [organization, inactiveOrganization] } = await db.query(`
    INSERT INTO organizacion (nombre, estado)
    VALUES ('Organización de demostración', 'activa'), ('Organización inactiva', 'inactiva')
    RETURNING organizacion_id::text AS id, nombre
  `);
  assert.deepEqual(await (await request('organizaciones', { headers: newWebHeaders })).json(), { organizaciones: [organization], lineas: [] });

  const seed = await readFile(new URL('../../database/seeds/001_recorridos_demo.sql', import.meta.url), 'utf8');
  await db.query(seed);
  const { rows: [line] } = await db.query("SELECT ruta_id::text AS id FROM ruta WHERE codigo = '121'");
  const vehicle = { numeroLicencia: ' 000123-XYZ ', placa: ' DEMO-01 ', tipo: 'trufi', organizacionId: organization.id, rutaId: line.id };
  assert.equal((await enroll(vehicle)).status, 401);
  assert.equal((await enroll(vehicle, { ...newWebHeaders, Origin: 'https://otro.example' })).status, 403);
  assert.equal((await enroll(vehicle, newMobileHeaders)).status, 403);
  assert.equal((await request('servicio', { headers: newMobileHeaders })).status, 403);
  const driverArgs = [signup.correo, 'conductor', organization.id, line.id, vehicle.numeroLicencia, vehicle.placa, vehicle.tipo];
  await assert.rejects(grantRole(db, signup.correo, 'conductor', inactiveOrganization.id, ...driverArgs.slice(3)),
    /La organización elegida ya no está disponible/);
  const attempts = await Promise.allSettled([grantRole(db, ...driverArgs), grantRole(db, ...driverArgs)]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), ['fulfilled', 'rejected']);
  const driverAccount = { ...newAccount, conductorEstado: 'activo' };
  assert.deepEqual((await (await session(newWebHeaders)).json()).cuenta, driverAccount);
  assert.deepEqual((await (await session(newMobileHeaders)).json()).cuenta, driverAccount);
  assert.deepEqual((await (await login(signup, { 'X-Wayra-Client': 'mobile' })).json()).cuenta, driverAccount);
  const { rows: driverVehicles } = await db.query(`
    SELECT numero_licencia, placa, tipo, capacidad, organizacion_id::text
    FROM conductor JOIN vehiculo USING (conductor_id) WHERE cuenta_id = $1
  `, [newId]);
  assert.deepEqual(driverVehicles, [{ numero_licencia: '000123-XYZ', placa: 'DEMO-01', tipo: 'trufi', capacidad: null, organizacion_id: organization.id }]);

  const { rows: driverRoles } = await db.query(`
    SELECT codigo, organizacion_id::text AS "organizacionId"
    FROM cuenta_rol JOIN rol USING (rol_id) WHERE cuenta_id = $1 ORDER BY codigo
  `, [newId]);
  assert.deepEqual(driverRoles, [
    { codigo: 'conductor', organizacionId: organization.id }, { codigo: 'pasajero', organizacionId: null },
  ]);

  await db.query("UPDATE cuenta SET estado = 'activa' WHERE cuenta_id = $1", [id]);
  const otherWebSession = await login(credentials);
  const otherWebHeaders = { Cookie: otherWebSession.headers.get('set-cookie').split(';')[0] };
  await assert.rejects(grantRole(db, credentials.correo, ...driverArgs.slice(1)), /La placa ya está registrada/);
  assert.equal((await (await session(otherWebHeaders)).json()).cuenta.conductorEstado, null);
  assert.equal((await db.query(`
    SELECT 1 FROM cuenta_rol JOIN rol USING (rol_id) WHERE cuenta_id = $1 AND codigo = 'conductor'
  `, [id])).rowCount, 0);
  await db.query(seed);
  assert.equal((await request('rutas')).status, 401);
  const { rutas } = await (await request('rutas', { headers: otherWebHeaders })).json();
  assert.deepEqual(rutas.map((route) => route.codigo), ['121', 'U', '15', 'L']);
  assert.deepEqual(rutas.map((route) => route.coordenadas.length), [8, 6, 9, 6]);
  assert.ok(rutas.every((route) => route.demostracion));
  assert.deepEqual(rutas[0].paradas.at(-1), [7, 'Centro Sur']);
  assert.ok(rutas[0].planes['Plaza 14 de Septiembre']);

  const publicCatalogUrl = `${url}/api/v1/publico/rutas`;
  const publicCatalog = await fetch(publicCatalogUrl);
  assert.equal(publicCatalog.status, 200);
  assert.equal(publicCatalog.headers.get('Set-Cookie'), null);
  assert.deepEqual(await publicCatalog.json(), { rutas });
  const expoCatalog = await fetch(publicCatalogUrl, { headers: { Origin: 'http://localhost:8081' } });
  assert.equal(expoCatalog.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8081');
  assert.equal(expoCatalog.headers.get('Access-Control-Allow-Credentials'), null);
  assert.deepEqual(await expoCatalog.json(), { rutas });
  const otherOrigin = await fetch(publicCatalogUrl, { headers: { Origin: 'http://otro.example' } });
  assert.equal(otherOrigin.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await request('lugares')).status, 401);
  assert.equal((await request('servicio')).status, 401);

  const post = (path, body, headers) => request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const { rows: [otherLine] } = await db.query(`
    WITH organizacion_prueba AS (
      INSERT INTO organizacion (nombre)
      VALUES ('Segunda organización de prueba')
      RETURNING organizacion_id
    ), ruta_prueba AS (
      INSERT INTO ruta (organizacion_id, codigo, nombre)
      SELECT organizacion_id, 'B-01', 'Línea B-01' FROM organizacion_prueba
      RETURNING organizacion_id, ruta_id
    ), recorrido_prueba AS (
      INSERT INTO recorrido (ruta_id, sentido, origen, destino, es_demo)
      SELECT ruta_id, 'ida', 'Origen B', 'Destino B', true FROM ruta_prueba
      RETURNING recorrido_id, ruta_id
    )
    SELECT organizacion_id::text AS "organizacionId", ruta_id::text AS "rutaId",
      recorrido_id::text AS "recorridoId" FROM ruta_prueba JOIN recorrido_prueba USING (ruta_id)
  `);
  await grantRole(db, credentials.correo, 'conductor', otherLine.organizacionId, otherLine.rutaId,
    vehicle.numeroLicencia, 'DEMO-02', vehicle.tipo, '24');
  assert.equal((await db.query('SELECT capacidad FROM vehiculo WHERE placa = $1', ['DEMO-02'])).rows[0].capacidad, 24);

  const point = { latitud: -17.38821, longitud: -66.15581 };
  assert.equal((await post('vehiculos-cercanos', point)).status, 401);
  assert.equal((await post('vehiculos-cercanos', { latitud: 91, longitud: 0 }, otherWebHeaders)).status, 400);
  const startData = await (await request('servicio', { headers: newMobileHeaders })).json();
  assert.equal(startData.servicio, null);
  assert.equal(startData.recorridos.length, 4);
  assert.ok(startData.recorridos.every(({ id }) => id !== otherLine.recorridoId));
  const { recorridos: otherRoutes } = await (await request('servicio', { headers: otherWebHeaders })).json();
  assert.deepEqual(otherRoutes.map(({ id }) => id), [otherLine.recorridoId]);
  assert.equal((await post('servicio/activar', { recorridoId: otherLine.recorridoId }, newMobileHeaders)).status, 400);
  assert.equal((await post('servicio/activar', { recorridoId: startData.recorridos[0].id }, otherWebHeaders)).status, 400);
  const otherStart = await post('servicio/activar', { recorridoId: otherLine.recorridoId }, otherWebHeaders);
  assert.equal(otherStart.status, 200);
  const { servicio: otherService } = await otherStart.json();
  assert.equal((await post('servicio/finalizar', { servicioId: otherService.id }, newMobileHeaders)).status, 404);
  assert.equal((await post('servicio/finalizar', { servicioId: otherService.id }, otherWebHeaders)).status, 204);
  assert.equal((await post('servicio/activar', { recorridoId: '9999' }, newMobileHeaders)).status, 400);
  const start = await post('servicio/activar', { recorridoId: startData.recorridos[0].id }, newMobileHeaders);
  assert.equal(start.status, 200);
  const { servicio, tokenUbicacion } = await start.json();
  const trackingHeaders = { Authorization: `Bearer ${tokenUbicacion}` };
  assert.equal((await request('sesion', { headers: trackingHeaders })).status, 401);
  assert.equal((await post('servicio/ubicacion', { ...point, observadoEn: Date.now() }, newMobileHeaders)).status, 401);
  assert.equal((await post('servicio/finalizar', { servicioId: servicio.id }, otherWebHeaders)).status, 404);
  const nearby = async (at, headers = otherWebHeaders) => (await post('vehiculos-cercanos', at, headers)).json();
  assert.deepEqual(await nearby(point), { vehiculos: [] });
  assert.equal((await post('servicio/ubicacion', { ...point, observadoEn: Date.now() }, trackingHeaders)).status, 204);
  assert.deepEqual(await nearby({ ...point, latitud: -17.382 }), {
    vehiculos: [{ id: servicio.id, tipo: 'trufi', latitud: -17.388, longitud: -66.156 }],
  });
  assert.deepEqual(await nearby({ ...point, latitud: -17.379 }), { vehiculos: [] });
  assert.deepEqual(await nearby(point, newMobileHeaders), { vehiculos: [] });
  await db.query(`
    INSERT INTO incidencia_vehiculo (referencia_cliente, servicio_id, conductor_id, motivo, puede_continuar, ocurrido_en)
    SELECT $1, servicio_id, conductor_id, 'Prueba de interrupción', false, now()
    FROM servicio WHERE servicio_id = $2
  `, [randomUUID(), servicio.id]);
  assert.deepEqual(await nearby(point), { vehiculos: [] });
  await db.query(`
    UPDATE incidencia_vehiculo SET reanudado_en = now(), reanudado_por = $2
    WHERE servicio_id = $1
  `, [servicio.id, id]);
  assert.deepEqual(await nearby(point), { vehiculos: [] });
  await db.query("UPDATE ubicacion_servicio SET observado_en = now() - interval '2 minutes' WHERE servicio_id = $1", [servicio.id]);
  assert.deepEqual(await nearby(point), { vehiculos: [] });
  assert.equal((await post('servicio/ubicacion', { ...point, observadoEn: Date.now() }, trackingHeaders)).status, 204);
  assert.equal((await db.query('SELECT 1 FROM ubicacion_servicio WHERE servicio_id = $1', [servicio.id])).rowCount, 1);
  assert.equal((await post('servicio/finalizar', { servicioId: servicio.id }, newMobileHeaders)).status, 204);
  assert.equal((await post('servicio/ubicacion', { ...point, observadoEn: Date.now() }, trackingHeaders)).status, 401);
  assert.deepEqual(await nearby(point), { vehiculos: [] });

  const restarted = await post('servicio/activar', { recorridoId: startData.recorridos[0].id }, newMobileHeaders);
  assert.equal(restarted.status, 200);
  const { tokenUbicacion: nextToken } = await restarted.json();
  const nextTracking = { Authorization: `Bearer ${nextToken}` };
  assert.equal((await post('servicio/ubicacion', { ...point, observadoEn: Date.now() }, nextTracking)).status, 204);
  await db.query(`
    UPDATE cuenta_rol SET organizacion_id = NULL FROM rol
    WHERE cuenta_rol.rol_id = rol.rol_id AND codigo = 'conductor' AND cuenta_id = $1
  `, [newId]);
  assert.equal((await request('servicio', { headers: newMobileHeaders })).status, 200);
  assert.equal((await post('servicio/finalizar', { servicioId: otherService.id }, newMobileHeaders)).status, 404);
  await assert.rejects(grantRole(db, signup.correo, 'conductor', otherLine.organizacionId), /asignación vigente/);
  await grantRole(db, signup.correo, 'conductor', organization.id);
  const { rows: restoredRoles } = await db.query(`
    SELECT organizacion_id::text AS "organizacionId" FROM cuenta_rol JOIN rol USING (rol_id)
    WHERE codigo = 'conductor' AND cuenta_id = $1
  `, [newId]);
  assert.deepEqual(restoredRoles, [{ organizacionId: organization.id }]);
  await db.query(`
    DELETE FROM cuenta_rol USING rol WHERE cuenta_rol.rol_id = rol.rol_id AND codigo = 'conductor' AND cuenta_id = $1
  `, [newId]);
  assert.equal((await request('servicio', { headers: newMobileHeaders })).status, 403);
  assert.equal((await post('servicio/ubicacion', { ...point, observadoEn: Date.now() }, nextTracking)).status, 401);
  assert.equal((await (await session(newMobileHeaders)).json()).cuenta.conductorEstado, null);
  assert.deepEqual(await listPlaces(newMobileHeaders), []);
  assert.equal((await logout(newMobileHeaders)).status, 204);
  assert.deepEqual(await nearby(point), { vehiculos: [] });
  assert.equal((await post('servicio/ubicacion', { ...point, observadoEn: Date.now() }, nextTracking)).status, 401);
  assert.equal((await enroll(vehicle, newMobileHeaders)).status, 401);
});

test('roles de organización, Control y Wayra con PostgreSQL', {
  skip: !connectionString && 'Falta WAYRA_TEST_DATABASE_URL',
}, async (t) => {
  const db = await createTestDatabase(t);
  const contrasena = 'Contraseña temporal 123';
  const accounts = await Promise.all(['pasajero', 'admin-a', 'admin-b', 'control-a', 'wayra'].map(async (name) => {
    const correo = `${name}@wayra.test`;
    const id = await createPassenger(db, { nombre: name, correo, telefono: '70000000', contrasena });
    return { id, correo };
  }));
  const [passenger, adminA, adminB, control, wayra] = accounts;
  const { rows: [lineA, lineB] } = await db.query(`
    WITH organizaciones AS (
      INSERT INTO organizacion (nombre) VALUES ('Organización A'), ('Organización B')
      RETURNING organizacion_id, nombre
    )
    INSERT INTO ruta (organizacion_id, codigo, nombre)
    SELECT organizacion_id, right(nombre, 1), nombre FROM organizaciones ORDER BY nombre
    RETURNING ruta_id::text AS id, organizacion_id::text AS "organizacionId", codigo, nombre, estado
  `);
  await grantRole(db, adminA.correo, 'administrador_organizacion', lineA.organizacionId);
  await grantRole(db, adminB.correo, 'administrador_organizacion', lineB.organizacionId);
  await grantRole(db, control.correo, 'control_ruta', lineA.organizacionId);
  await grantRole(db, wayra.correo, 'administrador_wayra');
  await assert.rejects(grantRole(db, passenger.correo, 'administrador_wayra', lineA.organizacionId));

  const { rows: [pointA] } = await db.query(`
    INSERT INTO punto_control (ruta_id, organizacion_id, nombre, tipo, latitud, longitud)
    VALUES ($1, $2, 'Terminal asignada', 'terminal', -17.38, -66.15),
      ($1, $2, 'Otro punto de la misma organización', 'terminal', -17.39, -66.15),
      ($3, $4, 'Terminal de B', 'terminal', -17.39, -66.16)
    RETURNING punto_control_id::text AS id, nombre, tipo, ruta_id::text AS "rutaId"
  `, [lineA.id, lineA.organizacionId, lineB.id, lineB.organizacionId]);
  await db.query('INSERT INTO asignacion_control (punto_control_id, cuenta_id, asignada_por) VALUES ($1, $2, $3)',
    [pointA.id, control.id, adminA.id]);
  const { rows: [pending] } = await db.query(`
    INSERT INTO solicitud_organizacion (representante_id, nombre_organizacion, contacto, lineas_declaradas)
    VALUES ($1, 'Solicitud ficticia', $2, 'C')
    RETURNING solicitud_id::text AS id, nombre_organizacion AS "nombreOrganizacion", creada_en AS "creadaEn"
  `, [passenger.id, passenger.correo]);

  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
  async function loginFor({ correo }, mobile) {
    const response = await fetch(`${url}/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(mobile && { 'X-Wayra-Client': 'mobile' }) },
      body: JSON.stringify({ correo, contrasena }),
    });
    assert.equal(response.status, 200);
    if (mobile) return { Authorization: `Bearer ${(await response.json()).token}` };
    return { Cookie: response.headers.get('set-cookie').split(';')[0] };
  }
  const passengerHeaders = await loginFor(passenger, false);
  const adminAHeaders = await loginFor(adminA, false);
  const adminBHeaders = await loginFor(adminB, false);
  const controlHeaders = await loginFor(control, true);
  const wayraHeaders = await loginFor(wayra, false);
  const get = (path, headers) => fetch(`${url}/${path}`, { headers });
  const linesA = `organizaciones/${lineA.organizacionId}/lineas`;
  const linesB = `organizaciones/${lineB.organizacionId}/lineas`;
  const controlA = `organizaciones/${lineA.organizacionId}/puntos-control`;
  const controlB = `organizaciones/${lineB.organizacionId}/puntos-control`;
  const requests = 'solicitudes-organizacion';

  for (const endpoint of [linesA, controlA, requests]) {
    assert.equal((await get(endpoint)).status, 401);
    assert.equal((await get(endpoint, passengerHeaders)).status, 403);
  }
  for (const [endpoint, headers] of [
    [linesA, adminBHeaders], [linesB, adminAHeaders], [linesA, controlHeaders], [linesA, wayraHeaders],
    [controlB, controlHeaders], [controlA, adminAHeaders], [requests, adminAHeaders], [requests, controlHeaders],
  ]) {
    assert.equal((await get(endpoint, headers)).status, 403);
  }
  for (const [endpoint, headers, line] of [[linesA, adminAHeaders, lineA], [linesB, adminBHeaders, lineB]]) {
    const { organizacionId, ...expected } = line;
    assert.deepEqual(await (await get(endpoint, headers)).json(), { lineas: [expected] });
  }
  assert.deepEqual(await (await get(controlA, controlHeaders)).json(), { puntos: [pointA] });
  assert.deepEqual(await (await get(requests, wayraHeaders)).json(), {
    solicitudes: [{ ...pending, creadaEn: pending.creadaEn.toISOString() }],
  });
  await db.query('UPDATE asignacion_control SET retirada_en = now() WHERE punto_control_id = $1', [pointA.id]);
  assert.deepEqual(await (await get(controlA, controlHeaders)).json(), { puntos: [] });
  await db.query("UPDATE organizacion SET estado = 'inactiva' WHERE organizacion_id = $1", [lineA.organizacionId]);
  assert.equal((await get(linesA, adminAHeaders)).status, 403);
  assert.equal((await get(controlA, controlHeaders)).status, 403);
});

test('verificación de correo con PostgreSQL, compatibilidad y reintentos', {
  skip: !connectionString && 'Falta WAYRA_TEST_DATABASE_URL',
}, async (t) => {
  const legacy = { correo: 'existente@wayra.test', contrasena: 'Contraseña temporal 123' };
  const db = await createTestDatabase(t, {
    async beforeMigrate(client) {
      await client.query(await readFile(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
      await client.query(`
        WITH anterior AS (
          INSERT INTO cuenta (nombre, correo, telefono, contrasena_hash)
          VALUES ('Pasajera anterior', $1, '70000002', $2)
          RETURNING cuenta_id
        )
        INSERT INTO cuenta_rol (cuenta_id, rol_id)
        SELECT cuenta_id, rol_id FROM anterior CROSS JOIN rol WHERE codigo = 'pasajero'
      `, [legacy.correo, await hashPassword(legacy.contrasena)]);
    },
  });
  await migrateDatabase(db);

  const secret = 'secreto-ficticio-para-pruebas-de-wayra';
  const mailbox = new Map();
  const bouncedEmail = 'sin-entrega@wayra.test';
  let failDelivery = true;
  const emailVerification = createEmailVerification({
    secret,
    async send(correo, code) {
      const { rowCount } = await db.query(`
        SELECT 1 FROM cuenta JOIN verificacion_correo USING (cuenta_id) WHERE correo = $1
      `, [correo]);
      assert.equal(rowCount, 1);
      if (correo === bouncedEmail && failDelivery) throw new Error('SMTP de prueba no disponible');
      mailbox.set(correo, code);
    },
  });
  const expoOrigin = 'http://localhost:8081';
  const server = createApp(db, { emailVerification, expoWebOrigin: expoOrigin }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
  const post = (path, body, headers = {}) => fetch(`${url}/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const verificationState = async (id) => {
    const { rows: [state] } = await db.query(`
      SELECT correo_requiere_verificacion, correo_verificado_en, codigo_hmac, intentos
      FROM cuenta LEFT JOIN verificacion_correo USING (cuenta_id) WHERE cuenta_id = $1
    `, [id]);
    return state;
  };
  const passCooldown = (id) => db.query(`
    UPDATE verificacion_correo SET emitido_en = now() - interval '61 seconds' WHERE cuenta_id = $1
  `, [id]);
  const assertError = async (response, status, code) => {
    assert.equal(response.status, status);
    assert.equal((await response.json()).codigo, code);
  };
  const assertResendWait = (response) => {
    const seconds = Number(response.headers.get('X-Wayra-Espera-Reenvio'));
    assert.ok(Number.isInteger(seconds) && seconds > 0 && seconds <= 60);
  };

  assert.equal((await post('login', legacy)).status, 200);
  const { rows: [legacyState] } = await db.query(`
    SELECT correo_requiere_verificacion, correo_verificado_en FROM cuenta WHERE correo = $1
  `, [legacy.correo]);
  assert.deepEqual(legacyState, { correo_requiere_verificacion: false, correo_verificado_en: null });

  const credentials = { correo: 'pendiente@wayra.test', contrasena: 'Contraseña temporal 456' };
  const signup = { ...credentials, nombre: 'Pasajera de prueba', telefono: '70000003' };
  const created = await post('registro', signup);
  assert.equal(created.status, 201);
  assertResendWait(created);
  assert.equal(created.headers.get('set-cookie'), null);
  const { id, correoEnviado } = await created.json();
  assert.equal(correoEnviado, true);
  const firstCode = mailbox.get(credentials.correo);
  assert.match(firstCode, /^[0-9]{6}$/);
  const pendingState = await verificationState(id);
  assert.equal(pendingState.correo_requiere_verificacion, true);
  assert.equal(pendingState.correo_verificado_en, null);
  assert.equal(pendingState.codigo_hmac, createHmac('sha256', secret)
    .update(JSON.stringify([id, credentials.correo, firstCode])).digest('hex'));

  const loginPending = await post('login', credentials, { Origin: expoOrigin, 'X-Wayra-Client': 'mobile' });
  assert.equal(loginPending.headers.get('set-cookie'), null);
  assertResendWait(loginPending);
  const exposedHeaders = loginPending.headers.get('Access-Control-Expose-Headers');
  assert.match(exposedHeaders, /X-Wayra-Espera-Reenvio/i);
  assert.match(exposedHeaders, /Retry-After/i);
  await assertError(loginPending, 403, 'CORREO_SIN_VERIFICAR');
  const { rowCount: pendingSessions } = await db.query('SELECT 1 FROM sesion_cuenta WHERE cuenta_id = $1', [id]);
  assert.equal(pendingSessions, 0);
  assert.equal((await post('correo/verificar', { ...credentials, contrasena: 'Contraseña distinta', codigo: firstCode })).status, 401);
  assert.equal((await verificationState(id)).intentos, 0);
  const earlyResend = await post('correo/reenviar', credentials);
  assert.ok(Number(earlyResend.headers.get('retry-after')) > 0);
  await assertError(earlyResend, 429, 'REENVIO_EN_ESPERA');

  await passCooldown(id);
  const loginReadyToResend = await post('login', credentials);
  assert.equal(loginReadyToResend.headers.get('X-Wayra-Espera-Reenvio'), '0');
  await assertError(loginReadyToResend, 403, 'CORREO_SIN_VERIFICAR');
  const resent = await post('correo/reenviar', credentials);
  assert.equal(resent.status, 200);
  assertResendWait(resent);
  assert.deepEqual(await resent.json(), { correoEnviado: true });
  const secondCode = mailbox.get(credentials.correo);
  assert.notEqual(secondCode, firstCode);
  await assertError(await post('correo/verificar', { ...credentials, codigo: firstCode }), 422, 'CODIGO_INCORRECTO');
  const incorrect = secondCode === '000000' ? '000001' : '000000';
  const attempts = await Promise.all(Array.from({ length: 4 }, () => post('correo/verificar', { ...credentials, codigo: incorrect })));
  assert.ok(attempts.every(response => response.status === 422));
  assert.equal((await verificationState(id)).intentos, 5);
  await assertError(await post('correo/verificar', { ...credentials, codigo: secondCode }), 422, 'CODIGO_AGOTADO');

  await passCooldown(id);
  assert.equal((await post('correo/reenviar', credentials)).status, 200);
  await db.query(`
    UPDATE verificacion_correo SET emitido_en = now() - interval '16 minutes', vence_en = now() - interval '1 minute'
    WHERE cuenta_id = $1
  `, [id]);
  await assertError(await post('correo/verificar', { ...credentials, codigo: mailbox.get(credentials.correo) }), 422, 'CODIGO_VENCIDO');
  assert.equal((await post('correo/reenviar', credentials)).status, 200);
  const validCode = mailbox.get(credentials.correo);
  assert.equal((await post('correo/verificar', { ...credentials, codigo: validCode })).status, 204);
  const verified = await verificationState(id);
  assert.ok(verified.correo_verificado_en instanceof Date);
  assert.equal(verified.codigo_hmac, null);
  await assertError(await post('correo/verificar', { ...credentials, codigo: validCode }), 409, 'CORREO_YA_HABILITADO');
  assert.equal((await post('login', credentials)).status, 200);

  const retryCredentials = { ...credentials, correo: bouncedEmail };
  const failedDelivery = await post('registro', { ...signup, ...retryCredentials });
  assert.equal(failedDelivery.status, 201);
  assertResendWait(failedDelivery);
  const failed = await failedDelivery.json();
  assert.equal(failed.correoEnviado, false);
  assert.equal((await verificationState(failed.id)).correo_verificado_en, null);
  await assertError(await post('login', retryCredentials), 403, 'CORREO_SIN_VERIFICAR');
  failDelivery = false;
  await passCooldown(failed.id);
  const resends = await Promise.all([post('correo/reenviar', retryCredentials), post('correo/reenviar', retryCredentials)]);
  assert.deepEqual(resends.map(response => response.status).sort(), [200, 429]);
  const retryCode = mailbox.get(bouncedEmail);
  const confirmations = await Promise.all(Array.from({ length: 2 }, () =>
    post('correo/verificar', { ...retryCredentials, codigo: retryCode })));
  assert.deepEqual(confirmations.map(response => response.status).sort(), [204, 409]);
  assert.equal((await post('login', retryCredentials, { 'X-Wayra-Client': 'mobile' })).status, 200);
});

test('restablecimiento de contraseña con enlaces de 15 minutos y sesiones revocadas', {
  skip: !connectionString && 'Falta WAYRA_TEST_DATABASE_URL',
}, async (t) => {
  const db = await createTestDatabase(t);
  await migrateDatabase(db);
  const credentials = { correo: 'recuperacion@wayra.test', contrasena: 'Contraseña anterior 123' };
  const id = await createPassenger(db, { ...credentials, nombre: 'Pasajera de prueba', telefono: '70000007' });
  const origin = 'http://localhost:4300';
  const mailbox = [];
  const passwordReset = createPasswordReset({ origin, send: (mail) => mailbox.push(mail) });
  const server = createApp(db, { passwordReset }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, headers = {}) => fetch(`${url}/api/v1/auth/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const submitReset = (token, contrasena) =>
    post('contrasena/restablecer', { token, contrasena, confirmacion: contrasena }, { Origin: origin });
  async function readToken(index) {
    for (let attempt = 0; attempt < 80 && !mailbox[index]; attempt++) await delay(25);
    const mail = mailbox[index];
    assert.ok(mail);
    assert.equal(mail.correo, credentials.correo);
    assert.match(mail.subject, /Restablece tu contraseña/);
    const link = new URL(mail.text.split('\n').find(line => line.startsWith('http')));
    assert.equal(link.origin, origin);
    assert.equal(link.pathname, '/restablecer');
    assert.equal(link.search, '');
    const token = new URLSearchParams(link.hash.slice(1)).get('token');
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    return token;
  }

  const webSession = await post('login', credentials);
  const mobileSession = await post('login', credentials, { 'X-Wayra-Client': 'mobile' });
  assert.equal(webSession.status, 200);
  assert.equal(mobileSession.status, 200);
  const oldCookie = webSession.headers.get('set-cookie').split(';')[0];
  const { token: oldToken } = await mobileSession.json();
  const requested = await post('contrasena/solicitar', { correo: credentials.correo });
  const absent = await post('contrasena/solicitar', { correo: 'desconocido@wayra.test' });
  assert.equal(requested.status, 202);
  assert.equal(absent.status, 202);
  assert.deepEqual(await absent.json(), await requested.json());
  const expiredToken = await readToken(0);
  assert.equal(mailbox.length, 1);
  const { rows: [stored] } = await db.query(`
    SELECT token_hash, extract(epoch FROM vence_en - emitido_en)::int AS segundos
    FROM restablecimiento_contrasena WHERE cuenta_id = $1
  `, [id]);
  assert.equal(stored.segundos, 900);
  assert.equal(stored.token_hash, createHash('sha256').update(expiredToken).digest('hex'));

  const page = await fetch(`${url}/restablecer`);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.match(page.headers.get('content-security-policy'), /connect-src 'self'/);
  assert.equal((await post('contrasena/comprobar', { token: expiredToken }, { Origin: origin })).status, 204);
  assert.equal((await post('contrasena/comprobar', { token: expiredToken }, { Origin: 'https://otro.example' })).status, 403);

  await db.query(`
    UPDATE restablecimiento_contrasena SET emitido_en = now() - interval '16 minutes',
      vence_en = now() - interval '1 minute' WHERE cuenta_id = $1
  `, [id]);
  assert.equal((await post('contrasena/comprobar', { token: expiredToken })).status, 422);
  assert.equal((await submitReset(expiredToken, 'Contraseña que no se guardará')).status, 422);
  assert.equal((await post('login', credentials)).status, 200);

  await Promise.all([passwordReset.request(db, credentials.correo), passwordReset.request(db, credentials.correo)]);
  const replacedToken = await readToken(1);
  assert.equal(mailbox.length, 2);
  await db.query(`
    UPDATE restablecimiento_contrasena SET emitido_en = now() - interval '61 seconds'
    WHERE cuenta_id = $1
  `, [id]);
  assert.equal((await post('contrasena/solicitar', { correo: credentials.correo })).status, 202);
  const usableToken = await readToken(2);
  assert.notEqual(usableToken, replacedToken);
  assert.equal((await post('contrasena/comprobar', { token: replacedToken })).status, 422);
  assert.equal((await submitReset(usableToken, 'corta')).status, 400);
  assert.equal((await post('contrasena/restablecer', {
    token: usableToken, contrasena: 'Contraseña renovada 456', confirmacion: 'Contraseña diferente 789',
  })).status, 400);
  assert.equal((await post('contrasena/comprobar', { token: usableToken })).status, 204);

  const passwords = ['Contraseña renovada 456', 'Contraseña renovada 789'];
  const changes = await Promise.all(passwords.map(password => submitReset(usableToken, password)));
  assert.deepEqual(changes.map(response => response.status).sort(), [204, 422]);
  assert.equal((await post('contrasena/comprobar', { token: usableToken })).status, 422);
  assert.equal((await submitReset(usableToken, 'Contraseña que no se guardará')).status, 422);
  const sessions = await db.query('SELECT 1 FROM sesion_cuenta WHERE cuenta_id = $1', [id]);
  assert.equal(sessions.rowCount, 0);
  assert.equal((await fetch(`${url}/api/v1/auth/sesion`, { headers: { Cookie: oldCookie } })).status, 401);
  assert.equal((await fetch(`${url}/api/v1/auth/sesion`, { headers: { Authorization: `Bearer ${oldToken}` } })).status, 401);
  assert.equal((await post('login', credentials)).status, 401);
  assert.equal((await post('login', { ...credentials, contrasena: passwords[changes.findIndex(response => response.status === 204)] })).status, 200);
});
