-- Feature M1-002
-- Servicios clínicos con precio base y su historial de cambios de precio (contexto `catalogos`).
-- Escrita a mano, coherente con `prisma/schema.prisma`. Archivar no borra (BR-002): por eso no hay
-- ON DELETE CASCADE. Los importes son numeric(12,2): decimales exactos (NFR-002).

-- CreateTable
CREATE TABLE "servicio" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "duracion_min" INTEGER NOT NULL,
    "agendable" BOOLEAN NOT NULL,
    "requiere_consentimiento" BOOLEAN NOT NULL,
    "precio_base" DECIMAL(12,2) NOT NULL,
    "precios_por_tamano" JSONB NOT NULL DEFAULT '{}',
    "categoria_impuesto" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "archivado_en" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID NOT NULL,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "servicio_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "servicio_codigo_formato_chk" CHECK ("codigo" ~ '^[A-Z0-9-]{2,20}$'),
    CONSTRAINT "servicio_nombre_largo_chk" CHECK (char_length("nombre") BETWEEN 1 AND 100),
    CONSTRAINT "servicio_categoria_chk" CHECK ("categoria" IN ('CONSULTA', 'URGENCIA', 'VACUNACION', 'PROCEDIMIENTO', 'CIRUGIA', 'LABORATORIO', 'IMAGENES', 'PELUQUERIA', 'OTRO')),
    CONSTRAINT "servicio_duracion_chk" CHECK ("duracion_min" BETWEEN 5 AND 480 AND "duracion_min" % 5 = 0),
    CONSTRAINT "servicio_precio_base_chk" CHECK ("precio_base" >= 0),
    CONSTRAINT "servicio_precios_por_tamano_chk" CHECK (jsonb_typeof("precios_por_tamano") = 'object'),
    CONSTRAINT "servicio_categoria_impuesto_chk" CHECK ("categoria_impuesto" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO')),
    CONSTRAINT "servicio_archivado_chk" CHECK ("activo" = ("archivado_en" IS NULL)),
    CONSTRAINT "servicio_version_chk" CHECK ("version" >= 1)
);

-- CreateTable
CREATE TABLE "servicio_precio_historial" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "servicio_id" UUID NOT NULL,
    "precio_anterior" DECIMAL(12,2) NOT NULL,
    "precio_nuevo" DECIMAL(12,2) NOT NULL,
    "precios_tamano_anterior" JSONB NOT NULL DEFAULT '{}',
    "precios_tamano_nuevo" JSONB NOT NULL DEFAULT '{}',
    "cambiado_por" UUID NOT NULL,
    "cambiado_por_nombre" TEXT NOT NULL,
    "cambiado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "servicio_precio_historial_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "servicio_precio_historial_precios_chk" CHECK ("precio_anterior" >= 0 AND "precio_nuevo" >= 0)
);

-- CreateIndex
-- Prisma no genera índices parciales. El código es único solo entre los servicios NO archivados:
-- se puede crear uno nuevo con el código de uno archivado. `CODIGO_SERVICIO_DUPLICADO` se traduce
-- desde la violación de este índice.
CREATE UNIQUE INDEX "servicio_codigo_activo_uq" ON "servicio"("clinica_id", "codigo") WHERE "archivado_en" IS NULL;

-- CreateIndex
CREATE INDEX "idx_servicio_clinica_categoria" ON "servicio"("clinica_id", "categoria");

-- CreateIndex
CREATE INDEX "idx_servicio_precio_historial_servicio" ON "servicio_precio_historial"("clinica_id", "servicio_id", "cambiado_en" DESC);

-- AddForeignKey
ALTER TABLE "servicio_precio_historial" ADD CONSTRAINT "servicio_precio_historial_servicio_id_fkey" FOREIGN KEY ("servicio_id") REFERENCES "servicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
