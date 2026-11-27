-- Feature M0-001
-- Tablas de Iniciar sesión: sesion_sso y codigo_autorizacion (plan, T002).

-- CreateTable
CREATE TABLE "sesion_sso" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "clinica_id" UUID,
    "creada_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "revocada_en" TIMESTAMPTZ(6),

    CONSTRAINT "sesion_sso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "codigo_autorizacion" (
    "codigo_hash" TEXT NOT NULL,
    "usuario_id" UUID NOT NULL,
    "clinica_id" UUID,
    "volver_a" TEXT NOT NULL,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "usado_en" TIMESTAMPTZ(6),

    CONSTRAINT "codigo_autorizacion_pkey" PRIMARY KEY ("codigo_hash")
);

-- CreateIndex
CREATE INDEX "sesion_sso_usuario_id_idx" ON "sesion_sso"("usuario_id");

-- CreateIndex
CREATE INDEX "sesion_sso_clinica_id_idx" ON "sesion_sso"("clinica_id");

-- CreateIndex
CREATE INDEX "codigo_autorizacion_usuario_id_idx" ON "codigo_autorizacion"("usuario_id");

-- CreateIndex
CREATE INDEX "codigo_autorizacion_clinica_id_idx" ON "codigo_autorizacion"("clinica_id");

-- AddForeignKey
ALTER TABLE "sesion_sso" ADD CONSTRAINT "sesion_sso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesion_sso" ADD CONSTRAINT "sesion_sso_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinica"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "codigo_autorizacion" ADD CONSTRAINT "codigo_autorizacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "codigo_autorizacion" ADD CONSTRAINT "codigo_autorizacion_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinica"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- El código se guarda como SHA-256 en hexadecimal (64 caracteres).
ALTER TABLE "codigo_autorizacion" ADD CONSTRAINT "codigo_autorizacion_hash_check" CHECK (char_length("codigo_hash") = 64);
