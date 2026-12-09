# Cuentas y sesiones de Wayra

Este backend comparte la cuenta, los roles y los lugares guardados entre el prototipo web y la app móvil. Sirve `index.html` y verifica credenciales, estado de cuenta, rol de pasajero y sesiones en PostgreSQL. El catálogo incluye recorridos de demostración. Las líneas favoritas son locales a cada cliente. El [modelo de datos](../database/diagrama-er.md) describe las tablas operativas y de cobro simulado.

Después de aplicar las migraciones, abre la web en el navegador y la dirección donde guardaste los lugares anteriormente. Inicia sesión en la misma cuenta para importar su lista local. La app también importa su propia lista cuando existe. Los lugares guardados antes del login conservan sus claves locales anteriores y carecen de una cuenta asociada.

## Preparar PostgreSQL y el backend

1. Usa Node.js 22.9 o superior y una base de datos PostgreSQL de desarrollo. Si ya aplicaste `database/schema.sql`, puedes usar esa base. Si está vacía, `db:init` aplica el esquema antes de ejecutar las migraciones.
2. En `backend`, ejecuta `npm ci`. Crea `.env` a partir de `.env.example` y rellena `DATABASE_URL` con la conexión de desarrollo. Codifica en la URL los caracteres especiales de la contraseña de PostgreSQL.
3. Ejecuta `npm run db:init`. El comando actualiza las bases existentes, conserva las cuentas y se puede repetir. La migración de autenticación requiere que no haya dos cuentas con el mismo correo al ignorar mayúsculas.

### PostgreSQL en Supabase

La web y Expo siguen consultando la API de Express. Express usa PostgreSQL a través de `DATABASE_URL`.

1. Crea un proyecto de desarrollo en Supabase y desactiva **Enable Data API** en su configuración. El acceso a Wayra se gestiona en Express.
2. En **Connect**, copia la cadena de **Session pooler** (puerto 5432), compatible con redes IPv4. Si tienes acceso directo por IPv6, puedes usar **Direct connection**. El inicializador de Wayra necesita conservar una sesión de PostgreSQL durante las migraciones.
3. Sustituye el marcador de la contraseña por el valor codificado para URL, agrega `?sslmode=verify-full` (o `&sslmode=verify-full` si la URL ya contiene parámetros) y guarda el resultado como `DATABASE_URL` en `backend/.env`. Si el endpoint requiere un certificado raíz adicional, descárgalo desde el panel y agrega `sslrootcert` con su ruta codificada. Conserva la cadena en el backend.
4. Desde `backend`, ejecuta `npm run db:init` y `npm start`. Abre `http://localhost:3000/api/v1/salud` para verificar la conexión. Para cargar datos de muestra, sigue la sección de recorridos de demostración.

`db:init` aplica el esquema al servidor indicado en `DATABASE_URL`. Si necesitas las cuentas y otros registros del entorno anterior, restaura una copia de los datos de Wayra en la base nueva y luego ejecuta las migraciones. El PostgreSQL remoto necesita conexión a internet y el plan gratuito puede pausarse por inactividad. Puedes ensayar la defensa con una instancia local si la red del aula es incierta.

La migración `011_permisos_postgrest.sql` retira a `anon`, `authenticated`, `service_role` y `PUBLIC` los permisos sobre las tablas, vistas, secuencias asociadas y funciones de Wayra enumeradas en el script. La conexión de Express conserva el acceso mediante el rol PostgreSQL configurado. Mantén desactivada la Data API y, al añadir objetos en Supabase, revisa también la opción **Automatically expose new tables** y los permisos efectivos de los objetos nuevos.

