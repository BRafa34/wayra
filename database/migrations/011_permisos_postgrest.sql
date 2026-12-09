-- Wayra accede por Express. Retira los permisos de API solo de sus objetos.
DO $$
DECLARE
    esquema TEXT := current_schema();
    objeto TEXT;
    rol_api TEXT;
    relaciones TEXT;
    secuencias TEXT;
    funciones TEXT;
    tablas_wayra CONSTANT TEXT[] := ARRAY[
        'organizacion', 'cuenta', 'rol', 'cuenta_rol', 'conductor', 'vehiculo',
        'ruta', 'recorrido', 'conductor_ruta', 'punto_trazado', 'salida_programada',
        'validador_vehicular', 'servicio', 'ubicacion_servicio', 'actualizacion_estado_servicio',
        'reporte_ocupacion', 'recaudacion_efectivo_servicio', 'lugar_guardado', 'plan_viaje',
        'tarifa', 'monedero_digital', 'qr_token', 'pago_qr_demo', 'tarjeta_nfc',
        'pago_nfc_demo', 'punto_autorizado', 'dispositivo_recarga', 'recarga_nfc',
        'movimiento_monedero', 'migracion_wayra', 'sesion_cuenta', 'seguimiento_servicio',
        'ruta_demostracion', 'parada_demostracion', 'plan_demostracion', 'lugar_guardado_importado',
        'solicitud_organizacion', 'revision_organizacion', 'invitacion_conductor',
        'habilitacion_conductor', 'parada_recorrido', 'asignacion_vehiculo', 'punto_control',
        'accion_punto_control', 'asignacion_control', 'incidencia_control', 'respaldo_control',
        'evento_control', 'incidencia_vehiculo', 'aviso_ruta', 'proveedor_asistencia',
        'cobertura_asistencia', 'asistencia_solicitada', 'categoria_pasajero', 'perfil_viajero',
        'acreditacion_categoria', 'vinculo_familiar', 'grupo_viaje', 'integrante_grupo',
        'publicacion_tarifaria', 'alcance_tarifario', 'zona_tarifaria', 'qr_vehiculo_demo',
        'abordaje_grupo', 'dependiente_tarjeta', 'pasaje_demo'
    ];
BEGIN
    SELECT string_agg(format('%I.%I', esquema, nombre), ', ') INTO relaciones
    FROM unnest(tablas_wayra || ARRAY['saldo_monedero_digital', 'cobro_electronico_demo']) AS nombres(nombre);

    SELECT string_agg(format('%I.%I', ns.nspname, secuencia.relname), ', ') INTO secuencias
    FROM pg_class AS secuencia
    JOIN pg_namespace AS ns ON ns.oid = secuencia.relnamespace
    JOIN pg_depend AS d ON d.classid = 'pg_class'::regclass AND d.objid = secuencia.oid
        AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('i', 'a')
    JOIN pg_class AS tabla ON tabla.oid = d.refobjid AND tabla.relnamespace = ns.oid
    WHERE secuencia.relkind = 'S' AND ns.nspname = esquema AND tabla.relname = ANY(tablas_wayra);

    funciones := format(
        '%1$I.registrar_asignacion_vehiculo(), %1$I.fijar_conductor_servicio(), '
        '%1$I.verificar_autorizacion_evento_control(), %1$I.comprobar_importe_pasajes(bigint, bigint), '
        '%1$I.verificar_desglose_cobro()', esquema
    );

    -- PUBLIC es un grupo implícito de PostgreSQL. Los roles de Supabase pueden
    -- estar ausentes en una instalación local.
    FOR rol_api IN
        SELECT 'PUBLIC' UNION ALL
        SELECT quote_ident(rolname) FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
    LOOP
        EXECUTE format('REVOKE ALL ON TABLE %s FROM %s', relaciones, rol_api);
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %s', funciones, rol_api);
        IF secuencias IS NOT NULL THEN
            EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM %s', secuencias, rol_api);
        END IF;
    END LOOP;
END;
$$;
