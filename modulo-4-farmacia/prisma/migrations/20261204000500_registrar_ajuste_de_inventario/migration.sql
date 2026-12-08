-- Feature M4-005
-- Ajustes de inventario (contexto `inventario`): `ajuste_inventario`. Escrita a mano, coherente con
-- `prisma/schema.prisma`. Nada se borra (sin ON DELETE CASCADE) y un ajuste no se edita: se compensa
-- con otro. El movimiento de kardex del ajuste lo escribe `mover` (M4-003) en la misma transacción.

-- CreateTable
CREATE TABLE "ajuste_inventario" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "lote_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "cantidad_contada" DECIMAL(12,2),
    "motivo" TEXT NOT NULL,
    "observacion" TEXT,
    "registrado_por" UUID NOT NULL,
    "registrado_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ajuste_inventario_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ajuste_inventario_tipo_chk" CHECK ("tipo" IN ('POSITIVO', 'NEGATIVO')),
    CONSTRAINT "ajuste_inventario_cantidad_chk" CHECK ("cantidad" > 0),
    CONSTRAINT "ajuste_inventario_contada_chk" CHECK ("cantidad_contada" IS NULL OR "cantidad_contada" >= 0),
    CONSTRAINT "ajuste_inventario_motivo_chk" CHECK ("motivo" IN ('CONTEO_FISICO', 'VENCIMIENTO', 'DANO', 'PERDIDA', 'DEVOLUCION_CLIENTE', 'CORRECCION', 'OTRO')),
    -- Solo un conteo físico lleva la cantidad contada.
    CONSTRAINT "ajuste_inventario_contada_motivo_chk" CHECK ("cantidad_contada" IS NULL OR "motivo" = 'CONTEO_FISICO'),
    -- El motivo OTRO exige observación (BR-001, FR-002).
    CONSTRAINT "ajuste_inventario_otro_obs_chk" CHECK ("motivo" <> 'OTRO' OR ("observacion" IS NOT NULL AND char_length(btrim("observacion")) > 0)),
    CONSTRAINT "ajuste_inventario_observacion_largo_chk" CHECK ("observacion" IS NULL OR char_length("observacion") <= 500)
);

-- CreateIndex
CREATE INDEX "idx_ajuste_clinica_sede_lote" ON "ajuste_inventario"("clinica_id", "sede_id", "lote_id", "registrado_en" DESC);
CREATE INDEX "idx_ajuste_producto" ON "ajuste_inventario"("producto_id");

-- AddForeignKey (sin cascada: nada se borra)
ALTER TABLE "ajuste_inventario" ADD CONSTRAINT "ajuste_inventario_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ajuste_inventario" ADD CONSTRAINT "ajuste_inventario_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Un ajuste no se edita ni se borra: se compensa con otro ajuste.
CREATE FUNCTION "ajuste_inventario_solo_insercion"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'ajuste_inventario es de solo inserción';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ajuste_inventario_solo_insercion_trg"
    BEFORE UPDATE OR DELETE ON "ajuste_inventario"
    FOR EACH ROW EXECUTE FUNCTION "ajuste_inventario_solo_insercion"();
