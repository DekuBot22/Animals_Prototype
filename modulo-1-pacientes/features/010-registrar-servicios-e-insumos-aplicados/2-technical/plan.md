# Implementation Plan: Registrar servicios e insumos aplicados

**Date**: 2026-11-26  
**Spec**: [registrar_servicios_e_insumos_aplicados.md](../1-functional/registrar_servicios_e_insumos_aplicados.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `clinica` · **Feature**: `M1-010` · **Tipo**: Inclusión «include» de otro caso de uso (parte de su pantalla) · **Fase global**: 2  
**Depende de**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md), [M1-008 Consultar productos y existencias (M4)](../../008-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md), [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md), [M1-007 Consultar catálogo de servicios](../../007-consultar-catalogo-de-servicios/1-functional/consultar_catalogo_de_servicios.md)  

## Summary

Incluida en toda atención: el veterinario agrega los servicios del catálogo y los insumos usados (producto y lote consultados a M4 por M1-008). Si el insumo es una vacuna, pide la dosis del esquema y propone la próxima. Al finalizar la atención crea las vacunas aplicadas y publica `VACUNA_APLICADA` por cada una.

- Expone 4 endpoint(s) REST propios con guard de rol y de sede.
- Publica `VACUNA_APLICADA` por outbox en la misma transacción del cambio.
- Crea las tablas `vacuna_aplicada`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `pacientes`; crea `vacuna_aplicada`; usa `atencion`, `atencion_servicio`, `atencion_insumo`, `servicio`, `esquema_dosis`, `tutor`, `outbox_evento`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: El identificador de cada línea es la clave con la que M3 y M4 evitan procesar dos veces la misma línea. — *técnico*: `lineaId` como clave de idempotencia. La próxima dosis registrada no cambia si después se modifica el esquema (M1-001).  
**Scale/Scope**: 4 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 1 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/010-registrar-servicios-e-insumos-aplicados/
├── 1-functional/registrar_servicios_e_insumos_aplicados.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-VACUNA_APLICADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-010-registrar-servicios-e-insumos-aplicados.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── clinica/
│   │       ├── linea-servicio.ts
│   │       ├── linea-insumo.ts
│   │       └── vacuna-aplicada.ts
│   ├── errors/
│   │   ├── linea-no-encontrada.error.ts
│   │   ├── lote-no-valido.error.ts
│   │   ├── dosis-requerida.error.ts
│   │   ├── dosis-no-corresponde.error.ts
│   │   └── proxima-dosis-invalida.error.ts
│   └── ports/
│       ├── in/
│       │   └── clinica/
│       │       └── registrar-servicios-e-insumos-aplicados.use-case.ts
│       └── out/
│           └── clinica/
│               └── vacuna-aplicada.repository.port.ts
├── application/
│   └── services/
│       └── clinica/
│           └── registrar-servicios-e-insumos-aplicados.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── clinica/
    │   │           └── registrar-servicios-e-insumos-aplicados.controller.ts
    │   └── out/
    │       ├── persistence/
    │       │   └── clinica/
    │       │       └── prisma-vacuna-aplicada.repository.ts
    │       └── messaging/   # usa el OutboxRepository y el relevo de la base
    └── config/
        └── clinica.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_registrar_servicios_e_insumos_aplicados/
        └── migration.sql

test/
├── unit/
│   └── clinica/
│       └── registrar-servicios-e-insumos-aplicados.service.spec.ts
├── e2e/
│   └── registrar-servicios-e-insumos-aplicados.e2e-spec.ts
├── integration/
│   └── clinica/
│       └── registrar-servicios-e-insumos-aplicados.repository.spec.ts
└── contract/
    └── vacuna-aplicada.publicacion.contract-spec.ts

frontend/
└── src/
    └── pages/
        └── clinica/
            └── components/
                └── RegistrarServiciosEInsumosAplicados.tsx   # dentro de RegistrarAtencionClinicaPage
```

**Structure Decision**: Inclusión en M1-009: siempre ocurre dentro del flujo del caso base; agrega endpoints y una sección de su pantalla. Todo archivo nuevo empieza con `// Feature M1-010`.

## Modelo de datos

