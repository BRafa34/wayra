## Tablero de módulos pendientes de Wayra

**Cómo actualizarlo:** **Parcial** = el documento confirma una base de prototipo, pero no todo el flujo; **Por verificar** = el alcance está definido y la implementación o prueba todavía no se ha confirmado aquí; **Decisión abierta** = falta acordar una regla; **Validado** = el criterio de cierre se probó y tiene evidencia. No hay módulos marcados como validados en esta línea base. Cambiar el estado solo al registrar una prueba, PR, captura o decisión en la bitácora. «Base de defensa» se refiere a los tres escenarios de §11, no a que todas las funciones de esa fila deban entrar en la primera demo.

| ID | Módulo | Estado inicial | Qué falta para avanzar | Criterio de cierre | Alcance inicial | Contexto |
| --- | --- | --- | --- | --- | --- | --- |
| M01 | Cuentas, perfiles y permisos | Parcial | Registro, sesión, verificación, recuperación y permisos por organización probados en desarrollo. | Visitante consulta sin cuenta, el usuario inicia y recupera su sesión y cada rol accede solo a lo autorizado. | Base de defensa | §§2–4 |
| M02 | Alta y administración de organizaciones | Parcial | Solicitud, revisión y habilitación implementadas. Los permisos se verificaron en desarrollo. La publicación y el alta desde el panel corresponden a M03 y M04. | Una organización aprobada administra sus propias líneas; una no aprobada no puede publicar ni habilitar personal. | Base de defensa | §4.1 |
| M03 | Líneas, recorridos y datos cartográficos | Parcial | Primero, medir el WebView en un Android de gama baja. Hay recorridos de demostración; falta validar líneas, sentidos, puntos, calles e intersecciones y el flujo de publicación. | Una organización publica un recorrido por sentido y su consulta distingue recorridos reales verificados de ficticios. | Base de defensa | §§4, 6, 11 |
| M04 | Conductores, vehículos y personal operativo | Parcial | El alta de demostración se hace por comando. Falta el alta desde el panel de la organización y la asignación operativa. | El administrador habilita al conductor y a Control, asigna un único vehículo activo y puede reemplazarlo sin alterar servicios anteriores. | Base de defensa | §§3–5 |
| M05 | Control de ruta y ciclo de servicio | Parcial | El conductor puede iniciar/cerrar en la base; falta el flujo habitual desde Control, puntos intermedios y respaldo autorizado. | Control registra salida, paso si corresponde y llegada; el conductor solo registra una salida autorizada con respaldo temporal. | Base de defensa | §5 |
| M06 | Planificador de viajes y lugares guardados | Por verificar | Sentido corregido con pruebas automáticas. Falta hacer configurable el radio de búsqueda y probar la planificación directa en el cliente. | Un visitante puede planificar un viaje directo en el sentido registrado; con cuenta puede guardar lugares. | Viaje directo para la defensa; transbordos después | §§3, 6.1 y módulo de mapa |
| M07 | Seguimiento vehicular, sentido y ETA | Parcial | Primero, probar GPS en segundo plano durante un turno largo. Después, crear la lectura pública por línea y encapsular la consulta cada 10 s. Simular posiciones y animar el movimiento. | Un visitante ve los buses simulados de una línea y su sentido, sin posiciones caducadas o fuera de servicio. | Base de defensa; Broadcast posterior | §§2, 5, 6.2 y módulo de mapa |
| M08 | Avisos, retrasos y desvíos | Por verificar | Definir permisos de publicación y cómo calcular y validar las estimaciones. | La consulta pública distingue un aviso confirmado por la línea de una estimación, y no muestra estimaciones sin respaldo suficiente. | Priorizar | §§6.2, 12 |
| M09 | Ocupación aproximada | Decisión abierta | Elegir fuente, actualización y tratamiento de pasajeros que pagan en efectivo. | Validar una fuente y definir cuándo mostrar un nivel aproximado o indicar que no hay datos. | Decisión abierta | §§6.2, 12 |
| M10 | Alertas operativas e incidencias | Por verificar | Implementar reporte, recepción y suspensión pública. Definir reanudación, cierre y reemplazo en ruta. | Al recibirse una alerta que impide continuar, Control y Administración la ven y el pasajero deja de ver la unidad como abordable y su ETA. | Priorizar | §7.1 |
| M11 | Asistencia vehicular | Por verificar | Directorio por tipo y cobertura; definir quién mantiene proveedores y registra la resolución. | El conductor contacta a un proveedor o abre por WhatsApp un mensaje con ubicación para revisarlo y enviarlo; Wayra registra la ayuda y la resolución sin contratar ni cobrar. | Priorizar | §7.2 |
| M12 | Tarifas, categorías y perfiles asociados | Por verificar | Publicación respaldada e historial; cerrar evidencia, revisión, vigencia y revocación de acreditaciones. | El administrador de Wayra publica una tabla de prueba y el cobro guarda la regla aplicada. Los dependientes y familiares conservan su categoría según su acreditación. | Tarifa fija de prueba; acreditación avanzada por priorizar | §8 |
| M13 | Cobro online con QR | Por verificar | Implementar QR del vehículo, confirmación desde la cuenta del pasajero y aviso al conductor; secuenciar pago grupal. | Con QR marcado DEMO, el pasajero escanea al vehículo y confirma; el conductor recibe total y cantidad. Sin conexión o saldo suficiente no se autoriza. | Base de defensa; grupos por priorizar | §§9.1–9.3 |
| M14 | Cobro NFC, validador, recarga y sincronización | Por verificar | Probar saldo propio y recarga en equipo separado; definir acreditaciones de terceros sin conexión y recarga iniciada en app. | El NFC cobra con y sin conexión, rechaza saldo insuficiente y sincroniza sin duplicar ni volver a descontar. | Base de defensa; grupos por priorizar | §§9.4–9.5 |
| M15 | Cobro por zonas | Decisión abierta | Definir origen/destino, momento del cobro y casos sin bajada confirmada o saldo insuficiente para QR y NFC. | Acordar y probar un flujo de zonas, incluida una bajada sin confirmar. Mientras tanto, la demo puede usar tarifa fija de prueba. | Decisión abierta | §9.6 |
| M16 | Panel administrativo, historial y reportes | Por verificar | Gestión operativa por organización; filtros, detalle de transacciones, incidentes y formato de exportación. | Cada organización ve solo sus líneas, servicios y cobros; los totales incluyen operaciones NFC recién después de sincronizar y los filtros se conservan al exportar. | Base de defensa; formato por acordar | §10 |

