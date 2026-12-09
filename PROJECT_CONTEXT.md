# Wayra — Contexto funcional del proyecto

**Proyecto Integrador Intermedio II · Ingeniería de Sistemas · Cochabamba**  
**Fecha de consolidación: 5 de diciembre de 2026**

Este documento describe el comportamiento acordado para Wayra, el escenario de la defensa y las decisiones abiertas. Es la referencia funcional para planificar cada módulo. Las reglas redactadas en presente describen el sistema objetivo. El avance comprobable del prototipo se indica en la sección 2.

## 1. Problema, propósito y alcance

Wayra busca facilitar el acceso y la integración de información operativa del transporte público de Cochabamba. El pasajero necesita saber qué línea le sirve, dónde le conviene esperar, en qué sentido circula el vehículo y cuándo podría llegar. La organización del transporte necesita administrar quién opera, con qué vehículo y en qué recorrido, y consultar los registros de servicio y de cobros electrónicos de sus líneas. El personal de control necesita registrar llegadas, salidas y pasos desde sus puntos de trabajo.

El proyecto toma como referencia micros y trufis. La visión puede incorporar futuros buses eléctricos dentro del mismo modelo de líneas, vehículos y servicios. Los problemas percibidos y las prácticas que varían entre operadores se validan con pasajeros, conductores, personal de control y organizaciones. La propuesta parte de mejorar la disponibilidad y la integración de la información existente.

Los cuatro componentes comprometidos para la entrega son la aplicación de pasajeros, las funciones del conductor, la plataforma administrativa web y el prototipo de cobro electrónico. El rol de Control de ruta se incorpora al flujo operativo. La defensa utiliza recorridos verificados y recorridos ficticios identificados, cuentas de prueba y saldo simulado. Los pagos reales o bancarios, el despliegue masivo, los convenios y la operación comercial quedan fuera del alcance académico.

## 2. Punto de partida del prototipo

El repositorio documenta un prototipo web de pasajeros y una aplicación móvil con registro de pasajeros, verificación de correo, inicio y cierre de sesión, y restablecimiento de contraseña por correo. También incluye alta de conductor, recorridos de demostración e inicio y finalización de servicios desde la app móvil. Los clientes consultan vehículos dentro del alcance del prototipo cuando existe un reporte reciente enviado durante un servicio en curso. El radio actual documentado es de 1 km. La distancia final de consulta sigue abierta como regla de producto.

La habilitación de conductores para la demostración se hace mediante un comando del backend con alcance por organización. El alta desde el panel sigue el flujo de la sección 4. La planificación con varios transbordos, el Control de ruta, las llegadas estimadas, las alertas de vehículo y el flujo nuevo de QR/NFC se describen como alcance acordado. Su implementación y validación se verifican por separado.

## 3. Términos y permisos

| Término | Uso en Wayra |
|---|---|
| Organización | Entidad que gestiona una o más líneas y cuyo acceso administrativo aprueba Wayra. |
| Línea | Identificación pública de un servicio de transporte. Puede tener recorridos y sentidos distintos. |
| Recorrido | Trayecto publicado para una línea y un sentido. Sirve para planificar y asociar los reportes de vehículos. |
| Servicio o tramo operativo | Circulación registrada de un conductor y su vehículo en un recorrido y sentido determinados. Una salida y una llegada a terminal delimitan el tramo. |
| Itinerario del pasajero | Plan entre un origen y un destino. Puede combinar caminatas, varios vehículos y transbordos. |
| Lugar sugerido para subir o bajar | Referencia sobre el recorrido calculada para orientar al pasajero. Puede coincidir con una parada de la línea cuando existe. |
| Punto de control | Lugar operativo configurado por la organización para registrar llegadas, salidas o pasos. |
| Pasaje | Cargo individual atribuible a un viajero. Una sola operación puede pagar varios pasajes. |

| Actor | Acciones y límites |
|---|---|
| Visitante | Planifica viajes, consulta vehículos y lee avisos sin iniciar sesión. |
| Pasajero con cuenta | Puede guardar lugares, consultar su actividad de pago, pagar por QR y gestionar los vínculos familiares o grupos en los que participa. |
| Conductor | Usa su cuenta personal con el rol habilitado por su organización. Reporta ubicación, recibe confirmaciones de pago y reporta problemas durante el servicio. Registra salidas como respaldo únicamente con autorización temporal. |
| Control de ruta | Registra los eventos de los puntos que le asignó su organización. Reporta fallas del módulo y recibe las incidencias operativas que le corresponden. |
| Administrador de la organización | Gestiona sus líneas, recorridos, conductores, vehículos y personal de control. Atiende alertas, habilita el respaldo y consulta los cobros y reportes de su organización. |
| Administrador de Wayra | Revisa el alta de las organizaciones y publica en Wayra las tablas tarifarias respaldadas por la autoridad competente. |

## 4. Organizaciones, recorridos y alta operativa

### 4.1. Incorporación de una organización

1. Un representante presenta los datos de la organización, sus datos de contacto y las líneas que declara gestionar.
2. Un administrador de Wayra revisa la solicitud y comprueba la representación. Puede aprobar, pedir una corrección o rechazar. La resolución queda registrada.
3. Al aprobarse la solicitud, se habilita al primer administrador de la organización. Hasta la aprobación, la organización carece de permisos para publicar recorridos o habilitar personal.
4. El administrador aprobado publica y actualiza los recorridos de sus propias líneas. Configura los sentidos, las paradas identificadas cuando corresponda y los puntos y acciones de Control de ruta.

