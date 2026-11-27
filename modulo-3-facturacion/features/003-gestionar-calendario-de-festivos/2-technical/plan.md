# Implementation Plan: Gestionar calendario de festivos

**Date**: 2026-11-26  
**Spec**: [gestionar_calendario_de_festivos.md](../1-functional/gestionar_calendario_de_festivos.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `configuracion` · **Feature**: `M3-003` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: [M3-002 Configurar recargos](../../002-configurar-recargos/1-functional/configurar_recargos.md)  

## Summary

El administrador mantiene los días festivos que activan el recargo festivo: carga los festivos de Colombia de un año (calculados por el sistema) y agrega o quita fechas propias.

- Expone 4 endpoint(s) REST propios con guard de rol.
- Crea las tablas `festivo`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `facturacion`; crea `festivo`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5173)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Cada clínica tiene su propio calendario.  
**Scale/Scope**: 4 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/003-gestionar-calendario-de-festivos/
├── 1-functional/gestionar_calendario_de_festivos.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-003-gestionar-calendario-de-festivos.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── configuracion/
│   │       └── festivo.ts
│   ├── errors/
│   │   ├── festivo-duplicado.error.ts
│   │   ├── festivo-no-encontrado.error.ts
│   │   └── anio-invalido.error.ts
│   └── ports/
│       ├── in/
│       │   └── configuracion/
│       │       └── gestionar-calendario-de-festivos.use-case.ts
│       └── out/
│           └── configuracion/
│               └── festivo.repository.port.ts
├── application/
│   └── services/
│       └── configuracion/
│           └── gestionar-calendario-de-festivos.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── configuracion/
    │   │           └── gestionar-calendario-de-festivos.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── configuracion/
    │               └── prisma-festivo.repository.ts
    └── config/
        └── configuracion.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_gestionar_calendario_de_festivos/
        └── migration.sql

test/
├── unit/
│   └── configuracion/
│       └── gestionar-calendario-de-festivos.service.spec.ts
├── e2e/
│   └── gestionar-calendario-de-festivos.e2e-spec.ts
└── integration/
    └── configuracion/
        └── gestionar-calendario-de-festivos.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── configuracion/
            └── GestionarCalendarioDeFestivosPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M3-003`.

## Modelo de datos

### `festivo` — Calendario de festivos de la clínica

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| fecha | date | UNIQUE(clinica_id, fecha) |
| nombre | text |  |
| origen | text | `CALCULADO` \| `MANUAL` |
| creado_por, creado_en |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /admin/festivos` | ADMIN_CLINICA | No |
| `POST /admin/festivos/cargar-colombia` | ADMIN_CLINICA | No |
| `POST /admin/festivos` | ADMIN_CLINICA | No |
| `DELETE /admin/festivos/{festivoId}` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /admin/festivos` — Festivos de un año

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| anio | query int | Sí |  |

**Respuesta**: 200 `{ items }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `ANIO_INVALIDO` | El año debe estar entre 2020 y 2100. |

### `POST /admin/festivos/cargar-colombia` — Carga los festivos de Colombia

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| anio | int | Sí | 2020 a 2100 |

