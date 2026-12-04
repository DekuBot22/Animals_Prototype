-- Feature M4-001
-- Proveedores (contexto `catalogo`). Escrita a mano, coherente con `prisma/schema.prisma`. Un
-- proveedor no se borra (se inactiva): no hay ON DELETE CASCADE. Los CHECK repiten las reglas del
-- dominio como última defensa; el dígito de verificación (módulo 11) solo lo valida el dominio.

-- CreateTable
CREATE TABLE "proveedor" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "nit" TEXT NOT NULL,
    "digito_verificacion" TEXT NOT NULL,
    "razon_social" TEXT NOT NULL,
    "contacto" TEXT,
    "email" TEXT,
    "telefono" TEXT,
    "direccion" TEXT,
    "ciudad" TEXT,
    "dias_entrega" INTEGER,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID NOT NULL,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proveedor_pkey" PRIMARY KEY ("id"),
    -- Caso límite 2: el NIT se guarda sin puntos (solo dígitos) y su dígito de verificación aparte.
    CONSTRAINT "proveedor_nit_chk" CHECK ("nit" ~ '^[0-9]{5,15}$'),
    CONSTRAINT "proveedor_digito_verificacion_chk" CHECK ("digito_verificacion" ~ '^[0-9]$'),
    CONSTRAINT "proveedor_razon_social_largo_chk" CHECK (char_length("razon_social") BETWEEN 1 AND 200),
    CONSTRAINT "proveedor_contacto_largo_chk" CHECK ("contacto" IS NULL OR char_length("contacto") BETWEEN 1 AND 150),
    CONSTRAINT "proveedor_email_chk" CHECK ("email" IS NULL OR ("email" ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' AND char_length("email") <= 254)),
    CONSTRAINT "proveedor_telefono_chk" CHECK ("telefono" IS NULL OR "telefono" ~ '^[0-9]{7,15}$'),
    CONSTRAINT "proveedor_direccion_largo_chk" CHECK ("direccion" IS NULL OR char_length("direccion") BETWEEN 1 AND 200),
    CONSTRAINT "proveedor_ciudad_largo_chk" CHECK ("ciudad" IS NULL OR char_length("ciudad") BETWEEN 1 AND 100),
    CONSTRAINT "proveedor_dias_entrega_chk" CHECK ("dias_entrega" IS NULL OR "dias_entrega" BETWEEN 0 AND 365),
    CONSTRAINT "proveedor_version_chk" CHECK ("version" >= 1)
);

-- CreateIndex
-- SC-001: el 0% de las clínicas tiene dos proveedores con el mismo NIT.
CREATE UNIQUE INDEX "uq_proveedor_clinica_nit" ON "proveedor"("clinica_id", "nit");

-- CreateIndex
-- La lista por clínica, filtrada por estado y ordenada por razón social.
CREATE INDEX "idx_proveedor_clinica_activo_razon" ON "proveedor"("clinica_id", "activo", "razon_social");
