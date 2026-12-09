# AGENTS.md — Wayra

Wayra es un prototipo académico para pasajeros, conductores y operadores del transporte público urbano de Cochabamba. Su objetivo es facilitar la consulta de recorridos y la operación de las líneas, y demostrar el cobro electrónico de pasajes.

## Stack y estructura

- **Web y API.** `index.html` es la web de pasajeros. `backend/` usa Node.js 22.9+ y Express 5, sirve la web y comparte la API con la app móvil.
- **Móvil.** `mobile-app/` usa Expo SDK 58, React Native 0.88 y Expo Router. Las rutas actuales están en `mobile-app/app/`. Consulta las [instrucciones de Expo del proyecto](mobile-app/AGENTS.md) al trabajar en esa carpeta.
- **Mapa.** El planificador compartido está en [`mobile-app/map/planner.mjs`](mobile-app/map/planner.mjs). Al unificar el mapa, usa un solo módulo MapLibre GL JS para web y WebView, centraliza la URL de estilo de OpenFreeMap y conserva la atribución a OpenStreetMap. Las API de pago de Google Maps quedan fuera del alcance.
- **Datos.** `database/schema.sql` es el punto de partida de una base vacía. `database/migrations/` actualiza las bases existentes. Express accede a PostgreSQL mediante `DATABASE_URL`, tanto en local como en Supabase.

## Comandos

Configura PostgreSQL de desarrollo según la [guía del backend](backend/README.md). Ejecuta los comandos desde `backend/`.

- `npm ci` instala las dependencias.
- `npm run db:init` aplica el esquema y las migraciones.
- `npm start` inicia la API y la web en `http://localhost:3000`.
- `npm test` ejecuta las pruebas del backend.

Configura la URL de la API según la [guía móvil](mobile-app/README.md). Ejecuta los comandos desde `mobile-app/`.

- `npm ci` instala las dependencias.
- `npm start` inicia Expo.
- `node --test` ejecuta las pruebas móviles.
- `npm run lint` revisa el código con ESLint.
- `npx expo export --platform web` exporta la versión web de Expo.

## Convenciones

- Sigue el estilo y los nombres del código cercano. Para rutas y respuestas de la API, usa [`backend/src/app.js`](backend/src/app.js) y los módulos existentes como referencia. Escribe textos de interfaz, documentación y comentarios nuevos en español.
- Conserva los contratos que comparten la web y la app móvil. Mantén la compatibilidad con bases existentes usando migraciones numeradas y acumulativas.
- Usa la arquitectura acordada. Accede a PostgreSQL mediante el backend, también cuando la base está en Supabase.
- Al incorporar PostGIS, conserva `punto_trazado` como fuente editable. Deriva un `LINESTRING` SRID 4326 por recorrido y sentido en el orden almacenado. Agrega la geometría y su índice GiST en la misma migración aditiva.

## Reglas de dominio / trampas conocidas

