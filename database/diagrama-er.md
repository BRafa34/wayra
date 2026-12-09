# Modelo de datos de Wayra

PostgreSQL usa `schema.sql` como punto de partida. `npm run db:init`, desde `backend/`, aplica las migraciones por orden y registra cuáles quedaron confirmadas en `migracion_wayra`. La aplicación de una migración y su registro se confirman en la misma transacción.

| Migración | Datos incorporados |
| --- | --- |
| 007 | Solicitudes de organización, revisiones, invitaciones, habilitaciones, asignaciones de vehículos y verificación de recorridos |
| 008 | Puntos y eventos de Control de ruta, respaldo temporal, incidentes, avisos y asistencia |
| 009 | Publicaciones tarifarias, alcance por línea y categoría, acreditaciones, vínculos familiares y grupos |
| 010 | QR del vehículo, pasajes por operación, recarga NFC en punto autorizado y vista de cobros de demostración |
| 011 | Retiro de permisos de los roles de la Data API sobre los objetos existentes de Wayra |
| 012 | La tarjeta NFC y el monedero, cuando interviene, deben pertenecer a la cuenta de la recarga |
| 013 | Identidad, responsable de la solicitud, motivos de revisión y revocación, y documentos de acreditación |
| 014 | Verificación de correo con códigos de un solo uso y exención para las cuentas existentes |
| 015 | Restablecimiento de contraseña con un token de un solo uso por cuenta |

## Organizaciones, flota y control

```mermaid
erDiagram
    ORGANIZACION o|--o| SOLICITUD_ORGANIZACION : "se incorpora"
    SOLICITUD_ORGANIZACION ||--o{ REVISION_ORGANIZACION : recibe
    ORGANIZACION ||--o{ HABILITACION_CONDUCTOR : habilita
    CONDUCTOR ||--o{ HABILITACION_CONDUCTOR : obtiene
    VEHICULO ||--o{ ASIGNACION_VEHICULO : conserva
    CONDUCTOR ||--o{ ASIGNACION_VEHICULO : recibe
    CONDUCTOR ||--o{ SERVICIO : conduce
    VEHICULO ||--o{ SERVICIO : realiza
    RUTA ||--o{ RECORRIDO : publica
    RECORRIDO ||--o{ SERVICIO : define
    SERVICIO ||--o{ EVENTO_CONTROL : registra
    PUNTO_CONTROL ||--o{ EVENTO_CONTROL : recibe
    PUNTO_CONTROL ||--o{ INCIDENCIA_CONTROL : reporta
    INCIDENCIA_CONTROL ||--o{ RESPALDO_CONTROL : origina
    RESPALDO_CONTROL o|--o{ EVENTO_CONTROL : autoriza
```

- La cuenta de pasajero puede tener otros roles. El alta y la revocación administrativa quedan registradas mediante invitaciones, habilitaciones y responsables. La API actual de autoalta continúa como flujo de demostración.
- Un conductor tiene como máximo un vehículo activo. Al reasignar o desactivar un vehículo, PostgreSQL cierra la asignación anterior y conserva el conductor de cada servicio. Los servicios previos a la migración reciben el conductor registrado en su vehículo en el momento de migrar. El historial de asignación empieza con las asignaciones activas que se encuentren al migrar.
- Cada recorrido puede guardar su verificación o marcarse como ficticio. Las paradas identificadas, los puntos del trazado y los puntos de control tienen funciones distintas. Un itinerario público puede calcularse a partir de los recorridos sin registrar la identidad de quien lo consulta.
- Un evento usa un recorrido, una acción y un punto compatibles. El registro requiere una asignación de control activa o una autorización de respaldo vigente para una salida. Crear el tramo y registrar la salida deben formar parte de una sola transacción cuando se incorpore Control de ruta a la API.

## Seguimiento, avisos y asistencia

- `ubicacion_servicio` conserva la posición reportada. Una incidencia que impide continuar hace que la consulta existente de vehículos cercanos oculte el vehículo. Para volver a mostrarlo hace falta registrar la reanudación y recibir una posición observada después de ella.
- `aviso_ruta` distingue avisos confirmados por la línea y estimaciones de Wayra. `asistencia_solicitada` registra la ayuda requerida y la resolución. El proveedor y su cobertura forman el directorio de grúas y mecánicos.

## Tarifas y cobros simulados

```mermaid
erDiagram
    PUBLICACION_TARIFARIA ||--o{ ALCANCE_TARIFARIO : cubre
    PUBLICACION_TARIFARIA o|--o{ TARIFA : establece
    CATEGORIA_PASAJERO ||--o{ ACREDITACION_CATEGORIA : clasifica
    PERFIL_VIAJERO ||--o{ ACREDITACION_CATEGORIA : acredita
    ACREDITACION_CATEGORIA ||--o{ ACREDITACION_DOCUMENTO : adjunta
    GRUPO_VIAJE ||--o{ ABORDAJE_GRUPO : realiza
    QR_VEHICULO_DEMO o|--o{ PAGO_QR_DEMO : identifica
    ABORDAJE_GRUPO o|--o{ PAGO_QR_DEMO : agrupa
    TARJETA_NFC ||--o{ PAGO_NFC_DEMO : paga
    PAGO_QR_DEMO o|--o{ PASAJE_DEMO : cubre
    PAGO_NFC_DEMO o|--o{ PASAJE_DEMO : cubre
    TARIFA ||--o{ PASAJE_DEMO : aplica
    DISPOSITIVO_RECARGA o|--o{ RECARGA_NFC : acredita
```

- Las tablas tarifarias guardan la autoridad, su documento y la vigencia, además de las líneas cubiertas. Admiten tarifas fijas y reglas por origen y destino. La selección de zonas y el momento del cobro siguen por definir.
- Una solicitud puede registrar quién la envió, los datos de identidad necesarios para revisarla y los motivos de revisión o revocación. Cada documento conserva su tipo, fecha de carga y clave de almacenamiento privado. La referencia anterior se conserva para los registros existentes. La carga, la consulta autorizada y las reglas de evidencia por categoría corresponden al flujo de acreditación.
- Cada pasaje guarda el importe y la regla aplicada. Para un nuevo cobro aprobado de prueba, la suma de los pasajes debe coincidir con el total al confirmar la transacción. Un integrante identificado puede tener un solo pasaje por abordaje de grupo.
- La operación QR nueva parte del código del vehículo y registra la cuenta que confirma. La operación NFC registra el identificador del evento, las fechas del cargo y de recepción, y si se realizó sin conexión. El saldo de la tarjeta se conserva separado del saldo de la cuenta. Las operaciones históricas conservan sus referencias y estados.
- `cobro_electronico_demo` reúne operaciones recibidas con su organización, línea, servicio, vehículo, conductor, método, cantidad de pasajes e importe. Para totalizar recaudación, filtra el estado `simulado` y el alcance de la organización.
- La base prepara el registro de cobros, alertas y control. La API debe gestionar los permisos por organización, las transacciones del monedero y las confirmaciones. El validador debe gestionar el débito y la cola NFC sin conexión. La acreditación NFC offline, la recarga desde la app y la ocupación requieren decisiones adicionales.
