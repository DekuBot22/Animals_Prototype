-- Feature M4-008
-- Recetas por dispensar (contexto `dispensacion`): `receta_por_dispensar` y `receta_item_por_dispensar`.
-- Escrita a mano, coherente con `prisma/schema.prisma`. Nada se borra (sin ON DELETE CASCADE).
-- Idempotencia por `recetaId`: es la PK de la receta, así que un reenvío con otro `eventoId` no la duplica
-- ni duplica sus ítems (el consumidor inserta con ON CONFLICT DO NOTHING).

-- CreateTable
CREATE TABLE "receta_por_dispensar" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "sede_emision_id" UUID NOT NULL,
    "atencion_id" UUID NOT NULL,
    "mascota_id" UUID NOT NULL,
    "mascota_nombre" TEXT NOT NULL,
    "especie_codigo" TEXT NOT NULL,
    "tutor_id" UUID NOT NULL,
    "tutor_nombre" TEXT NOT NULL,
    "tutor_tipo_documento" TEXT NOT NULL,
    "tutor_numero_documento" TEXT NOT NULL,
    "veterinario_nombre" TEXT NOT NULL,
    "tarjeta_profesional" TEXT NOT NULL,
    "emitida_en" TIMESTAMPTZ(6) NOT NULL,
    "vence_en" DATE NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "recibida_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "receta_por_dispensar_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "receta_por_dispensar_estado_chk" CHECK ("estado" IN ('PENDIENTE', 'PARCIAL', 'DISPENSADA')),
    CONSTRAINT "receta_por_dispensar_tutor_documento_chk" CHECK ("tutor_tipo_documento" IN ('CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'))
);

CREATE TABLE "receta_item_por_dispensar" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "receta_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "producto_id" UUID,
    "se_compra_afuera" BOOLEAN NOT NULL,
    "descripcion" TEXT NOT NULL,
    "unidad" TEXT NOT NULL,
    "indicaciones" TEXT NOT NULL,
    "cantidad_prescrita" DECIMAL(10,2) NOT NULL,
    "cantidad_dispensada" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cantidad_pendiente" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "receta_item_por_dispensar_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "receta_item_orden_chk" CHECK ("orden" >= 1),
    -- «Se compra afuera» exactamente cuando el ítem no tiene producto del catálogo (no es dispensable).
    CONSTRAINT "receta_item_afuera_chk" CHECK ("se_compra_afuera" = ("producto_id" IS NULL)),
    CONSTRAINT "receta_item_prescrita_chk" CHECK ("cantidad_prescrita" > 0),
    CONSTRAINT "receta_item_dispensada_chk" CHECK ("cantidad_dispensada" >= 0 AND "cantidad_dispensada" <= "cantidad_prescrita"),
    CONSTRAINT "receta_item_pendiente_chk" CHECK ("cantidad_pendiente" = "cantidad_prescrita" - "cantidad_dispensada")
);

-- CreateIndex
-- Restricción única que incluye la clínica (regla de la plataforma): la receta es única por clínica y
-- recetaId; la PK sobre `id` además impide repetir el recetaId entre clínicas.
CREATE UNIQUE INDEX "uq_receta_por_dispensar_clinica_receta" ON "receta_por_dispensar"("clinica_id", "id");
CREATE INDEX "idx_receta_por_dispensar_estado" ON "receta_por_dispensar"("clinica_id", "estado", "vence_en");
CREATE INDEX "idx_receta_por_dispensar_codigo" ON "receta_por_dispensar"("clinica_id", "codigo");
CREATE INDEX "idx_receta_por_dispensar_tutor_documento" ON "receta_por_dispensar"("clinica_id", "tutor_numero_documento");
-- Identidad del ítem: PK propia generada por M4 (`id`) + único (clínica, receta, itemId de M1). El `itemId`
-- de M1 no es global: dos recetas pueden traer el mismo, y no choca. Todo único lleva `clinica_id`.
CREATE UNIQUE INDEX "uq_receta_item_por_dispensar_item" ON "receta_item_por_dispensar"("clinica_id", "receta_id", "item_id");
CREATE UNIQUE INDEX "uq_receta_item_por_dispensar_orden" ON "receta_item_por_dispensar"("clinica_id", "receta_id", "orden");
CREATE INDEX "idx_receta_item_por_dispensar_receta" ON "receta_item_por_dispensar"("clinica_id", "receta_id");
CREATE INDEX "idx_receta_item_por_dispensar_producto" ON "receta_item_por_dispensar"("producto_id");

-- AddForeignKey (sin cascada: nada se borra)
ALTER TABLE "receta_item_por_dispensar" ADD CONSTRAINT "receta_item_por_dispensar_receta_id_fkey" FOREIGN KEY ("receta_id") REFERENCES "receta_por_dispensar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "receta_item_por_dispensar" ADD CONSTRAINT "receta_item_por_dispensar_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
