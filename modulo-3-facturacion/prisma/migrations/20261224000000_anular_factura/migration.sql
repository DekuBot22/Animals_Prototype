-- Feature M3-014
CREATE TABLE nota_credito (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id uuid NOT NULL,
    sede_id uuid NOT NULL,
    numero text NOT NULL,
    resolucion_id uuid NOT NULL,
    consecutivo bigint NOT NULL CHECK (consecutivo > 0),
    factura_id uuid NOT NULL,
    motivo text NOT NULL CHECK (motivo IN ('ERROR_EN_DATOS', 'ERROR_EN_COBRO', 'DEVOLUCION_TOTAL', 'OTRO')),
    observacion text NOT NULL,
    total numeric(12,2) NOT NULL CHECK (total >= 0),
    cargos_liberados boolean NOT NULL,
    factura_reemplazo_id uuid,
    emitida_en timestamptz(6) NOT NULL DEFAULT now(),
    emitida_por uuid NOT NULL,
    cude text,
    estado_dian text CHECK (estado_dian IN ('PENDIENTE', 'ACEPTADA', 'RECHAZADA', 'FALLIDA')),
    CONSTRAINT nota_credito_factura_id_fkey FOREIGN KEY (factura_id) REFERENCES factura (id),
    CONSTRAINT nota_credito_factura_reemplazo_id_fkey FOREIGN KEY (factura_reemplazo_id) REFERENCES factura (id),
    CONSTRAINT nota_credito_resolucion_id_fkey FOREIGN KEY (resolucion_id) REFERENCES resolucion_numeracion (id),
    -- El CUDE y el estado DIAN nacen juntos con la transmisión (M3-013).
    CONSTRAINT nota_credito_cude_estado CHECK ((cude IS NULL) = (estado_dian IS NULL)),
    CONSTRAINT nota_credito_reemplazo_distinto CHECK (
        factura_reemplazo_id IS NULL OR factura_reemplazo_id <> factura_id
    ),
    -- SC-001: una sola nota crédito por factura.
    UNIQUE (clinica_id, numero),
    UNIQUE (clinica_id, factura_id)
);

CREATE INDEX idx_nota_credito_reemplazo ON nota_credito (clinica_id, factura_reemplazo_id);