## Pendientes por módulos

### M01 · Cuentas, perfiles y permisos (Completo)

### M02 · Alta y administración de organizaciones (Completo)

### M03 · Líneas, recorridos y datos cartográficos

**Validaciones antes del resto de M03 y M07.** Medir el WebView en un Android de gama baja y comprobar la captura en segundo plano durante un turno largo en un teléfono físico. Registrar resultados antes de continuar con ambos módulos.

1. [ ] Crear la edición y publicación de líneas y recorridos de ida y vuelta desde el panel de la organización.
2. [ ] Registrar trazados, terminales, puntos de Control, pasos intermedios y paradas verificadas donde existan. Distinguir un punto operativo de un punto de abordaje. Mantener `punto_trazado` editable y añadir, sin borrar datos, la geometría PostGIS derivada por secuencia y su GiST en la misma migración.
3. [ ] Guardar la fuente y estado de verificación de cada recorrido. Distinguir datos reales de los ficticios de demo.
4. [ ] Probar que se consulten correctamente ambos sentidos y que el planificador conserve la etiqueta de recorrido ficticio.
5. [ ] Compartir un único módulo de MapLibre GL JS entre la web y el WebView móvil y centralizar la URL de estilo. Considerar MapLibre nativo si la validación de rendimiento muestra que hace falta.
6. [ ] Verificar el catálogo vigente en Supabase e identificar qué recorridos son circulares, cuáles tienen ida y vuelta por separado y cuáles pasan más de una vez por el mismo punto. Comprobar el cierre de cada circuito y el orden de sus puntos. Los cuatro trazados de demostración del repositorio (121, U, 15 y L) son abiertos. Registrar el resultado del catálogo remoto y usar los casos que se encuentren para validar el planificador de M06.

### M04 · Conductores, vehículos y personal operativo

