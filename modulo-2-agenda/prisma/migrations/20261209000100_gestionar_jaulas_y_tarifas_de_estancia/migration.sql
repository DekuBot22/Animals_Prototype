-- Feature M2-002
CREATE TABLE "jaula" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "tamano_maximo" TEXT NOT NULL,
    "tarifa_noche" DECIMAL(12,2) NOT NULL,
    "categoria_impuesto" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVA',
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID NOT NULL,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "jaula_pkey" PRIMARY KEY ("clinica_id", "id"),
    CONSTRAINT "jaula_codigo_formato_chk" CHECK ("codigo" ~ '^[A-Z0-9-]{2,10}$'),
    CONSTRAINT "jaula_area_chk" CHECK ("area" IN ('GENERAL', 'AISLAMIENTO', 'UCI')),
    CONSTRAINT "jaula_tamano_chk" CHECK ("tamano_maximo" IN ('PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE')),
    CONSTRAINT "jaula_tarifa_chk" CHECK ("tarifa_noche" >= 0),
    CONSTRAINT "jaula_categoria_chk" CHECK ("categoria_impuesto" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO')),
    CONSTRAINT "jaula_estado_chk" CHECK ("estado" IN ('ACTIVA', 'FUERA_DE_SERVICIO', 'ARCHIVADA')),
    CONSTRAINT "jaula_version_chk" CHECK ("version" >= 1)
);

CREATE TABLE "jaula_tarifa_historial" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "jaula_id" UUID NOT NULL,
    "tarifa_anterior" DECIMAL(12,2) NOT NULL,
    "tarifa_nueva" DECIMAL(12,2) NOT NULL,
    "categoria_anterior" TEXT NOT NULL,
    "categoria_nueva" TEXT NOT NULL,
    "cambiado_por" UUID NOT NULL,
    "cambiado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "jaula_tarifa_historial_pkey" PRIMARY KEY ("clinica_id", "id"),
    CONSTRAINT "jaula_tarifa_historial_tarifas_chk" CHECK ("tarifa_anterior" >= 0 AND "tarifa_nueva" >= 0),
    CONSTRAINT "jaula_tarifa_historial_categorias_chk" CHECK (
        "categoria_anterior" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO')
        AND "categoria_nueva" IN ('GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO')
    ),
    CONSTRAINT "jaula_tarifa_historial_clinica_id_jaula_id_fkey"
        FOREIGN KEY ("clinica_id", "jaula_id") REFERENCES "jaula"("clinica_id", "id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "jaula_codigo_activo_uq"
    ON "jaula" ("clinica_id", "sede_id", "codigo") WHERE "estado" <> 'ARCHIVADA';
CREATE INDEX "idx_jaula_clinica_sede" ON "jaula" ("clinica_id", "sede_id");
CREATE INDEX "idx_jaula_tarifa_historial_jaula"
    ON "jaula_tarifa_historial" ("clinica_id", "jaula_id", "cambiado_en" DESC);
