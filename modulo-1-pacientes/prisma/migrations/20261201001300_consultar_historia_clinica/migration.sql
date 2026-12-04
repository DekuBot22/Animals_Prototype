-- Feature M1-013
-- Historia clínica (contexto `clinica`): proyección de solo lectura, NO crea tablas. Escrita a mano.
-- Solo agrega los índices con los que la primera página de la línea de tiempo (NFR-001, p95 < 400 ms
-- con 200 atenciones) sale sin ordenar: por clínica y mascota, de la fecha más reciente a la más
-- antigua, y solo de lo definitivo (atenciones FINALIZADAS y recetas EMITIDAS; un borrador nunca
-- entra, FR-004). Son índices parciales o con orden descendente, que Prisma no declara en
-- `schema.prisma` (como el índice parcial de la cita en M1-009). Los consentimientos se leen por su
-- atención (`idx_consentimiento_atencion` y `idx_atencion_historia`).

-- CreateIndex
CREATE INDEX "idx_atencion_historia" ON "atencion"("clinica_id", "mascota_id", "finalizada_en" DESC, "id" DESC) WHERE "estado" = 'FINALIZADA';

-- CreateIndex
CREATE INDEX "idx_vacuna_aplicada_historia" ON "vacuna_aplicada"("clinica_id", "mascota_id", "aplicada_en" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "idx_receta_historia" ON "receta"("clinica_id", "mascota_id", "emitida_en" DESC, "id" DESC) WHERE "estado" = 'EMITIDA';
