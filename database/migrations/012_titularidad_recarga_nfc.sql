-- La tarjeta y, cuando se usa, el monedero deben ser de la cuenta de la recarga.
ALTER TABLE tarjeta_nfc
    ADD CONSTRAINT uq_tarjeta_nfc_titular UNIQUE (tarjeta_nfc_id, cuenta_id);

ALTER TABLE monedero_digital
    ADD CONSTRAINT uq_monedero_digital_titular UNIQUE (monedero_id, cuenta_id);

ALTER TABLE recarga_nfc
    ADD CONSTRAINT fk_recarga_nfc_tarjeta_titular
        FOREIGN KEY (tarjeta_nfc_id, cuenta_id) REFERENCES tarjeta_nfc (tarjeta_nfc_id, cuenta_id) ON DELETE RESTRICT,
    ADD CONSTRAINT fk_recarga_nfc_monedero_titular
        FOREIGN KEY (monedero_id, cuenta_id) REFERENCES monedero_digital (monedero_id, cuenta_id) ON DELETE RESTRICT,
    DROP CONSTRAINT recarga_nfc_tarjeta_nfc_id_fkey,
    DROP CONSTRAINT recarga_nfc_monedero_id_fkey;
