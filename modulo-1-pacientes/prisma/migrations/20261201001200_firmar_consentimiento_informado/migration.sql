-- Feature M1-012
-- Consentimientos informados firmados (contexto `clinica`). Escrita a mano, coherente con
-- `prisma/schema.prisma`. Usa `atencion` (M1-009). Un consentimiento firmado no se modifica ni se
-- borra (FR-003): solo se inserta y se lee; la única forma de que desaparezca es que se descarte el
-- borrador de su atención (ON DELETE CASCADE: solo se descarta un BORRADOR). `servicio_linea_id` es
-- una referencia a `atencion_servicio` SIN llave foránea: quitar la línea del borrador después de
-- firmar no debe tocar ni bloquear un consentimiento firmado. No hay otra clave única que el `id`: una
-- atención puede tener varios consentimientos (uno por tipo, o uno nuevo que corrige un error).

-- CreateTable
CREATE TABLE "consentimiento" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "atencion_id" UUID NOT NULL,
    "servicio_linea_id" UUID,
    "tipo" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "firmante_nombre" TEXT NOT NULL,
    "firmante_tipo_documento" TEXT NOT NULL,
    "firmante_numero_documento" TEXT NOT NULL,
    "firmante_tipo" TEXT NOT NULL,
    "relacion_con_tutor" TEXT,
    "firma_png" BYTEA NOT NULL,
    "firmado_en" TIMESTAMPTZ(6) NOT NULL,
    "registrado_por" UUID NOT NULL,

    CONSTRAINT "consentimiento_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "consentimiento_tipo_chk" CHECK ("tipo" IN ('CIRUGIA', 'ANESTESIA', 'EUTANASIA', 'OTRO')),
    CONSTRAINT "consentimiento_firmante_tipo_chk" CHECK ("firmante_tipo" IN ('TUTOR', 'AUTORIZADO')),
    -- La relación con el tutor solo la lleva una persona autorizada.
    CONSTRAINT "consentimiento_relacion_chk" CHECK ("relacion_con_tutor" IS NULL OR "firmante_tipo" = 'AUTORIZADO'),
    CONSTRAINT "consentimiento_textos_chk" CHECK (
        btrim("texto") <> '' AND btrim("firmante_nombre") <> ''
        AND btrim("firmante_tipo_documento") <> '' AND btrim("firmante_numero_documento") <> ''
    ),
    -- FR-001: la firma es un PNG (cabecera de 8 bytes) de hasta 200 KB (200 x 1024 bytes).
    CONSTRAINT "consentimiento_firma_chk" CHECK (
        octet_length("firma_png") BETWEEN 1 AND 204800
        AND substring("firma_png" FROM 1 FOR 8) = '\x89504e470d0a1a0a'::bytea
    )
);

-- CreateIndex
-- Los consentimientos de una atención (detalle de la atención y regla de finalización).
CREATE INDEX "idx_consentimiento_atencion" ON "consentimiento"("clinica_id", "atencion_id", "firmado_en");

-- AddForeignKey
-- Solo un borrador se descarta: sus consentimientos se van con él.
ALTER TABLE "consentimiento" ADD CONSTRAINT "consentimiento_atencion_id_fkey" FOREIGN KEY ("atencion_id") REFERENCES "atencion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
