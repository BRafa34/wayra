ALTER TABLE cuenta
    ADD COLUMN fecha_nacimiento DATE,
    ADD COLUMN contacto_nombre VARCHAR(120),
    ADD COLUMN contacto_telefono VARCHAR(30),
    ADD COLUMN avatar_jpeg BYTEA CHECK (octet_length(avatar_jpeg) <= 524288),
    ADD COLUMN preferencias_pasajero JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(preferencias_pasajero) = 'object'),
    ADD COLUMN segundo_factor_correo BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN avisar_inicio BOOLEAN NOT NULL DEFAULT false,
    ADD CHECK ((contacto_nombre IS NULL) = (contacto_telefono IS NULL));

ALTER TABLE sesion_cuenta ADD COLUMN cliente TEXT
    CHECK (cliente IN ('web', 'movil'));

CREATE TABLE segundo_factor_inicio (
    cuenta_id BIGINT PRIMARY KEY REFERENCES cuenta ON DELETE CASCADE,
    referencia_hash TEXT NOT NULL UNIQUE,
    codigo_hash TEXT NOT NULL,
    vence_en TIMESTAMPTZ NOT NULL,
    intentos INTEGER NOT NULL DEFAULT 0 CHECK (intentos BETWEEN 0 AND 5)
);

ALTER TABLE plan_viaje ADD COLUMN detalle JSONB CHECK (jsonb_typeof(detalle) = 'object'),
    ADD COLUMN referencia UUID;
CREATE UNIQUE INDEX uq_plan_viaje_referencia ON plan_viaje(cuenta_id, referencia) WHERE referencia IS NOT NULL;
CREATE INDEX ix_plan_viaje_historial ON plan_viaje(cuenta_id, creado_en DESC);

ALTER TABLE acreditacion_documento ADD COLUMN contenido BYTEA CHECK (octet_length(contenido) <= 1048576),
    ADD COLUMN mime TEXT CHECK (mime IN ('application/pdf', 'image/jpeg', 'image/png')),
    ADD CHECK ((contenido IS NULL) = (mime IS NULL));
INSERT INTO categoria_pasajero(codigo,nombre) VALUES
    ('estudiante','Estudiante'), ('adulto_mayor','Persona adulta mayor'), ('discapacidad','Persona con discapacidad')
    ON CONFLICT (codigo) DO NOTHING;

ALTER TABLE publicacion_tarifaria ALTER COLUMN publicada_por DROP NOT NULL,
    ADD CHECK (publicada_por IS NOT NULL OR es_demo);
WITH publicacion AS (
    INSERT INTO publicacion_tarifaria(jurisdiccion,autoridad,documento_respaldo,vigente_desde,es_demo)
    VALUES ('Cercado','Wayra · prueba académica','WAYRA-PRUEBA-QR-016','2000-01-01',true)
    RETURNING publicacion_id
)
INSERT INTO tarifa(monto, vigente_desde, publicacion_id, categoria_id)
SELECT 2.50, '2000-01-01', publicacion_id, categoria_id
FROM publicacion CROSS JOIN categoria_pasajero WHERE codigo = 'general';

CREATE TABLE intento_qr_wayra (
    id UUID PRIMARY KEY,
    cuenta_id BIGINT NOT NULL REFERENCES cuenta,
    servicio_id BIGINT NOT NULL REFERENCES servicio,
    qr_vehiculo_id BIGINT NOT NULL REFERENCES qr_vehiculo_demo,
    tarifa_id BIGINT NOT NULL REFERENCES tarifa,
    pago_qr_id BIGINT UNIQUE REFERENCES pago_qr_demo,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (cuenta_id, servicio_id)
);
CREATE INDEX ix_intento_qr_servicio ON intento_qr_wayra(servicio_id);
CREATE INDEX ix_pago_qr_historial ON pago_qr_demo(cuenta_id, procesado_en DESC);
CREATE INDEX ix_monedero_movimientos ON movimiento_monedero(monedero_id);

ALTER TABLE servicio ADD COLUMN ocupacion_reportada SMALLINT CHECK (ocupacion_reportada BETWEEN 0 AND 100),
    ADD COLUMN ocupacion_en TIMESTAMPTZ,
    ADD CHECK ((ocupacion_reportada IS NULL) = (ocupacion_en IS NULL));

DO $$
DECLARE rol_api TEXT;
BEGIN
  FOR rol_api IN
    SELECT 'PUBLIC' UNION ALL
    SELECT quote_ident(rolname) FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE segundo_factor_inicio, intento_qr_wayra, plan_viaje, cuenta, sesion_cuenta, acreditacion_documento FROM %s', rol_api);
  END LOOP;
END $$;