- **Permisos y servicio.** Aplica el alcance por organización en la API. El registro público crea pasajeros. Para la demo se habilita a conductores por organización desde el backend. El flujo objetivo traslada el alta al panel de la organización y permite un solo vehículo activo por conductor, con historial. Control de ruta inicia y finaliza el servicio. El conductor solo registra una salida con respaldo temporal autorizado.
- **Planificación.** La defensa usa recorridos de la base de datos y calcula el viaje directo en el cliente. Los transbordos forman parte de fases posteriores. Conserva el orden de coordenadas publicado. En trazos abiertos, el abordaje precede al descenso y la vuelta usa su propio recorrido. Un circuito puede cruzar el cierre una vez. En cruces o calles repetidas, evalúa las apariciones candidatas según su posición en el trazo.
- **Lectura de posiciones.** El flujo previsto para la defensa usa el `GET /api/v1/lineas/:id/vehiculos` público, aún pendiente, cada 10 s. Limita las consultas por IP y muestra solo ubicaciones aptas para pasajeros de servicios activos con posición de hasta 60 s. Ante un reporte recibido que impida continuar, retira la llegada estimada y la disponibilidad para abordar. Broadcast queda para después de la defensa, con canales privados y publicación exclusiva del backend.
- **Escritura de posiciones.** Conserva `POST /api/v1/auth/servicio/ubicacion` y la credencial vinculada a la sesión de conductor vigente. Valida la asignación y el servicio activo en Express. El simulador usa el mismo contrato. Al corregir el HTTP 401 en segundo plano, intenta una sola renovación para el mismo servicio si la sesión y la asignación siguen vigentes. Si falla, conserva un aviso visible al volver a la app. El flujo objetivo reserva las pantallas `conductor` y `servicio` a la app nativa, incluso ante un acceso directo desde Expo Web.
- **Cobros.** El efectivo se conserva. El pasajero escanea el QR del vehículo y confirma en línea. El saldo NFC es independiente del saldo de la cuenta. NFC rechaza saldo insuficiente sin descontar y sincroniza sin duplicar cargos ni registros. Ocupación, cobro por zonas, recarga desde la app y acreditación NFC sin conexión siguen abiertos.
- **Demostración.** Verifica los recorridos reales e identifica los ficticios. Usa cuentas, documentos, tarifas y saldos ficticios. Marca el QR de prueba como **«DEMO / NO VÁLIDO»**.

## Forma de trabajar

- Planifica antes de editar si el cambio afecta a varios módulos, permisos, persistencia o contratos entre clientes. Mantén el diff centrado en la tarea y preserva los cambios existentes.
- Consulta solo la sección pertinente de `PROJECT_CONTEXT.md` cuando una tarea puntual requiera detalle funcional. Si necesitas desviarte de la arquitectura acordada para mapa, rutas y seguimiento, consúltalo antes con Rafa.
- Al terminar, explica qué cambió, qué comprobaste y qué queda pendiente. Describe como operativo solo lo que tenga evidencia.

## Memoria

- Al empezar, lee [`MEMORY.md`](MEMORY.md) para conocer el estado y las decisiones vigentes.
- Al terminar cada tarea, actualiza el estado, las decisiones importantes con su motivo y los errores a evitar.
- Mantén el archivo en unas 50 líneas como máximo y resume o elimina lo obsoleto. Si una nota se vuelve permanente, propón incorporarla a este archivo.
- Mantén fuera de la memoria las claves, los tokens y los datos personales.

## Límites

- ✅ **Siempre.** revisa el código afectado, ejecuta las verificaciones pertinentes y actualiza `MEMORY.md` al terminar.
- ⚠️ **Pregunta antes.** añadir dependencias o archivos, o cambiar formatos de datos persistidos o compartidos, cuando el usuario todavía no haya autorizado ese cambio.
- 🚫 **Nunca.** expongas credenciales, ejecutes migraciones contra producción ni incorpores pagos reales u operación comercial al prototipo.

## Verificación

- **API.** ejecuta las pruebas. Para integración, configura `WAYRA_TEST_DATABASE_URL` con una base de desarrollo que permita crear esquemas.
- **Web y móvil.** prueba el flujo en ambos clientes si cambia un contrato compartido. Para cambios de Expo, ejecuta las pruebas y el lint. Si cambia la exportación web, comprueba también la compilación.
- **Mapa y seguimiento.** Ejecuta `node --test test/planner.test.mjs` desde `mobile-app/` al cambiar el sentido. Conserva los casos de ida y vuelta, circuito y cruces. Antes del resto de M03 y M07, registra el rendimiento del WebView en un Android de gama baja y el GPS en segundo plano durante un turno largo en un teléfono físico.
- **Base de datos.** valida las migraciones en desarrollo y comprueba la conservación de los datos existentes y la ejecución repetida del inicializador.
- **Documentación.** verifica enlaces, rutas y comandos contra el repositorio. Si una comprobación queda pendiente, indícalo al entregar.
