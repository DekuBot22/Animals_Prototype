-- Feature M2-005
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE cita (
    clinica_id uuid NOT NULL,
    id uuid NOT NULL,
    sede_id uuid NOT NULL,
    tipo text NOT NULL,
    estado text NOT NULL,
    mascota_id uuid NOT NULL,
    mascota_nombre text NOT NULL,
    especie_nombre text NOT NULL,
    alertas jsonb NOT NULL,
    tutor_id uuid NOT NULL,
    tutor_nombre text NOT NULL,
    tutor_email text,
    tutor_telefono text,
    acepta_recordatorios boolean NOT NULL,
    contacto_actualizado_en timestamptz,
    veterinario_id uuid,
    veterinario_nombre text,
    servicio_id uuid,
    servicio_codigo text,
    servicio_nombre text,
    duracion_min integer,
    inicio timestamptz NOT NULL,
    fin timestamptz NOT NULL,
    zona_horaria text NOT NULL,
    agendada_en timestamptz NOT NULL,
    motivo text,
    notas text,
    llegada_en timestamptz,
    atencion_iniciada_en timestamptz,
    atiende_veterinario_id uuid,
    atiende_veterinario_nombre text,
    atencion_id uuid,
    atendida_en timestamptz,
    cancelada_en timestamptz,
    motivo_cancelacion text,
    version integer NOT NULL DEFAULT 1,
    creado_por uuid NOT NULL,
    creado_en timestamptz NOT NULL DEFAULT now(),
    actualizado_por uuid NOT NULL,
    actualizado_en timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT cita_pkey PRIMARY KEY (clinica_id, id),
    CONSTRAINT cita_estado_valido CHECK (
        estado IN ('PROGRAMADA', 'EN_SALA', 'EN_ATENCION', 'ATENDIDA', 'CANCELADA', 'NO_ASISTIO')
    ),
    CONSTRAINT cita_veterinario_completo CHECK ((veterinario_id IS NULL) = (veterinario_nombre IS NULL)),
    CONSTRAINT cita_datos_por_tipo CHECK (
        (tipo = 'PROGRAMADA' AND veterinario_id IS NOT NULL AND servicio_id IS NOT NULL
            AND servicio_codigo IS NOT NULL AND servicio_nombre IS NOT NULL
            AND duracion_min IS NOT NULL AND duracion_min > 0
            AND fin - inicio = duracion_min * INTERVAL '1 minute')
        OR
        (tipo = 'URGENCIA' AND servicio_id IS NULL AND servicio_codigo IS NULL
            AND servicio_nombre IS NULL AND duracion_min IS NULL
            AND llegada_en IS NOT NULL AND llegada_en = inicio AND fin = inicio)
    ),
    CONSTRAINT cita_veterinario_sin_cruce EXCLUDE USING gist (
        clinica_id WITH =, veterinario_id WITH =, tstzrange(inicio, fin, '[)') WITH &&
    ) WHERE (tipo = 'PROGRAMADA' AND estado IN ('PROGRAMADA', 'EN_SALA', 'EN_ATENCION')),
    CONSTRAINT cita_mascota_sin_cruce EXCLUDE USING gist (
        clinica_id WITH =, mascota_id WITH =, tstzrange(inicio, fin, '[)') WITH &&
    ) WHERE (tipo = 'PROGRAMADA' AND estado IN ('PROGRAMADA', 'EN_SALA', 'EN_ATENCION'))
);

CREATE INDEX idx_cita_veterinario_inicio ON cita (clinica_id, veterinario_id, inicio);
CREATE INDEX idx_cita_sede_inicio ON cita (clinica_id, sede_id, inicio);
