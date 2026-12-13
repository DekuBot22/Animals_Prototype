-- Feature M2-017
CREATE TABLE envio_recordatorio (
    clinica_id uuid NOT NULL,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    tipo text NOT NULL CHECK (tipo IN ('CITA', 'VACUNA')),
    referencia_id uuid NOT NULL,
    programado_para timestamptz NOT NULL,
    canal text NOT NULL DEFAULT 'EMAIL' CHECK (canal = 'EMAIL'),
    destino text,
    estado text NOT NULL DEFAULT 'PENDIENTE',
    intentos integer NOT NULL DEFAULT 0 CHECK (intentos BETWEEN 0 AND 4),
    ultimo_error varchar(500),
    enviado_en timestamptz,
    creado_en timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT envio_recordatorio_pkey PRIMARY KEY (clinica_id, id),
    CONSTRAINT envio_recordatorio_clave UNIQUE (clinica_id, tipo, referencia_id, programado_para),
    CONSTRAINT envio_recordatorio_estado_valido CHECK (
        (estado = 'PENDIENTE' AND intentos < 4 AND enviado_en IS NULL)
        OR (estado = 'FALLIDO' AND intentos = 4 AND destino IS NOT NULL AND enviado_en IS NULL)
        OR (estado = 'ENVIADO' AND intentos < 4 AND destino IS NOT NULL AND enviado_en IS NOT NULL)
        OR (estado = 'SIN_CANAL' AND intentos < 4 AND destino IS NULL AND enviado_en IS NULL)
    )
);
