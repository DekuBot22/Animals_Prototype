-- CreateTable
CREATE TABLE "outbox_evento" (
    "id" UUID NOT NULL,
    "evento_id" UUID NOT NULL,
    "tipo_evento" TEXT NOT NULL,
    "routing_key" TEXT NOT NULL,
    "sobre" JSONB NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publicado_en" TIMESTAMPTZ(6),
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "ultimo_error" TEXT,

    CONSTRAINT "outbox_evento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "outbox_evento_evento_id_key" ON "outbox_evento"("evento_id");

-- CreateIndex
CREATE INDEX "idx_outbox_evento_pendientes" ON "outbox_evento"("publicado_en", "creado_en");

-- CreateTable
CREATE TABLE "evento_procesado" (
    "evento_id" UUID NOT NULL,
    "tipo_evento" TEXT NOT NULL,
    "cola" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "codigo_error" TEXT,
    "motivo" TEXT,
    "procesado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evento_procesado_pkey" PRIMARY KEY ("evento_id")
);

-- Estados del inbox (Prisma no expresa CHECK; se agrega a mano)
ALTER TABLE "evento_procesado"
    ADD CONSTRAINT "evento_procesado_estado_check"
    CHECK ("estado" IN ('PROCESADO', 'RECHAZADO', 'REVISION_MANUAL'));

-- CreateTable
CREATE TABLE "contador_consecutivo" (
    "clinica_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "ultimo_valor" INTEGER NOT NULL DEFAULT 0,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contador_consecutivo_pkey" PRIMARY KEY ("clinica_id","tipo")
);
