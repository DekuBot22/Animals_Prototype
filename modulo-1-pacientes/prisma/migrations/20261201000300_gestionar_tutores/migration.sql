-- Feature M1-003
-- Tutores (contexto `registro`) y su búsqueda sin tildes ni mayúsculas. Escrita a mano, coherente
-- con `prisma/schema.prisma`. Un tutor no se borra (BR-002 de la spec): no hay ON DELETE CASCADE.

-- Extensiones de la búsqueda (T019): `unaccent` quita tildes; `pg_trgm` permite el índice GIN para
-- `LIKE '%texto%'`. Requieren un rol con permiso de CREATE EXTENSION (o que ya estén instaladas).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- `unaccent(text)` es STABLE y no puede ir en un índice; esta envoltura fija el diccionario y se
-- declara IMMUTABLE (técnica estándar). `STRICT`: con nulo devuelve nulo.
CREATE OR REPLACE FUNCTION f_sin_tildes(text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
    AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

-- CreateTable
CREATE TABLE "tutor" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "tipo_documento" TEXT NOT NULL,
    "numero_documento" TEXT NOT NULL,
    "nombres" TEXT NOT NULL,
    "apellidos" TEXT,
    "email" TEXT,
    "telefono" TEXT,
    "direccion" TEXT,
    "ciudad" TEXT,
    "acepta_recordatorios" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_por" UUID NOT NULL,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutor_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tutor_tipo_documento_chk" CHECK ("tipo_documento" IN ('CC', 'CE', 'NIT', 'PASAPORTE', 'PPT')),
    -- FR-002: CC de 5 a 10 dígitos; NIT de 9 o 10 dígitos; CE, PASAPORTE y PPT de 4 a 20 letras o dígitos en mayúsculas.
    CONSTRAINT "tutor_numero_documento_chk" CHECK (
        ("tipo_documento" = 'CC' AND "numero_documento" ~ '^[0-9]{5,10}$')
        OR ("tipo_documento" = 'NIT' AND "numero_documento" ~ '^[0-9]{9,10}$')
        OR ("tipo_documento" IN ('CE', 'PASAPORTE', 'PPT') AND "numero_documento" ~ '^[A-Z0-9]{4,20}$')
    ),
    CONSTRAINT "tutor_nombres_largo_chk" CHECK (char_length("nombres") BETWEEN 1 AND 150),
    -- Un NIT lleva solo la razón social (sin apellidos); los demás tipos exigen apellidos.
    CONSTRAINT "tutor_apellidos_chk" CHECK (
        ("tipo_documento" = 'NIT' AND "apellidos" IS NULL)
        OR ("tipo_documento" <> 'NIT' AND "apellidos" IS NOT NULL AND char_length("apellidos") BETWEEN 1 AND 150)
    ),
    CONSTRAINT "tutor_telefono_chk" CHECK ("telefono" IS NULL OR "telefono" ~ '^[0-9]{7,15}$'),
    CONSTRAINT "tutor_email_chk" CHECK ("email" IS NULL OR ("email" ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' AND char_length("email") <= 254)),
    CONSTRAINT "tutor_version_chk" CHECK ("version" >= 1)
);

-- CreateIndex
-- SC-001: el 0% de las clínicas tiene dos tutores con el mismo documento.
CREATE UNIQUE INDEX "uq_tutor_clinica_documento" ON "tutor"("clinica_id", "tipo_documento", "numero_documento");

-- CreateIndex
-- Búsqueda por nombre, apellido o documento (FR-005, NFR-002): la expresión DEBE ser idéntica a la
-- que usa `PrismaTutorRepository.buscarPorTexto` para que el planificador use el índice.
CREATE INDEX "idx_tutor_busqueda_trgm" ON "tutor"
    USING GIN (lower(f_sin_tildes("nombres" || ' ' || coalesce("apellidos", '') || ' ' || "numero_documento")) gin_trgm_ops);
