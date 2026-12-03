-- Feature M1-009
-- Atenciones clínicas y sus líneas de servicios e insumos (contexto `clinica`). Escrita a mano,
-- coherente con `prisma/schema.prisma`. Usa `mascota` (M1-004), `tutor` (M1-003) y `servicio`
-- (M1-002). Una atención finalizada no se borra ni se edita (el acceso a datos solo escribe con
-- estado BORRADOR); un borrador descartado sí se borra, con sus líneas (ON DELETE CASCADE).
-- `cita_id` y `hospitalizacion_id` son referencias a M2 y `producto_id` y `lote_id` a M4: sin llave
-- foránea. Los importes son numeric(12,2): decimales exactos.

-- CreateTable
CREATE TABLE "atencion" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "mascota_id" UUID NOT NULL,
    "tutor_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "cita_id" UUID,
    "hospitalizacion_id" UUID,
    "veterinario_id" UUID NOT NULL,
    "veterinario_nombre" TEXT NOT NULL,
    "iniciada_en" TIMESTAMPTZ(6) NOT NULL,
    "finalizada_en" TIMESTAMPTZ(6),
    "motivo" TEXT,
    "anamnesis" TEXT,
    "diagnostico_presuntivo" TEXT,
    "diagnostico_definitivo" TEXT,
    "plan_tratamiento" TEXT,
    "observaciones" TEXT,
    "examen_fisico" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID NOT NULL,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "atencion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "atencion_tipo_chk" CHECK ("tipo" IN ('CONSULTA', 'CONTROL', 'VACUNACION', 'URGENCIA', 'EVOLUCION')),
    CONSTRAINT "atencion_estado_chk" CHECK ("estado" IN ('BORRADOR', 'FINALIZADA')),
    -- FR-002: la hospitalización es obligatoria en una evolución y no se admite en los demás tipos.
    CONSTRAINT "atencion_hospitalizacion_chk" CHECK (("tipo" = 'EVOLUCION') = ("hospitalizacion_id" IS NOT NULL)),
    -- FR-005: una atención finalizada tiene su hora de finalización, y solo ella.
    CONSTRAINT "atencion_finalizada_chk" CHECK (("estado" = 'FINALIZADA') = ("finalizada_en" IS NOT NULL)),
    CONSTRAINT "atencion_textos_chk" CHECK (
        char_length(coalesce("motivo", '')) <= 5000
        AND char_length(coalesce("anamnesis", '')) <= 5000
        AND char_length(coalesce("diagnostico_presuntivo", '')) <= 5000
        AND char_length(coalesce("diagnostico_definitivo", '')) <= 5000
        AND char_length(coalesce("plan_tratamiento", '')) <= 5000
        AND char_length(coalesce("observaciones", '')) <= 5000
    ),
    CONSTRAINT "atencion_examen_fisico_chk" CHECK ("examen_fisico" IS NULL OR jsonb_typeof("examen_fisico") = 'object'),
    CONSTRAINT "atencion_version_chk" CHECK ("version" >= 1)
);

-- CreateTable
CREATE TABLE "atencion_servicio" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "atencion_id" UUID NOT NULL,
    "servicio_id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "categoria_servicio" TEXT NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "precio_base" DECIMAL(12,2),
    "categoria_impuesto" TEXT NOT NULL,
    "requiere_consentimiento" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "atencion_servicio_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "atencion_servicio_categoria_chk" CHECK ("categoria_servicio" IN ('CONSULTA', 'URGENCIA', 'VACUNACION', 'PROCEDIMIENTO', 'CIRUGIA', 'LABORATORIO', 'IMAGENES', 'PELUQUERIA', 'OTRO')),
    CONSTRAINT "atencion_servicio_cantidad_chk" CHECK ("cantidad" >= 1),
    CONSTRAINT "atencion_servicio_precio_chk" CHECK ("precio_base" IS NULL OR "precio_base" >= 0),
    CONSTRAINT "atencion_servicio_impuesto_chk" CHECK ("categoria_impuesto" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'))
);

-- CreateTable
CREATE TABLE "atencion_insumo" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "atencion_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "lote_id" UUID NOT NULL,
    "codigo_lote" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "categoria_producto" TEXT NOT NULL,
    "unidad" TEXT NOT NULL,
    "cantidad" DECIMAL(10,2) NOT NULL,
    "facturable" BOOLEAN NOT NULL,
    "precio_base" DECIMAL(12,2) NOT NULL,
    "categoria_impuesto" TEXT NOT NULL,
    "dosis_codigo" TEXT,
    "proxima_dosis_fecha" DATE,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "atencion_insumo_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "atencion_insumo_cantidad_chk" CHECK ("cantidad" > 0),
    CONSTRAINT "atencion_insumo_precio_chk" CHECK ("precio_base" >= 0),
    CONSTRAINT "atencion_insumo_impuesto_chk" CHECK ("categoria_impuesto" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'))
);

-- CreateIndex
-- Prisma no genera índices parciales. Una cita solo puede tener una atención (caso límite de la
-- spec); varias atenciones sin cita (NULL) conviven. `CITA_YA_TIENE_ATENCION` se traduce desde la
-- violación de este índice cuando dos aperturas de la misma cita llegan a la vez.
CREATE UNIQUE INDEX "uq_atencion_clinica_cita" ON "atencion"("clinica_id", "cita_id") WHERE "cita_id" IS NOT NULL;

-- CreateIndex
-- «Mis borradores» (`GET /api/atenciones?estado=BORRADOR`).
CREATE INDEX "idx_atencion_borradores" ON "atencion"("clinica_id", "veterinario_id", "estado", "iniciada_en");

-- CreateIndex
-- Historia de una mascota (M1-013).
CREATE INDEX "idx_atencion_mascota" ON "atencion"("clinica_id", "mascota_id", "iniciada_en");

-- CreateIndex
CREATE INDEX "idx_atencion_servicio_atencion" ON "atencion_servicio"("clinica_id", "atencion_id");

-- CreateIndex
CREATE INDEX "idx_atencion_insumo_atencion" ON "atencion_insumo"("clinica_id", "atencion_id");

-- AddForeignKey
ALTER TABLE "atencion" ADD CONSTRAINT "atencion_mascota_id_fkey" FOREIGN KEY ("mascota_id") REFERENCES "mascota"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "atencion" ADD CONSTRAINT "atencion_tutor_id_fkey" FOREIGN KEY ("tutor_id") REFERENCES "tutor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
-- Solo un borrador se descarta: sus líneas se van con él.
ALTER TABLE "atencion_servicio" ADD CONSTRAINT "atencion_servicio_atencion_id_fkey" FOREIGN KEY ("atencion_id") REFERENCES "atencion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "atencion_servicio" ADD CONSTRAINT "atencion_servicio_servicio_id_fkey" FOREIGN KEY ("servicio_id") REFERENCES "servicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "atencion_insumo" ADD CONSTRAINT "atencion_insumo_atencion_id_fkey" FOREIGN KEY ("atencion_id") REFERENCES "atencion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
