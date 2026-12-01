-- Feature M1-004
-- Mascotas y su historial de cambios de tutor (contexto `registro`). Escrita a mano, coherente con
-- `prisma/schema.prisma`. Una mascota no se borra (el número de historia nunca se reutiliza): no
-- hay ON DELETE CASCADE. Usa `tutor` (M1-003), `especie` y `raza` (M1-001) y el contador
-- `contador_consecutivo` de la base (tipo `HISTORIA`).

-- CreateTable
CREATE TABLE "mascota" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "tutor_id" UUID NOT NULL,
    "numero_historia" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "especie_id" UUID NOT NULL,
    "raza_id" UUID,
    "sexo" TEXT NOT NULL,
    "fecha_nacimiento" DATE,
    "fecha_nacimiento_estimada" BOOLEAN NOT NULL DEFAULT false,
    "color" TEXT,
    "microchip" TEXT,
    "esterilizado" BOOLEAN NOT NULL,
    "tamano" TEXT NOT NULL,
    "peso_kg" DECIMAL(6,2),
    "alergias" TEXT,
    "condiciones_cronicas" TEXT,
    "alerta_comportamiento" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVA',
    "fecha_fallecimiento" DATE,
    "causa_fallecimiento" TEXT,
    "fallecimiento_registrado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID NOT NULL,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mascota_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mascota_sexo_chk" CHECK ("sexo" IN ('MACHO', 'HEMBRA', 'DESCONOCIDO')),
    CONSTRAINT "mascota_tamano_chk" CHECK ("tamano" IN ('PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE', 'NO_APLICA')),
    CONSTRAINT "mascota_estado_chk" CHECK ("estado" IN ('ACTIVA', 'FALLECIDA')),
    CONSTRAINT "mascota_nombre_largo_chk" CHECK (char_length("nombre") BETWEEN 1 AND 100),
    -- FR-003: microchip de 15 dígitos; peso entre 0,01 y 999,99 kg.
    CONSTRAINT "mascota_microchip_chk" CHECK ("microchip" IS NULL OR "microchip" ~ '^[0-9]{15}$'),
    CONSTRAINT "mascota_peso_chk" CHECK ("peso_kg" IS NULL OR ("peso_kg" >= 0.01 AND "peso_kg" <= 999.99)),
    -- Los datos de fallecimiento (M1-005) solo existen si la mascota falleció.
    CONSTRAINT "mascota_fallecimiento_chk" CHECK (
        "estado" = 'FALLECIDA'
        OR ("fecha_fallecimiento" IS NULL AND "causa_fallecimiento" IS NULL AND "fallecimiento_registrado_por" IS NULL)
    ),
    CONSTRAINT "mascota_version_chk" CHECK ("version" >= 1)
);

-- CreateTable
CREATE TABLE "mascota_tutor_historial" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "mascota_id" UUID NOT NULL,
    "tutor_anterior_id" UUID NOT NULL,
    "tutor_nuevo_id" UUID NOT NULL,
    "cambiado_por" UUID NOT NULL,
    "cambiado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mascota_tutor_historial_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mascota_tutor_historial_distinto_chk" CHECK ("tutor_anterior_id" <> "tutor_nuevo_id")
);

-- CreateIndex
-- SC-001 / FR-002: el 0% de los números de historia se repite dentro de una clínica.
CREATE UNIQUE INDEX "uq_mascota_clinica_historia" ON "mascota"("clinica_id", "numero_historia");

-- CreateIndex
-- FR-003: un microchip pertenece a una sola mascota de la clínica; varias mascotas sin microchip
-- (NULL) conviven porque en un índice único los nulos no se comparan entre sí.
CREATE UNIQUE INDEX "uq_mascota_clinica_microchip" ON "mascota"("clinica_id", "microchip");

-- CreateIndex
-- Mascotas de un tutor (`GET /api/tutores/{tutorId}/mascotas` y `mascotasActivas`).
CREATE INDEX "idx_mascota_clinica_tutor" ON "mascota"("clinica_id", "tutor_id");

-- CreateIndex
CREATE INDEX "idx_mascota_tutor_historial_mascota" ON "mascota_tutor_historial"("clinica_id", "mascota_id", "cambiado_en");

-- AddForeignKey
ALTER TABLE "mascota" ADD CONSTRAINT "mascota_tutor_id_fkey" FOREIGN KEY ("tutor_id") REFERENCES "tutor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mascota" ADD CONSTRAINT "mascota_especie_id_fkey" FOREIGN KEY ("especie_id") REFERENCES "especie"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mascota" ADD CONSTRAINT "mascota_raza_id_fkey" FOREIGN KEY ("raza_id") REFERENCES "raza"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mascota_tutor_historial" ADD CONSTRAINT "mascota_tutor_historial_mascota_id_fkey" FOREIGN KEY ("mascota_id") REFERENCES "mascota"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mascota_tutor_historial" ADD CONSTRAINT "mascota_tutor_historial_tutor_anterior_id_fkey" FOREIGN KEY ("tutor_anterior_id") REFERENCES "tutor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mascota_tutor_historial" ADD CONSTRAINT "mascota_tutor_historial_tutor_nuevo_id_fkey" FOREIGN KEY ("tutor_nuevo_id") REFERENCES "tutor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
