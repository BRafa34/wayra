BEGIN;

CREATE TABLE IF NOT EXISTS conductor_ruta (
    conductor_id BIGINT NOT NULL REFERENCES conductor(conductor_id) ON DELETE RESTRICT,
    ruta_id BIGINT NOT NULL REFERENCES ruta(ruta_id) ON DELETE RESTRICT,
    PRIMARY KEY (conductor_id, ruta_id)
);

COMMIT;