Los recorridos reales que se usen en la demostración requieren verificación previa. Los ficticios quedan identificados allí donde se consulten o se recomienden. Quedan por confirmar las líneas de la prueba y los documentos aceptables para acreditar a un representante en una operación real.

### 4.2. Habilitación del conductor y su vehículo

1. El aspirante se presenta ante la organización de la línea donde quiere trabajar. El administrador verifica su identidad, licencia y los requisitos que apliquen al vehículo antes de habilitarlo. La organización se encarga de esa revisión.
2. Si el aspirante ya usa Wayra como pasajero, el administrador habilita el rol de conductor en esa misma cuenta. La persona confirma que la cuenta vinculada le pertenece. Si todavía no tiene cuenta, el administrador inicia el alta y la persona configura su propio acceso mediante una invitación.
3. El administrador registra el vehículo y lo vincula al conductor dentro del ámbito de su organización. Cada conductor tiene **un solo vehículo activo** a la vez. El administrador puede reemplazarlo. El historial conserva el vehículo que correspondía a cada servicio anterior.
4. Al retirar una habilitación, el conductor pierde el acceso operativo correspondiente y conserva sus funciones de pasajero. El registro público por sí solo habilita funciones de pasajero.

Wayra registra la habilitación, sus responsables y el vehículo asociado. La propiedad del vehículo, las reglas de admisión por línea y la documentación exigible se verifican en campo antes de fijar requisitos universales.

## 5. Control de ruta y operación del vehículo

### 5.1. Operación habitual

El mismo módulo se adapta a la configuración de cada línea. Una línea puede operar solo con terminales o combinar terminales con puntos intermedios. El personal de control trabaja sobre los puntos que le asignó su organización. Cada evento identifica, como mínimo, el servicio, el vehículo, el punto, la hora, el sentido cuando corresponda y la persona que lo registró.

| Evento | Actor y efecto |
|---|---|
| Salida de terminal | Control confirma la salida del vehículo habilitado y se inicia el tramo en el sentido correspondiente. El teléfono del conductor puede reportar su ubicación durante el servicio. |
| Paso por un punto intermedio | Control registra el paso y su hora. El tramo sigue en curso. |
| Llegada a terminal | Control registra la llegada y finaliza el tramo. El vehículo deja de aparecer como si siguiera circulando en ese sentido. |
| Salida siguiente | Control registra una nueva salida tras la espera. Queda asociada al sentido que corresponda, por ejemplo la vuelta. |

El registro puede coexistir con las hojas de control durante la demostración. La posición del teléfono aporta seguimiento aproximado. Los eventos de salida, llegada y paso los confirma el personal que opera el punto, salvo el respaldo autorizado.

### 5.2. Respaldo por falla de Control de ruta

1. Si la función de reportes del módulo sigue disponible, el personal de control informa desde Wayra. Si el módulo no se puede usar, el controlador avisa al administrador por otro medio.
2. El administrador registra o recibe la incidencia, puede contactar con soporte y habilita temporalmente el respaldo para el punto afectado de su organización.
3. La orden de salida la sigue dando el personal de control en la terminal. Con el respaldo activo, el conductor habilitado registra en la app la salida que ya le autorizaron en persona.
4. Cada salida de respaldo conserva la hora, el punto, el conductor, el servicio, la incidencia y el administrador que autorizó la excepción.
5. El administrador cierra manualmente el respaldo cuando recupera el módulo. A partir del cierre, Control vuelve a registrar las salidas.

El respaldo depende de que el administrador y el conductor mantengan acceso a Wayra. Queda pendiente cómo incorporar después las salidas registradas en papel durante una caída general.

## 6. Experiencia del pasajero