1. [ ] Permitir que la organización invite o vincule una cuenta de pasajero y habilite el rol de conductor al revisar los documentos.
2. [ ] Registrar y asignar un solo vehículo activo al conductor. Probar su reemplazo conservando el historial.
3. [ ] Asignar personal de Control por organización y punto; probar que se deniegue el acceso desde otro punto no habilitado.
4. [ ] Probar que retirar el rol de conductor no elimine la cuenta de pasajero.

### M05 · Control de ruta y ciclo de servicio

1. [ ] Crear la pantalla con salida, paso intermedio cuando corresponda y llegada. Guardar hora, punto, autor, vehículo, recorrido y sentido.
2. [ ] Validar conductor habilitado, vehículo y recorrido de la misma organización. Probar que un reintento no duplique una salida, que el paso no cierre el servicio y que la llegada sí lo cierre.
3. [ ] Crear respaldo temporal solo por autorización del administrador ante una incidencia. Permitir al conductor registrar la salida tras la orden presencial de Control; guardar quién autorizó y rechazar salidas de respaldo después del cierre.
4. [ ] Usar `servicio.inicio` y `servicio.fin` como turno de seguimiento en la defensa. Probar que el seguimiento termine al cerrar el servicio. Programar después los turnos completos, periodos de asignación y suplencias.

### M06 · Planificador de viajes y lugares guardados

1. [ ] Permitir origen aproximado o editable y destino por texto, sugerencia o mapa. Mostrar una calle o zona si existe; si no, dejar ajustar el marcador.
2. [ ] Cuando se valide la fuente de cruces, admitir abreviaturas, tildes y ambos órdenes; pedir que se elija si hay varias coincidencias y ofrecer el mapa si no hay ninguna.
3. [ ] Mantener la búsqueda y el viaje directo en el cliente para la defensa. Exigir que el abordaje preceda al descenso en el recorrido y usar un radio configurable de 600 m por defecto. Dejar el traslado a Express y los transbordos para fases posteriores.
4. [ ] Ordenar por tiempo total estimado y ofrecer alternativas con menos caminata o cambios. Indicar si falta el dato de espera.
5. [ ] Permitir guardar y recuperar lugares con cuenta. Probar como visitante un viaje directo, el rechazo del sentido inverso si no existe el recorrido de vuelta y un destino sin itinerario.
6. [x] Corregir y probar el orden de las paradas, los circuitos cerrados y los cruces con paradas repetidas. Ver [pruebas del planificador](mobile-app/test/planner.test.mjs).

### M07 · Seguimiento vehicular, sentido y ETA

**Primero.** Completar junto con M03 la prueba de GPS en segundo plano durante un turno largo en un teléfono físico y la prueba de rendimiento del WebView en un Android de gama baja.

1. [ ] Conservar `POST /api/v1/auth/servicio/ubicacion` y la credencial vinculada a la sesión de conductor. Bloquear en Expo Web las pantallas de conductor y servicio, incluida la navegación directa.
2. [ ] Crear `GET /api/v1/lineas/:id/vehiculos` público y de solo lectura. Usar `suscribirLinea(lineaId, onPosicion)` para consultar cada 10 s y animar entre las dos últimas posiciones. Mostrar línea y sentido sin exponer la identidad del conductor. Devolver solo servicios activos con inicio y sin fin. Excluir posiciones observadas hace más de 60 s. Aplicar un límite configurable por IP y responder HTTP 429 al superarlo.
3. [ ] Calcular el tiempo de llegada solo si la unidad se acerca al punto de abordaje en el sentido correcto y hay datos suficientes. Separarlo de la duración total del viaje.
4. [ ] Probar salida, ubicación reciente, llegada, posición caducada y unidad en sentido contrario. Mostrar «Llegada estimada no disponible» si no se cumplen las condiciones.
5. [ ] Ejecutar el simulador con la misma ruta y validación que la app. Dejar Broadcast privado y las pruebas de suscripción de ambos roles para una fase posterior.
6. [ ] Registrar y avisar si el seguimiento se pausa con HTTP 401. Intentar una renovación para el mismo turno si la sesión sigue vigente. Conservar el aviso para mostrarlo al volver a la app si el seguimiento no se recupera.

### M08 · Avisos, retrasos y desvíos