**Respuesta**: 200 `{ creados, existentes }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `ANIO_INVALIDO` | El año debe estar entre 2020 y 2100. |

### `POST /admin/festivos` — Agrega un festivo

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| fecha | date | Sí |  |
| nombre | string | Sí |  |

**Respuesta**: 201

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `FESTIVO_DUPLICADO` | Ya existe un festivo en esa fecha. |

### `DELETE /admin/festivos/{festivoId}` — Quita un festivo

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 204

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `FESTIVO_NO_ENCONTRADO` | El festivo no existe. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `ANIO_INVALIDO` | 400 | El año debe estar entre 2020 y 2100. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `FESTIVO_DUPLICADO` | 409 | Ya existe un festivo en esa fecha. |
| `FESTIVO_NO_ENCONTRADO` | 404 | El festivo no existe. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-003-gestionar-calendario-de-festivos` desde `develop`
- [ ] T002 Migración Prisma `<fecha>_gestionar_calendario_de_festivos` con `festivo` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera)
- [ ] T003 Registrar en `src/infrastructure/config/configuracion.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T004 [P] Modelo de dominio en `src/domain/model/configuracion/`: `Festivo` con sus invariantes (sin NestJS ni Prisma)
- [ ] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `FESTIVO_DUPLICADO` → 409, `FESTIVO_NO_ENCONTRADO` → 404, `ANIO_INVALIDO` → 400
- [ ] T006 Puerto de entrada `GestionarCalendarioDeFestivosUseCase` y puertos de salida (acceso a datos de `festivo`)
- [ ] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador carga y ajusta los festivos (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero tener el calendario de festivos del año, para que el recargo festivo se aplique solo.

**Independent Test**: Se puede cargar 2027 y ver los 18 festivos de Colombia, luego simular un recargo en uno de ellos.

### Tests for User Story 1

- [ ] T008 [P] [US1] Prueba «Cargar año»: dado 2027 sin festivos, cuando se cargan los festivos de Colombia, entonces se crean los 18 festivos del año, incluidos los que se trasladan al lunes (`test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`)
- [ ] T009 [P] [US1] Prueba «Sin duplicados»: dado 2027 ya cargado, cuando se carga otra vez, entonces no se duplica ninguna fecha (`test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`)
- [ ] T010 [P] [US1] Prueba «Festivo propio»: dada una fecha local de la clínica, cuando se agrega a mano, entonces queda como `MANUAL` (`test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`)
- [ ] T011 [P] [US1] Prueba «Fecha repetida»: dado un festivo el 20 de julio, cuando se agrega otro ese día, entonces se rechaza con `FESTIVO_DUPLICADO` (`test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`)
- [ ] T012 [P] [US1] Prueba «Quitar festivo»: dado un festivo cargado en el calendario, cuando el administrador lo quita, entonces deja de contar como festivo para los cargos nuevos y los ya registrados no cambian (`test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`)
- [ ] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/configuracion/gestionar-calendario-de-festivos.service.spec.ts`)
- [ ] T014 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/configuracion/gestionar-calendario-de-festivos.repository.spec.ts`)

### Implementation for User Story 1

- [ ] T015 [US1] `GET /admin/festivos` (Festivos de un año): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ANIO_INVALIDO`
- [ ] T016 [US1] `POST /admin/festivos/cargar-colombia` (Carga los festivos de Colombia): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ANIO_INVALIDO`
- [ ] T017 [US1] `POST /admin/festivos` (Agrega un festivo): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `FESTIVO_DUPLICADO`
- [ ] T018 [US1] `DELETE /admin/festivos/{festivoId}` (Quita un festivo): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `FESTIVO_NO_ENCONTRADO`
- [ ] T019 [US1] Servicio de dominio puro `CalculadoraFestivosColombia` (algoritmo de Pascua y traslado al lunes) con pruebas contra los calendarios oficiales
- [ ] T020 [US1] Adaptador de `CalendarioFestivosPort` (reemplaza el de M3-002)
- [ ] T021 [US1] Pantalla «Calendario de festivos» (`/configuracion/festivos`) en `frontend/src/pages/configuracion/GestionarCalendarioDeFestivosPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T022 Cubrir con prueba y código: Quitar un festivo no altera cargos ya registrados.
- [ ] T023 Cubrir con prueba y código: El cálculo sigue la Ley 51 de 1983 (traslado al lunes) y las fechas que dependen de la Pascua.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T024 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [ ] T025 Verificar NFR-001 — Exactitud: pruebas con los festivos oficiales de 2026 y 2027.
- [ ] T026 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [ ] T027 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-003-gestionar-calendario-de-festivos.md` con `docs/test-case-template.md`
- [ ] T028 Revisar la marca `// Feature M3-003` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M3-002 Configurar recargos](../../002-configurar-recargos/1-functional/configurar_recargos.md).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
