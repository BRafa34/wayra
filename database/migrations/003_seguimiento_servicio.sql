BEGIN;

CREATE TABLE IF NOT EXISTS seguimiento_servicio (
    servicio_id  BIGINT PRIMARY KEY REFERENCES servicio(servicio_id) ON DELETE CASCADE,
    sesion_hash  CHAR(64) NOT NULL REFERENCES sesion_cuenta(token_hash) ON DELETE CASCADE,
    token_hash   CHAR(64) NOT NULL UNIQUE,
    habilitado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    ubicacion_id BIGINT REFERENCES ubicacion_servicio(ubicacion_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_seguimiento_sesion ON seguimiento_servicio (sesion_hash);

COMMIT;
