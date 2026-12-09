BEGIN;

-- Las fichas y paradas ilustrativas pertenecen al catálogo de demostración.
CREATE TABLE IF NOT EXISTS ruta_demostracion (
    ruta_id BIGINT PRIMARY KEY REFERENCES ruta(ruta_id) ON DELETE CASCADE,
    color VARCHAR(7) NOT NULL CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
    frecuencia_minutos SMALLINT NOT NULL CHECK (frecuencia_minutos > 0),
    cerca_plaza_colon BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS parada_demostracion (
    punto_trazado_id BIGINT PRIMARY KEY REFERENCES punto_trazado(punto_trazado_id) ON DELETE CASCADE,
    nombre VARCHAR(160) NOT NULL
);

CREATE TABLE IF NOT EXISTS plan_demostracion (
    ruta_id BIGINT NOT NULL REFERENCES ruta_demostracion(ruta_id) ON DELETE CASCADE,
    destino VARCHAR(160) NOT NULL,
    datos JSONB NOT NULL CHECK (jsonb_typeof(datos) = 'object'),
    PRIMARY KEY (ruta_id, destino)
);

COMMIT;
