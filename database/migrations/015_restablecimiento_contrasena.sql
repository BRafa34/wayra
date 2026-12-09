CREATE TABLE restablecimiento_contrasena (
    cuenta_id BIGINT PRIMARY KEY REFERENCES cuenta ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    emitido_en TIMESTAMPTZ NOT NULL,
    vence_en TIMESTAMPTZ NOT NULL CHECK (vence_en > emitido_en)
);

ALTER TABLE restablecimiento_contrasena ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE restablecimiento_contrasena FROM PUBLIC;

DO $$
DECLARE
    rol_api TEXT;
BEGIN
    FOR rol_api IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
    LOOP
        EXECUTE format('REVOKE ALL ON TABLE restablecimiento_contrasena FROM %I', rol_api);
    END LOOP;
END;
$$;
