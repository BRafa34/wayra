# MEMORY.md — Wayra

Memoria del proyecto entre sesiones. Mantén el archivo en unas 50 líneas como máximo y resume o elimina lo que ya no aporte.

## Estado actual

- El registro exige nombre, correo, teléfono y contraseña. La migración 013 amplía la acreditación por perfil con identidad, solicitante, motivos y varios documentos con claves privadas. La carga de archivos, las reglas por categoría y la API quedan pendientes en M12.
- M01.1 y M01.2 están terminados. Registro, acceso y cierre se probaron en web y Expo con PostgreSQL local. La integración verificó la cookie web, el token móvil y el rechazo de credenciales inválidas.
- M01.4 está implementado. Web y Expo Web muestran los segundos restantes de reenvío indicados por Express. PostgreSQL local y Chrome confirmaron la cuenta regresiva y su sincronización ante otro reenvío. En la demo, el usuario confirmó los envíos con Mailpit y Gmail y verificó un correo real en Android.
- M01.5 está implementado y probado con Mailpit y PostgreSQL local en web y Expo Web. Los enlaces de restablecimiento vencen en 15 minutos y son de un solo uso. El cambio revoca las sesiones anteriores. La 015 está aplicada en la demo y queda la prueba en teléfono.
- M01.6 está implementado. Las opciones privadas abren un aviso con «Cancelar» e «Iniciar sesión». Chrome comprobó en web y Expo Web que el acceso retoma la pantalla elegida y conserva la elección ante un error de credenciales. PostgreSQL local confirmó el catálogo público y el rechazo de operaciones privadas. Queda probar el aviso y el regreso en teléfono.
- El acceso y registro de la web muestran los errores de validación junto a los campos. Se comprobó en Chrome el correo sin formato válido, el foco, los campos vacíos y la presentación de los errores de credenciales y conexión con respuestas locales de prueba.
- Supabase de demostración tiene las migraciones hasta la 015. Se verificaron la conservación de las cuentas, la protección de los tokens de recuperación y HTTP 200 en `/api/v1/salud` y `/restablecer`. Las tablas de acreditación y los códigos de verificación también quedaron sin acceso para los roles de la Data API.
- El [tablero de módulos](pendientes.md) reúne el avance y la evidencia de validación.
- M02: `/organizaciones` registra solicitudes y folios. `/organizaciones/revision` registra decisiones y habilita al primer administrador. Chrome a 1366 y 390 px verificó formulario, seguimiento y revisión. PostgreSQL confirmó la habilitación única, el alcance por organización y el bloqueo de operaciones de folios pendientes. Mis solicitudes cargó en la instancia de demostración.
- Inicio de pasajeros en `index.html` incorpora el rediseño web del mockup. En Chrome se probaron escritorio y móvil emulado, acceso, rutas, Casa, selección de origen y destino, trazado y ambos temas. Pasaron las siete pruebas del backend con PostgreSQL temporal.
- La mira de Inicio centra el mapa en la ubicación del navegador. Chrome comprobó el marcador, el recentrado con coordenadas simuladas y los avisos de permiso denegado, espera y contexto inseguro.
- El planificador directo conserva el sentido publicado. Pasaron los cuatro casos de regresión de trayecto abierto, circuito y puntos repetidos.
- `wayra_movilidad_urbana_en_cochabamba.html` es la fuente visual. Inicio usa los campos, el intercambio, el resumen móvil y la tarjeta de origen/destino del mockup. Chrome y Expo Web comprobaron el selector, el catálogo y los lugares con Express y datos controlados. Pasaron nueve pruebas móviles, lint, tipos y exportaciones. Queda la prueba en un teléfono.
- `mobile-app/data/PlaceIcons.js` reúne los trazos SVG de Expo y del sprite de Express. La web de pasajeros los incrusta en `index.html` para que se vean también con `file://`. Se retiraron los accesos rápidos Casa, UMSS y Centro de Inicio web y Expo porque el mockup final omite esa fila. Chrome verificó los SVG desde archivo local y Express. PostgreSQL temporal pasó 9 de 10 pruebas del backend: una prueba previa aún espera invertir un trazo abierto.

## Decisiones (y por qué)

