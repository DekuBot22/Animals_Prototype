-- Feature M4-002
-- Productos (contexto `catalogo`): `producto`, `producto_sede` (stock mínimo por sede) y
-- `producto_precio_historial`. Escrita a mano, coherente con `prisma/schema.prisma`. Nada se borra:
-- no hay ON DELETE CASCADE. Los CHECK repiten las reglas del dominio como última defensa.

-- CreateTable
CREATE TABLE "producto" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "presentacion" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "unidad" TEXT NOT NULL,
    "requiere_receta" BOOLEAN NOT NULL,
    "facturable_en_atencion" BOOLEAN NOT NULL,
    "maneja_lote" BOOLEAN NOT NULL,
    "precio_base" DECIMAL(12,2) NOT NULL,
    "categoria_impuesto" TEXT NOT NULL,
    "proveedor_preferido_id" UUID,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID NOT NULL,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "producto_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "producto_codigo_chk" CHECK ("codigo" ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$'),
    CONSTRAINT "producto_nombre_largo_chk" CHECK (char_length("nombre") BETWEEN 1 AND 200),
    CONSTRAINT "producto_presentacion_largo_chk" CHECK (char_length("presentacion") BETWEEN 1 AND 100),
    CONSTRAINT "producto_categoria_chk" CHECK ("categoria" IN ('MEDICAMENTO', 'VACUNA', 'INSUMO', 'ALIMENTO', 'ACCESORIO')),
    CONSTRAINT "producto_unidad_chk" CHECK ("unidad" IN ('UNIDAD', 'TABLETA', 'CAPSULA', 'AMPOLLA', 'FRASCO', 'ML', 'BOLSA', 'CAJA', 'SOBRE', 'PIPETA', 'DOSIS')),
    CONSTRAINT "producto_categoria_impuesto_chk" CHECK ("categoria_impuesto" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO')),
    CONSTRAINT "producto_estado_chk" CHECK ("estado" IN ('ACTIVO', 'ARCHIVADO')),
    -- FR-002: precio >= 0 (los 2 decimales los fija el tipo NUMERIC(12,2)).
    CONSTRAINT "producto_precio_base_chk" CHECK ("precio_base" >= 0),
    -- Caso límite 1: medicamento y vacuna siempre manejan lote.
    CONSTRAINT "producto_lote_por_categoria_chk" CHECK ("categoria" NOT IN ('MEDICAMENTO', 'VACUNA') OR "maneja_lote"),
    CONSTRAINT "producto_version_chk" CHECK ("version" >= 1)
);

-- CreateTable
CREATE TABLE "producto_sede" (
    "producto_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "stock_minimo" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "producto_sede_pkey" PRIMARY KEY ("producto_id", "sede_id"),
    CONSTRAINT "producto_sede_stock_minimo_chk" CHECK ("stock_minimo" >= 0)
);

-- CreateTable
CREATE TABLE "producto_precio_historial" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "precio_anterior" DECIMAL(12,2),
    "precio_nuevo" DECIMAL(12,2) NOT NULL,
    "categoria_anterior" TEXT,
    "categoria_nueva" TEXT NOT NULL,
    "cambiado_por" UUID NOT NULL,
    "cambiado_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "producto_precio_historial_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "producto_precio_historial_precios_chk" CHECK ("precio_nuevo" >= 0 AND ("precio_anterior" IS NULL OR "precio_anterior" >= 0)),
    CONSTRAINT "producto_precio_historial_categorias_chk" CHECK (
        "categoria_nueva" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO')
        AND ("categoria_anterior" IS NULL OR "categoria_anterior" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'))
    )
);

-- CreateIndex
-- Código único por clínica (escenario «Código repetido»); también incluye los archivados.
CREATE UNIQUE INDEX "uq_producto_clinica_codigo" ON "producto"("clinica_id", "codigo");

-- CreateIndex
-- La lista por clínica, filtrada por estado y ordenada por nombre.
CREATE INDEX "idx_producto_clinica_estado_nombre" ON "producto"("clinica_id", "estado", "nombre");

-- CreateIndex
CREATE INDEX "idx_producto_proveedor_preferido" ON "producto"("proveedor_preferido_id");

-- CreateIndex
CREATE INDEX "idx_producto_sede_clinica_sede" ON "producto_sede"("clinica_id", "sede_id");

-- CreateIndex
CREATE INDEX "idx_producto_precio_historial_producto" ON "producto_precio_historial"("clinica_id", "producto_id", "cambiado_en" DESC);

-- AddForeignKey
ALTER TABLE "producto" ADD CONSTRAINT "producto_proveedor_preferido_id_fkey" FOREIGN KEY ("proveedor_preferido_id") REFERENCES "proveedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producto_sede" ADD CONSTRAINT "producto_sede_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "producto_precio_historial" ADD CONSTRAINT "producto_precio_historial_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
