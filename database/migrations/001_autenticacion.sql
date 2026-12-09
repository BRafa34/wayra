BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS uq_cuenta_correo_normalizado
    ON cuenta (lower(correo));

CREATE TABLE IF NOT EXISTS sesion_cuenta (
    token_hash CHAR(64) PRIMARY KEY,
    cuenta_id BIGINT NOT NULL REFERENCES cuenta(cuenta_id) ON DELETE CASCADE,
    creada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    vence_en TIMESTAMPTZ NOT NULL CHECK (vence_en > creada_en)
);

CREATE INDEX IF NOT EXISTS ix_sesion_cuenta_vence_en ON sesion_cuenta (vence_en);
CREATE INDEX IF NOT EXISTS ix_sesion_cuenta_cuenta ON sesion_cuenta (cuenta_id);

COMMIT;
