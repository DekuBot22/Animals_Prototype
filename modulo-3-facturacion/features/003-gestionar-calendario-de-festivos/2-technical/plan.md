<!-- Feature M3-003 -->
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

- [ ] T001 Crear la rama `feature/M3-003-gestionar-calendario-de-festivos` desde `develop` — Fuera del encargo. Corresponde a Jorge.
- [x] T002 Migración Prisma `<fecha>_gestionar_calendario_de_festivos` con `festivo` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) — El orquestador aplicó las cuatro migraciones de M3 en una base nueva de PostgreSQL 16 el 14-dic-2026 (`pruebas-reales.ps1`, integración de M3: 42 de 42).
- [x] T003 Registrar en `src/infrastructure/config/configuracion.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/configuracion/`: `Festivo` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `FESTIVO_DUPLICADO` → 409, `FESTIVO_NO_ENCONTRADO` → 404, `ANIO_INVALIDO` → 400
- [x] T006 Puerto de entrada `GestionarCalendarioDeFestivosUseCase` y puertos de salida (acceso a datos de `festivo`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas — El orquestador verificó el aislamiento con PostgreSQL 16 el 14-dic-2026. Al quitar `clinicaId` de `esFestivo` fallan 3 de 7 pruebas.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador carga y ajusta los festivos (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero tener el calendario de festivos del año, para que el recargo festivo se aplique solo.

**Independent Test**: Se puede cargar 2027 y ver los 18 festivos de Colombia, luego simular un recargo en uno de ellos.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Cargar año»: dado 2027 sin festivos, cuando se cargan los festivos de Colombia, entonces se crean los 18 festivos del año, incluidos los que se trasladan al lunes (`test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Sin duplicados»: dado 2027 ya cargado, cuando se carga otra vez, entonces no se duplica ninguna fecha (`test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Festivo propio»: dada una fecha local de la clínica, cuando se agrega a mano, entonces queda como `MANUAL` (`test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Fecha repetida»: dado un festivo el 20 de julio, cuando se agrega otro ese día, entonces se rechaza con `FESTIVO_DUPLICADO` (`test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Quitar festivo»: dado un festivo cargado en el calendario, cuando el administrador lo quita, entonces deja de contar como festivo para los cargos nuevos y los ya registrados no cambian (`test/e2e/gestionar-calendario-de-festivos.e2e-spec.ts`) — Verificado con simulación y resultado previo. La persistencia queda en T022.
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/configuracion/gestionar-calendario-de-festivos.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/configuracion/gestionar-calendario-de-festivos.repository.spec.ts`) — El orquestador la corrió con PostgreSQL 16 el 14-dic-2026: 7 de 7. Al quitar el `ON CONFLICT` de la carga fallan 3.

### Implementation for User Story 1

- [x] T015 [US1] `GET /admin/festivos` (Festivos de un año): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ANIO_INVALIDO`
- [x] T016 [US1] `POST /admin/festivos/cargar-colombia` (Carga los festivos de Colombia): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ANIO_INVALIDO`
- [x] T017 [US1] `POST /admin/festivos` (Agrega un festivo): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `FESTIVO_DUPLICADO`
- [x] T018 [US1] `DELETE /admin/festivos/{festivoId}` (Quita un festivo): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `FESTIVO_NO_ENCONTRADO`
- [x] T019 [US1] Servicio de dominio puro `CalculadoraFestivosColombia` (algoritmo de Pascua y traslado al lunes) con pruebas contra los calendarios oficiales
- [x] T020 [US1] Adaptador de `CalendarioFestivosPort` (reemplaza el de M3-002) — El orquestador verificó con PostgreSQL 16 el 14-dic-2026 la lectura dentro de la transacción del llamador y el recargo de Navidad de 2027, antes y después de quitar el festivo.
- [x] T021 [US1] Pantalla «Calendario de festivos» (`/configuracion/festivos`) en `frontend/src/pages/configuracion/GestionarCalendarioDeFestivosPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `FESTIVO_DUPLICADO` o `FESTIVO_NO_ENCONTRADO`, fechas en la zona horaria de la clínica — El orquestador la verificó el 14-dic-2026: build de Vite y Vitest 61 de 61. La ruptura de la recarga ante `FESTIVO_DUPLICADO` falla en Vitest.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T022 Cubrir con prueba y código: Quitar un festivo no altera cargos ya registrados. — El orquestador lo verificó con PostgreSQL 16 el 15-dic-2026: el cargo festivo almacenado no cambia al quitar el festivo (prueba de M3-004).
- [x] T023 Cubrir con prueba y código: El cálculo sigue la Ley 51 de 1983 (traslado al lunes) y las fechas que dependen de la Pascua.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T024 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T025 Verificar NFR-001 — Exactitud: pruebas con los festivos oficiales de 2026 y 2027. — Coinciden las fechas y nombres de ambos calendarios.
- [x] T026 Medir los criterios de éxito SC-001 con las pruebas de esta feature — 36 de 36 coincidencias, 100 %.
- [x] T027 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-003-gestionar-calendario-de-festivos.md` con `docs/test-case-template.md`
- [x] T028 Revisar la marca `// Feature M3-003` en todos los archivos y que `npm test` y `npm run lint` pasen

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

### Decisión de diseño (por confirmar con el equipo)

1. La calculadora de dominio aplica la Ley 51 de 1983 según el encargo. Conserva Año Nuevo (1 de enero), Día del Trabajo (1 de mayo), Día de la Independencia (20 de julio), Batalla de Boyacá (7 de agosto), Inmaculada Concepción (8 de diciembre) y Navidad (25 de diciembre). Traslada al lunes siguiente, salvo si ya es lunes, Reyes Magos (6 de enero), San José (19 de marzo), San Pedro y San Pablo (29 de junio), Asunción de la Virgen (15 de agosto), Día de la Raza (12 de octubre), Todos los Santos (1 de noviembre) e Independencia de Cartagena (11 de noviembre). Desde el domingo de Pascua gregoriano de Meeus/Jones/Butcher calcula Jueves Santo (−3), Viernes Santo (−2), Ascensión del Señor (+43), Corpus Christi (+64) y Sagrado Corazón (+71).
2. Las pruebas comparan literalmente las 18 fechas y nombres de cada calendario de referencia del encargo (2026 y 2027). Comprueban además las Pascuas de 2024-03-31, 2025-04-20, 2038-04-25 y 2100-03-28.
3. GET y carga requieren año entero entre 2020 y 2100. Ausencia, vacío, fracción, texto inválido o año fuera de rango producen 400 `ANIO_INVALIDO`. El pipe rechaza propiedades extra del cuerpo con 400 `DATOS_INVALIDOS`.
4. La carga inserta las 18 celebraciones como `CALCULADO` con `ON CONFLICT (clinica_id, fecha) DO NOTHING`. Devuelve `{ creados, existentes }`, cuya suma es 18. Respeta nombre y origen de los manuales. Dos cargas simultáneas de 2027 en una clínica vacía deben crear 18 en total.
5. Alta manual de cualquier fecha real AAAA-MM-DD del rango, pasada o futura, con nombre recortado de 1 a 100 caracteres. Devuelve 201 con id, fecha, nombre y origen `MANUAL`. Datos inválidos dan 400 y una colisión, incluso simultánea, da 409 `FESTIVO_DUPLICADO`.
6. DELETE elimina físicamente cualquiera de los dos orígenes. Un UUID inválido, ajeno, ausente o ya borrado da 404 `FESTIVO_NO_ENCONTRADO`. Dos borrados producen 204 y 404. La carga repone las fechas oficiales que falten.
7. GET devuelve `{ items }` con id, fecha, nombre y origen, por clínica y año, en orden ascendente de fecha.
8. Sin versión. La pantalla mantiene el aviso y recarga al recibir `FESTIVO_DUPLICADO` o `FESTIVO_NO_ENCONTRADO`.
9. `PrismaFestivoRepository` sustituye a `CalendarioSinFestivos`. El puerto de calendario usa la clínica, la fecha local y el cliente transaccional del llamador cuando lo recibe.
10. La prueba independiente carga 2027, configura FESTIVO, comprueba el recargo en Navidad de Bogotá, quita la fecha y repite. En PostgreSQL usa `RecargosService` y en e2e la simulación.
11. Hasta M3-004 se verifica que el resultado anterior se conserva. Queda pendiente releer un cargo registrado.
12. Solo ADMIN_CLINICA accede a `/configuracion/festivos`. El selector comienza en el año local de la clínica. La lista muestra fecha, nombre y origen. La carga muestra ambos conteos. Hay alta, confirmación de retiro en la página y estados de carga, vacío y error.
13. PostgreSQL impone el origen permitido y la unicidad por clínica y fecha. La creación guarda el usuario y la hora de la base.

14. Cuando coinciden celebraciones, se conserva la primera del orden indicado y la otra cuenta como existente. La única coincidencia posible es la de San Pedro y San Pablo con el Sagrado Corazón: pasa cuando la Pascua cae entre el 19 y el 25 de abril. En el rango 2020 a 2100 ocurre en 14 años: 2025, 2030, 2038, 2041, 2052, 2057, 2068, 2071, 2076, 2079, 2082, 2087, 2095 y 2098. El orquestador lo calculó aparte. Por ejemplo, el 30 de junio de 2025. Esos años tienen 18 celebraciones y 17 fechas distintas. Queda el nombre «Sagrado Corazón». Una carga desde cero responde `creados: 17, existentes: 1`: la segunda celebración cuenta como existente aunque la clínica estuviera vacía. La pantalla cambia al año de la fecha manual al guardarla o detectar un duplicado.
