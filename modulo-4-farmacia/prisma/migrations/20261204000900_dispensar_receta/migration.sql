-- Feature M4-009
-- Dispensar receta (contexto `dispensacion`): `dispensacion` y `dispensacion_item`. Escrita a mano,
-- coherente con `prisma/schema.prisma`. Nada se borra (sin ON DELETE CASCADE) y una dispensación no se
-- edita: lo entregado queda en el kardex (`SALIDA_DISPENSACION`) y en el aviso a M3. Lo que actualiza
-- esta feature en tablas de M4-008 (`cantidad_dispensada`, `cantidad_pendiente`, `estado`) no necesita
-- cambios de esquema: sus CHECK ya exigen `pendiente = prescrita - dispensada` y `dispensada <= prescrita`.

-- CreateTable
CREATE TABLE "dispensacion" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "receta_id" UUID NOT NULL,
    "dispensada_en" TIMESTAMPTZ(6) NOT NULL,
    "dispensada_por" UUID NOT NULL,

    CONSTRAINT "dispensacion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dispensacion_item" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "dispensacion_id" UUID NOT NULL,
    -- PK de `receta_item_por_dispensar` (no el `itemId` de M1: ese solo es único dentro de su receta).
    "item_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    -- Siempre un lote real: para un producto sin manejo de lote, el técnico `SIN-LOTE` de la sede (el
    -- aviso a M3 lo manda como null).
    "lote_id" UUID NOT NULL,
    "codigo_lote" TEXT NOT NULL,
    "cantidad" DECIMAL(10,2) NOT NULL,
    "precio_base" DECIMAL(12,2) NOT NULL,
    "categoria_impuesto" TEXT NOT NULL,

    CONSTRAINT "dispensacion_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dispensacion_item_cantidad_chk" CHECK ("cantidad" > 0),
    CONSTRAINT "dispensacion_item_precio_chk" CHECK ("precio_base" >= 0),
    CONSTRAINT "dispensacion_item_codigo_lote_chk" CHECK (char_length(btrim("codigo_lote")) > 0),
    CONSTRAINT "dispensacion_item_categoria_impuesto_chk" CHECK ("categoria_impuesto" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'))
);

-- CreateIndex
-- No hay únicos más allá de las PK (uuid generados por M4, globales); la clínica va en los índices de consulta.
CREATE INDEX "idx_dispensacion_receta" ON "dispensacion"("clinica_id", "receta_id");
CREATE INDEX "idx_dispensacion_sede_fecha" ON "dispensacion"("clinica_id", "sede_id", "dispensada_en" DESC);
CREATE INDEX "idx_dispensacion_item_dispensacion" ON "dispensacion_item"("clinica_id", "dispensacion_id");
CREATE INDEX "idx_dispensacion_item_item" ON "dispensacion_item"("clinica_id", "item_id");
CREATE INDEX "idx_dispensacion_item_lote" ON "dispensacion_item"("lote_id");
CREATE INDEX "idx_dispensacion_item_producto" ON "dispensacion_item"("producto_id");

-- AddForeignKey (sin cascada: nada se borra)
ALTER TABLE "dispensacion" ADD CONSTRAINT "dispensacion_receta_id_fkey" FOREIGN KEY ("receta_id") REFERENCES "receta_por_dispensar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dispensacion_item" ADD CONSTRAINT "dispensacion_item_dispensacion_id_fkey" FOREIGN KEY ("dispensacion_id") REFERENCES "dispensacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dispensacion_item" ADD CONSTRAINT "dispensacion_item_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "receta_item_por_dispensar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dispensacion_item" ADD CONSTRAINT "dispensacion_item_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dispensacion_item" ADD CONSTRAINT "dispensacion_item_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Una dispensación y sus líneas no se editan ni se borran (lo entregado ya se descontó y se avisó a M3).
CREATE FUNCTION "dispensacion_solo_insercion"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION '% es de solo inserción', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "dispensacion_solo_insercion_trg"
    BEFORE UPDATE OR DELETE ON "dispensacion"
    FOR EACH ROW EXECUTE FUNCTION "dispensacion_solo_insercion"();
CREATE TRIGGER "dispensacion_item_solo_insercion_trg"
    BEFORE UPDATE OR DELETE ON "dispensacion_item"
    FOR EACH ROW EXECUTE FUNCTION "dispensacion_solo_insercion"();