[Conexiones y SSL en Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Configuración de Data API](https://supabase.com/docs/guides/api/securing-your-api) · [Pausa por inactividad](https://supabase.com/docs/guides/platform/free-project-pausing)

### PostgreSQL local con Docker

Si necesitas un PostgreSQL local con Docker, abre Docker Desktop y ejecuta lo siguiente en PowerShell. El puerto queda disponible solo en la computadora local y la base se conserva en un volumen de Docker.

```powershell
$env:POSTGRES_PASSWORD = Read-Host 'Contraseña para PostgreSQL' -MaskInput
docker run -d --name wayra-postgres -p 127.0.0.1:5432:5432 -e POSTGRES_USER=wayra -e POSTGRES_DB=wayra -e POSTGRES_PASSWORD -v wayra-postgres-data:/var/lib/postgresql/data postgres:17-alpine
Remove-Item Env:\POSTGRES_PASSWORD
```

### Crear una cuenta

En la pantalla de entrada de la web o de la app móvil, selecciona **Crear cuenta** y completa los datos. Abre el correo de Wayra e ingresa el código de seis dígitos en **Verifica tu correo**. El código vence a los 15 minutos. Si vence o se agotan los cinco intentos, solicita otro. La misma cuenta se recupera desde el inicio de sesión al introducir el correo y la contraseña correctos. Al verificar el correo, inicia sesión con tu contraseña. El registro público asigna el rol `pasajero`.

También puedes dar de alta una cuenta ficticia desde `backend` con una contraseña de al menos 12 caracteres. Las cuentas anteriores a la migración 014 y las creadas con este comando tienen una exención de verificación. La contraseña se almacena como hash scrypt.

```powershell
$env:WAYRA_NUEVA_CONTRASENA = Read-Host 'Contraseña de la cuenta Wayra' -MaskInput
try {
  npm run cuenta:crear -- 'Pasajera de prueba' 'pasajera@ejemplo.com' '+591 70000000'
} finally {
  Remove-Item Env:\WAYRA_NUEVA_CONTRASENA
}
```

### Configurar el correo de verificación

Ejecuta `npm ci` y `npm run db:init` en `backend` con la base de desarrollo. Inicia [Mailpit](https://mailpit.axllent.org/docs/install/) con el servidor SMTP y el buzón limitados a la computadora local.

```powershell
.\mailpit.exe --smtp 127.0.0.1:1025 --listen 127.0.0.1:8025
```

En `backend/.env`, habilita las variables de Mailpit de `.env.example` y asigna a `WAYRA_EMAIL_CODE_SECRET` una clave generada con `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Conserva esa clave al reiniciar el backend. Después de reiniciar Wayra, registra un correo ficticio, por ejemplo `pasajera@example.test`, y consulta el código en [el buzón local](http://localhost:8025).

Para un proveedor SMTP, configura su host, puerto y remitente. Añade `SMTP_USER` y `SMTP_PASSWORD` si el proveedor requiere autenticación. El puerto 465 usa TLS directo de forma predeterminada. En los demás puertos se exige STARTTLS, salvo que se configure `SMTP_REQUIRE_TLS=false` para un buzón local. Guarda las credenciales y la clave únicamente en el backend.

Si falta la configuración de correo, el registro público devuelve `503`. Cuando SMTP falla después del registro, la cuenta se conserva pendiente y el usuario puede reenviar el código tras 60 segundos.

### Restablecer la contraseña

Con la migración 015 aplicada y SMTP configurado, selecciona **¿Olvidaste tu contraseña?** desde el inicio de sesión en la web o en Expo. Ingresa el correo de la cuenta y abre el enlace que llega al buzón. El enlace vence a los 15 minutos y se puede usar una sola vez. Si vence, solicita otro desde la misma pantalla. Al guardar la nueva contraseña se cierran las sesiones anteriores.

El enlace se crea con `WAYRA_PASSWORD_RESET_ORIGIN`. Si no se configura, Express usa `WEB_ORIGIN` o `http://localhost:<PORT>`. Para abrirlo en un teléfono conectado a la misma red, usa el origen LAN del backend, por ejemplo `http://192.168.1.10:3000`, y arranca Express con `HOST=0.0.0.0`. Para un entorno accesible por Internet, configura el origen público HTTPS.

### Abrir los clientes

- **Web**. Ejecuta `npm start` desde `backend` y abre `http://localhost:3000` en el navegador. Introduce el correo y la contraseña de la cuenta creada.
- **App móvil**. Ajusta `HOST=0.0.0.0` en `backend/.env` para escuchar en la red local y vuelve a iniciar el servidor. Configura la IP de la computadora como dirección de la API en la app. Consulta la [guía de Expo](../mobile-app/README.md).

Para servir el acceso fuera del entorno local de desarrollo, usa HTTPS, configura `COOKIE_SECURE=true` y establece `WEB_ORIGIN` con el origen HTTPS público.

### Habilitar roles de demostración

Desde `backend`, usa la base de desarrollo y una cuenta de pasajero activa con el correo habilitado. Sustituye los IDs de ejemplo por los de la organización y la ruta de prueba. Para el conductor, la capacidad es opcional. El rol de pasajero se conserva al asignar un rol operativo.

```powershell
npm run cuenta:rol -- conductor@wayra.test conductor 1 1 LIC-DEMO-01 DEMO-01 trufi 12
npm run cuenta:rol -- control@wayra.test control_ruta 1
npm run cuenta:rol -- admin-organizacion@wayra.test administrador_organizacion 1
npm run cuenta:rol -- admin-wayra@wayra.test administrador_wayra
```

Si el conductor ya tiene un vehículo activo, pasa solo correo, rol e ID de su organización. El comando conserva el vehículo y vincula el permiso a esa organización. El administrador de organización consulta sus líneas y Control consulta los puntos activos que tenga asignados allí. El administrador de Wayra revisa las solicitudes desde `/organizaciones/revision` o desde **Administración de Wayra** en el menú web.

Si la base de desarrollo está vacía, puedes cargar una organización ficticia desde tu cliente de PostgreSQL.

```sql
INSERT INTO organizacion (nombre)
SELECT 'Organización de demostración'
WHERE NOT EXISTS (
    SELECT 1 FROM organizacion WHERE nombre = 'Organización de demostración'
);
```

### Recorridos de demostración

Ejecuta [el script de carga](../database/seeds/001_recorridos_demo.sql) después de las migraciones y de crear la organización de demostración. Carga las líneas 121, U, 15 y L con su trazado, paradas ilustrativas, frecuencias de muestra y ejemplos del planificador. Si ya existen rutas con esos códigos en esa organización, conserva sus datos.

### Catálogo de calles

Web y móvil consultan el mismo catálogo. El proyecto incluye 3.136 registros de vías de Trufi con puntos de referencia en el municipio. Se extrajeron de [search.json de Trufi](https://github.com/trufi-association/trufi-app/blob/main/assets/search/search.json), objeto Git `c54168e51cd8c6de6b21262eef38d898bbd10070`, y se filtraron por localidad y polígono. Datos de © colaboradores de [OpenStreetMap, ODbL](https://www.openstreetmap.org/copyright).

El polígono en `backend/geo/cercado.geojson` es el municipio 030101 extraído de [Lab TecnoSocial, Unidades territoriales del nivel municipal de Bolivia 2024](https://lab-tecnosocial.github.io/municipios-bolivia-2024/), capa general bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). La precisión en el límite corresponde a esa geometría.

Los lectores de mosaicos están incluidos en `vendor/map-readers`. El backend intenta generar el catálogo de Liberty en segundo plano si todavía falta. Descarga los mosaicos de máximo detalle que cubren el municipio, recorta los tramos por el polígono y guarda los nombres junto con el estilo y la referencia a sus mosaicos. La búsqueda queda disponible con los datos incluidos mientras se descarga. Para actualizar manualmente, ejecuta `npm run calles:actualizar` en `backend`, reinicia el servidor y recarga los clientes. Una descarga incompleta conserva el archivo anterior. Cartografía de [OpenFreeMap y OpenMapTiles](https://openfreemap.org/).

### Servicio y ubicación aproximada

En la app móvil, un conductor activo selecciona un recorrido de la organización de su vehículo desde **Perfil → Servicio de conductor**. El envío en segundo plano se habilita al iniciar el servicio y conceder los permisos del teléfono.

Desde **Inicio**, un pasajero con sesión iniciada puede usar el botón de ubicación para ver vehículos a 1 km o menos. La API redondea las coordenadas a tres decimales y devuelve el identificador del servicio, el tipo de vehículo y su ubicación aproximada. La ubicación deja de aparecer al finalizar el servicio o revocar la sesión, y caduca si el último reporte supera 90 segundos. El mapa del pasajero consulta aproximadamente cada 10 segundos.

El teléfono usa una credencial limitada a reportar ubicaciones para ese servicio. Se invalida al finalizar, al reanudar con una credencial nueva o al perder la sesión asociada.

## API de autenticación

| Método | Ruta | Resultado |
| --- | --- | --- |
| `POST` | `/api/v1/auth/registro` | Recibe `nombre`, `correo`, `telefono` y `contrasena`. Crea una cuenta pendiente de verificación y devuelve `201` con `id` y `correoEnviado`. Devuelve `400` para datos inválidos y `409` si el correo ya existe. |
| `POST` | `/api/v1/auth/correo/verificar` | Recibe `correo`, `contrasena` y `codigo` como texto. Confirma y consume el código con `204`. Devuelve `422` si el código es incorrecto, venció o agotó sus intentos. |
| `POST` | `/api/v1/auth/correo/reenviar` | Recibe `correo` y `contrasena`. Invalida el código anterior y devuelve `200` con `correoEnviado`. Durante la espera de 60 segundos devuelve `429` con `Retry-After`. |
| `POST` | `/api/v1/auth/contrasena/solicitar` | Recibe `correo`. Devuelve el mismo mensaje `202` para cuentas existentes y desconocidas. Para una cuenta activa, puede emitir un enlace nuevo cada 60 segundos. |
| `POST` | `/api/v1/auth/contrasena/comprobar` | Recibe el `token` del enlace. Devuelve `204` si está vigente o `422` si está vencido, usado o inválido. |
| `POST` | `/api/v1/auth/contrasena/restablecer` | Recibe `token`, `contrasena` y `confirmacion`. Con `204` consume el enlace, actualiza la contraseña y revoca las sesiones anteriores. |
| `GET` | `/restablecer` | Abre la página web para solicitar el enlace o escribir una contraseña nueva. |
| `POST` | `/api/v1/auth/login` | Recibe `correo` y `contrasena`. Devuelve `cuenta` y `venceEn`. La web recibe una cookie `HttpOnly`. Con `X-Wayra-Client: mobile` devuelve el `token` en el JSON. Con credenciales correctas y correo pendiente devuelve `403` con `codigo: "CORREO_SIN_VERIFICAR"`. |
| `GET` | `/api/v1/auth/sesion` | Consulta el perfil actual con la cookie o `Authorization: Bearer <token>`. Devuelve `401` cuando la sesión no está activa. |
| `GET` | `/api/v1/auth/organizaciones` | Devuelve las organizaciones activas y el catálogo de líneas activas con recorrido. Requiere sesión. |
| `GET` | `/api/v1/auth/organizaciones/:organizacionId/lineas` | Devuelve las líneas para el administrador de esa organización activa. |
| `GET` | `/api/v1/auth/organizaciones/:organizacionId/puntos-control` | Devuelve los puntos activos asignados al personal de Control de esa organización. |
| `GET` | `/api/v1/auth/solicitudes-organizacion` | Devuelve los folios, nombres y fechas de las solicitudes pendientes al administrador de Wayra. |
| `GET` | `/api/v1/auth/solicitudes-organizacion/revisadas` | Devuelve las solicitudes con una decisión registrada al administrador de Wayra. |
| `GET` | `/api/v1/auth/solicitudes-organizacion/:solicitudId` | Devuelve representante, correo, líneas e historial de decisiones al administrador de Wayra. |
| `POST` | `/api/v1/auth/solicitudes-organizacion/:solicitudId/revisiones` | El administrador de Wayra registra `decision` (`aprobada`, `correccion` o `rechazada`) y `detalle` de hasta 1000 caracteres. El motivo es obligatorio para correcciones y rechazos. Devuelve `201` con el ID de revisión, `200` al repetir la misma decisión del mismo revisor y `409` si el folio ya tiene una decisión distinta. |
| `POST` | `/api/v1/auth/solicitudes-organizacion/:solicitudId/habilitacion` | Solo el administrador de Wayra puede habilitar un folio aprobado. Devuelve `{ organizacionId }` con `201` al crear la organización y `200` si ya se completó la habilitación. Devuelve `409` si el folio carece de aprobación o el representante no puede ser habilitado. |
| `GET` | `/api/v1/auth/mis-solicitudes-organizacion` | Devuelve los folios de la cuenta activa y el estado y la nota de la última decisión. Incluye `organizacionId` cuando esa cuenta quedó habilitada para administrar la organización. |
| `POST` | `/api/v1/auth/solicitudes-organizacion` | Requiere sesión. Recibe `nombreOrganizacion`, `correoContacto` y `lineas` (de 1 a 20 códigos o nombres). Devuelve `{ id, estado: "pendiente" }` con `201` al crear y `200` al repetir una solicitud idéntica pendiente. Para campos inválidos devuelve `400` con `error`, `campo` e `indice` si corresponde a una fila de `lineas`. |
| `POST` | `/api/v1/auth/conductor` | Devuelve `403` a los clientes anteriores que intenten la autoalta. La habilitación de prueba se realiza con `cuenta:rol`. |
| `GET` | `/api/v1/publico/rutas` | Catálogo de rutas activas para visitantes. |
| `GET` | `/api/v1/auth/rutas` | Catálogo autenticado de rutas activas con su recorrido principal y los datos de muestra disponibles. |
| `GET` | `/api/v1/auth/lugares` | Lista los lugares guardados de la cuenta autenticada. |
| `POST` | `/api/v1/auth/lugares` | Crea un lugar con `name`, `address`, `icon` y `position` (`[longitud, latitud]` o `null`). |
| `POST` | `/api/v1/auth/lugares/actualizar` | Actualiza un lugar de la cuenta por `id` con los mismos campos de creación. |
| `POST` | `/api/v1/auth/lugares/eliminar` | Elimina un lugar de la cuenta por `id`. |
| `POST` | `/api/v1/auth/lugares/importar` | Importa hasta 100 `lugares` locales con sus identificadores sin duplicarlos al reintentar. |
| `GET` | `/api/v1/auth/servicio` | Servicio en curso y recorridos de la organización del vehículo del conductor. |
| `POST` | `/api/v1/auth/servicio/activar` | Inicia con `recorridoId` o reanuda con `servicioId`. Devuelve el servicio y la credencial de ubicación. |
| `POST` | `/api/v1/auth/servicio/ubicacion` | Recibe `latitud`, `longitud`, `observadoEn` en milisegundos y la credencial de ubicación como Bearer. |
| `POST` | `/api/v1/auth/servicio/finalizar` | Finaliza el `servicioId` del conductor de la sesión. |
| `POST` | `/api/v1/auth/vehiculos-cercanos` | Requiere sesión y recibe `latitud` y `longitud`. Devuelve ubicaciones aproximadas de servicios en curso a 1 km o menos. |
| `POST` | `/api/v1/auth/logout` | Revoca la sesión que acompaña la solicitud. Devuelve `204` y borra la cookie si se usó el acceso web. |
| `GET` | `/api/v1/salud` | Comprueba la conexión a PostgreSQL y la disponibilidad de la tabla de sesiones. |

El registro, el reenvío y el acceso con correo pendiente incluyen `X-Wayra-Espera-Reenvio` con los segundos que faltan para poder pedir otro código. El valor `0` indica que ya se puede reenviar. Si se intenta antes de tiempo, el servidor responde con `Retry-After`.

El objeto `cuenta` contiene `id`, `nombre`, `correo`, `telefono` y `conductorEstado`. El estado del conductor se informa cuando la cuenta tiene un permiso operativo vinculado a su vehículo y organización activos. Las sesiones vencen a los siete días y PostgreSQL guarda solo el hash del token. El acceso de pasajeros requiere una cuenta activa y el rol global `pasajero`. En cada instancia del servidor se permiten hasta 15 intentos de inicio de sesión y 10 intentos de registro por IP cada 15 minutos.

El portal web está en `/organizaciones`. Vincula la solicitud con la cuenta autenticada. El encabezado opcional `X-Wayra-Cuenta` permite al portal detectar un cambio de cuenta mientras el formulario estaba abierto. Si difiere de la sesión, la API responde `409`.

El representante consulta las decisiones y motivos en **Mis solicitudes**. Para entregar datos corregidos puede enviar un nuevo folio desde **Solicitar alta**. El folio anterior conserva su historial.

Una vez aprobado el folio, abre **Revisadas** y elige **Habilitar al representante**. Wayra crea la organización, la vincula al folio y asigna el rol `administrador_organizacion` a la cuenta que presentó la solicitud en una transacción. Puedes comprobar su acceso con `GET /api/v1/auth/organizaciones/:organizacionId/lineas`. La publicación de recorridos y el alta de personal desde el panel corresponden a M03 y M04.

## Ejecutar la prueba de integración

Configura `WAYRA_TEST_DATABASE_URL` con una base de desarrollo en la que tu usuario pueda crear esquemas y ejecuta `npm test`. Las pruebas usan esquemas temporales y los eliminan al terminar. Cubren la ejecución repetida del inicializador, el acceso web y móvil, la verificación de correo, la recuperación de contraseña, la revocación de sesiones y el alta por comando. También verifican el alcance de los permisos y las operaciones de servicio entre dos organizaciones, la ocultación de vehículos con el servicio interrumpido y los reintentos de solicitudes de organización.
