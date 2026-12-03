### Especificación del caso de prueba: Registrar servicios e insumos aplicados (M1-010)
**Creado**: 2026-12-01  **Enlace a spec/plan**: [spec](../1-functional/registrar_servicios_e_insumos_aplicados.md) · [plan](../2-technical/plan.md)  **Estado**: En proceso (automático ejecutado con dobles en memoria; falta PostgreSQL y RabbitMQ reales)

#### Resumen de la prueba

**ID del caso**: TC-010-RegistrarServiciosEInsumosAplicados
**Producto y versión**: M1 Pacientes (backend NestJS y frontend React) v0.1.0
**Autor**: constructor M1
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que el veterinario agrega y quita servicios e insumos en su borrador; que el lote debe ser vigente y de la sede; que una vacuna exige dosis del esquema de la especie y guarda su próxima dosis; que al finalizar se crea una vacuna aplicada con lote y dosis y se publica `VACUNA_APLICADA` según el contrato; y que `ATENCION_FINALIZADA` lleva los insumos reales.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M1-010 | Especificación | [registrar_servicios_e_insumos_aplicados.md](../1-functional/registrar_servicios_e_insumos_aplicados.md) |
| Plan de M1-010 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato | Entre módulos | `docs/contratos-integracion.md` (raíz) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno
- Backend: `npm test`, `npm run test:e2e` (dobles en memoria, reloj fijo 2026-12-01 22:55 Bogotá). Frontend: `npm test` en `frontend/`.
- Manual (pendiente): PostgreSQL con `prisma migrate deploy`, Farmacia simulada, usuario VETERINARIO con sede.

--------------------------------------------------------------------------------

#### Casos y resultados

| # | Escenario | Resultado esperado | Prueba | Estado |
| ------ | ------ | ------ | ------ | ------ |
| 1 | Agregar servicio | Línea con `lineaId`; precio nulo hasta finalizar | e2e «Agregar servicio» | Pasa |
| 2 | Agregar insumo | Línea copia nombre, lote, unidad, facturable, precio e impuesto de M4 | e2e «Agregar insumo» | Pasa |
| 3 | Lote vencido ayer / vence hoy | `LOTE_NO_VALIDO` / se acepta | e2e + unit | Pasa |
| 4 | Existencia insuficiente | Se acepta con advertencia | e2e | Pasa |
| 5 | Vacuna con dosis `RABIA` (365 d) | Próxima dosis hoy + 365, ajustable | e2e | Pasa |
| 6 | Vacuna sin dosis / dosis de otra especie / próxima dosis no posterior a hoy | `DOSIS_REQUERIDA` / `DOSIS_NO_CORRESPONDE` / `PROXIMA_DOSIS_INVALIDA` | e2e + unit | Pasa |
| 7 | Finalizar con dos vacunas | Dos `vacuna_aplicada` y dos `VACUNA_APLICADA` (un `ATENCION_FINALIZADA`) | e2e + contrato | Pasa |
| 8 | Contrato VACUNA_APLICADA | Sobre igual al del contrato, 19 campos, opcionales nulos, offset de la zona | `test/contract/vacuna-aplicada.publicacion.spec.ts` | Pasa |
| 9 | ATENCION_FINALIZADA con insumos reales | Cumple su contrato | contrato M1-009 + contrato M1-010 | Pasa |
| 10 | Farmacia caída | Servicios siguen; insumo `FARMACIA_NO_DISPONIBLE`; se reintenta | e2e | Pasa |
| 11 | Atomicidad | Falla la vacuna o el outbox: nada se finaliza; al reintentar sale todo | e2e | Pasa |
| 12 | Carrera línea / finalización (ambos sentidos) | `ATENCION_NO_EDITABLE`, nada escrito | e2e | Pasa (simulada) |
| 13 | Autoría, rol, sede, clínica, sin token | `NO_ES_AUTOR`, `PROHIBIDO`, `SEDE_NO_PERMITIDA`, `ATENCION_NO_ENCONTRADA`, `NO_AUTENTICADO` | e2e | Pasa |
| 14 | M1-002 T010, T020, T021 (parte de atención) | Precio por tamaño, precio vigente al finalizar, archivado no se ofrece | e2e | Pasa |
| 15 | Sección en pantalla | Agregar/quitar, vacuna exige dosis, avisos, solo lectura | `ServiciosEInsumosAplicados.test.tsx` | Pasa |
| 16 | Aislamiento por clínica, índice único, CHECK, bloqueo de fila en PostgreSQL | — | integración | **No ejecutada** (sin PostgreSQL) |

#### Pendiente de verificar en un entorno real
Aplicar la migración, ejecutar la prueba de integración, publicar por RabbitMQ real y probar la sección con el navegador.
