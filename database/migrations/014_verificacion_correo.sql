-- La exención conserva las cuentas existentes y no acredita sus correos.
ALTER TABLE cuenta
    ADD COLUMN correo_requiere_verificacion BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN correo_verificado_en TIMESTAMPTZ;

ALTER TABLE cuenta ALTER COLUMN correo_requiere_verificacion SET DEFAULT true;

CREATE TABLE verificacion_correo (
    cuenta_id BIGINT PRIMARY KEY REFERENCES cuenta ON DELETE CASCADE,
    codigo_hmac TEXT NOT NULL CHECK (codigo_hmac ~ '^[0-9a-f]{64}$'),
    emitido_en TIMESTAMPTZ NOT NULL,
    vence_en TIMESTAMPTZ NOT NULL CHECK (vence_en > emitido_en),
    intentos SMALLINT NOT NULL DEFAULT 0 CHECK (intentos BETWEEN 0 AND 5)
);

ALTER TABLE verificacion_correo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE verificacion_correo FROM PUBLIC;

-- Los códigos son de uso exclusivo del backend, incluso con permisos automáticos.
DO $$
DECLARE
    rol_api TEXT;
BEGIN
    FOR rol_api IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
    LOOP
        EXECUTE format('REVOKE ALL ON TABLE verificacion_correo FROM %I', rol_api);
    END LOOP;
END;
$$;
