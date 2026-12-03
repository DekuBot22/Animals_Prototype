-- Feature M1-010
-- Vacunas aplicadas (contexto `clinica`). Escrita a mano, coherente con `prisma/schema.prisma`. Usa
-- `atencion`, `atencion_insumo` (M1-009) y `mascota` (M1-004). Se crean al finalizar la atención, una
-- por cada línea de insumo de categoría vacuna, y solo se agregan: nada se edita ni se borra (no hay
-- ON DELETE CASCADE: una atención finalizada no se descarta). `producto_id` y `lote_id` son
-- referencias a M4: sin llave foránea. Toda vacuna aplicada tiene lote y dosis (NFR-001, SC-001).

-- CreateTable
CREATE TABLE "vacuna_aplicada" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "mascota_id" UUID NOT NULL,
    "atencion_id" UUID NOT NULL,
    "insumo_linea_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "nombre_vacuna" TEXT NOT NULL,
    "lote_id" UUID NOT NULL,
    "codigo_lote" TEXT NOT NULL,
    "dosis_codigo" TEXT NOT NULL,
    "dosis_nombre" TEXT NOT NULL,
    "aplicada_en" TIMESTAMPTZ(6) NOT NULL,
    "proxima_dosis_fecha" DATE,
    "veterinario_id" UUID NOT NULL,
    "veterinario_nombre" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vacuna_aplicada_pkey" PRIMARY KEY ("id"),
    -- NFR-001 y SC-001: sin lote o sin dosis no hay vacuna aplicada.
    CONSTRAINT "vacuna_aplicada_lote_chk" CHECK (btrim("codigo_lote") <> ''),
    CONSTRAINT "vacuna_aplicada_dosis_chk" CHECK (btrim("dosis_codigo") <> '' AND btrim("dosis_nombre") <> '')
);

-- CreateIndex
-- Una línea de insumo solo da una vacuna aplicada (idempotencia ante dos finalizaciones a la vez).
CREATE UNIQUE INDEX "uq_vacuna_aplicada_clinica_insumo_linea" ON "vacuna_aplicada"("clinica_id", "insumo_linea_id");

-- CreateIndex
-- Carnet de vacunación de una mascota (M1-015).
CREATE INDEX "idx_vacuna_aplicada_mascota" ON "vacuna_aplicada"("clinica_id", "mascota_id", "aplicada_en");

-- CreateIndex
-- Historia clínica: las vacunas de una atención (M1-013).
CREATE INDEX "idx_vacuna_aplicada_atencion" ON "vacuna_aplicada"("clinica_id", "atencion_id");

-- AddForeignKey
ALTER TABLE "vacuna_aplicada" ADD CONSTRAINT "vacuna_aplicada_mascota_id_fkey" FOREIGN KEY ("mascota_id") REFERENCES "mascota"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vacuna_aplicada" ADD CONSTRAINT "vacuna_aplicada_atencion_id_fkey" FOREIGN KEY ("atencion_id") REFERENCES "atencion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vacuna_aplicada" ADD CONSTRAINT "vacuna_aplicada_insumo_linea_id_fkey" FOREIGN KEY ("insumo_linea_id") REFERENCES "atencion_insumo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
