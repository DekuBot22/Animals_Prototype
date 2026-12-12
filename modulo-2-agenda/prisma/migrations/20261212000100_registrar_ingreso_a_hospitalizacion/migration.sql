-- Feature M2-012
CREATE TABLE "hospitalizacion" (
    "clinica_id" UUID NOT NULL,
    "id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "mascota_id" UUID NOT NULL,
    "mascota_nombre" TEXT NOT NULL,
    "especie_nombre" TEXT NOT NULL,
    "alertas" JSONB NOT NULL,
    "tutor_id" UUID NOT NULL,
    "tutor_nombre" TEXT NOT NULL,
    "tutor_tipo_documento" TEXT NOT NULL,
    "tutor_numero_documento" TEXT NOT NULL,
    "veterinario_id" UUID NOT NULL,
    "veterinario_nombre" TEXT NOT NULL,
    "atencion_origen_id" UUID,
    "motivo" TEXT NOT NULL,
    "diagnostico_ingreso" TEXT,
    "infeccioso" BOOLEAN NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVA',
    "ingreso_en" TIMESTAMPTZ(6) NOT NULL,
    "alta_en" TIMESTAMPTZ(6),
    "motivo_alta" TEXT,
    "indicaciones_alta" TEXT,
    "requiere_alta" BOOLEAN,
    "motivo_requiere_alta" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID NOT NULL,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hospitalizacion_pkey" PRIMARY KEY ("clinica_id", "id"),
    CONSTRAINT "hospitalizacion_estado_chk" CHECK ("estado" IN ('ACTIVA', 'CERRADA')),
    CONSTRAINT "hospitalizacion_motivo_alta_chk"
        CHECK ("motivo_alta" IN ('MEJORIA', 'REMISION', 'VOLUNTARIA', 'FALLECIMIENTO')),
    CONSTRAINT "hospitalizacion_version_chk" CHECK ("version" >= 1)
);

CREATE TABLE "tramo_hospitalizacion" (
    "clinica_id" UUID NOT NULL,
    "id" UUID NOT NULL,
    "hospitalizacion_id" UUID NOT NULL,
    "jaula_id" UUID NOT NULL,
    "jaula_codigo" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "tarifa_noche" DECIMAL(12,2) NOT NULL,
    "categoria_impuesto" TEXT NOT NULL,
    "desde" TIMESTAMPTZ(6) NOT NULL,
    "hasta" TIMESTAMPTZ(6),
    "motivo_traslado" TEXT,

    CONSTRAINT "tramo_hospitalizacion_pkey" PRIMARY KEY ("clinica_id", "id"),
    CONSTRAINT "tramo_hospitalizacion_hospitalizacion_fkey"
        FOREIGN KEY ("clinica_id", "hospitalizacion_id") REFERENCES "hospitalizacion"("clinica_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "tramo_hospitalizacion_jaula_fkey"
        FOREIGN KEY ("clinica_id", "jaula_id") REFERENCES "jaula"("clinica_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "tramo_hospitalizacion_area_chk" CHECK ("area" IN ('GENERAL', 'AISLAMIENTO', 'UCI')),
    CONSTRAINT "tramo_hospitalizacion_categoria_chk"
        CHECK ("categoria_impuesto" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO')),
    CONSTRAINT "tramo_hospitalizacion_tarifa_chk" CHECK ("tarifa_noche" >= 0),
    CONSTRAINT "tramo_hospitalizacion_periodo_chk" CHECK ("hasta" > "desde")
);

CREATE UNIQUE INDEX "hospitalizacion_mascota_activa_uq"
    ON "hospitalizacion" ("clinica_id", "mascota_id") WHERE "estado" = 'ACTIVA';
CREATE UNIQUE INDEX "tramo_hospitalizacion_jaula_abierta_uq"
    ON "tramo_hospitalizacion" ("clinica_id", "jaula_id") WHERE "hasta" IS NULL;
CREATE INDEX "idx_tramo_hospitalizacion_estancia"
    ON "tramo_hospitalizacion" ("clinica_id", "hospitalizacion_id", "desde");