El alcance funcional de esta sección describe la experiencia objetivo. La [arquitectura vigente del módulo](#módulo-de-mapa-rutas-y-seguimiento-en-tiempo-real) define el contrato, el orden de las fases y el alcance del mapa en la defensa.

### 6.1. Planificación

1. El pasajero abre **Planificar viaje** sobre el mapa. Puede tomar su ubicación aproximada como origen o elegir otro punto. Puede escribir el destino, usar una sugerencia o elegir un lugar en el mapa. La búsqueda de calles y avenidas se orienta a Cercado. La cobertura del catálogo y la fuente cartográfica se validan antes de declarar cobertura completa.
2. Wayra consulta los recorridos publicados y propone itinerarios. Si el viaje necesita más de una línea, puede sugerir varios transbordos. Cada alternativa muestra el sentido, los lugares sugeridos para subir y bajar y la caminata hasta la siguiente línea o el destino.
3. Cuando la línea no opera con paradas fijas, el planificador sugiere un punto conveniente del recorrido y una referencia como una esquina o el lado de la avenida. Cuando existe una parada identificada, puede presentarla como tal. Los puntos de control se usan para la operación de la línea.
4. El orden inicial prioriza el menor tiempo total estimado, incluyendo caminatas y esperas cuando se puedan estimar. El pasajero puede cambiar la prioridad, por ejemplo a menos caminata o menos transbordos. Si falta una estimación, la app indica qué tiempo no está disponible en lugar de tratarlo como cero.
5. El mapa distingue los segmentos a pie de los segmentos en vehículo. El panel del itinerario muestra las líneas y los pasos. Si falta un recorrido o una conexión y no se puede obtener un itinerario razonable, se informa al pasajero y se le permite ajustar el origen o el destino.

Por ejemplo, para ir de A a D, Wayra puede sugerir tomar la línea 1 de A a B, caminar hasta el punto donde pasa la línea 4, viajar de B a C y terminar a pie hasta D. Ese itinerario sigue disponible con recorridos registrados aunque falten reportes recientes de vehículos. El planificador funciona sin iniciar sesión y es opcional para pagar. Los lugares guardados se vinculan a la cuenta. Los detalles de búsqueda por intersección siguen sujetos al catálogo disponible.

### 6.2. Vehículos, llegadas estimadas y avisos

- El teléfono del conductor envía su ubicación mientras el servicio está en curso. Al público se le muestra la posición aproximada, la línea y el sentido del vehículo. Los datos personales y los documentos del conductor quedan en los flujos autorizados.
- La llegada estimada se refiere al vehículo que va hacia el lugar sugerido para subir. Se presenta cuando existe un reporte reciente que permite asociarlo al recorrido y al sentido correctos. Si falta posición reciente o evidencia suficiente, se indica **«Llegada estimada no disponible»**. La duración aproximada del itinerario es una información distinta.
- Wayra puede mostrar **avisos confirmados por la línea** y **estimaciones de Wayra** sobre retrasos o desvíos. Los primeros proceden de personal autorizado. Las estimaciones utilizan los datos operativos disponibles y se identifican como tales. El método y las condiciones de publicación automática requieren validación.
- La planificación, la consulta de vehículos y los avisos son públicos. La ocupación queda como módulo pendiente. Falta decidir si se reporta manualmente o cómo estimarla con datos confiables de subidas y bajadas, incluidos los pasajeros que pagan en efectivo. Los pagos electrónicos por sí solos solo aportan registro de algunos abordajes.

## 7. Alertas y asistencia vehicular

### 7.1. Reportar un problema

1. Durante el servicio, el conductor abre **Reportar problema** en su app, indica el motivo y responde si puede continuar. El reporte incluye el servicio, la línea, el vehículo, la hora y la última ubicación aproximada, si existe.
2. Si puede continuar, Control y Administración reciben la alerta y el servicio sigue activo. La organización puede publicar un aviso de retraso cuando corresponda.
3. Si no puede continuar, **al recibir el reporte Wayra retira de inmediato las llegadas estimadas de ese vehículo y deja de mostrarlo como disponible para abordar**. Control y Administración reciben el aviso y atienden la interrupción. La llegada estimada solo puede volver cuando se reanuda el servicio y existe un reporte reciente. Falta acordar quién formaliza la reanudación o cierre definitivo y cómo procede un reemplazo en ruta.
4. El conductor puede distinguir un reporte pendiente de envío de uno recibido. Si la conexión falla, la app conserva el reporte pendiente. La suspensión pública se aplica cuando Wayra lo recibe, y las reglas de caducidad de ubicación siguen vigentes durante la desconexión.
5. La organización puede consultar qué ocurrió, qué asistencia se requirió, si quedó resuelto y cuándo se cerró. Se distingue el cierre de la incidencia de la reanudación del servicio.

### 7.2. Directorio y contacto de asistencia

- Desde la alerta, el conductor puede abrir **Buscar asistencia** y consultar proveedores, como grúas y mecánicos, por el tipo de servicio requerido y la zona de cobertura. La ficha puede mostrar nombre, teléfono, horarios y canales de contacto.
- El conductor elige a qué proveedor contactar. **Compartir ubicación por WhatsApp** abre un mensaje dirigido a ese proveedor con la ubicación disponible para que el conductor lo revise y lo envíe. La acción requiere que el conductor la elija. Si falta ubicación o el canal no está disponible, puede usar el contacto telefónico.
- Wayra registra qué tipo de ayuda requirió el conductor y si la incidencia se solucionó. El contacto, la cotización, la contratación y el pago los acuerdan conductor y proveedor. Abrir un contacto no acredita que el proveedor lo haya atendido o que una grúa esté en camino.
- La defensa puede usar proveedores ficticios. Cobrar a proveedores por aparecer en el directorio queda como hipótesis comercial a evaluar con demanda observada. El alta y mantenimiento de los proveedores y la política de publicación quedan pendientes de definición.

## 8. Tarifas y categorías

El administrador de Wayra registra y publica las tablas tarifarias dentro de la plataforma con respaldo de la autoridad competente. Una tabla se aplica a las líneas cubiertas por la disposición, dentro de la jurisdicción y el periodo correspondiente. Cada publicación conserva el documento de respaldo, alcance, categorías, importes, fecha de vigencia e historial de cambios. La organización puede informar discrepancias. La tarifa aplicada a un cobro histórico conserva la regla y el importe utilizados en ese momento.

El diseño contempla tarifas fijas por categoría y tarifas que dependen del origen y el destino cuando el respaldo aplicable defina zonas u otra regla. Quedan por verificar las líneas, límites, jurisdicciones y excepciones. La posible excepción del aeropuerto para la línea U es una pregunta abierta. La Ley General de Transporte enmarca la competencia municipal para el transporte urbano dentro de su jurisdicción. Los montos y categorías de la defensa son datos de prueba. [Ley General de Transporte N.º 165](https://www.abc.gob.bo/wp-content/uploads/2025/09/Ley_165.pdf)

### 8.1. Acreditación del pasajero y tarifas de demostración

La cuenta se crea con el rol de pasajero y aplica la tarifa general por defecto. Desde su perfil, el pasajero puede solicitar una tarifa diferenciada para sí mismo o para un dependiente vinculado. La categoría tarifaria determina el importe del pasaje junto con la tabla aplicable. Los permisos de la cuenta siguen siendo los del rol de pasajero.

En la solicitud se indica quién viaja y qué categoría solicita. Cuando corresponde acreditar la edad, se pide la fecha de nacimiento, el número de cédula y las imágenes necesarias para revisar la identidad. Cuando corresponde acreditar estudios, se adjunta un documento de matrícula o inscripción vigente. Un recibo o factura de inscripción sirve como respaldo propuesto si identifica al estudiante, a la institución y al periodo académico. La solicitud pasa a revisión y el descuento se aplica a partir de la aprobación de la categoría.

| Categoría de demostración | Tarifa fija de prueba | Acreditación prevista para la demostración |
|---|---:|---|
| General | Bs 3 | Se aplica por defecto, sin solicitud de acreditación. |
| Escolar de 5 a 12 años | Bs 1 | Cédula ficticia para comprobar la edad. |
| Escolar de 13 a 17 años | Bs 2 | Cédula ficticia para comprobar la edad. |
| Secundaria desde los 18 años | Bs 2 | Cédula y constancia o comprobante de matrícula vigente en secundaria. |
| Universitario | Bs 2 | Cédula y matrícula o inscripción del periodo académico vigente, independientemente de la edad. |
| Adulto mayor desde los 60 años | Bs 2 | Cédula ficticia para comprobar la edad. |

Las edades escolares de la tabla sirven para simular el flujo. La cédula acredita la edad, mientras que una constancia o matrícula acredita los estudios. Antes de usar estas reglas para cobros reales, se deben verificar las tarifas vigentes, quiénes califican, si el pasaje escolar cubre kínder, cuándo basta la edad, qué documentos se aceptan y qué otras categorías se deben incluir. También queda por confirmar quién revisa las solicitudes y cuándo corresponde renovar la acreditación estudiantil.

- La categoría es personal. El tutor puede registrar y acreditar perfiles dependientes sin crearles una cuenta propia. Si un dependiente pasa a tener cuenta, el vínculo con el tutor permite conservar su acreditación en un solo perfil. El titular de una cuenta familiar puede autorizar su vinculación y revocarla.
- Los datos y documentos de acreditación se usan en el flujo de revisión. Para pagar por otra persona se muestra su categoría aplicable y el importe. Los datos de identidad de la defensa son ficticios. Quedan por precisar la conservación de documentos, la renovación y revocación y el tratamiento de una acreditación vencida.

## 9. Cobro de pasajes

### 9.1. Reglas comunes

El efectivo se mantiene disponible. El QR usa saldo de la cuenta y autorización en línea. La tarjeta NFC es opcional, tiene saldo propio recargable y permite el débito local sin conexión. Las compras y recargas de la demostración operan con saldo de prueba. El importe se presenta antes de confirmar un cobro, con desglose por viajero si son varios. En una operación grupal, el medio de pago del pagador cubre el total y la categoría que se aplica corresponde a cada viajero acreditado.

### 9.2. QR del vehículo

1. El pasajero autenticado **escanea el QR que muestra el vehículo**. Wayra identifica el vehículo y su servicio. Para aprobar el pago, el pagador necesita conexión.
2. La app calcula y muestra el importe según la tabla y categoría aplicables. Si el usuario agrega viajeros, revisa la lista y el total. El planificador puede aportar contexto de viaje y su uso es opcional. La elección de un destino en el mapa no autoriza ningún cobro.
3. El pagador confirma. Wayra registra el resultado de la operación y el conductor recibe en su app un **aviso con el importe y el número de pasajes** cubiertos. El escaneo por sí solo no produce el aviso de pago aprobado. Para un grupo se muestra el total de la operación.
4. Un código que no corresponde a un servicio válido, la falta de conexión o el saldo insuficiente impiden mostrar la operación como autorizada. El diseño de producción del QR del vehículo y la prevención de su uso fuera del servicio quedan por validar. El QR de la demostración debe indicar **«DEMO / NO VÁLIDO»**.

### 9.3. Pagos grupales por QR

| Viajero | Cómo entra al cobro |
|---|---|
| Titular | Paga su propio pasaje con su categoría acreditada. |
| Perfil dependiente | El tutor lo selecciona y Wayra aplica la categoría vigente del perfil. Puede viajar sin cuenta ni teléfono. |
| Familiar con cuenta vinculada | Usa su propia cuenta cuando viaja solo. Si otra persona autorizada paga por él, Wayra usa su categoría sin que deba estar conectado al momento del pago. |
| Integrante de un grupo temporal | Autoriza previamente que alguien del grupo pague su pasaje y aplique su categoría. Puede autorizar mientras tiene conexión antes de abordar. Cualquier integrante autorizado puede cubrir a quienes viajen con él. |
| Invitado sin cuenta o sin acreditación disponible | El pagador agrega un pasaje normal sin identificar al invitado ni pedirle autorización. Si requiere una tarifa especial que Wayra no puede comprobar, puede recurrir a otro medio disponible en la línea. |

El grupo temporal se mantiene para varios abordajes del mismo viaje, incluidos los transbordos, y puede cerrarse manualmente. En cada vehículo se escanea el QR, se confirma quién sigue viajando y se verifica cuáles de los pasajes del grupo ya fueron cubiertos en ese abordaje. En cada nuevo abordaje se confirma un cargo nuevo. La autorización de participar permite que alguien cubra el pasaje con su propio saldo. El saldo de los demás miembros queda bajo control de sus titulares.

### 9.4. NFC individual, recarga y conexión

1. La tarjeta se recarga en un equipo de un punto autorizado. El equipo de recarga es distinto del validador de a bordo. La recarga iniciada desde la app queda como ampliación cuya aplicación a la tarjeta aún requiere definición.
2. En un pago individual con tarifa fija, el validador comprueba las condiciones de la tarjeta, determina el importe aplicable y confirma si el saldo alcanza. La operación debe poder realizarse con o sin conexión.
3. Con conexión, el pago se registra y aparece en el panel. Sin conexión, el saldo se descuenta localmente y el registro queda pendiente de sincronización. Si el saldo es insuficiente, el pago se rechaza y el saldo se conserva.
4. Al recuperar la conexión, el registro pendiente se incorpora al panel sin volver a descontar el saldo ni duplicar la transacción. Los reintentos tras una respuesta incierta deben recuperar o verificar el resultado de la operación anterior antes de admitir otro cargo equivalente.

### 9.5. NFC para varios viajeros

1. El pagador abre **Pagar varios pasajes** en el validador. Identifica su tarjeta y selecciona los dependientes que viajan con él. Cada dependiente acreditado puede estar habilitado para ese uso mediante la tarjeta del tutor, sin necesitar tarjeta, cuenta ni teléfono propios.
2. Un familiar o amigo con tarjeta propia puede presentarla para acreditar su categoría, sin que esa comprobación descuente saldo de su tarjeta. También se pueden agregar invitados a tarifa normal.
3. El validador muestra los pasajes, las categorías acreditadas y el importe total. Tras la confirmación, cobra el total una sola vez a la tarjeta del pagador. Si el saldo es insuficiente, rechaza el conjunto y permite corregir la selección o usar otro medio.
4. El descuento sin conexión se aplica únicamente cuando el validador puede comprobar localmente una acreditación vigente. Si no puede, debe ofrecer una decisión explícita antes de cobrar, como continuar con tarifa normal o recurrir a otro medio. Los mecanismos de actualización, vencimiento y revocación de acreditaciones son decisiones pendientes. La administración de grupos en la app y el uso de tarjetas para acreditar a viajeros pueden coexistir. El acceso sin conexión a un grupo creado en la app requiere definición propia.

### 9.6. Cobro por zonas pendiente

El sistema debe poder representar tarifas por zonas y categoría cuando correspondan. Sigue abierta la elección entre declarar el destino y pagar al subir, o registrar la subida y cobrar al confirmar la bajada. Se debe resolver el flujo para QR y NFC, cómo se conocen las zonas sin exigir usar el planificador, cómo se trata una bajada sin confirmar y qué pasa con el saldo insuficiente al finalizar. Para los casos de la defensa que requieren un importe definido, se puede usar una tabla fija de prueba mientras esa decisión sigue abierta.

## 10. Panel administrativo y reportes

Cada administrador de organización consulta únicamente la información de sus líneas. El panel reúne los recorridos publicados, conductores y vehículos habilitados, puntos y eventos de control, servicios, alertas y cobros electrónicos.

- **Resumen de cobros:** totales y filtros por fecha, línea y método de pago electrónico.
- **Detalle de cobros:** desglose por vehículo, servicio y transacción, con importe, cantidad de pasajes y estado. El registro conserva la fecha del cobro y distingue la recepción posterior de transacciones NFC hechas sin conexión.
- **Exportación:** reportes con el alcance de la organización y los filtros aplicados. El formato y las columnas definitivas siguen abiertos.
- **Totales y sincronización:** se indica que los importes reflejan los cobros recibidos hasta el momento. Una operación NFC pendiente de sincronización todavía no forma parte del total visible. El efectivo sigue siendo un medio de pago habitual. Incluirlo en las estadísticas de Wayra requeriría acordar cómo registrarlo.
- **Seguimiento de incidentes:** consulta de fallas de Control de ruta y reportes de vehículos, activación y cierre de respaldo donde corresponda, ayuda solicitada y resolución de la incidencia. Las incidencias y el registro de asistencia se identifican por su servicio o punto operativo.

## 11. Escenarios de la defensa

1. **Mapa para el pasajero.** Dibujar líneas desde la base de datos, mostrar un itinerario directo con el sentido correcto y seguir vehículos simulados como visitante. Identificar los recorridos ficticios.
2. **Administración, control y seguimiento.** Usar una organización y una línea para mostrar un recorrido publicado, un conductor con su vehículo y el registro de salida. Mostrar un paso intermedio donde la línea de prueba lo tenga, la llegada y el efecto de estos eventos en el seguimiento. Los permisos sobre otras organizaciones se pueden comprobar con cuentas de prueba.
3. **Cobro.** En QR, el pasajero escanea el código del vehículo y el conductor ve el aviso de importe y cantidad de pasajes. En la simulación NFC, mostrar el equipo de recarga separado, un pago conectado, otro desconectado, un rechazo por saldo insuficiente y la aparición posterior del registro sincronizado en el panel sin segundo descuento. Usar datos y saldo ficticios.

Las alertas, la asistencia, el pago familiar y grupal y la organización de fases forman parte del contexto funcional. Su presencia concreta en la defensa se decide en la priorización.

## 12. Decisiones pendientes y ampliaciones

| Tema | Decisión por cerrar |
|---|---|
| Cobertura | Líneas reales verificadas de la defensa, fuente y cobertura de calles, intersecciones, sentidos y puntos reales. |
| Seguimiento y avisos | Caducidad de los reportes, alcance de consulta, condiciones para mostrar la llegada estimada, y metodología para estimar retrasos o desvíos y validarlos. |
| Ocupación | Fuente, actualización y fiabilidad del nivel de ocupación. Ver también [pendientes.md](pendientes.md). |
| Organización y control | Documentos de representación y habilitación, alcance del personal que puede publicar avisos y registro posterior ante una caída general. |
| Alertas y asistencia | Quién cierra o reanuda un servicio interrumpido, cómo se gestiona un reemplazo y quién mantiene el directorio. Una cuota al proveedor queda como hipótesis comercial futura. |
| Tarifas | Respaldo vigente por jurisdicción, categorías y excepciones, incluidas las rutas que cruzan zonas. Flujo de cobro por zonas y viajes sin cierre. |
| Acreditación | Quién verifica, qué evidencias acepta, cómo se renuevan o revocan las categorías y cómo puede comprobarse su vigencia sin conexión para NFC. |
| Cobro | Reglas definitivas del QR del vehículo, incorporación de recargas desde la app, manejo de aclaraciones de cobro y formato de reportes exportables. |
| Fases | Orden de implementación, funciones exactas de la demostración y pruebas para aceptar cada módulo. El presente documento define la visión funcional y los tres flujos de defensa acordados. |

## Módulo de mapa, rutas y seguimiento en tiempo real

> Estado: arquitectura revisada el 2026-12-08. Hay funciones de prototipo y cambios por implementar.
> Esta sección es la fuente vigente para este módulo. Si una implementación
> necesita desviarse de lo descrito aquí, consultar con Rafa antes de hacerlo.

### Alcance

- **Producto final.** Mapa con líneas dibujadas, búsqueda de direcciones con autocompletado, planificación de viajes en transporte público con transbordo y seguimiento de vehículos en tiempo real con el GPS del celular del conductor.
- **Defensa.** Líneas dibujadas desde la base de datos, planificación directa en el cliente y seguimiento simulado con consulta pública cada 10 s y movimiento interpolado entre posiciones.
- **Restricción.** No usar APIs de pago de Google Maps.
- **Horizonte.** Construir el módulo por fases a lo largo de tres semestres. El código de la defensa se conserva como parte del sistema y usa datos simulados.

### Principios

1. Express mantiene las sesiones propias y controla la escritura de posiciones. Para la defensa, los clientes dibujan, buscan y calculan el itinerario con los datos de Wayra. La búsqueda y la planificación pasan a Express en una fase posterior.
2. Al mover la búsqueda y la planificación a Express, los clientes reciben el JSON de Wayra. Los proveedores externos quedan encapsulados en el backend.
3. Se fijan primero el motor de mapa, el modelo de datos, el contrato de API y el formato de posición. Los proveedores quedan intercambiables detrás de la API.

### Mapa

- Mantener **MapLibre GL JS** y compartir el mismo módulo de mapa entre la web y el WebView móvil. Un único módulo instancia MapLibre. Centralizar la URL de estilo en una sola configuración.
- Evaluar `@maplibre/maplibre-react-native` si las pruebas en un Android de gama baja muestran que el WebView tiene un rendimiento insuficiente. La decisión sobre esa integración queda condicionada al resultado de las pruebas.
- Usar OpenFreeMap a través de una URL de estilo configurable. Para cambiar de proveedor de tiles, cambiar la URL. Mantener visible la atribución a OpenStreetMap.
- El módulo usa MapLibre como único motor. La planificación descarta los servicios de Google, incluidas Geocoding API y Directions API, por la restricción de costo y la condición de compatibilidad con mapas de Google tomada como premisa del diseño.

### Datos (PostgreSQL y PostGIS en Supabase)

- PostGIS está adoptado en la arquitectura. Activarlo en Supabase cuando se aplique la migración correspondiente.
- Mantener la tabla `punto_trazado` como fuente editable. Derivar una geometría `LINESTRING` SRID 4326 por recorrido y sentido mediante `ST_MakeLine`, ordenando los puntos por su secuencia. Añadir la columna de geometría y su índice GiST en la misma migración. Conservar tablas y datos existentes mediante migraciones aditivas.
- Preparar la exportación a GTFS desde el modelo de Wayra.
  - **Líneas** (`routes`).
  - **Trazos** (`shapes`) derivados de la geometría de cada recorrido y sentido.
  - **Paradas** (`stops`) virtuales cada 200–300 m aproximadamente a lo largo del trazo en los recorridos de trufis sin paradas fijas.
  - **Viajes** (`trips`) y **frecuencias** (`frequencies`) para servicios por frecuencia.
- Para la defensa, reutilizar la última posición que registra el servicio actual. El modelo objetivo prevé `posicion_actual` con una fila por vehículo actualizada mediante UPSERT, e `historial_posiciones` con un punto cada 30–60 s y limpieza periódica.
- Las líneas de la defensa se leen de la base de datos. Los trazos dibujados en los clientes se derivan de esos datos.

### Contrato de la API

| Método y ruta | Uso y estado | Acceso |
|---|---|---|
| `GET /api/v1/publico/rutas` | Catálogo de líneas y recorridos. Existe. | Público |
| `GET /wayra-map/calles.json` | Catálogo auxiliar existente para la búsqueda en el cliente. | Público |
| `GET /api/v1/lineas/:id/vehiculos` | Posiciones actuales por línea. Endpoint nuevo, pendiente. | Público, solo lectura, con límite configurable por IP |
| `POST /api/v1/auth/servicio/ubicacion` | Enviar ubicación de un servicio activo. Se conserva la ruta existente. | Conductor habilitado o simulador de prueba con credencial de seguimiento vinculada a una sesión propia vigente de conductor |
| `GET /api/v1/salud` | Estado de la API y su conexión con la base. Existe. | Monitoreo |

El cliente del mapa pasa de `POST /api/v1/auth/vehiculos-cercanos` al GET público para que los visitantes vean los buses. El GET expone únicamente los datos de posición aptos para el pasajero. Los contratos de búsqueda y planificación en Express se definirán cuando esos cálculos pasen al backend.

El GET solo incluye unidades con un servicio activo, `inicio` registrado y `fin` vacío. Para la defensa se excluyen las posiciones observadas hace más de 60 s. Aplicar un límite configurable por IP y responder con HTTP 429 al superarlo. Queda por calibrar el valor del límite durante las pruebas.

### Búsqueda con autocompletado

- **Defensa.** Mantener la búsqueda en el cliente con el catálogo e índice disponibles. Priorizar lugares conocidos, paradas e intersecciones como «Heroínas y Ayacucho».
- **Fase posterior.** Pasar la consulta a Express y usar Photon como respaldo del índice propio. Reservar la instancia pública de Photon para desarrollo y usar una instancia propia con el extracto de Bolivia para presentaciones que dependan de Photon.

### Planificación de viajes

- **Defensa.** Mantener el planificador directo en el cliente. El radio de búsqueda es configurable y parte del valor actual de 600 m. En un trazo abierto, el abordaje debe preceder al descenso y la vuelta requiere su propio recorrido. En un circuito cerrado, el viaje puede cruzar el punto de cierre una vez, siempre siguiendo la secuencia almacenada. En cruces y calles repetidas se evalúan las paradas candidatas por su posición en la secuencia. Las coordenadas del sentido publicado se conservan en ese mismo orden.
- **Fases posteriores.** Mover el cálculo a Express. Incorporar primero un transbordo y, más adelante, OpenTripPlanner con el GTFS exportado y la red de calles de OpenStreetMap. Si se usa PostGIS para determinar el sentido, comparar el orden de ambos puntos sobre el mismo trazo.
- La planificación de transporte público de este módulo excluye OSRM, GraphHopper y OpenRouteService como motores del itinerario de transporte público.
- Mostrar la distancia o una llegada claramente etiquetada como estimación, cuando existan datos suficientes.

### Seguimiento en tiempo real

1. El conductor envía posiciones por HTTP cada 5–10 s desde la app nativa a `POST /api/v1/auth/servicio/ubicacion`. La credencial de seguimiento queda vinculada a su sesión propia de Express. El diseño conserva la ubicación en segundo plano con servicio en primer plano.
2. Express valida la credencial, la sesión, el rol, la asignación del vehículo, el servicio activo y la marca de tiempo. La comprobación de velocidad y el ajuste al trazo con Turf.js forman parte del diseño objetivo.
3. Para la defensa, `suscribirLinea(lineaId, onPosicion)` hace una primera lectura en `GET /api/v1/lineas/:id/vehiculos` y repite la consulta cada 10 s. El cliente anima el movimiento entre las dos últimas posiciones válidas. La interfaz conserva el mismo módulo cuando cambie el transporte.
4. En una fase posterior, la lectura inicial sigue en el GET público y el módulo recibe actualizaciones por Supabase Realtime Broadcast. El backend publica por HTTP en el canal privado `linea:{id}`.

El formato objetivo de lectura y difusión sigue esta forma, inspirada en GTFS-Realtime VehiclePosition. La escritura conserva el formato actual del endpoint mientras se reutilice ese contrato:

```text
{ vehiculo_id, linea_id, viaje_id, lat, lng, rumbo, velocidad, timestamp }
```

**Seguridad de canales para la fase Broadcast**

- Desactivar el acceso público en la configuración de Realtime.
- Definir una política SELECT en `realtime.messages` para los roles de PostgreSQL `anon` y `authenticated`, limitada a los tópicos `linea:%` y la extensión `broadcast`. Antes de cambiar el transporte, probar el acceso del visitante y el de una cuenta de Wayra al canal privado con la configuración elegida. Las cuentas de Wayra conservan la autenticación propia de Express.
- Reservar la publicación al backend. Los clientes carecen de permisos INSERT y no publican en Supabase.
- Utilizar Broadcast para posiciones. Quedan excluidos Postgres Changes, los canales públicos y la detección del navegador como control de seguridad.

**Simulador.** Un script de Node recorre los trazos y envía posiciones con `POST /api/v1/auth/servicio/ubicacion`. Usa el mismo formato y validaciones que la app, con una credencial de seguimiento vinculada a una sesión de conductor de prueba. Durante la defensa se ejecuta en la PC.

**Privacidad.** Para la defensa, el intervalo entre `servicio.inicio` y `servicio.fin` delimita el turno de seguimiento. Se escribe y se muestra ubicación vigente durante el servicio activo. La gestión completa de turnos queda para después.

**Vigencia y recuperación de la credencial.** Actualmente el token de seguimiento carece de vencimiento propio. Pierde validez al vencer o revocarse la sesión de Express que lo respalda, al cerrar el servicio o al emitir otro token para ese servicio. La sesión vence siete días después de emitirse, así que al token le queda como máximo el tiempo restante de la sesión. Ante un HTTP 401, la tarea hoy se detiene sin avisar. El flujo objetivo registra la interrupción y, si la sesión sigue vigente y el conductor mantiene la asignación, intenta una sola renovación para el mismo servicio sin reiniciar el turno. Si la sesión venció o la recuperación falla, muestra al conductor que el seguimiento se pausó y le indica volver a iniciar sesión o revisar el servicio. El aviso se conserva para mostrarlo al abrir la app si el error ocurrió en segundo plano.

**Orden de trabajo.** Tras corregir el sentido del planificador, ejecutar primero las dos validaciones de riesgo de M03 y M07. Medir el WebView en un Android de gama baja y comprobar la captura en segundo plano durante un turno largo en un teléfono físico. El resto de M03 y M07 continúa tras registrar los resultados.

### Módulo del conductor

Bloquear por plataforma las pantallas `conductor` y `servicio` en Expo Web, incluido el acceso directo por URL. La API sigue controlando los permisos y la asignación del vehículo en cada escritura de posición.

### Infraestructura y despliegue

- **Estado actual.** Express corre en local con `npm start` y se conecta a PostgreSQL en Supabase.
- **Pruebas en celular.** Usar un túnel HTTPS con `cloudflared tunnel --url http://localhost:3000` para las pruebas de geolocalización del navegador en contexto seguro.
- **Hosting pendiente.** Evaluar Vercel como candidato para Express sin WebSockets persistentes propios. Render es la alternativa. Como supuesto de evaluación del plan gratuito de Render, considerar la suspensión tras 15 min sin tráfico y alrededor de 1 min para volver a responder.
- **Requisitos de portabilidad.**
  - Configurar `PORT` y los secretos mediante variables de entorno. Mantener `.env` en `.gitignore`.
  - Para las integraciones con Supabase, usar la clave publicable `sb_publishable_...` en los clientes y la secreta `sb_secret_...` solo en el backend. La guía de Supabase anuncia la deprecación de las claves heredadas `anon` y `service_role` a inicios de 2027. Los nombres de roles de PostgreSQL usados por RLS siguen siendo independientes de las claves. [Guía de migración de claves de Supabase](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)
  - Usar el pooler IPv4 de Supabase para despliegue. Usar modo transacción (puerto 6543) en *serverless*, sin consultas preparadas con nombre en `node-postgres`. Usar modo sesión (puerto 5432) para un servidor persistente. La planificación parte de que la conexión directa del plan gratuito requiere IPv6.
  - Guardar archivos en Supabase Storage. El despliegue debe funcionar sin depender del disco local.
  - Desplegar en la región del proyecto de Supabase.
- **Cuotas de referencia del plan gratuito de Supabase usadas en esta planificación.** 500 MB de base de datos, 2 millones de mensajes de Realtime por mes, 200 conexiones simultáneas y pausa tras una semana de inactividad. Verificar las condiciones del proveedor antes de desplegar y comprobar que el proyecto esté activo antes de cada presentación.

### Pendiente por definir

1. **Broadcast posterior a la defensa.** Validar la suscripción privada de visitantes y usuarios con la clave publicable y las políticas previstas. Si el canal requiere una credencial adicional, definirla manteniendo las sesiones propias de Express.
2. **Rendimiento y GPS.** Medir el WebView en un Android de gama baja y probar el seguimiento en segundo plano en un teléfono físico.
3. **Esquema SQL.** Definir columnas, tipos e índices espaciales.
4. **Origen de los trazos.** Elegir entre recorridos ficticios dibujados a mano o geometrías reales de OpenStreetMap.
5. **Criterios de la defensa.** Fijar número de líneas y buses simulados, plataformas y latencia máxima aceptable.
6. **Autocompletado posterior a la defensa.** Probar unas 20 búsquedas reales con Photon antes de incorporarlo como respaldo.
7. **Pérdida de señal.** Acordar cómo guardar y reenviar posiciones cuando el conductor pierde cobertura.
8. **Hosting.** Elegir el proveedor definitivo.