### `vacuna_aplicada` — Vacunas aplicadas (se crean al finalizar)

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `aplicacionId` |
| clinica_id, sede_id, mascota_id, atencion_id | uuid |  |
| insumo_linea_id | uuid | UNIQUE |
| producto_id, nombre_vacuna, lote_id, codigo_lote |  |  |
| dosis_codigo, dosis_nombre | text |  |
| aplicada_en | timestamptz |  |
| proxima_dosis_fecha | date |  |
| veterinario_id, veterinario_nombre |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `atencion` (de M1-009), `atencion_servicio` (de M1-009), `atencion_insumo` (de M1-009), `servicio` (de M1-002), `esquema_dosis` (de M1-001), `tutor` (de M1-003), `outbox_evento` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/atenciones/{atencionId}/servicios` | VETERINARIO | No |
| `DELETE /api/atenciones/{atencionId}/servicios/{lineaId}` | VETERINARIO | No |
| `POST /api/atenciones/{atencionId}/insumos` | VETERINARIO | Sí |
| `DELETE /api/atenciones/{atencionId}/insumos/{lineaId}` | VETERINARIO | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/atenciones/{atencionId}/servicios` — Agrega servicio

**Roles**: `VETERINARIO` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| servicioId | uuid | Sí |  |
| cantidad | int | Sí | >= 1 |

**Respuesta**: 201 `{ lineaId }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 409 | `ATENCION_NO_EDITABLE` | La atención ya está finalizada; use una adenda. |
| 403 | `NO_ES_AUTOR` | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| 404 | `SERVICIO_NO_ENCONTRADO` | El servicio no existe o está archivado. |

### `DELETE /api/atenciones/{atencionId}/servicios/{lineaId}` — Quita servicio

**Roles**: `VETERINARIO` · **Historia**: US1

**Respuesta**: 204

| HTTP | codigoError | Cuándo |
|---|---|---|
| 409 | `ATENCION_NO_EDITABLE` | La atención ya está finalizada; use una adenda. |
| 403 | `NO_ES_AUTOR` | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| 404 | `LINEA_NO_ENCONTRADA` | La línea no existe en la atención. |

### `POST /api/atenciones/{atencionId}/insumos` — Agrega insumo o vacuna

**Roles**: `VETERINARIO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| productoId | uuid | Sí |  |
| loteId | uuid | Si el producto maneja lote | Ausente o null si el producto no maneja lote (corrección de 2026-12-04; ver `3-implementation/implementacion.md`, sección 5) |
| cantidad | decimal | Sí | > 0, máx. 2 decimales |
| dosisCodigo | string | Si es vacuna |  |
| proximaDosisFecha | date | No | Si se omite, se propone |

