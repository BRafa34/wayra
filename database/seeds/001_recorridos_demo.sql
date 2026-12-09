BEGIN;

-- Ejecutar solo en una base de demostración. Las rutas existentes se conservan.
WITH datos (orden, codigo, color, frecuencia, cerca, origen, destino, puntos, paradas) AS (
    VALUES
        (1, '121', '#ed8a62', 6, true, 'América Oeste', 'Centro Sur',
         '[[-66.16863,-17.37206],[-66.16338,-17.37206],[-66.15643,-17.37191],[-66.15038,-17.37326],[-66.1502,-17.382],[-66.15,-17.39103],[-66.1569,-17.39103],[-66.15691,-17.39373]]'::jsonb,
         '{"0":"América Oeste","2":"América","4":"Zona norte","5":"Centro Este","7":"Centro Sur"}'::jsonb),
        (2, 'U', '#3a9a84', 8, true, 'Cala Cala', 'Centro Sur',
         '[[-66.16364,-17.36781],[-66.16338,-17.37206],[-66.15643,-17.37191],[-66.15676,-17.37799],[-66.1558,-17.388],[-66.15691,-17.39373]]'::jsonb,
         '{"0":"Cala Cala","2":"América","3":"Recoleta","4":"Plaza Colón","5":"Centro Sur"}'::jsonb),
        (3, '15', '#5685ba', 10, false, 'América Oeste', 'Zona sur este',
         '[[-66.16863,-17.37206],[-66.16338,-17.37206],[-66.15038,-17.37326],[-66.1502,-17.382],[-66.15,-17.39103],[-66.1569,-17.39103],[-66.15691,-17.39373],[-66.15691,-17.3955],[-66.15119,-17.39554]]'::jsonb,
         '{"0":"América Oeste","2":"América Este","4":"Centro Este","6":"Centro Sur","8":"Zona sur este"}'::jsonb),
        (4, 'L', '#a578b7', 12, false, 'América', 'Zona sur este',
         '[[-66.15643,-17.37191],[-66.15676,-17.37799],[-66.1558,-17.388],[-66.15691,-17.39373],[-66.15691,-17.3955],[-66.15119,-17.39554]]'::jsonb,
         '{"0":"América","1":"Recoleta","2":"Plaza Colón","3":"Centro Sur","5":"Zona sur este"}'::jsonb)
), organizacion_demo AS (
    SELECT organizacion_id FROM organizacion
    WHERE nombre = 'Organización de demostración' AND estado = 'activa'
    ORDER BY organizacion_id LIMIT 1
), rutas_nuevas AS (
    INSERT INTO ruta (organizacion_id, codigo, nombre)
    SELECT organizacion_id, codigo, 'Línea ' || codigo
    FROM organizacion_demo CROSS JOIN datos ORDER BY orden
    ON CONFLICT (organizacion_id, codigo) DO NOTHING
    RETURNING ruta_id, codigo
), ficha_nueva AS (
    INSERT INTO ruta_demostracion (ruta_id, color, frecuencia_minutos, cerca_plaza_colon)
    SELECT ruta_id, color, frecuencia, cerca FROM rutas_nuevas JOIN datos USING (codigo)
), recorridos_nuevos AS (
    INSERT INTO recorrido (ruta_id, sentido, origen, destino, es_demo)
    SELECT ruta_id, 'ida', origen, destino, true FROM rutas_nuevas JOIN datos USING (codigo)
    RETURNING recorrido_id, ruta_id
), puntos_nuevos AS (
    INSERT INTO punto_trazado (recorrido_id, orden, latitud, longitud)
    SELECT recorrido_id, p.orden, (p.coord->>1)::numeric, (p.coord->>0)::numeric
    FROM recorridos_nuevos JOIN rutas_nuevas USING (ruta_id) JOIN datos USING (codigo)
    CROSS JOIN LATERAL jsonb_array_elements(datos.puntos) WITH ORDINALITY AS p(coord, orden)
    RETURNING punto_trazado_id, recorrido_id, orden
)
INSERT INTO parada_demostracion (punto_trazado_id, nombre)
SELECT punto_trazado_id, paradas->>((puntos_nuevos.orden - 1)::text)
FROM puntos_nuevos JOIN recorridos_nuevos USING (recorrido_id) JOIN rutas_nuevas USING (ruta_id) JOIN datos USING (codigo)
WHERE paradas ? ((puntos_nuevos.orden - 1)::text);

INSERT INTO plan_demostracion (ruta_id, destino, datos)
SELECT demo.ruta_id, muestra.destino, muestra.datos
FROM (VALUES
        ('121', 'Plaza 14 de Septiembre', '{"duration":"15 min","walk":"Camina hasta la parada Plaza Colón","walkDetail":"3 min · 220 m","line":"Línea 121 hasta Plaza 14 de Septiembre","lineDetail":"8 min de viaje · 4 paradas · pasa aprox. cada 6 min","final":"4 min caminando · tarifa referencial Bs 2,50"}'::jsonb),
        ('U', 'Terminal de Buses de Cochabamba', '{"duration":"18 min","walk":"Camina hasta la parada El Prado","walkDetail":"4 min · 300 m","line":"Línea U hasta la Terminal","lineDetail":"11 min de viaje · 6 paradas · pasa aprox. cada 8 min","final":"3 min caminando · tarifa referencial Bs 2,50"}'::jsonb),
        ('121', 'Aeropuerto Jorge Wilstermann', '{"duration":"32 min","walk":"Camina hasta Av. Ballivián","walkDetail":"5 min · 400 m","line":"Línea 121 con conexión en La Cancha","lineDetail":"22 min de viaje · pasa aprox. cada 6 min · 1 conexión","final":"5 min caminando · tarifa referencial Bs 2,50"}'::jsonb)
) AS muestra(codigo, destino, datos)
JOIN ruta USING (codigo)
JOIN ruta_demostracion demo ON demo.ruta_id = ruta.ruta_id
JOIN organizacion USING (organizacion_id)
WHERE organizacion.nombre = 'Organización de demostración'
ON CONFLICT (ruta_id, destino) DO NOTHING;

COMMIT;
