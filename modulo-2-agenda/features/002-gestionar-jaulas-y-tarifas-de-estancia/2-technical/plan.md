<!-- Feature M2-002 -->
# Implementation Plan: Gestionar jaulas y tarifas de estancia

**Date**: 2026-11-26  
**Spec**: [gestionar_jaulas_y_tarifas_de_estancia.md](../1-functional/gestionar_jaulas_y_tarifas_de_estancia.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `hospitalizacion` · **Feature**: `M2-002` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md)  

## Summary

El administrador registra las jaulas de cada sede con su área (general, aislamiento o UCI), el tamaño máximo de paciente y la tarifa por noche con su categoría de impuesto. M2 es el dueño de este precio: se congela en cada tramo de la estancia y viaja en `ALTA_REGISTRADA`.

- Expone 6 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `jaula`, `jaula_tarifa_historial`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `agenda`; crea `jaula`, `jaula_tarifa_historial`; usa `datos_sede`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: M2 es el único dueño de la tarifa de estancia. Una jaula tiene como máximo un paciente.  
**Scale/Scope**: 6 endpoint(s) propios, 0 de servicio, 2 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/002-gestionar-jaulas-y-tarifas-de-estancia/
├── 1-functional/gestionar_jaulas_y_tarifas_de_estancia.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-002-gestionar-jaulas-y-tarifas-de-estancia.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── hospitalizacion/
│   │       ├── jaula.ts
│   │       └── historial-tarifa.ts
│   ├── errors/
│   │   ├── jaula-no-encontrada.error.ts
│   │   ├── jaula-duplicada.error.ts
│   │   ├── jaula-ocupada.error.ts
│   │   └── tarifa-invalida.error.ts
│   └── ports/
│       ├── in/
│       │   └── hospitalizacion/
│       │       └── gestionar-jaulas-y-tarifas-de-estancia.use-case.ts
│       └── out/
│           └── hospitalizacion/
│               ├── jaula.repository.port.ts
│               └── jaula-tarifa-historial.repository.port.ts
├── application/
│   └── services/
│       └── hospitalizacion/
│           └── gestionar-jaulas-y-tarifas-de-estancia.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── hospitalizacion/
    │   │           └── gestionar-jaulas-y-tarifas-de-estancia.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── hospitalizacion/
    │               ├── prisma-jaula.repository.ts
    │               └── prisma-jaula-tarifa-historial.repository.ts
    └── config/
        └── hospitalizacion.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_gestionar_jaulas_y_tarifas_de_estancia/
        └── migration.sql

