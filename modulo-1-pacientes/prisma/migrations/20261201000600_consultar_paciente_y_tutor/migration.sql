-- Feature M1-006 · Consultar paciente y tutor (S-M1-01)
-- No crea tablas: usa `mascota` (M1-004), `tutor` (M1-003), `especie` y `raza` (M1-001). Solo agrega
-- el índice de la búsqueda por mascota. Requiere `pg_trgm`, `unaccent` y `f_sin_tildes`, que crea
-- la migración 20261201000300 (M1-003).

-- CreateIndex
-- Búsqueda por nombre de la mascota, número de historia o microchip (FR-002, NFR-001): la expresión
-- DEBE ser idéntica a la que usa `PrismaPacienteBusquedaRepository` para que el planificador use el
-- índice. La parte del tutor usa `idx_tutor_busqueda_trgm` (M1-003); las dos se combinan con OR.
CREATE INDEX "idx_mascota_busqueda_trgm" ON "mascota"
    USING GIN (lower(f_sin_tildes("nombre" || ' ' || "numero_historia" || ' ' || coalesce("microchip", ''))) gin_trgm_ops);
