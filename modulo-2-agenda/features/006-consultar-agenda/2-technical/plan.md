# Implementation Plan: Consultar agenda

**Date**: 2026-11-26  
**Spec**: [consultar_agenda.md](../1-functional/consultar_agenda.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-006` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md)  

## Summary

Vista por día o por semana de las citas de la sede activa, por veterinario y estado, con las franjas y los bloqueos de fondo. El veterinario ve por defecto su propia agenda. Desde aquí se reprograma o cancela (M2-007).

- Expone 2 endpoint(s) REST propios con guard de rol y de sede.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `cita`, `horario_franja`, `bloqueo_agenda`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: Rendimiento: una semana con unas 300 citas se abre con fluidez. — *técnico*: p95 < 300 ms para una semana con 300 citas.  
**Constraints**: La agenda es de solo lectura; los cambios se hacen en M2-007, M2-008 y M2-009.  
**Scale/Scope**: 2 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/006-consultar-agenda/
├── 1-functional/consultar_agenda.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-006-consultar-agenda.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── citas/
│   │       └── agenda.ts
│   ├── errors/
│   │   └── cita-no-encontrada.error.ts
│   └── ports/
│       └── in/
│           └── citas/
│               └── consultar-agenda.use-case.ts
├── application/
│   └── services/
│       └── citas/
│           └── consultar-agenda.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── citas/
    │               └── consultar-agenda.controller.ts
    └── config/
        └── citas.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── citas/
│       └── consultar-agenda.service.spec.ts
└── e2e/
    └── consultar-agenda.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── citas/
            └── ConsultarAgendaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-006`.

## Modelo de datos

**Tablas que usa sin crearlas**: `cita` (de M2-005), `horario_franja` (de M2-001), `bloqueo_agenda` (de M2-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/citas` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | Sí |
| `GET /api/citas/{citaId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/citas` — Agenda de un rango

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| desde, hasta | query date | Sí | Máx. 31 días |
| veterinarioId | query | No |  |
| estado | query | No |  |

**Respuesta**: 200 `{ items: [ { citaId, tipo, estado, inicio, fin, mascota, tutorNombre, servicio, veterinario } ], franjas, bloqueos }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |

### `GET /api/citas/{citaId}` — Detalle

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 con `version`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CITA_NO_ENCONTRADA` | La cita no existe en la clínica. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CITA_NO_ENCONTRADA` | 404 | La cita no existe en la clínica. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-006-consultar-agenda` desde `develop`
- [ ] T002 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T003 [P] Modelo de dominio en `src/domain/model/citas/`: `Agenda` con sus invariantes (sin NestJS ni Prisma)
- [ ] T004 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `CITA_NO_ENCONTRADA` → 404
- [ ] T005 Puerto de entrada `ConsultarAgendaUseCase` y puertos de salida
- [ ] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Recepción y veterinarios consultan la agenda (Prioridad: P1)

**Goal**: Como recepcionista o veterinario, quiero ver la agenda del día o de la semana, para organizar la atención.

**Independent Test**: Se puede agendar dos citas y verlas en la agenda del día.

### Tests for User Story 1

- [ ] T007 [P] [US1] Prueba «Agenda del día»: dados tres veterinarios con citas hoy en la sede, cuando la recepcionista abre la agenda, entonces ve una columna por veterinario con sus citas y estados (`test/e2e/consultar-agenda.e2e-spec.ts`)
- [ ] T008 [P] [US1] Prueba «Agenda propia»: dado un veterinario, cuando abre la agenda, entonces ve por defecto solo sus citas; puede ver las de otros (`test/e2e/consultar-agenda.e2e-spec.ts`)
- [ ] T009 [P] [US1] Prueba «Otra sede»: dada una sede que no está entre las sedes del usuario, cuando se pide su agenda, entonces se rechaza porque la sede no está entre las sedes del usuario — técnico: no está en el token; `SEDE_NO_PERMITIDA` (`test/e2e/consultar-agenda.e2e-spec.ts`)
- [ ] T010 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/consultar-agenda.service.spec.ts`)

### Implementation for User Story 1

- [ ] T011 [US1] `GET /api/citas` (Agenda de un rango): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`
- [ ] T012 [US1] Pantalla «Agenda» (`/agenda`) en `frontend/src/pages/citas/ConsultarAgendaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — Detalle de una cita (Prioridad: P2)

**Goal**: Como recepcionista, quiero ver el detalle de una cita, para responder al tutor.

**Independent Test**: Se puede abrir una cita y ver sus datos.

### Tests for User Story 2

- [ ] T013 [P] [US2] Prueba «Detalle»: dada una cita programada, cuando se abre, entonces se ven mascota, alertas, tutor, servicio, veterinario, horario y estado (`test/e2e/consultar-agenda.e2e-spec.ts`)

### Implementation for User Story 2

- [ ] T014 [US2] `GET /api/citas/{citaId}` (Detalle): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `CITA_NO_ENCONTRADA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T015 Cubrir con prueba y código: Una consulta abarca como máximo 31 días.
- [ ] T016 Cubrir con prueba y código: Las horas se muestran en la zona horaria de la clínica.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T017 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [ ] T018 Verificar NFR-001 — Rendimiento: una semana con unas 300 citas se abre con fluidez. — *técnico*: p95 < 300 ms para una semana con 300 citas
- [ ] T019 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [ ] T020 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-006-consultar-agenda.md` con `docs/test-case-template.md`
- [ ] T021 Revisar la marca `// Feature M2-006` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md) — aporta `cita`.
- `horario_franja` la crea [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md) (dependencia indirecta).
- `bloqueo_agenda` la crea [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