test/
├── unit/
│   └── hospitalizacion/
│       └── gestionar-jaulas-y-tarifas-de-estancia.service.spec.ts
├── e2e/
│   └── gestionar-jaulas-y-tarifas-de-estancia.e2e-spec.ts
└── integration/
    └── hospitalizacion/
        └── gestionar-jaulas-y-tarifas-de-estancia.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── hospitalizacion/
            └── GestionarJaulasYTarifasDeEstanciaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-002`.

## Modelo de datos

### `jaula` — Jaulas con su tarifa por noche

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id, sede_id | uuid |  |
| codigo | text | Índice único parcial (clinica_id, sede_id, codigo) `WHERE estado <> 'ARCHIVADA'`; `^[A-Z0-9-]{2,10}$` |
| area | text | `GENERAL` \| `AISLAMIENTO` \| `UCI` |
| tamano_maximo | text | `PEQUENO` \| `MEDIANO` \| `GRANDE` \| `GIGANTE` |
| tarifa_noche | numeric(12,2) | >= 0 |
| categoria_impuesto | text | `GENERAL` \| `REDUCIDA` \| `EXENTO` \| `EXCLUIDO` |
| estado | text | `ACTIVA` \| `FUERA_DE_SERVICIO` \| `ARCHIVADA` |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `jaula_tarifa_historial` — Cambios de tarifa de una jaula

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| jaula_id | uuid | FK |
| tarifa_anterior, tarifa_nueva | numeric(12,2) |  |
| categoria_anterior, categoria_nueva | text |  |
| cambiado_por | uuid |  |
| cambiado_en | timestamptz | now() |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `datos_sede` (de M2-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /admin/jaulas` | ADMIN_CLINICA | No |
| `POST /admin/jaulas` | ADMIN_CLINICA | No |
| `PUT /admin/jaulas/{jaulaId}` | ADMIN_CLINICA | No |
| `PATCH /admin/jaulas/{jaulaId}/estado` | ADMIN_CLINICA | No |
| `GET /admin/jaulas/{jaulaId}/historial-tarifas` | ADMIN_CLINICA | No |
| `GET /api/jaulas` | VETERINARIO, ADMIN_CLINICA | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /admin/jaulas` — Jaulas de una sede

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| sedeId | query uuid | Sí |  |
| incluirArchivadas | query bool | No |  |

**Respuesta**: 200 `{ items }` con `version` y `ocupada`

### `POST /admin/jaulas` — Crea una jaula

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| sedeId | uuid | Sí | Sede de la copia de M0 |
| codigo | string | Sí |  |
| area | enum | Sí |  |
| tamanoMaximo | enum | Sí |  |
| tarifaNoche | decimal | Sí |  |
| categoriaImpuesto | enum | Sí |  |

**Respuesta**: 201 `{ jaulaId, version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `SEDE_NO_ENCONTRADA` | La sede no existe en la clínica o está inactiva. |
| 409 | `JAULA_DUPLICADA` | Ya existe una jaula con ese código en la sede. |
| 400 | `TARIFA_INVALIDA` | La tarifa debe ser un decimal >= 0 con máximo 2 decimales. |

### `PUT /admin/jaulas/{jaulaId}` — Edita una jaula

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| codigo, area, tamanoMaximo, tarifaNoche, categoriaImpuesto |  | Sí |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `JAULA_NO_ENCONTRADA` | La jaula no existe en la sede o está archivada. |
| 409 | `JAULA_DUPLICADA` | Ya existe una jaula con ese código en la sede. |
| 400 | `TARIFA_INVALIDA` | La tarifa debe ser un decimal >= 0 con máximo 2 decimales. |
| 409 | `JAULA_OCUPADA` | La jaula tiene un paciente. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `PATCH /admin/jaulas/{jaulaId}/estado` — Fuera de servicio, reactivar o archivar

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| estado | enum | Sí | `ACTIVA` \| `FUERA_DE_SERVICIO` \| `ARCHIVADA` |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `JAULA_NO_ENCONTRADA` | La jaula no existe en la sede o está archivada. |
| 409 | `JAULA_OCUPADA` | La jaula tiene un paciente. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `GET /admin/jaulas/{jaulaId}/historial-tarifas` — Historial de tarifas

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 `{ items }`, incluso para jaulas archivadas. El historial se ordena por `cambiadoEn` descendente y luego por `id` descendente.

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `JAULA_NO_ENCONTRADA` | La jaula no existe en la clínica de la sesión. |

### `GET /api/jaulas` — Jaulas de la sede activa para ingreso y traslado

**Roles**: `VETERINARIO`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| area | query | No |  |
| soloDisponibles | query bool | No | Activas y sin paciente |

**Respuesta**: 200 `{ items: [ { jaulaId, codigo, area, tamanoMaximo, tarifaNoche, categoriaImpuesto, estado, ocupada } ] }`

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `JAULA_DUPLICADA` | 409 | Ya existe una jaula con ese código en la sede. |
| `JAULA_NO_ENCONTRADA` | 404 | La jaula no existe en la sede o está archivada. |
| `JAULA_OCUPADA` | 409 | La jaula tiene un paciente. |
| `SEDE_NO_ENCONTRADA` | 404 | La sede no existe en la clínica o está inactiva. |
| `TARIFA_INVALIDA` | 400 | La tarifa debe ser un decimal >= 0 con máximo 2 decimales. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-002-gestionar-jaulas-y-tarifas-de-estancia` desde `develop` **Pendiente.** Jorge gestiona la rama.
- [x] T002 Migración Prisma `<fecha>_gestionar_jaulas_y_tarifas_de_estancia` con `jaula`, `jaula_tarifa_historial` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Orquestación aplicó en PostgreSQL con `pruebas-reales.ps1` la versión inicial y la ajustada con `@updatedAt` (9-dic-2026).
- [x] T003 Registrar en `src/infrastructure/config/hospitalizacion.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 SQL manual en la migración de `jaula`: `CREATE UNIQUE INDEX jaula_codigo_activo_uq ON jaula (clinica_id, sede_id, codigo) WHERE estado <> 'ARCHIVADA'` (Prisma no genera índices parciales); `JAULA_DUPLICADA` se traduce desde este índice Verificado en PostgreSQL: el duplicado se traduce desde P2002; si se quita el `WHERE` del índice, falla la prueba.

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/hospitalizacion/`: `Jaula`, `HistorialTarifa` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `JAULA_NO_ENCONTRADA` → 404, `JAULA_DUPLICADA` → 409, `JAULA_OCUPADA` → 409, `TARIFA_INVALIDA` → 400. Reutiliza `SEDE_NO_ENCONTRADA` (M2-001)
- [x] T007 Puerto de entrada `GestionarJaulasYTarifasDeEstanciaUseCase` y puertos de salida (acceso a datos de `jaula`, `jaula_tarifa_historial`)
- [x] T008 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas Aislamiento verificado en PostgreSQL; si se quita el filtro por `clinica_id` al leer una jaula, falla la prueba.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador mantiene jaulas y tarifas (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero registrar las jaulas con su tarifa por noche, para hospitalizar y cobrar la estancia correctamente.

**Independent Test**: Se puede crear una jaula y usarla en un ingreso (M2-012).

### Tests for User Story 1

- [x] T009 [P] [US1] Prueba «Crear jaula»: dada la sede A, cuando crea G-01, área `GENERAL`, tamaño máximo `GRANDE`, 80.000 por noche, `GENERAL`, entonces queda `ACTIVA` y disponible para ingresos (`test/e2e/gestionar-jaulas-y-tarifas-de-estancia.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Código repetido»: dada una jaula G-01 en la sede A, cuando se crea otra G-01 en A, entonces se rechaza con `JAULA_DUPLICADA` (en la sede B sí se permite) (`test/e2e/gestionar-jaulas-y-tarifas-de-estancia.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Cambio de tarifa»: dado un paciente en G-01 desde ayer a 80.000, cuando se cambia la tarifa a 90.000, entonces queda en el historial; la estancia en curso conserva 80.000 en su tramo y los ingresos nuevos usan 90.000 (`test/e2e/gestionar-jaulas-y-tarifas-de-estancia.e2e-spec.ts`) **Pendiente.** Historial y tarifa nueva en GET /api/jaulas verificados. El tramo abierto a 80.000 se comprueba en M2-012 y M2-014. Prueba de cierre en `test/integration/hospitalizacion/registrar-ingreso-a-hospitalizacion.repository.spec.ts`. Marcada por el orquestador: «M2-002 T011» pasa con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203).
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.repository.spec.ts`). Orquestación aprobó en PostgreSQL los seis casos, incluidos «Sede inactiva» y «Orden del historial».

### Implementation for User Story 1

- [x] T014 [US1] `GET /admin/jaulas` (Jaulas de una sede): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T015 [US1] `POST /admin/jaulas` (Crea una jaula): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `SEDE_NO_ENCONTRADA`, `JAULA_DUPLICADA`, `TARIFA_INVALIDA`
- [x] T016 [US1] `PUT /admin/jaulas/{jaulaId}` (Edita una jaula): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `JAULA_NO_ENCONTRADA`, `JAULA_DUPLICADA`, `TARIFA_INVALIDA`, `JAULA_OCUPADA`, `VERSION_EN_CONFLICTO`
- [x] T017 [US1] `GET /admin/jaulas/{jaulaId}/historial-tarifas` (Historial de tarifas): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `JAULA_NO_ENCONTRADA`
- [x] T018 [US1] `GET /api/jaulas` (Jaulas de la sede activa para ingreso y traslado): controller con `@Roles(VETERINARIO, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos
- [x] T019 [US1] VO `TarifaNoche` (decimal.js) y regla de compatibilidad de tamaño (`PEQUENO < MEDIANO < GRANDE < GIGANTE`) reutilizada por M2-012 y M2-014: una mascota con tamaño `NO_APLICA` (mascotas sin tamaño, según M1-004) cabe en cualquier jaula; `NO_APLICA` no forma parte del enum de tamaño de la jaula
- [x] T020 [US1] Pantalla «Jaulas y tarifas» (`/configuracion/jaulas`) en `frontend/src/pages/hospitalizacion/GestionarJaulasYTarifasDeEstanciaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO` o `JAULA_NO_ENCONTRADA`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador saca jaulas de servicio (Prioridad: P2)

**Goal**: Como administrador, quiero poner una jaula fuera de servicio o archivarla, para que no se use mientras se repara o si ya no existe.

**Independent Test**: Se puede poner una jaula fuera de servicio y comprobar que no aparece para ingresos.

### Tests for User Story 2

- [x] T021 [P] [US2] Prueba «Ocupada»: dada una jaula con paciente, cuando se intenta poner fuera de servicio, entonces se rechaza con `JAULA_OCUPADA` (`test/e2e/gestionar-jaulas-y-tarifas-de-estancia.e2e-spec.ts`)
- [x] T022 [P] [US2] Prueba «Fuera de servicio»: dada una jaula libre, cuando se pone fuera de servicio, entonces no se ofrece para ingresos ni traslados hasta reactivarla (`test/e2e/gestionar-jaulas-y-tarifas-de-estancia.e2e-spec.ts`)
- [x] T023 [P] [US2] Prueba «Reactivar»: dada una jaula fuera de servicio, cuando se reactiva, entonces queda `ACTIVA` y vuelve a ofrecerse para ingresos y traslados (`test/e2e/gestionar-jaulas-y-tarifas-de-estancia.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T024 [US2] `PATCH /admin/jaulas/{jaulaId}/estado` (Fuera de servicio, reactivar o archivar): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `JAULA_NO_ENCONTRADA`, `JAULA_OCUPADA`, `VERSION_EN_CONFLICTO`
- [x] T025 [US2] Puerto `OcupacionJaulasPort` con adaptador que responde "libre"; M2-012 lo reemplaza por el adaptador sobre `tramo_hospitalizacion`. Adaptador libre registrado y comportamiento de ocupación verificado en e2e con un doble del puerto.
- [x] T026 [US2] Transiciones de `PATCH /admin/jaulas/{jaulaId}/estado`: `ACTIVA` ↔ `FUERA_DE_SERVICIO` (reactivar solo desde `FUERA_DE_SERVICIO`) y `ACTIVA` o `FUERA_DE_SERVICIO` → `ARCHIVADA`; desde `ARCHIVADA` no hay salida y la jaula responde `JAULA_NO_ENCONTRADA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T027 Cubrir con prueba y código: Una tarifa 0 es válida (por ejemplo, una jaula de cortesía).
- [x] T028 Cubrir con prueba y código: Reactivar es para una jaula fuera de servicio; una jaula archivada no vuelve a usarse y su historial se conserva.
- [x] T029 Cubrir con prueba y código: No se cambia el área ni el tamaño máximo de una jaula ocupada (la tarifa sí).
- [x] T030 Cubrir con prueba y código: El código de una jaula es único solo entre las jaulas no archivadas de la sede: si una jaula se archivó, se puede crear una nueva con el mismo código. — *técnico*: índice único parcial `WHERE estado <> 'ARCHIVADA'` sobre (`clinica_id`, `sede_id`, `codigo`) La e2e verifica la reutilización del código y el índice parcial pasó en PostgreSQL.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T031 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T032 Verificar NFR-001 — Los importes se manejan como decimales exactos.
- [x] T033 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature **Pendiente.** SC-001 comprobado en local. SC-002 depende de tramos abiertos de M2-012 y M2-014. Cerrada por el orquestador el 16-dic-2026: SC-002 con la tarifa congelada al ingreso y cobrada al alta (`registrar-alta-hospitalaria.repository.spec.ts` y `registrar-ingreso-a-hospitalizacion.repository.spec.ts`, agenda 199 de 199).
- [x] T034 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-002-gestionar-jaulas-y-tarifas-de-estancia.md` con `docs/test-case-template.md`
- [x] T035 Revisar la marca `// Feature M2-002` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P2)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md) — aporta `datos_sede`.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): el código de una jaula es único solo entre las jaulas no archivadas de la sede (índice único parcial), igual que los códigos de servicio de M1-002; así se puede crear una jaula nueva con el código de una archivada.
- **Decisión de diseño (por confirmar con el equipo).** Como en M1-002, el historial empieza con el primer cambio de tarifa o categoría. El alta establece los valores iniciales.
- **Decisión de diseño (por confirmar con el equipo).** PUT y PATCH devuelven `{ version }`. Si el estado solicitado ya es el vigente, PATCH conserva la versión y la auditoría tras validar la versión recibida.
- **Decisión de diseño (por confirmar con el equipo).** La pantalla usa el selector de sede activa de Agenda. El listado administrativo consulta la sede indicada dentro de la clínica del token. El alta exige una sede activa en la copia de M2-001.
- **Decisión de diseño (por confirmar con el equipo).** El historial de una jaula archivada de la clínica se consulta en modo de solo lectura. Las solicitudes para editarla o cambiar su estado devuelven `JAULA_NO_ENCONTRADA`.
- **Decisión de diseño (por confirmar con el equipo).** El dominio aplica el máximo de `numeric(12,2)`.
- **Decisión de diseño (por confirmar con el equipo).** Los cuatro errores propios se agrupan en `jaulas.error.ts`, siguiendo el patrón de `horarios.error.ts` de M2-001.
- La ocupación se consulta sin bloqueo y el adaptador libre ignora la transacción. Al registrar un ingreso o traslado, M2-012 y M2-014 deben comprobar dentro de la misma transacción que la jaula está `ACTIVA` y serializar la operación con los cambios de estado mediante un bloqueo de la fila de la jaula o mediante su versión.
- Las dos integraciones añadidas en la auditoría, «Sede inactiva» y «Orden del historial», y la migración ajustada con `@updatedAt` pasaron en PostgreSQL (32 de 32).
