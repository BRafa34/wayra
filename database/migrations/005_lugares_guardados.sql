BEGIN;

ALTER TABLE lugar_guardado
    ADD COLUMN IF NOT EXISTS icono TEXT NOT NULL DEFAULT 'general',
    ALTER COLUMN latitud DROP NOT NULL,
    ALTER COLUMN longitud DROP NOT NULL;

DO $$ BEGIN
    ALTER TABLE lugar_guardado ADD CONSTRAINT lugar_guardado_coordenadas_juntas
        CHECK ((latitud IS NULL) = (longitud IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS ix_lugar_guardado_cuenta ON lugar_guardado (cuenta_id, lugar_id);

-- Conserva las claves importadas incluso tras eliminar el lugar, para que
-- un reintento de la importación local no lo vuelva a crear.
CREATE TABLE IF NOT EXISTS lugar_guardado_importado (
    cuenta_id BIGINT NOT NULL REFERENCES cuenta(cuenta_id) ON DELETE CASCADE,
    clave_local TEXT NOT NULL,
    PRIMARY KEY (cuenta_id, clave_local)
);

COMMIT;
