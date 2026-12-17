-- Feature M3-013
CREATE TABLE transmision_documento (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id uuid NOT NULL,
    tipo_documento text NOT NULL CHECK (tipo_documento IN ('FACTURA', 'NOTA_CREDITO')),
    documento_id uuid NOT NULL,
    cufe text NOT NULL,
    contenido jsonb NOT NULL,
    estado text NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'ACEPTADA', 'RECHAZADA', 'FALLIDA')),
    intentos integer NOT NULL DEFAULT 0 CHECK (intentos BETWEEN 0 AND 5),
    proximo_intento_en timestamptz NOT NULL DEFAULT now(),
    respuesta jsonb,
    aceptada_en timestamptz,
    creada_en timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_transmision_documento UNIQUE (clinica_id, tipo_documento, documento_id),
    CHECK ((estado = 'ACEPTADA') = (aceptada_en IS NOT NULL))
);

CREATE INDEX idx_transmision_pendiente ON transmision_documento (estado, proximo_intento_en);
