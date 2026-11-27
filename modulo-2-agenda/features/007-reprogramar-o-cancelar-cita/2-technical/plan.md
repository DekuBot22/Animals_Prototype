# Implementation Plan: Reprogramar o cancelar cita

**Date**: 2026-11-26  
**Spec**: [reprogramar_o_cancelar_cita.md](../1-functional/reprogramar_o_cancelar_cita.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-007` · **Tipo**: Extensión «extend» de otro caso de uso, con pantalla · **Fase global**: 2  
**Depende de**: [M2-006 Consultar agenda](../../006-consultar-agenda/1-functional/consultar_agenda.md)  

## Summary

Extiende la agenda cuando el tutor pide otra hora o no podrá venir: reprograma la cita (nueva hora y, si se quiere, otro veterinario, con las mismas validaciones de agendar) o la cancela con motivo. Cada cambio queda en el historial de la cita.

- Expone 3 endpoint(s) REST propios con guard de rol.
- Crea las tablas `cita_cambio`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-002** — El sistema DEBE cancelar una cita `PROGRAMADA` o `EN_SALA` con motivo solicitud del tutor, decisión de la clínica u otro; el motivo «mascota inactivada» lo registra solo el sistema (M2-011) y no se acepta al cancelar a mano. — *técnico*: motivos `SOLICITUD_TUTOR`, `DECISION_CLINICA` y `OTRO`; `MASCOTA_INACTIVADA` no entra en el enum del endpoint

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `agenda`; crea `cita_cambio`; usa `cita`, `horario_franja`, `bloqueo_agenda`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Una cita no se borra nunca.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/007-reprogramar-o-cancelar-cita/
├── 1-functional/reprogramar_o_cancelar_cita.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-007-reprogramar-o-cancelar-cita.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── citas/
│   │       └── cambio-cita.ts
│   ├── errors/
│   │   └── transicion-no-permitida.error.ts
│   └── ports/
│       ├── in/
│       │   └── citas/
│       │       └── reprogramar-o-cancelar-cita.use-case.ts
│       └── out/
│           └── citas/
│               └── cita-cambio.repository.port.ts
├── application/
│   └── services/
│       └── citas/
│           └── reprogramar-o-cancelar-cita.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── citas/
    │   │           └── reprogramar-o-cancelar-cita.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── citas/
    │               └── prisma-cita-cambio.repository.ts
    └── config/
        └── citas.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_reprogramar_o_cancelar_cita/
        └── migration.sql

test/
├── unit/
│   └── citas/
│       └── reprogramar-o-cancelar-cita.service.spec.ts
├── e2e/
│   └── reprogramar-o-cancelar-cita.e2e-spec.ts
└── integration/
    └── citas/
        └── reprogramar-o-cancelar-cita.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── citas/
            └── components/
                └── ReprogramarOCancelarCita.tsx   # dentro de ConsultarAgendaPage
```

**Structure Decision**: Extensión de M2-006: agrega endpoints y un componente a la pantalla del caso base; no modifica el código de la feature base, se conecta por sus puertos de extensión si los hay. Todo archivo nuevo empieza con `// Feature M2-007`.

## Modelo de datos

### `cita_cambio` — Historial de reprogramaciones, cancelaciones e inasistencias

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| cita_id | uuid | FK |
| tipo | text | `REPROGRAMACION` \| `CANCELACION` \| `INASISTENCIA` |
| inicio_anterior, inicio_nuevo | timestamptz |  |
| veterinario_anterior_id, veterinario_nuevo_id | uuid |  |
| motivo | text | `SOLICITUD_TUTOR` \| `DECISION_CLINICA` \| `MASCOTA_INACTIVADA` \| `OTRO`; `MASCOTA_INACTIVADA` solo lo escribe M2-011 (el endpoint de cancelar no lo acepta) |
| observacion | text |  |
| registrado_por, registrado_en |  | Nulo en `registrado_por` si lo hizo un consumidor |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `cita` (de M2-005), `horario_franja` (de M2-001), `bloqueo_agenda` (de M2-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `PATCH /api/citas/{citaId}/reprogramar` | RECEPCIONISTA, ADMIN_CLINICA | No |
| `PATCH /api/citas/{citaId}/cancelar` | RECEPCIONISTA, ADMIN_CLINICA | No |
| `GET /api/citas/{citaId}/cambios` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `PATCH /api/citas/{citaId}/reprogramar` — Reprograma

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| inicio | datetime | Sí |  |
| veterinarioId | uuid | No |  |
| observacion | string | No |  |
| version | int | Sí |  |

**Respuesta**: 200 con la cita

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CITA_NO_ENCONTRADA` | La cita no existe en la clínica. |
| 409 | `TRANSICION_NO_PERMITIDA` | El estado actual de la cita no permite esta acción. |
| 404 | `VETERINARIO_NO_ENCONTRADO` | El usuario no es un veterinario activo de la clínica o no tiene agenda en la sede. |
| 409 | `FUERA_DE_HORARIO` | El espacio está fuera del horario del veterinario o dentro de un bloqueo. |
| 409 | `HORARIO_OCUPADO` | El veterinario ya tiene una cita que se cruza con ese espacio. |
| 409 | `MASCOTA_CON_CITA_EN_ESE_HORARIO` | La mascota ya tiene una cita que se cruza con ese espacio. |
| 400 | `CITA_EN_EL_PASADO` | No se agenda en una hora que ya pasó. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `PATCH /api/citas/{citaId}/cancelar` — Cancela

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| motivo | enum | Sí | `SOLICITUD_TUTOR` \| `DECISION_CLINICA` \| `OTRO`; `MASCOTA_INACTIVADA` no se acepta (solo lo escribe M2-011) |
| observacion | string | Si es OTRO |  |
| version | int | Sí |  |

**Respuesta**: 200 con la cita

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `CITA_NO_ENCONTRADA` | La cita no existe en la clínica. |
| 409 | `TRANSICION_NO_PERMITIDA` | El estado actual de la cita no permite esta acción. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `GET /api/citas/{citaId}/cambios` — Historial de cambios

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 `{ items }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CITA_NO_ENCONTRADA` | La cita no existe en la clínica. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CITA_EN_EL_PASADO` | 400 | No se agenda en una hora que ya pasó. |
| `CITA_NO_ENCONTRADA` | 404 | La cita no existe en la clínica. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `FUERA_DE_HORARIO` | 409 | El espacio está fuera del horario del veterinario o dentro de un bloqueo. |
| `HORARIO_OCUPADO` | 409 | El veterinario ya tiene una cita que se cruza con ese espacio. |
| `MASCOTA_CON_CITA_EN_ESE_HORARIO` | 409 | La mascota ya tiene una cita que se cruza con ese espacio. |
| `TRANSICION_NO_PERMITIDA` | 409 | El estado actual de la cita no permite esta acción. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |
| `VETERINARIO_NO_ENCONTRADO` | 404 | El usuario no es un veterinario activo de la clínica o no tiene agenda en la sede. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-007-reprogramar-o-cancelar-cita` desde `develop`
- [ ] T002 Migración Prisma `<fecha>_reprogramar_o_cancelar_cita` con `cita_cambio` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera)
- [ ] T003 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T004 [P] Modelo de dominio en `src/domain/model/citas/`: `CambioCita` con sus invariantes (sin NestJS ni Prisma)
- [ ] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `TRANSICION_NO_PERMITIDA` → 409. Reutiliza `CITA_NO_ENCONTRADA` (M2-006), `VETERINARIO_NO_ENCONTRADO` (M2-001), `FUERA_DE_HORARIO` (M2-005), `HORARIO_OCUPADO` (M2-005), `MASCOTA_CON_CITA_EN_ESE_HORARIO` (M2-005), `CITA_EN_EL_PASADO` (M2-005)
- [ ] T006 Puerto de entrada `ReprogramarOCancelarCitaUseCase` y puertos de salida (acceso a datos de `cita_cambio`)
- [ ] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La recepcionista reprograma una cita (Prioridad: P1)

**Goal**: Como recepcionista, quiero mover una cita a otra hora, para atender el pedido del tutor sin perder el registro.

**Independent Test**: Se puede reprogramar y ver el cambio en el historial.

### Tests for User Story 1

- [ ] T008 [P] [US1] Prueba «Reprogramar»: dada una cita `PROGRAMADA` a las 10:00, cuando se mueve a las 15:00 del mismo veterinario, entonces queda a las 15:00 y el historial guarda la hora anterior (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)
- [ ] T009 [P] [US1] Prueba «Espacio ocupado»: dado otra cita a las 15:00, cuando se intenta mover allí, entonces se rechaza con `HORARIO_OCUPADO` (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)
- [ ] T010 [P] [US1] Prueba «Ya en sala»: dada una cita `EN_SALA`, cuando se intenta reprogramar, entonces se rechaza con `TRANSICION_NO_PERMITIDA` (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)
- [ ] T011 [P] [US1] Prueba «Historial»: dada una cita reprogramada de las 10:00 a las 15:00 y luego cancelada por solicitud del tutor, cuando se consulta su historial, entonces se ven la reprogramación, con la hora anterior, y la cancelación, con su motivo, cada una con quién la hizo y cuándo (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)
- [ ] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/reprogramar-o-cancelar-cita.service.spec.ts`)
- [ ] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/citas/reprogramar-o-cancelar-cita.repository.spec.ts`)

### Implementation for User Story 1

- [ ] T014 [US1] `PATCH /api/citas/{citaId}/reprogramar` (Reprograma): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `CITA_NO_ENCONTRADA`, `TRANSICION_NO_PERMITIDA`, `VETERINARIO_NO_ENCONTRADO`, `FUERA_DE_HORARIO`, `HORARIO_OCUPADO`, `MASCOTA_CON_CITA_EN_ESE_HORARIO`, `CITA_EN_EL_PASADO`, `VERSION_EN_CONFLICTO`
- [ ] T015 [US1] Máquina de estados de `Cita` en el dominio con las transiciones manuales permitidas (M2-007, M2-008, M2-009) y las de M2-011; M2-010 usa una operación aparte `registrarAtencion()` que registra un hecho y acepta cualquier estado salvo `ATENDIDA`
- [ ] T016 [US1] Al reprogramar, actualizar `agendada_en` = ahora (regla de las 3 horas del recordatorio, M2-017); `zona_horaria` de la cita no cambia
- [ ] T017 [US1] Componente `ReprogramarOCancelarCita` dentro de la pantalla de M2-006 (`/agenda`), visible solo cuando aplica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — La recepcionista cancela una cita (Prioridad: P1)

**Goal**: Como recepcionista, quiero cancelar una cita con su motivo, para liberar el espacio.

**Independent Test**: Se puede cancelar y ver el espacio libre en la disponibilidad.

### Tests for User Story 2

- [ ] T018 [P] [US2] Prueba «Cancelar»: dada una cita `PROGRAMADA`, cuando se cancela por solicitud del tutor, entonces queda `CANCELADA`, el espacio se libera y no se envía recordatorio (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)
- [ ] T019 [P] [US2] Prueba «Atendida»: dada una cita `ATENDIDA`, cuando se intenta cancelar, entonces se rechaza con `TRANSICION_NO_PERMITIDA` (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)

### Implementation for User Story 2

- [ ] T020 [US2] `PATCH /api/citas/{citaId}/cancelar` (Cancela): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `CITA_NO_ENCONTRADA`, `TRANSICION_NO_PERMITIDA`, `VERSION_EN_CONFLICTO`
- [ ] T021 [US2] `GET /api/citas/{citaId}/cambios` (Historial de cambios): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `CITA_NO_ENCONTRADA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T022 Cubrir con prueba y código: Solo se reprograma una cita `PROGRAMADA`; se cancela una `PROGRAMADA` o `EN_SALA`.
- [ ] T023 Cubrir con prueba y código: Si ya se había enviado el recordatorio y la cita se reprograma, M2-017 envía uno nuevo para la nueva hora.
- [ ] T024 Cubrir con prueba y código: Quien cancela a mano elige entre solicitud del tutor, decisión de la clínica u otro (con una observación). El motivo «mascota inactivada» lo pone solo el sistema cuando cancela por el fallecimiento de la mascota (M2-011) y no se puede elegir aquí.
- [ ] T025 Cubrir con prueba y código: Estos son cambios manuales: reprogramar solo desde `PROGRAMADA` y cancelar solo desde `PROGRAMADA` o `EN_SALA`. Cerrar una cita porque la atención ya ocurrió es otra cosa (M2-010).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T026 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [ ] T027 Verificar NFR-001 — Concurrencia: si dos personas cambian la misma cita a la vez, la segunda recibe un aviso y no se crean cruces. — *técnico*: control de versión y la misma restricción de exclusión de M2-005
- [ ] T028 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [ ] T029 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-007-reprogramar-o-cancelar-cita.md` con `docs/test-case-template.md`
- [ ] T030 Revisar la marca `// Feature M2-007` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-006 Consultar agenda](../../006-consultar-agenda/1-functional/consultar_agenda.md).
- `cita` la crea [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md) (dependencia indirecta).
- `horario_franja` la crea [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md) (dependencia indirecta).
- `bloqueo_agenda` la crea [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
