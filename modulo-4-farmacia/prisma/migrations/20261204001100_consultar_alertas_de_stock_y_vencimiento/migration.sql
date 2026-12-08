-- Feature M4-011
-- Consultar alertas de stock y vencimiento (contexto `inventario`): `configuracion_alertas` (días de
-- aviso por clínica) e índices parciales para que las alertas se calculen en la base sin recorrer el
-- catálogo (NFR-001). Escrita a mano, coherente con `prisma/schema.prisma`. Las alertas no se guardan.

-- CreateTable
CREATE TABLE "configuracion_alertas" (
    "clinica_id" UUID NOT NULL,
    "dias_aviso_vencimiento" INTEGER NOT NULL DEFAULT 60,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "configuracion_alertas_pkey" PRIMARY KEY ("clinica_id"),
    -- FR-003: de 1 a 365 días.
    CONSTRAINT "configuracion_alertas_dias_chk" CHECK ("dias_aviso_vencimiento" BETWEEN 1 AND 365),
    CONSTRAINT "configuracion_alertas_version_chk" CHECK ("version" >= 1)
);

-- Índices parciales (Prisma no los genera; viven solo aquí). Los lotes negativos son pocos: la alerta
-- «Existencia negativa» los lee sin recorrer los lotes de la sede. Los vencimientos usan el índice
-- existente `idx_lote_clinica_sede_vencimiento` (clinica_id, sede_id, fecha_vencimiento) de M4-003.
CREATE INDEX "idx_lote_negativo" ON "lote"("clinica_id", "sede_id") WHERE "cantidad_disponible" < 0;

-- «Stock bajo» solo mira los productos con mínimo definido (> 0) en la sede.
CREATE INDEX "idx_producto_sede_con_minimo" ON "producto_sede"("clinica_id", "sede_id") WHERE "stock_minimo" > 0;