- PostgreSQL puede ejecutarse en local o en Supabase. Express centraliza el acceso para que ambos clientes usen el mismo contrato y los mismos permisos.
- Para Gmail SMTP se usa una contraseña de aplicación generada desde la cuenta de Google con la verificación en dos pasos; no es la contraseña habitual de Gmail.
- La Data API de Supabase está desactivada según el usuario. La 011 retira los permisos que conservaban los roles de la API sobre los objetos existentes de Wayra. La 012 exige que tarjeta, cuenta y monedero, si se usa, tengan el mismo titular.
- La base remota es solo de demostración. La defensa usa datos ficticios y saldo de prueba. Un eventual piloto aprobado tendrá un entorno separado y acceso limitado.
- `AGENTS.md` reúne las reglas de trabajo y `PROJECT_CONTEXT.md` conserva el detalle funcional para consultas puntuales. Así la memoria se mantiene breve.
- `mobile-app` comparte el repositorio raíz; se eliminó su `.git` anidado por decisión del usuario, su `.env` permanece ignorado y se retiró la configuración `.claude` porque el usuario no utiliza Claude Code.
- La solicitud usa la cuenta de la sesión y la tabla de la migración 007. Guarda las líneas declaradas en texto y reutiliza el folio de un envío idéntico pendiente. El portal tiene estilos propios para integrarlo al rediseño.
- La vista web aplica la paleta del mockup a la cartografía de Cochabamba en MapLibre. Reutiliza el catálogo, los lugares guardados y el planificador existentes. Inicio muestra «Cercado» con cartografía real. El menú lateral muestra Tus lugares, Mis viajes y Perfil a visitantes y solicita iniciar sesión al elegirlos. Conductor, Control y las dos administraciones se muestran como vistas pendientes. Chrome comprobó ambos estados de sesión y el enlace al portal. El simulador sigue en el mockup de referencia.

## Aprendizajes y errores a evitar

- Comprueba el flujo en la API y los clientes antes de darlo por integrado. Una migración solo acredita que el modelo está definido en el repositorio.
- Si `npm start` muestra `EADDRINUSE`, revisa `HOST`/`PORT` de `backend/.env` y el proceso que escucha en ese puerto; puede que el servidor ya esté iniciado en otra terminal. No termines procesos sin confirmar que corresponden a Wayra.
- Si una ruta recién añadida devuelve 404 mientras `/api/v1/salud` responde, comprueba si Express se inició antes del cambio. Reinicia el backend y vuelve a cargar la pestaña.
- Si la bandeja muestra un error al guardar, consulta el historial del folio antes de reenviar. En la demo se observó una espera agotada en salud y, al volver a comprobar, HTTP 200 y el folio ya revisado. La causa exacta quedó sin confirmar.
- Para probar la app en un teléfono, sirve Express con `HOST=0.0.0.0`, configura en Expo la IP LAN vigente de la PC y abre `/api/v1/salud` desde el teléfono antes de probar el login. Si la base remota se inicializó desde cero, verifica la carga de cuentas y recorridos de demostración por separado.
- Con la Data API desactivada, PostgREST registraba `pg_pgrst_no_exposed_schemas`. El 7 de diciembre se aplicó el ajuste oficial en Supabase de demostración: `authenticator` apunta al esquema vacío `pgrst_no_exposed_schemas`. Express respondió HTTP 200 y el usuario confirmó que el mensaje dejó de aparecer en Logs.
- M01.3 quedó probado con dos organizaciones en PostgreSQL local. `cuenta:rol` habilita a los operadores de demostración. Web y Expo retiraron la autoalta. El alta desde el panel corresponde a M04.

## Próximos pasos

- Migrar a OAuth 2.0 la autenticación de Express con Gmail para el envío de correos. Está anotado en Decisiones por tomar.
- Crear el logo de Wayra, anotado en Decisiones por tomar.
- Continuar el rediseño de conductor, Control y administración con `PROJECT_CONTEXT.md` y `pendientes.md` como fuente.
- Implementar publicación y alta de personal en M03 y M04. Validar las migraciones y el flujo de una línea, desde el alta del conductor hasta el cierre por Control de ruta. Una corrección de solicitud conserva el historial del folio anterior.
- Definir el historial de autorizaciones al implementar Control. Los turnos y horarios quedan para una etapa posterior. El tablero conserva esa prioridad y los índices candidatos.
- M03 y M07: medir el WebView en un Android de gama baja y comprobar el GPS en segundo plano durante un turno largo antes de continuar. La defensa usa recorridos de la base, GPS simulado y consulta pública por línea. La autorización de suscriptores queda por validar para la fase Broadcast.
- Resolver las decisiones abiertas sobre ocupación, cobro por zonas, recarga desde la app y acreditación NFC sin conexión.
