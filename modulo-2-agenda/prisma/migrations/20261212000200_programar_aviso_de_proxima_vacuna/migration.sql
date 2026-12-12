-- Feature M2-016
CREATE TABLE "aviso_vacuna" (
    "clinica_id" UUID NOT NULL,
    "id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "aplicacion_id" UUID NOT NULL,
    "aplicada_en" TIMESTAMPTZ(6) NOT NULL,
    "mascota_id" UUID NOT NULL,
    "mascota_nombre" TEXT NOT NULL,
    "tutor_id" UUID NOT NULL,
    "tutor_nombre" TEXT NOT NULL,
    "tutor_email" TEXT,
    "tutor_telefono" TEXT,
    "acepta_recordatorios" BOOLEAN NOT NULL,
    "contacto_actualizado_en" TIMESTAMPTZ(6) NOT NULL,
    "vacuna_nombre" TEXT NOT NULL,
    "dosis_codigo" TEXT NOT NULL,
    "dosis_nombre" TEXT NOT NULL,
    "proxima_dosis_fecha" DATE NOT NULL,
    "fecha_envio" DATE NOT NULL,
    "zona_horaria" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aviso_vacuna_pkey" PRIMARY KEY ("clinica_id", "id"),
    CONSTRAINT "aviso_vacuna_estado_chk"
        CHECK ("estado" IN ('PROGRAMADO', 'SIN_AUTORIZACION', 'ENVIADO', 'NO_ENVIADO', 'REEMPLAZADO', 'CANCELADO'))
);

CREATE UNIQUE INDEX "aviso_vacuna_clinica_id_aplicacion_id_key"
    ON "aviso_vacuna" ("clinica_id", "aplicacion_id");

CREATE UNIQUE INDEX "aviso_vacuna_pendiente_uk"
    ON "aviso_vacuna" ("clinica_id", "mascota_id", "dosis_codigo")
    WHERE "estado" IN ('PROGRAMADO', 'SIN_AUTORIZACION');

CREATE INDEX "idx_aviso_vacuna_clinica_estado_fecha_envio"
    ON "aviso_vacuna" ("clinica_id", "estado", "fecha_envio");
