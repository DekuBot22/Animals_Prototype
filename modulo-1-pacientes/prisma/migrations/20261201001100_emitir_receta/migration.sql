-- Feature M1-011
-- Recetas (contexto `clinica`). Escrita a mano, coherente con `prisma/schema.prisma`. Usa `atencion`
-- (M1-009), `mascota` (M1-004), `tutor` (M1-003), `contador_consecutivo` y `outbox_evento` (base).
-- La receta solo existe ligada a una atención y una atención tiene como máximo una; se va con ella si
-- se descarta el borrador (ON DELETE CASCADE: solo se descarta un BORRADOR). `producto_id` es una
-- referencia a M4: sin llave foránea.

-- CreateTable
CREATE TABLE "receta" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "atencion_id" UUID NOT NULL,
    "codigo" TEXT,
    "mascota_id" UUID NOT NULL,
    "tutor_id" UUID NOT NULL,
    "veterinario_id" UUID NOT NULL,
    "veterinario_nombre" TEXT NOT NULL,
    "tarjeta_profesional" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "emitida_en" TIMESTAMPTZ(6),
    "vence_en_dias" INTEGER NOT NULL DEFAULT 30,
    "vence_en" DATE,
    "observaciones" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID NOT NULL,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receta_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "receta_estado_chk" CHECK ("estado" IN ('BORRADOR', 'EMITIDA')),
    -- FR-002: el vencimiento se elige entre 1 y 90 días.
    CONSTRAINT "receta_vence_en_dias_chk" CHECK ("vence_en_dias" BETWEEN 1 AND 90),
    CONSTRAINT "receta_tarjeta_chk" CHECK (btrim("tarjeta_profesional") <> ''),
    -- FR-003: un borrador no tiene consecutivo, instante ni vencimiento; una emitida tiene los tres.
    CONSTRAINT "receta_emision_chk" CHECK (
        ("estado" = 'BORRADOR' AND "codigo" IS NULL AND "emitida_en" IS NULL AND "vence_en" IS NULL)
        OR ("estado" = 'EMITIDA' AND "codigo" IS NOT NULL AND "emitida_en" IS NOT NULL AND "vence_en" IS NOT NULL)
    ),
    -- Formato del consecutivo: RX-NNNNNN (seis dígitos o más).
    CONSTRAINT "receta_codigo_chk" CHECK ("codigo" IS NULL OR "codigo" ~ '^RX-[0-9]{6,}$')
);

-- CreateTable
CREATE TABLE "receta_item" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "receta_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "producto_id" UUID,
    "descripcion" TEXT NOT NULL,
    "cantidad" DECIMAL(10,2) NOT NULL,
    "unidad" TEXT NOT NULL,
    "indicaciones" TEXT NOT NULL,

    CONSTRAINT "receta_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "receta_item_cantidad_chk" CHECK ("cantidad" > 0),
    CONSTRAINT "receta_item_textos_chk" CHECK (
        btrim("descripcion") <> '' AND btrim("unidad") <> '' AND btrim("indicaciones") <> ''
    )
);

-- CreateIndex
-- Una atención tiene como máximo una receta (también si dos guardados llegan a la vez).
CREATE UNIQUE INDEX "uq_receta_clinica_atencion" ON "receta"("clinica_id", "atencion_id");

-- CreateIndex
-- El consecutivo no se repite dentro de la clínica (varias recetas en borrador, con código nulo, conviven).
CREATE UNIQUE INDEX "uq_receta_clinica_codigo" ON "receta"("clinica_id", "codigo");

-- CreateIndex
-- Historia clínica de una mascota (M1-013).
CREATE INDEX "idx_receta_mascota" ON "receta"("clinica_id", "mascota_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_receta_item_receta_orden" ON "receta_item"("receta_id", "orden");

-- CreateIndex
CREATE INDEX "idx_receta_item_receta" ON "receta_item"("clinica_id", "receta_id");

-- AddForeignKey
-- Solo un borrador se descarta: su receta se va con él.
ALTER TABLE "receta" ADD CONSTRAINT "receta_atencion_id_fkey" FOREIGN KEY ("atencion_id") REFERENCES "atencion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receta" ADD CONSTRAINT "receta_mascota_id_fkey" FOREIGN KEY ("mascota_id") REFERENCES "mascota"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receta" ADD CONSTRAINT "receta_tutor_id_fkey" FOREIGN KEY ("tutor_id") REFERENCES "tutor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receta_item" ADD CONSTRAINT "receta_item_receta_id_fkey" FOREIGN KEY ("receta_id") REFERENCES "receta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
