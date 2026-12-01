-- Feature M1-005 · Registrar fallecimiento
-- No crea tablas: usa `mascota` (M1-004) y `outbox_evento` (base). Agrega el instante del registro
-- (FR-004: quién y cuándo) y completa los CHECK de los datos de fallecimiento.

-- AlterTable
ALTER TABLE "mascota" ADD COLUMN "fallecimiento_registrado_en" TIMESTAMPTZ(6);

-- Los datos de fallecimiento solo existen si la mascota falleció (ahora con el instante del registro),
-- y la fecha no puede ser anterior al nacimiento. (Que no sea futura depende del día y de la zona
-- de la clínica: la valida el dominio.)
ALTER TABLE "mascota" DROP CONSTRAINT "mascota_fallecimiento_chk";
ALTER TABLE "mascota" ADD CONSTRAINT "mascota_fallecimiento_chk" CHECK (
    "estado" = 'FALLECIDA'
    OR (
        "fecha_fallecimiento" IS NULL
        AND "causa_fallecimiento" IS NULL
        AND "fallecimiento_registrado_por" IS NULL
        AND "fallecimiento_registrado_en" IS NULL
    )
);
ALTER TABLE "mascota" ADD CONSTRAINT "mascota_fecha_fallecimiento_chk" CHECK (
    "fecha_fallecimiento" IS NULL
    OR "fecha_nacimiento" IS NULL
    OR "fecha_fallecimiento" >= "fecha_nacimiento"
);
ALTER TABLE "mascota" ADD CONSTRAINT "mascota_causa_fallecimiento_largo_chk" CHECK (
    "causa_fallecimiento" IS NULL OR char_length("causa_fallecimiento") <= 500
);
