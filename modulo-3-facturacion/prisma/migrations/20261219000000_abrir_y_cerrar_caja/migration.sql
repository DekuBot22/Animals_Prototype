-- Feature M3-011
CREATE TABLE sesion_caja (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id uuid NOT NULL,
    sede_id uuid NOT NULL,
    cajero_id uuid NOT NULL,
    cajero_nombre text NOT NULL,
    estado text NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA', 'CERRADA')),
    abierta_en timestamptz NOT NULL DEFAULT now(),
    base_inicial numeric(12,2) NOT NULL CHECK (base_inicial >= 0),
    cerrada_en timestamptz,
    efectivo_contado numeric(12,2) CHECK (efectivo_contado >= 0),
    efectivo_esperado numeric(12,2),
    diferencia numeric(12,2),
    totales_por_medio jsonb,
    observaciones text CHECK (char_length(observaciones) <= 500),
    version int NOT NULL DEFAULT 1,
    CONSTRAINT sesion_caja_arqueo CHECK (
        (estado = 'ABIERTA' AND cerrada_en IS NULL AND efectivo_contado IS NULL
            AND efectivo_esperado IS NULL AND diferencia IS NULL AND totales_por_medio IS NULL)
        OR
        (estado = 'CERRADA' AND cerrada_en IS NOT NULL AND efectivo_contado IS NOT NULL
            AND efectivo_esperado IS NOT NULL AND diferencia IS NOT NULL AND totales_por_medio IS NOT NULL
            AND jsonb_typeof(totales_por_medio) = 'object')
    )
);

CREATE UNIQUE INDEX uq_sesion_caja_abierta ON sesion_caja (clinica_id, cajero_id) WHERE estado = 'ABIERTA';
CREATE INDEX idx_sesion_caja_clinica_apertura ON sesion_caja (clinica_id, abierta_en);
