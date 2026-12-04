-- Feature M4-003
-- Entradas de mercancía y existencia por lote (contexto `inventario`): `lote`,
-- `movimiento_inventario` (kardex, solo inserción), `entrada_mercancia` y `entrada_item`. Escrita a
-- mano, coherente con `prisma/schema.prisma`. Nada se borra: no hay ON DELETE CASCADE.

-- CreateTable
CREATE TABLE "lote" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "codigo_lote" TEXT NOT NULL,
    "fecha_vencimiento" DATE,
    "cantidad_disponible" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "es_tecnico" BOOLEAN NOT NULL DEFAULT false,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lote_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "lote_codigo_largo_chk" CHECK (char_length("codigo_lote") BETWEEN 1 AND 40),
    -- El lote técnico no vence y es el único con el código SIN-LOTE; los demás exigen vencimiento.
    CONSTRAINT "lote_tecnico_chk" CHECK (
        ("es_tecnico" AND "codigo_lote" = 'SIN-LOTE' AND "fecha_vencimiento" IS NULL)
        OR (NOT "es_tecnico" AND "codigo_lote" <> 'SIN-LOTE' AND "fecha_vencimiento" IS NOT NULL)
    )
    -- `cantidad_disponible` puede quedar negativa: sin CHECK de signo (hechos que no se rechazan).
);

-- CreateTable
CREATE TABLE "movimiento_inventario" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "lote_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "saldo_lote" DECIMAL(12,2) NOT NULL,
    "origen_tipo" TEXT NOT NULL,
    "origen_id" UUID NOT NULL,
    "origen_linea_id" UUID NOT NULL,
    "referencia" TEXT,
    "costo_unitario" DECIMAL(12,2),
    "ocurrido_en" TIMESTAMPTZ(6) NOT NULL,
    "registrado_por" UUID,
    "registrado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimiento_inventario_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "movimiento_inventario_tipo_chk" CHECK ("tipo" IN ('ENTRADA', 'SALIDA_ATENCION', 'SALIDA_DISPENSACION', 'SALIDA_VENTA', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO')),
    CONSTRAINT "movimiento_inventario_origen_chk" CHECK ("origen_tipo" IN ('ENTRADA', 'ATENCION', 'DISPENSACION', 'VENTA_MOSTRADOR', 'AJUSTE')),
    -- La cantidad lleva signo: entradas y ajustes positivos suman; salidas y ajustes negativos restan.
    CONSTRAINT "movimiento_inventario_signo_chk" CHECK (
        ("tipo" IN ('ENTRADA', 'AJUSTE_POSITIVO') AND "cantidad" > 0)
        OR ("tipo" IN ('SALIDA_ATENCION', 'SALIDA_DISPENSACION', 'SALIDA_VENTA', 'AJUSTE_NEGATIVO') AND "cantidad" < 0)
    ),
    -- El costo es solo de las entradas.
    CONSTRAINT "movimiento_inventario_costo_chk" CHECK ("costo_unitario" IS NULL OR ("tipo" = 'ENTRADA' AND "costo_unitario" >= 0))
);

-- CreateTable
CREATE TABLE "entrada_mercancia" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "proveedor_id" UUID NOT NULL,
    "documento_proveedor" TEXT NOT NULL,
    "recibida_en" TIMESTAMPTZ(6) NOT NULL,
    "recibida_por" UUID NOT NULL,
    "observaciones" TEXT,

    CONSTRAINT "entrada_mercancia_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "entrada_mercancia_documento_largo_chk" CHECK (char_length("documento_proveedor") BETWEEN 1 AND 60),
    CONSTRAINT "entrada_mercancia_observaciones_largo_chk" CHECK ("observaciones" IS NULL OR char_length("observaciones") <= 500)
);

-- CreateTable
CREATE TABLE "entrada_item" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "entrada_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "producto_id" UUID NOT NULL,
    "lote_id" UUID NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "costo_unitario" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "entrada_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "entrada_item_cantidad_chk" CHECK ("cantidad" > 0),
    CONSTRAINT "entrada_item_costo_chk" CHECK ("costo_unitario" >= 0),
    CONSTRAINT "entrada_item_orden_chk" CHECK ("orden" >= 1)
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_lote_clinica_sede_producto_codigo" ON "lote"("clinica_id", "sede_id", "producto_id", "codigo_lote");
CREATE INDEX "idx_lote_clinica_sede_vencimiento" ON "lote"("clinica_id", "sede_id", "fecha_vencimiento");
CREATE INDEX "idx_lote_producto" ON "lote"("producto_id");

CREATE UNIQUE INDEX "uq_movimiento_origen_linea" ON "movimiento_inventario"("clinica_id", "origen_tipo", "origen_linea_id", "lote_id");
CREATE INDEX "idx_movimiento_clinica_producto" ON "movimiento_inventario"("clinica_id", "producto_id");
CREATE INDEX "idx_movimiento_kardex" ON "movimiento_inventario"("clinica_id", "sede_id", "producto_id", "ocurrido_en" DESC);
CREATE INDEX "idx_movimiento_lote" ON "movimiento_inventario"("lote_id");

CREATE INDEX "idx_entrada_clinica_sede_recibida" ON "entrada_mercancia"("clinica_id", "sede_id", "recibida_en" DESC, "id" DESC);
CREATE INDEX "idx_entrada_proveedor" ON "entrada_mercancia"("proveedor_id");

CREATE UNIQUE INDEX "uq_entrada_item_orden" ON "entrada_item"("entrada_id", "orden");
CREATE INDEX "idx_entrada_item_entrada" ON "entrada_item"("clinica_id", "entrada_id");
CREATE INDEX "idx_entrada_item_lote" ON "entrada_item"("lote_id");
CREATE INDEX "idx_entrada_item_producto" ON "entrada_item"("producto_id");

-- AddForeignKey (sin cascada: nada se borra)
ALTER TABLE "lote" ADD CONSTRAINT "lote_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimiento_inventario" ADD CONSTRAINT "movimiento_inventario_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimiento_inventario" ADD CONSTRAINT "movimiento_inventario_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "entrada_mercancia" ADD CONSTRAINT "entrada_mercancia_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "entrada_item" ADD CONSTRAINT "entrada_item_entrada_id_fkey" FOREIGN KEY ("entrada_id") REFERENCES "entrada_mercancia"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "entrada_item" ADD CONSTRAINT "entrada_item_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "entrada_item" ADD CONSTRAINT "entrada_item_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Kardex de solo inserción: un movimiento no se cambia ni se borra (los errores se corrigen con
-- un ajuste, que es otro movimiento).
CREATE FUNCTION "movimiento_inventario_solo_insercion"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'movimiento_inventario es de solo inserción';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "movimiento_inventario_solo_insercion_trg"
    BEFORE UPDATE OR DELETE ON "movimiento_inventario"
    FOR EACH ROW EXECUTE FUNCTION "movimiento_inventario_solo_insercion"();