1. [ ] Permitir publicar y retirar avisos por línea desde un rol autorizado.
2. [ ] Mostrar al pasajero cuáles son confirmados por la línea y cuáles son estimaciones de Wayra.
3. [ ] Probar el retiro, el rechazo de un emisor sin permiso y que se oculten estimaciones sin datos suficientes.

### M09 · Ocupación aproximada

1. [ ] Después de elegir la fuente, implementar su captura y actualización sin distraer al conductor.
2. [ ] Comparar la estimación con observaciones de subidas y bajadas, incluidos pasajeros que pagan en efectivo.
3. [ ] Mostrar un nivel aproximado o «Sin datos» cuando la fuente sea insuficiente o esté desactualizada.

### M10 · Alertas operativas e incidencias

1. [ ] Crear el reporte del conductor con motivo, si puede continuar, servicio, vehículo, hora y última ubicación disponible. Encolar sin red y distinguir pendiente de recibido.
2. [ ] Notificar a Control y Administración. Si puede continuar, mantener el servicio; si no, al recibir la alerta, quitar de inmediato la disponibilidad de abordaje y la ETA.
3. [ ] Probar el cierre sin reactivar por defecto. Probar reanudación o reemplazo según la regla que se acuerde y con ubicación reciente.

### M11 · Asistencia vehicular

1. [ ] Crear el directorio inicial de grúas y mecánicos por tipo y cobertura, con horario y contacto.
2. [ ] Ofrecer llamada o abrir WhatsApp con la ubicación para que el conductor revise y envíe el mensaje. Ofrecer llamada si no hay posición o WhatsApp.
3. [ ] Registrar qué ayuda se solicitó y si se resolvió. Probar que abrir un contacto no registre contratación, despacho ni pago.

### M12 · Tarifas, categorías y perfiles asociados

La migración 013 está aplicada en Supabase de demostración. La base admite datos de identidad por solicitud, notas de revisión y varios documentos asociados. Se probó en PostgreSQL local la actualización de una solicitud existente y el guardado de una cédula y una matrícula ficticias. Quedan pendientes la carga de archivos, los permisos de revisión en Express y las reglas por categoría.

1. [ ] Crear la publicación de tarifas por el administrador de Wayra con respaldo, jurisdicción, línea, categoría, importe, vigencia e historial. Permitir que la organización informe discrepancias.
2. [ ] Aplicar tarifa fija ficticia en la demo y guardar la versión e importe por pasaje. Probar que cambiar una tarifa no modifique comprobantes anteriores.
3. [ ] Tras acordar requisitos, implementar revisión, vigencia, renovación y revocación de categorías. Restringir documentos a revisores autorizados.
4. [ ] Gestionar dependientes sin cuenta, su posterior vinculación sin duplicar el perfil y permisos revocables de familiares. Probar categorías por viajero.
5. [ ] Mostrar en la app un aviso tipo mini tutorial para explicar que los pasajeros que cumplan los requisitos pueden acreditar su cuenta y acceder a un pasaje diferenciado. Indicar los pasos y ofrecer un acceso directo a la solicitud de acreditación.

### M13 · Cobro online con QR

1. [ ] Mostrar un QR de prueba en el vehículo. Permitir que el pasajero autenticado lo escanee, revise el importe y confirme sin tener que planificar un viaje.
2. [ ] Registrar cobro y débito juntos, avisar al conductor del total y número de pasajes y evitar doble débito por reintento. Rechazar falta de red, saldo insuficiente y servicio inválido.
3. [ ] Como ampliación, permitir pagar por dependientes, familiares, grupos temporales con autorización e invitados a tarifa normal. Mostrar desglose y pagador.
4. [ ] Probar que el grupo se pueda mantener entre transbordos y cerrar manualmente. No cobrar dos veces el mismo abordaje; pedir confirmación al escanear otro vehículo.

### M14 · Cobro NFC, validador, recarga y sincronización

1. [ ] Preparar tarjeta de saldo de prueba, equipo de recarga separado en punto autorizado y validador de a bordo. Identificar si son equipos físicos o simulados.
2. [ ] Validar titularidad de tarjeta y del monedero si se usa. Mantener la recarga de una tarjeta propia en punto autorizado sin exigir monedero.
3. [ ] Descontar saldo localmente con y sin red, mostrar importe y resultado y guardar el pendiente con ID para sincronizar. Rechazar saldo insuficiente sin descontar.
4. [ ] Probar pérdida de conexión tras el envío, reinicio y reintentos; el pago debe descontarse una sola vez y aparecer una sola vez en el panel.
5. [ ] Como ampliación, acreditar a dependientes u otros viajeros y sumar invitados sin descontar de tarjetas acreditantes. Mostrar desglose, cargar solo al pagador y ofrecer tarifa normal u otro medio si no se valida el descuento sin conexión.

