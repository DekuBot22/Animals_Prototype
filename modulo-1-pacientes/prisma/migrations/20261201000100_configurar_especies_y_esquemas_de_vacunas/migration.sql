-- Feature M1-001
-- Especies, razas y esquemas de vacunación de la clínica (contexto `catalogos`). Escrita a mano,
-- coherente con `prisma/schema.prisma`. Nada de este catálogo se borra físicamente (BR-002): las
-- filas se desactivan (`activa = false`); por eso no hay ON DELETE CASCADE.

-- CreateTable
CREATE TABLE "especie" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "especie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raza" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "especie_id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "raza_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "esquema_vacunacion" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "especie_id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID NOT NULL,

    CONSTRAINT "esquema_vacunacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "esquema_dosis" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "esquema_id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "orden" INTEGER NOT NULL,
    "edad_minima_semanas" INTEGER NOT NULL,
    "intervalo_dias" INTEGER,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "esquema_dosis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_especie_clinica_codigo" ON "especie"("clinica_id", "codigo");

-- CreateIndex
CREATE INDEX "idx_raza_clinica_especie" ON "raza"("clinica_id", "especie_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_esquema_vacunacion_clinica_especie" ON "esquema_vacunacion"("clinica_id", "especie_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_esquema_dosis_esquema_codigo" ON "esquema_dosis"("esquema_id", "codigo");

-- CreateIndex
CREATE INDEX "idx_esquema_dosis_clinica" ON "esquema_dosis"("clinica_id");

-- AddForeignKey
ALTER TABLE "raza" ADD CONSTRAINT "raza_especie_id_fkey" FOREIGN KEY ("especie_id") REFERENCES "especie"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "esquema_vacunacion" ADD CONSTRAINT "esquema_vacunacion_especie_id_fkey" FOREIGN KEY ("especie_id") REFERENCES "especie"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "esquema_dosis" ADD CONSTRAINT "esquema_dosis_esquema_id_fkey" FOREIGN KEY ("esquema_id") REFERENCES "esquema_vacunacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- SQL manual: lo que Prisma no genera ----------------------------------------------------------

-- Una raza es única por clínica y especie sin distinguir mayúsculas (plan: UNIQUE(clinica_id,
-- especie_id, lower(nombre))). Cuenta también las razas inactivas: se reactivan, no se repiten.
CREATE UNIQUE INDEX "uq_raza_clinica_especie_nombre" ON "raza"("clinica_id", "especie_id", lower("nombre"));

-- Código de especie: letras mayúsculas y guion bajo, de 3 a 20 caracteres.
ALTER TABLE "especie" ADD CONSTRAINT "especie_codigo_formato_check" CHECK ("codigo" ~ '^[A-Z_]{3,20}$');

-- Versiones desde 1 (control de concurrencia).
ALTER TABLE "especie" ADD CONSTRAINT "especie_version_check" CHECK ("version" >= 1);
ALTER TABLE "raza" ADD CONSTRAINT "raza_version_check" CHECK ("version" >= 1);
ALTER TABLE "esquema_vacunacion" ADD CONSTRAINT "esquema_vacunacion_version_check" CHECK ("version" >= 1);

-- Dosis: edad mínima desde 0 semanas; intervalo nulo (última dosis) o de al menos 1 día.
ALTER TABLE "esquema_dosis" ADD CONSTRAINT "esquema_dosis_edad_minima_check" CHECK ("edad_minima_semanas" >= 0);
ALTER TABLE "esquema_dosis" ADD CONSTRAINT "esquema_dosis_intervalo_check" CHECK ("intervalo_dias" IS NULL OR "intervalo_dias" >= 1);
ALTER TABLE "esquema_dosis" ADD CONSTRAINT "esquema_dosis_orden_check" CHECK ("orden" >= 1);
