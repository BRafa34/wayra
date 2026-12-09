# Wayra Pasajeros — app móvil

Prototipo móvil hecho con Expo y React Native. La página web de computadora sigue en la carpeta principal; esta app vive de forma separada en `mobile-app`.

## Abrir en Expo Go

1. Prepara PostgreSQL y el servidor con la [guía del backend](../backend/README.md).
2. Instala una versión de **Expo Go** compatible con SDK 58 y conecta el teléfono y la computadora a la misma red Wi-Fi.
3. Deja el backend en ejecución con `HOST=0.0.0.0`. Crea `mobile-app/.env` a partir de `.env.example` y sustituye la dirección de ejemplo por la IP real de tu computadora, como `EXPO_PUBLIC_WAYRA_API_URL=http://192.168.1.10:3000`.
4. Desde esta carpeta ejecuta `npm ci` y luego `npm start`. Escanea el QR de la terminal con Expo Go. Selecciona **Crear cuenta** en la pantalla de entrada o inicia sesión con tu cuenta existente de Wayra.

El túnel `npx expo start --tunnel` permite llegar a Metro. Para iniciar sesión, el teléfono también debe poder llegar a la URL de la API configurada. Puedes comprobarlo abriendo `/api/v1/salud` en el navegador del teléfono.

El perfil se consulta en PostgreSQL desde la app. El token de sesión se guarda en el almacén seguro del dispositivo. Los recorridos, horarios y tarifas siguen siendo datos ilustrativos.

Desde **¿Olvidaste tu contraseña?**, solicita un enlace para el correo de tu cuenta. Ábrelo en el navegador del teléfono, guarda una contraseña nueva y vuelve a Wayra para iniciar sesión. El enlace vence a los 15 minutos. La [guía del backend](../backend/README.md#restablecer-la-contraseña) explica cómo configurar el origen del enlace para una prueba en la red local.

Perfil muestra el estado de conductor y mantiene las funciones de pasajero. Para la demostración, habilita el rol y vincúlalo a una organización desde el [comando del backend](../backend/README.md#habilitar-roles-de-demostración).

## Probar un servicio de conductor

Usa una compilación de desarrollo instalada en el teléfono para publicar en segundo plano. En Android puedes generarla con `npx expo run:android` desde esta carpeta, con el SDK de Android configurado. Sigue la [guía de compilaciones de desarrollo de Expo](https://docs.expo.dev/develop/development-builds/introduction/) para preparar la compilación en iOS.

1. Desde **Perfil → Servicio de conductor**, elige un recorrido e inicia el servicio. Acepta los permisos de ubicación durante el uso y en segundo plano.
2. En otro dispositivo y con otra cuenta, abre **Inicio** y usa **Mostrar mi ubicación y vehículos cercanos**. Con ambos dispositivos a 1 km o menos, el mapa mostrará la posición aproximada del vehículo cuando reciba su reporte.
3. Bloquea el teléfono del conductor para probar los reportes en segundo plano. Al finalizar el servicio, la posición se retira en la siguiente consulta del pasajero. Si se fuerza el cierre o se pierde la conexión, la última posición caduca.

## Mapa, destinos y recorridos

El mapa de **Inicio** se puede desplazar y ampliar. Usa MapLibre y la cartografía de OpenFreeMap, que requieren conexión a Internet. La app carga el visor desde la dirección del backend configurada.

En **Tus lugares** puedes agregar, editar y eliminar destinos de la cuenta. Ingresa un nombre y una referencia y elige el icono. Usa **Seleccionar en el mapa** para marcar un punto y volver al formulario. Los lugares con un punto se pueden usar directamente en el planificador. Los lugares guardados en la misma cuenta aparecen en ambos clientes al volver a la pantalla.

Desde **Inicio**, busca dentro del catálogo de demostración, elige un lugar guardado o marca un destino en el mapa. El planificador usa tu ubicación aproximada cuando está disponible. Puedes elegir Plaza Colón como origen de prueba. Con los recorridos de demostración cargados en PostgreSQL, el planificador busca una línea directa con paradas cercanas y muestra el trayecto en el mapa. También intenta calcular los tramos a pie con las calles disponibles en la cartografía.

## Abrir la app en un navegador local

Si usas `npm run web`, configura `EXPO_PUBLIC_WAYRA_API_URL=http://localhost:3000` y habilita `EXPO_WEB_ORIGIN=http://localhost:8081` en el backend. Usa `localhost` para ambos puertos. Esa configuración habilita el acceso autenticado desde Expo Web y permite cargar su mapa interactivo.
