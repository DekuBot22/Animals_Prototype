-- Feature M3-005
CREATE TABLE estancia (
    clinica_id uuid NOT NULL,
    hospitalizacion_id uuid NOT NULL,
    sede_id uuid NOT NULL,
    tutor_id uuid NOT NULL,
    mascota_id uuid NOT NULL,
    mascota_nombre text NOT NULL,
    ingreso_en timestamptz(6) NOT NULL,
    alta_en timestamptz(6) NOT NULL CHECK (alta_en >= ingreso_en),
    motivo_alta text NOT NULL CHECK (motivo_alta IN ('MEJORIA', 'REMISION', 'VOLUNTARIA', 'FALLECIMIENTO')),
    noches integer NOT NULL CHECK (noches > 0),
    procesada_en timestamptz(6) NOT NULL DEFAULT now(),
    PRIMARY KEY (clinica_id, hospitalizacion_id)
);
