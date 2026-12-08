-- Feature M1-010
-- Insumos sin lote (decisión de diseño por confirmar con el equipo, `docs/contratos-integracion.md`):
-- un producto sin manejo de lote no tiene lotes que elegir, así que `lote_id` y `codigo_lote` de la
-- línea de insumo pasan a admitir nulo. Migración nueva: no edita las existentes. Las dos columnas
-- van juntas: o las dos con valor (producto con lote) o las dos nulas (producto sin lote). Las
-- filas existentes ya cumplen el CHECK (todas tienen lote).

-- AlterTable
ALTER TABLE "atencion_insumo" ALTER COLUMN "lote_id" DROP NOT NULL;
ALTER TABLE "atencion_insumo" ALTER COLUMN "codigo_lote" DROP NOT NULL;

-- AddCheck
ALTER TABLE "atencion_insumo" ADD CONSTRAINT "atencion_insumo_lote_chk" CHECK (
    ("lote_id" IS NULL AND "codigo_lote" IS NULL)
    OR ("lote_id" IS NOT NULL AND "codigo_lote" IS NOT NULL AND btrim("codigo_lote") <> '')
);
