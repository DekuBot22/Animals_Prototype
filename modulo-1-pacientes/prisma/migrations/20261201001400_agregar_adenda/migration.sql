-- Feature M1-014
-- Adendas a atenciones finalizadas (contexto `clinica`). Escrita a mano, coherente con
-- `prisma/schema.prisma`. Usa `atencion` (M1-009). Una adenda es inmutable (FR-003): solo se inserta y
-- se lee; un disparador rechaza UPDATE y DELETE para que ni un acceso directo la cambie (NFR-001,
-- auditabilidad). `creada_en` la pone la base con now() (FR-002). La llave foránea es RESTRICT: una
-- atención con adendas no se borra. Que la atención esté FINALIZADA lo valida el caso de uso (una
-- finalizada ya no vuelve a borrador).

-- CreateTable
CREATE TABLE "adenda" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "atencion_id" UUID NOT NULL,
    "texto" TEXT NOT NULL,
    "autor_id" UUID NOT NULL,
    "autor_nombre" TEXT NOT NULL,
    "creada_en" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),

    CONSTRAINT "adenda_pkey" PRIMARY KEY ("id"),
    -- FR-001: de 10 a 2000 caracteres, sin contar los espacios de los extremos.
    CONSTRAINT "adenda_texto_chk" CHECK (char_length(btrim("texto")) BETWEEN 10 AND 2000),
    CONSTRAINT "adenda_autor_nombre_chk" CHECK (btrim("autor_nombre") <> '')
);

-- CreateIndex
-- Las adendas de una atención (la historia clínica las trae por lote de atenciones).
CREATE INDEX "idx_adenda_atencion" ON "adenda"("clinica_id", "atencion_id", "creada_en");

-- AddForeignKey
ALTER TABLE "adenda" ADD CONSTRAINT "adenda_atencion_id_fkey" FOREIGN KEY ("atencion_id") REFERENCES "atencion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FR-003: una adenda guardada no se edita ni se borra.
CREATE FUNCTION "f_adenda_inmutable"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Una adenda no se edita ni se borra';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "adenda_inmutable"
    BEFORE UPDATE OR DELETE ON "adenda"
    FOR EACH ROW EXECUTE FUNCTION "f_adenda_inmutable"();
