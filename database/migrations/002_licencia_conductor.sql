BEGIN;

ALTER TABLE conductor ADD COLUMN IF NOT EXISTS numero_licencia TEXT
    CHECK (length(btrim(numero_licencia)) > 0);

COMMIT;