### M15 · Cobro por zonas

1. [ ] Una vez acordadas las reglas, modelar zonas, jurisdicción, categorías, excepciones y versiones vigentes.
2. [ ] Registrar origen y destino en QR y NFC sin obligar a usar el planificador. Aplicar el momento de cobro acordado.
3. [ ] Probar viaje entre zonas, viaje sin bajada confirmada y saldo insuficiente al finalizar. Dejar el resultado visible y conciliable en cada caso.

### M16 · Panel administrativo, historial y reportes

1. [ ] Mostrar por organización vehículos, servicios, eventos y cobros. Filtrar por periodo, línea, tramo, vehículo, conductor y medio de pago cuando corresponda.
2. [ ] Mostrar cantidad, importe, estado, momento de cobro y recepción. Conciliar totales con los cobros electrónicos recibidos y sumar NFC al sincronizar; conservar el efectivo como opción fuera de esos totales.
3. [ ] Consultar historial de incidencias, respaldos, ayuda y resolución por punto o servicio. Reconstruir una incidencia completa desde el panel.
4. [ ] Tras acordar el formato, exportar resultados respetando filtros, totales y permisos. Probar aislamiento entre dos organizaciones.

### Tareas transversales · Base técnica, integración y despliegue

1. [ ] Preparar PostgreSQL en Supabase, migraciones versionadas y la API Express. Separar configuración de desarrollo y demo y roles de migración y ejecución. Mantener la Data API desactivada. Usar la clave publicable en los clientes cuando la integración la requiera y guardar la clave secreta solo en el backend. Probar que una base vacía se pueda inicializar y que la API responda.
2. [ ] Modelar organizaciones, cuentas, membresías, recorridos, asignaciones, servicios, eventos y posiciones. Acordar estados, errores, horas de ocurrencia y recepción y claves de reintento entre interfaces y API. Probar reconstrucción de un servicio previo y rechazo de una asignación entre organizaciones.
3. [ ] Cargar datos ficticios reproducibles: dos organizaciones, roles, recorridos de ida y vuelta, conexión con caminata, viaje sin conexión de rutas, terminales y punto intermedio, posiciones recientes y caducadas, tarifas y saldos.
4. [ ] Conectar app de pasajero, funciones del conductor, vista de Control y panel web con la API. Probar permisos, estados, pérdida de red y reintentos. Mostrar errores comprensibles en pantalla.
5. [ ] Desplegar y ensayar tres escenarios para la defensa. Dibujar líneas desde la base, planificar un viaje directo y seguir buses simulados como visitante. Publicar una línea y registrar salida, paso y llegada. Cobrar por QR y demostrar recarga separada, NFC con y sin red, rechazo y sincronización. Guardar la versión, los datos y la evidencia de cada escenario.
6. [ ] Documentar configuración, reversión, reemplazo de dispositivos y recuperación de operaciones pendientes. Vigilar errores de API, posiciones caducadas y retraso de sincronización NFC.
7. [ ] Si se aprueba un piloto, usar un entorno separado; ensayar restauración y conciliación, y verificar aislamiento por organización antes de dar acceso externo.

#### Índices para evaluar cuando se necesiten

La revisión del backend encontró índices para inicio de sesión, lugares guardados, vehículo del conductor, servicio activo, puntos del recorrido y alertas que interrumpen el servicio. PostGIS está adoptado. El GiST del trazo se crea con su columna de geometría. Evaluar los demás candidatos con `EXPLAIN (ANALYZE, BUFFERS)` y datos representativos.

