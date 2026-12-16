-- Feature M3-008
CREATE TABLE venta_mostrador (
    id uuid PRIMARY KEY,
    clinica_id uuid NOT NULL,
    sede_id uuid NOT NULL,
    sesion_caja_id uuid NOT NULL,
    factura_id uuid NOT NULL,
    registrada_en timestamptz(6) NOT NULL DEFAULT now(),
    registrada_por uuid NOT NULL,
    CONSTRAINT venta_mostrador_sesion_caja_id_fkey FOREIGN KEY (sesion_caja_id)
        REFERENCES sesion_caja(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT venta_mostrador_factura_id_fkey FOREIGN KEY (factura_id)
        REFERENCES factura(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT venta_mostrador_clinica_id_factura_id_key UNIQUE (clinica_id, factura_id)
);
