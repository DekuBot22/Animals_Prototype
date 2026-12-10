-- Feature M2-007
CREATE TABLE cita_cambio (
    clinica_id uuid NOT NULL,
    id uuid NOT NULL,
    cita_id uuid NOT NULL,
    tipo text NOT NULL,
    inicio_anterior timestamptz,
    inicio_nuevo timestamptz,
    veterinario_anterior_id uuid,
    veterinario_nuevo_id uuid,
    motivo text,
    observacion text,
    registrado_por uuid,
    registrado_por_nombre text,
    registrado_en timestamptz NOT NULL,
    CONSTRAINT cita_cambio_pkey PRIMARY KEY (clinica_id, id),
    CONSTRAINT cita_cambio_cita_fkey FOREIGN KEY (clinica_id, cita_id)
        REFERENCES cita (clinica_id, id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT cita_cambio_tipo_valido CHECK (tipo IN ('REPROGRAMACION', 'CANCELACION', 'INASISTENCIA')),
    CONSTRAINT cita_cambio_motivo_valido CHECK (motivo IN ('SOLICITUD_TUTOR', 'DECISION_CLINICA', 'MASCOTA_INACTIVADA', 'OTRO')),
    CONSTRAINT cita_cambio_cancelacion_con_motivo CHECK (tipo <> 'CANCELACION' OR motivo IS NOT NULL),
    CONSTRAINT cita_cambio_reprogramacion_con_horas CHECK (
        tipo <> 'REPROGRAMACION' OR (inicio_anterior IS NOT NULL AND inicio_nuevo IS NOT NULL)
    ),
    CONSTRAINT cita_cambio_otro_con_observacion CHECK (
        motivo IS DISTINCT FROM 'OTRO' OR (observacion IS NOT NULL AND observacion ~ '[^[:space:]]')
    )
);

CREATE INDEX idx_cita_cambio_historial ON cita_cambio (clinica_id, cita_id, registrado_en);