| Consulta futura | Índice candidato | Cuándo evaluarlo |
| --- | --- | --- |
| Listar conductores inscritos en una línea | `conductor_ruta (ruta_id, conductor_id)` | Cuando el panel consulte las inscripciones por línea. La clave actual empieza por conductor y sirve al flujo en uso. |
| Abrir la bitácora de un servicio en orden de tiempo | `evento_control (servicio_id, ocurrido_en DESC)` | Cuando el panel muestre todos los eventos, incluidos los pasos intermedios. El índice único actual solo cubre salida y llegada. |
| Mostrar avisos vigentes por línea | `aviso_ruta (ruta_id, publicado_en DESC) WHERE retirado_en IS NULL` | Cuando se publique el listado y el historial de avisos crezca. |
| Consultar el historial de servicios por recorrido | `servicio (recorrido_id, inicio DESC)` | Cuando el panel filtre reportes y cobros por recorrido y periodo. Los índices de cobro por servicio y fecha ya existen. |
| Consultar trazos por proximidad | GiST sobre la geometría del recorrido | Crear en la misma migración que incorpora la columna PostGIS derivada. |

## Decisiones por tomar

- **M01 · OAuth 2.0 para el envío de correo.** Migrar la autenticación del backend con Gmail a OAuth 2.0 para enviar los códigos de verificación.
- **Identidad visual:** crear un logo para la app de Wayra.
- **Mostrar contraseña:** cambia el texto de "mostrar contraseña" por un logo para un mejor diseño
- **Modo oscuro/claro login:** cambiar el boton del modo oscuro/claro del login por uno de un solo y una luna como esta en la pagina principal del mapa, como esteregg para la interfaz mobile podemos hacer que el boton se integre con el grafico del bus y el cristo que tenemos, como si fuera el sol o la luna en la imagen
- **Correo de verificacion:** cambiar el correo desde donde se envian los codigos de verificacion,acutalmente esta usando uno de mis correos personales
- **M02–M04 y M06 · Líneas y admisión:** elegir líneas verificadas para la defensa, fuente cartográfica y cobertura de Cercado, y documentos de representación, identidad, licencia y vehículo que se pedirán por línea.
- **M04–M05 · Control:** decidir si se registra cada periodo de asignación y reingreso a un punto. Definir después turnos, horarios, suplencias y conciliación con registros en papel si se cae el sistema.
- **M07 · Seguimiento y ETA:** acordar la vigencia de la posición y los datos mínimos para estimar una llegada. Para Broadcast, validar la conexión al canal privado con los roles `anon` y `authenticated` y la clave publicable. Mantener la clave secreta solo en el backend.
- **M08–M09 · Avisos y ocupación:** decidir quién publica avisos y cómo se validan retrasos estimados. Elegir entre reporte manual del conductor detenido o estimación automática validada con subidas, bajadas y pasajeros en efectivo, y definir vigencia y confianza.
- **M10–M11 · Incidencias y asistencia:** acordar quién reanuda o cierra el servicio, cómo se tramita un reemplazo y quién mantiene el directorio. Una cuota por figurar es solo una hipótesis comercial.
- **M12 · Validar pasajes y acreditaciones:** confirmar con la autoridad competente los importes vigentes del pasaje general y diferenciado, las categorías cubiertas, su ámbito por jurisdicción o línea y sus excepciones, incluido el posible recargo de la línea U al aeropuerto. Verificar si la tarifa escolar incluye kínder y si la edad acreditada por cédula basta para aplicar un descuento escolar. Acordar los documentos aceptados, quién los revisa y las reglas de vigencia, conservación y revocación. La tabla de la sección 8 de `PROJECT_CONTEXT.md` es para la demostración.
- **M13–M14 · QR, NFC y recargas:** acordar vigencia del QR y uso fuera de servicio, tratamiento de reclamos, validación local de categorías de terceros, grupos sin conexión y aplicación de recargas iniciadas en la app.
- **M15 · Cobro por zonas:** verificar qué líneas usan zonas y cómo se delimitan. Acordar origen y destino, cobro al subir con destino declarado o al bajar, y qué ocurre sin confirmación de bajada o con saldo insuficiente. Resolverlo para QR y NFC.
- **M16 · Reportes:** acordar formato y columnas de exportación y si en una ampliación se registrará también el efectivo.
- **Defensa y piloto:** priorizar avisos, alertas, asistencia, familias, grupos, exportación y ocupación. Usar datos, proveedores y saldos ficticios donde corresponda. Pagos bancarios reales, contratación de asistencia, despliegue masivo y operación comercial quedan fuera de la entrega académica.
