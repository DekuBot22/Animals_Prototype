-- Feature BASE
-- Tablas base de M0 (plan-tecnico-base.md, T010): clinica, sede, usuario, usuario_sede.

-- CreateTable
CREATE TABLE "clinica" (
    "id" UUID NOT NULL,
    "nombre_comercial" TEXT NOT NULL,
    "razon_social" TEXT NOT NULL,
    "nit" TEXT NOT NULL,
    "zona_horaria" TEXT NOT NULL DEFAULT 'America/Bogota',
    "plan" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "motivo_suspension" TEXT,
    "telefono" TEXT,
    "direccion" TEXT,
    "ciudad" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por" UUID,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID,

    CONSTRAINT "clinica_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sede" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "direccion" TEXT,
    "ciudad" TEXT,
    "telefono" TEXT,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por" UUID,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID,

    CONSTRAINT "sede_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuario" (
    "id" UUID NOT NULL,
    "clinica_id" UUID,
    "email" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "contrasena_hash" TEXT NOT NULL,
    "roles" TEXT[],
    "tarjeta_profesional" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "debe_cambiar_contrasena" BOOLEAN NOT NULL DEFAULT true,
    "intentos_fallidos" INTEGER NOT NULL DEFAULT 0,
    "bloqueado_hasta" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creado_por" UUID,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID,

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuario_sede" (
    "usuario_id" UUID NOT NULL,
    "sede_id" UUID NOT NULL,

    CONSTRAINT "usuario_sede_pkey" PRIMARY KEY ("usuario_id","sede_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "clinica_nit_key" ON "clinica"("nit");

-- CreateIndex
CREATE INDEX "sede_clinica_id_idx" ON "sede"("clinica_id");

-- CreateIndex
CREATE UNIQUE INDEX "usuario_email_key" ON "usuario"("email");

-- CreateIndex
CREATE INDEX "usuario_clinica_id_idx" ON "usuario"("clinica_id");

-- CreateIndex
CREATE INDEX "usuario_sede_sede_id_idx" ON "usuario_sede"("sede_id");

-- AddForeignKey
ALTER TABLE "sede" ADD CONSTRAINT "sede_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinica"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinica"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_sede" ADD CONSTRAINT "usuario_sede_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_sede" ADD CONSTRAINT "usuario_sede_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "sede"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Restricciones que Prisma no genera (SQL manual).
ALTER TABLE "clinica" ADD CONSTRAINT "clinica_plan_check" CHECK ("plan" IN ('BASICO', 'PRO'));
ALTER TABLE "clinica" ADD CONSTRAINT "clinica_estado_check" CHECK ("estado" IN ('ACTIVA', 'SUSPENDIDA'));

-- El nombre de la sede es único por clínica sin distinguir mayúsculas.
CREATE UNIQUE INDEX "sede_clinica_id_nombre_lower_key" ON "sede"("clinica_id", lower("nombre"));

-- El correo se guarda siempre en minúsculas y sin espacios: `usuario_email_key` equivale a
-- UNIQUE(lower(email)) en toda la plataforma.
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_email_normalizado_check" CHECK ("email" = lower(btrim("email")));
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_roles_check" CHECK (
    cardinality("roles") >= 1
    AND "roles" <@ ARRAY['SUPERADMIN', 'ADMIN_CLINICA', 'RECEPCIONISTA', 'VETERINARIO', 'CAJERO', 'AUX_FARMACIA']::TEXT[]
);
-- Solo el SUPERADMIN no pertenece a una clínica.
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_clinica_check" CHECK ("clinica_id" IS NOT NULL OR 'SUPERADMIN' = ANY("roles"));
-- La tarjeta profesional es obligatoria para el rol VETERINARIO.
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_tarjeta_profesional_check" CHECK (NOT ('VETERINARIO' = ANY("roles")) OR "tarjeta_profesional" IS NOT NULL);
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_intentos_check" CHECK ("intentos_fallidos" >= 0);