**Respuesta**: 201 `{ lineaId, advertencias: ["EXISTENCIA_INSUFICIENTE"]? , proximaDosisFecha? }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 409 | `ATENCION_NO_EDITABLE` | La atención ya está finalizada; use una adenda. |
| 403 | `NO_ES_AUTOR` | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en Farmacia. |
| 409 | `LOTE_NO_VALIDO` | El lote no pertenece al producto, no está en la sede o está vencido. |
| 400 | `DOSIS_REQUERIDA` | Una vacuna necesita la dosis del esquema que se aplica. |
| 409 | `DOSIS_NO_CORRESPONDE` | La dosis no pertenece al esquema de la especie de la mascota. |
| 400 | `PROXIMA_DOSIS_INVALIDA` | La próxima dosis debe ser posterior a hoy. |
| 424 | `FARMACIA_NO_DISPONIBLE` | Farmacia no respondió a tiempo. Intente de nuevo en unos segundos. |

### `DELETE /api/atenciones/{atencionId}/insumos/{lineaId}` — Quita insumo

**Roles**: `VETERINARIO` · **Historia**: US1

**Respuesta**: 204

| HTTP | codigoError | Cuándo |
|---|---|---|
| 409 | `ATENCION_NO_EDITABLE` | La atención ya está finalizada; use una adenda. |
| 403 | `NO_ES_AUTOR` | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| 404 | `LINEA_NO_ENCONTRADA` | La línea no existe en la atención. |

## Mensajería

- **Publica** `VACUNA_APLICADA` con routing key `pacientes.vacuna.aplicada` en `veterinaria.events`, escrito en `outbox_evento` dentro de la transacción; lo consumen `M2-016` (`agenda.vacuna-aplicada`). Esquema y ejemplo: [contracts/evento-VACUNA_APLICADA.md](contracts/evento-VACUNA_APLICADA.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `ATENCION_NO_EDITABLE` | 409 | La atención ya está finalizada; use una adenda. |
| `DOSIS_NO_CORRESPONDE` | 409 | La dosis no pertenece al esquema de la especie de la mascota. |
| `DOSIS_REQUERIDA` | 400 | Una vacuna necesita la dosis del esquema que se aplica. |
| `FARMACIA_NO_DISPONIBLE` | 424 | Farmacia no respondió a tiempo. Intente de nuevo en unos segundos. |
| `LINEA_NO_ENCONTRADA` | 404 | La línea no existe en la atención. |
| `LOTE_NO_VALIDO` | 409 | El lote no pertenece al producto, no está en la sede o está vencido. |
| `NO_ES_AUTOR` | 403 | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| `PRODUCTO_NO_ENCONTRADO` | 404 | El producto no existe en Farmacia. |
| `PROXIMA_DOSIS_INVALIDA` | 400 | La próxima dosis debe ser posterior a hoy. |
| `SERVICIO_NO_ENCONTRADO` | 404 | El servicio no existe o está archivado. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-010-registrar-servicios-e-insumos-aplicados` desde `develop` (no hecha: esta sesión no usa git; la rama la crea el usuario)
- [x] T002 Migración Prisma `<fecha>_registrar_servicios_e_insumos_aplicados` con `vacuna_aplicada` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/clinica/registrar-servicios-e-insumos-aplicados.repository.spec.ts` («la tabla vacuna_aplicada existe con su índice único (clinica_id, insumo_linea_id) y los CHECK de lote y dosis»).
- [x] T003 Registrar en `src/infrastructure/config/clinica.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 Registrar `VACUNA_APLICADA` (routing `pacientes.vacuna.aplicada`) en el catálogo de eventos del relevo del outbox

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/clinica/`: `LineaServicio`, `LineaInsumo`, `VacunaAplicada` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `LINEA_NO_ENCONTRADA` → 404, `LOTE_NO_VALIDO` → 409, `DOSIS_REQUERIDA` → 400, `DOSIS_NO_CORRESPONDE` → 409, `PROXIMA_DOSIS_INVALIDA` → 400. Reutiliza `ATENCION_NO_EDITABLE` (M1-009), `NO_ES_AUTOR` (M1-009), `SERVICIO_NO_ENCONTRADO` (M1-002), `PRODUCTO_NO_ENCONTRADO` (M1-008)
- [x] T007 Puerto de entrada `RegistrarServiciosEInsumosAplicadosUseCase` y puertos de salida (acceso a datos de `vacuna_aplicada`)
- [x] T008 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. El filtro por clínica está cubierto por arquitectura. `test/integration/clinica/registrar-servicios-e-insumos-aplicados.repository.spec.ts` verificó la estructura y los CHECK con PostgreSQL 16 real el 8-dic-2026. Cierre 2: escrita la prueba de aislamiento con dos clínicas (6 casos, bloque «aislamiento entre clínicas de lo aplicado»). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).
- [x] T009 Mapeador `SobreEvento<VacunaAplicadaDatos>` con los campos del contrato (importes como texto, fechas con offset, `zonaHoraria` del token) y escritura en `outbox_evento`

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario agrega servicios e insumos (Prioridad: P1)

**Goal**: Como veterinario, quiero registrar los servicios realizados y los insumos usados con su lote, para que se cobren y se descuenten del inventario.

**Independent Test**: Se puede agregar un servicio y un insumo con lote y ver ambas líneas en `ATENCION_FINALIZADA`.

### Tests for User Story 1

- [x] T010 [P] [US1] Prueba «Agregar servicio»: dada una atención en borrador, cuando agrega "Consulta general" cantidad 1, entonces aparece la línea con su `lineaId`; el precio se congelará al finalizar (`test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Agregar insumo»: dado M4 informa el lote L2309A vigente, cuando agrega 1 ampolla de meloxicam de ese lote, entonces la línea copia nombre, lote, unidad, si es facturable, precio base y categoría de impuesto de M4 (`test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Lote vencido»: dado un lote vencido ayer, cuando se intenta usar, entonces se rechaza con `LOTE_NO_VALIDO` (`test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts`)
- [x] T013 [P] [US1] Prueba «Existencia insuficiente»: dado M4 informa existencia 0 del lote, cuando el veterinario lo registra igual, entonces se acepta con advertencia: el hecho físico ocurrió y M4 generará la alerta (`test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts`)
- [x] T014 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/clinica/registrar-servicios-e-insumos-aplicados.service.spec.ts`) (cierre 2, 17-dic-2026: `test/unit/clinica/registrar-servicios-e-insumos-aplicados.service.spec.ts` prueba el caso de uso con puertos simulados, 60 pruebas; el dominio sigue en `registrar-servicios-e-insumos-aplicados.dominio.spec.ts`)
- [x] T015 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/clinica/registrar-servicios-e-insumos-aplicados.repository.spec.ts`). `test/integration/clinica/registrar-servicios-e-insumos-aplicados.repository.spec.ts` verificó el índice y los CHECK de la migración de vacunas y los CHECK de insumos con PostgreSQL 16 real el 8-dic-2026. Cierre 2: escrita la prueba de aislamiento con dos clínicas (6 casos, bloque «aislamiento entre clínicas de lo aplicado»). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).
- [x] T016 [P] [US1] Prueba de contrato: el sobre de `VACUNA_APLICADA` escrito en el outbox coincide con el esquema y el ejemplo del contrato (`test/contract/vacuna-aplicada.publicacion.contract-spec.ts`) (el archivo se llama `vacuna-aplicada.publicacion.spec.ts`, no `.contract-spec.ts`: Jest solo recoge `*.spec.ts`; incluye la comprobación de ATENCION_FINALIZADA con insumos reales)

### Implementation for User Story 1

- [x] T017 [US1] `POST /api/atenciones/{atencionId}/servicios` (Agrega servicio): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos — errores: `ATENCION_NO_EDITABLE`, `NO_ES_AUTOR`, `SERVICIO_NO_ENCONTRADO`
- [x] T018 [US1] `DELETE /api/atenciones/{atencionId}/servicios/{lineaId}` (Quita servicio): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos — errores: `ATENCION_NO_EDITABLE`, `NO_ES_AUTOR`, `LINEA_NO_ENCONTRADA`
- [x] T019 [US1] `POST /api/atenciones/{atencionId}/insumos` (Agrega insumo o vacuna): controller con `@Roles(VETERINARIO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `ATENCION_NO_EDITABLE`, `NO_ES_AUTOR`, `PRODUCTO_NO_ENCONTRADO`, `LOTE_NO_VALIDO`, `DOSIS_REQUERIDA`, `DOSIS_NO_CORRESPONDE`, `PROXIMA_DOSIS_INVALIDA`, `FARMACIA_NO_DISPONIBLE`
- [x] T020 [US1] `DELETE /api/atenciones/{atencionId}/insumos/{lineaId}` (Quita insumo): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos — errores: `ATENCION_NO_EDITABLE`, `NO_ES_AUTOR`, `LINEA_NO_ENCONTRADA`
- [x] T021 [US1] Validar el lote con la respuesta de M1-008 (`lotes[]` de la sede, no vencido) antes de guardar la línea
- [x] T022 [US1] Componente `RegistrarServiciosEInsumosAplicados` dentro de la pantalla de M1-009 (`/atenciones/:id`), visible solo cuando aplica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — Las vacunas quedan registradas con su próxima dosis (Prioridad: P1)

**Goal**: Como veterinario, quiero registrar la dosis del esquema que apliqué, para que el sistema calcule la próxima y avise al tutor.

**Independent Test**: Se puede aplicar una vacuna con dosis y verificar `VACUNA_APLICADA` con la próxima fecha.

### Tests for User Story 2

- [x] T023 [P] [US2] Prueba «Vacuna con dosis»: dada la dosis `RABIA` con intervalo 365 días, cuando aplica la vacuna hoy, entonces la próxima dosis propuesta es dentro de 365 días y el veterinario puede ajustarla (`test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts`)
- [x] T024 [P] [US2] Prueba «Vacuna sin dosis»: dado un producto de categoría `VACUNA`, cuando se agrega sin dosis, entonces se rechaza con `DOSIS_REQUERIDA` (`test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts`)
- [x] T025 [P] [US2] Prueba «Dosis de otra especie»: dada una dosis del esquema felino, cuando se aplica a un perro, entonces se rechaza con `DOSIS_NO_CORRESPONDE` (`test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts`)
- [x] T026 [P] [US2] Prueba «Al finalizar»: dada una atención con dos vacunas, cuando se finaliza, entonces se crean dos vacunas aplicadas y se publican dos `VACUNA_APLICADA` (`test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T027 [US2] Registrar el efecto de finalización `CrearVacunasAplicadas` (puerto `EfectoFinalizacionAtencion` de M1-009) que inserta `vacuna_aplicada` y escribe un `VACUNA_APLICADA` por vacuna en el outbox

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T028 Cubrir con prueba y código: Si M4 (farmacia) no responde, el veterinario puede seguir agregando servicios y estos se guardan igual; mientras la atención siga en borrador puede volver a agregar los insumos cuando la farmacia responda. — *técnico*: `FARMACIA_NO_DISPONIBLE`
- [x] T029 Cubrir con prueba y código: El precio de un insumo es el que informó M4 al agregarlo (M4 es su dueño); el de un servicio se congela al finalizar (M1 es su dueño).
- [x] T030 Cubrir con prueba y código: Un insumo no facturable viaja igual en el evento (M4 lo descuenta), pero M3 no lo cobra.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T031 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T032 Verificar NFR-001 — Trazabilidad: toda vacuna aplicada tiene lote.
- [x] T033 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T034 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-010-registrar-servicios-e-insumos-aplicados.md` con `docs/test-case-template.md` (hecho: ambos documentos escritos)
- [x] T035 Revisar la marca `// Feature M1-010` en todos los archivos y que `npm test` y `npm run lint` pasen (verificado al cierre: typecheck, lint, prettier, npm test, test:e2e, build y frontend verdes)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P1)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md) — aporta `atencion`, `atencion_servicio`, `atencion_insumo`.
- [M1-008 Consultar productos y existencias (M4)](../../008-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md).
- [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md) — aporta `esquema_dosis`.
- [M1-007 Consultar catálogo de servicios](../../007-consultar-catalogo-de-servicios/1-functional/consultar_catalogo_de_servicios.md).
- `servicio` la crea [M1-002 Gestionar servicios y precio base](../../002-gestionar-servicios-y-precio-base/1-functional/gestionar_servicios_y_precio_base.md) (dependencia indirecta).
- `tutor` la crea [M1-003 Gestionar tutores](../../003-gestionar-tutores/1-functional/gestionar_tutores.md) (dependencia indirecta).

### Integración con otros módulos

- Para probar `VACUNA_APLICADA` de punta a punta hacen falta sus consumidores: `M2-016` Programar aviso de próxima vacuna (repo `modulo-2-agenda`).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del monorrepo.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo)**. En el tramo de integración del 17-dic-2026 se aplican los topes de `docs/contratos-integracion.md` (línea 27) al agregar y al finalizar, incluidos los borradores anteriores. Se admiten hasta 99999999 unidades enteras de servicio y 99999999.99 de insumo. Tanto el precio unitario como el total de la línea tienen un máximo de 9999999999.99. El insumo conserva el precio informado por Farmacia. El servicio usa el precio vigente para el tamaño de la mascota y se vuelve a valorar al congelarlo.
- **Decisión de diseño (por confirmar con el equipo)**. Al agregar, `DATOS_INVALIDOS` señala `cantidad` cuando se supera la cantidad o el total y `precioBase` cuando se excede el precio unitario. Al finalizar señala `servicios` o `insumos`. La atención sigue en borrador y se puede quitar la línea antes de volver a finalizar.
