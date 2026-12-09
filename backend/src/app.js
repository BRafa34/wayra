import { fileURLToPath } from 'node:url';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { authRoutes } from './auth.js';
import { libertyUrl } from './map-streets.js';
import { loadStreetCatalog } from './street-catalog.js';
import { passwordResetPage } from './password-reset.js';
import { readLineVehicles, readRouteAlerts, readRouteCatalog, ServiceError } from './services.js';
import { svgSprite } from '../../mobile-app/data/PlaceIcons.js';

const webRoot = fileURLToPath(new URL('../../', import.meta.url));

export function createApp(db, options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    next();
  });

  app.use('/api/v1/auth', authRoutes(db, options));
  app.get('/restablecer', passwordResetPage);
  app.get('/api/v1/salud', async (req, res) => {
    await db.query('SELECT 1 FROM sesion_cuenta LIMIT 0');
    res.json({ estado: 'disponible' });
  });

  const expoOrigin = URL.canParse(options.expoWebOrigin ?? '') ? new URL(options.expoWebOrigin).origin : '';
  function publicRead(req, res, next) {
    res.vary('Origin');
    if (expoOrigin && req.get('Origin') === expoOrigin) {
      res.set('Access-Control-Allow-Origin', expoOrigin);
    }
    next();
  }
  app.get('/api/v1/publico/rutas', publicRead, async (_req, res) => {
    res.json(await readRouteCatalog(db));
  });
  app.get('/api/v1/publico/avisos', publicRead, async (_req, res) => {
    res.json(await readRouteAlerts(db));
  });
  const vehicleReads = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8',
    legacyHeaders: false, message: {error:'Demasiadas consultas de vehículos. Intenta nuevamente en un minuto.'} });
  app.get('/api/v1/lineas/:id/vehiculos', publicRead, vehicleReads, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      res.json(await readLineVehicles(db, req.params.id, req.query.recorrido));
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error;
      res.status(error.status).json({error:error.message});
    }
  });

  app.get('/wayra-map/iconos.svg', (req, res) => res.type('image/svg+xml').send(svgSprite));
  app.get('/wayra-map/iconos.js', (req, res) => res.sendFile('mobile-app/data/PlaceIcons.js', { root: webRoot }));

  app.get('/wayra-map/calles.json', async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    try {
      const catalog = await loadStreetCatalog();
      res.set('Cache-Control', 'public, no-cache').json({ streets: catalog.streets });
    } catch {
      res.set('Cache-Control', 'no-store').status(503).json({ error: 'El catálogo de calles no está disponible.' });
    }
  });
  app.get('/wayra-map/liberty.json', async (req, res) => {
    const { style } = await loadStreetCatalog();
    res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' });
    if (!style) return res.redirect(libertyUrl);
    res.json(style);
  });
  app.get('/wayra-map/', (req, res) => {
    res.removeHeader('X-Frame-Options');
    res.set('Content-Security-Policy', `frame-ancestors 'self' ${expoOrigin === 'null' ? '' : expoOrigin}; base-uri 'none'; object-src 'none'`);
    res.sendFile('mobile-app/map/index.html', { root: webRoot });
  });
  for (const file of ['map.mjs', 'planner.mjs', 'walking.mjs', 'destinations.mjs']) {
    app.get(`/wayra-map/${file}`, (req, res) => res.sendFile(`mobile-app/map/${file}`, { root: webRoot }));
  }

  for (const [path, file] of [
    ['/', 'index.html'],
    ['/index.html', 'index.html'],
    ['/cochabamba-plaza-colon-map.png', 'cochabamba-plaza-colon-map.png'],
    ['/organizaciones', 'organizaciones/index.html'],
    ['/organizaciones/revision', 'organizaciones/bandeja.html'],
    ['/organizaciones/mis-solicitudes', 'organizaciones/bandeja.html'],
    ['/organizaciones/portal.css', 'organizaciones/portal.css'],
    ['/organizaciones/portal.js', 'organizaciones/portal.js'],
    ['/organizaciones/bandeja.js', 'organizaciones/bandeja.js'],
    ['/organizaciones/solicitud.js', 'organizaciones/solicitud.js'],
  ]) {
    app.get(path, (req, res) => res.sendFile(file, { root: webRoot }));
  }

  app.use((req, res) => res.status(404).json({ error: 'Recurso no encontrado.' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'El contenido JSON no es válido.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'La solicitud es demasiado grande.' });
    const unavailable = /^(08|53|57P0|ECONN|ETIMEDOUT)/.test(error.code ?? '') || /timeout|connection terminated/i.test(error.message);
    console.error('Error al procesar solicitud.', error.code ?? error.name);
    res.status(unavailable ? 503 : 500).json({ error: 'El servidor no está disponible en este momento. Intenta de nuevo.' });
  });
  return app;
}
