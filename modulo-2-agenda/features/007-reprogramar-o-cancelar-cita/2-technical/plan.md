# Implementation Plan: Reprogramar o cancelar cita
<!-- Feature M2-007 -->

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

**Nota.** También responde 400 `DATOS_INVALIDOS` si el inicio es inválido o coincide con el actual y se mantiene el mismo veterinario.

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

- [ ] T001 Crear la rama `feature/M2-007-reprogramar-o-cancelar-cita` desde `develop`. Jorge gestiona la rama.
- [x] T002 Migración Prisma `<fecha>_reprogramar_o_cancelar_cita` con `cita_cambio` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración escrita y esquema validado. Verificado por el orquestador el 10-dic-2026 con `_orquestacion/pruebas-reales.ps1` (integración 50 de 50: la migración se aplica en limpio).
- [x] T003 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/citas/`: `CambioCita` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `TRANSICION_NO_PERMITIDA` → 409. Reutiliza `CITA_NO_ENCONTRADA` (M2-006), `VETERINARIO_NO_ENCONTRADO` (M2-001), `FUERA_DE_HORARIO` (M2-005), `HORARIO_OCUPADO` (M2-005), `MASCOTA_CON_CITA_EN_ESE_HORARIO` (M2-005), `CITA_EN_EL_PASADO` (M2-005)
- [x] T006 Puerto de entrada `ReprogramarOCancelarCitaUseCase` y puertos de salida (acceso a datos de `cita_cambio`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Pruebas unitarias de los filtros y e2e de aislamiento aprobadas. Verificado por el orquestador el 10-dic-2026 con `_orquestacion/pruebas-reales.ps1` (integración 50 de 50; sin `clinica_id` en el UPDATE falla la prueba de aislamiento, ruptura restaurada con el mismo SHA-256).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La recepcionista reprograma una cita (Prioridad: P1)

**Goal**: Como recepcionista, quiero mover una cita a otra hora, para atender el pedido del tutor sin perder el registro.

**Independent Test**: Se puede reprogramar y ver el cambio en el historial.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Reprogramar»: dada una cita `PROGRAMADA` a las 10:00, cuando se mueve a las 15:00 del mismo veterinario, entonces queda a las 15:00 y el historial guarda la hora anterior (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Espacio ocupado»: dado otra cita a las 15:00, cuando se intenta mover allí, entonces se rechaza con `HORARIO_OCUPADO` (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Ya en sala»: dada una cita `EN_SALA`, cuando se intenta reprogramar, entonces se rechaza con `TRANSICION_NO_PERMITIDA` (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Historial»: dada una cita reprogramada de las 10:00 a las 15:00 y luego cancelada por solicitud del tutor, cuando se consulta su historial, entonces se ven la reprogramación, con la hora anterior, y la cancelación, con su motivo, cada una con quién la hizo y cuándo (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/reprogramar-o-cancelar-cita.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/citas/reprogramar-o-cancelar-cita.repository.spec.ts`). Verificado por el orquestador el 10-dic-2026 con `_orquestacion/pruebas-reales.ps1` (integración 50 de 50).

### Implementation for User Story 1

- [x] T014 [US1] `PATCH /api/citas/{citaId}/reprogramar` (Reprograma): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `CITA_NO_ENCONTRADA`, `TRANSICION_NO_PERMITIDA`, `VETERINARIO_NO_ENCONTRADO`, `FUERA_DE_HORARIO`, `HORARIO_OCUPADO`, `MASCOTA_CON_CITA_EN_ESE_HORARIO`, `CITA_EN_EL_PASADO`, `VERSION_EN_CONFLICTO`
- [x] T015 [US1] Máquina de estados de `Cita` en el dominio con las transiciones manuales permitidas (M2-007, M2-008, M2-009) y las de M2-011; M2-010 usa una operación aparte `registrarAtencion()` que registra un hecho y acepta cualquier estado salvo `ATENDIDA`. La implementación de esa operación pertenece a M2-010.
- [x] T016 [US1] Al reprogramar, actualizar `agendada_en` = ahora (regla de las 3 horas del recordatorio, M2-017); `zona_horaria` de la cita no cambia
- [x] T017 [US1] Componente `ReprogramarOCancelarCita` dentro de la pantalla de M2-006 (`/agenda`), visible solo cuando aplica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — La recepcionista cancela una cita (Prioridad: P1)

**Goal**: Como recepcionista, quiero cancelar una cita con su motivo, para liberar el espacio.

**Independent Test**: Se puede cancelar y ver el espacio libre en la disponibilidad.

### Tests for User Story 2

<!-- Feature M2-017 -->
- [x] T018 [P] [US2] Prueba «Cancelar»: dada una cita `PROGRAMADA`, cuando se cancela por solicitud del tutor, entonces queda `CANCELADA`, el espacio se libera y no se envía recordatorio (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`). La e2e confirma que se libera, se excluye de las activas y se puede agendar otra cita. M2-017 comprobó que omite el envío en PostgreSQL en `test/integration/recordatorios/enviar-recordatorios.job.spec.ts`.
- [x] T019 [P] [US2] Prueba «Atendida»: dada una cita `ATENDIDA`, cuando se intenta cancelar, entonces se rechaza con `TRANSICION_NO_PERMITIDA` (`test/e2e/reprogramar-o-cancelar-cita.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T020 [US2] `PATCH /api/citas/{citaId}/cancelar` (Cancela): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `CITA_NO_ENCONTRADA`, `TRANSICION_NO_PERMITIDA`, `VERSION_EN_CONFLICTO`
- [x] T021 [US2] `GET /api/citas/{citaId}/cambios` (Historial de cambios): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `CITA_NO_ENCONTRADA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T022 Cubrir con prueba y código: Solo se reprograma una cita `PROGRAMADA`; se cancela una `PROGRAMADA` o `EN_SALA`.
<!-- Feature M2-017 -->
- [x] T023 Cubrir con prueba y código: Si ya se había enviado el recordatorio y la cita se reprograma, M2-017 envía uno nuevo para la nueva hora. El cambio de `agendada_en` pasó en e2e. La clave y el correo nuevos se comprobaron en PostgreSQL en `test/integration/recordatorios/enviar-recordatorios.job.spec.ts`.
- [x] T024 Cubrir con prueba y código: Quien cancela a mano elige entre solicitud del tutor, decisión de la clínica u otro (con una observación). El motivo «mascota inactivada» lo pone solo el sistema cuando cancela por el fallecimiento de la mascota (M2-011) y no se puede elegir aquí.
- [x] T025 Cubrir con prueba y código: Estos son cambios manuales: reprogramar solo desde `PROGRAMADA` y cancelar solo desde `PROGRAMADA` o `EN_SALA`. Cerrar una cita porque la atención ya ocurrió es otra cosa (M2-010).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T026 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T027 Verificar NFR-001 — Concurrencia: si dos personas cambian la misma cita a la vez, la segunda recibe un aviso y no se crean cruces. — *técnico*: control de versión y la misma restricción de exclusión de M2-005. Pasó la comprobación de versión y la traducción de `23P01` con dobles. Verificado por el orquestador el 10-dic-2026 con `_orquestacion/pruebas-reales.ps1` (integración 50 de 50: carreras de versión, veterinario y mascota sin cruces ni interbloqueos; sin bloqueo de fila ni condición de versión falla «Dos cambios simultáneos en la misma cita dan exactamente un VERSION_EN_CONFLICTO», ruptura restaurada con el mismo SHA-256).
- [x] T028 Medir los criterios de éxito SC-001 con las pruebas de esta feature. E2e confirma las entradas de historial y Jest verifica el cliente transaccional. Verificado por el orquestador el 10-dic-2026 con `_orquestacion/pruebas-reales.ps1` (integración 50 de 50: si falla el historial se revierte el UPDATE).
- [x] T029 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-007-reprogramar-o-cancelar-cita.md` con `docs/test-case-template.md`
- [x] T030 Revisar la marca `// Feature M2-007` en todos los archivos y que `npm test` y `npm run lint` pasen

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
- **Decisión de diseño (por confirmar con el equipo).** Los tres endpoints buscan por clínica, se ejecutan sin sede activa y devuelven `CITA_NO_ENCONTRADA` para un UUID inválido o una sede fuera del token. Horarios y veterinario se validan en la sede guardada.
- **Decisión de diseño (por confirmar con el equipo).** En los dos `PATCH`, la validación del DTO del cuerpo ocurre antes de validar `citaId`. Un cuerpo que incumple el DTO devuelve 400 `DATOS_INVALIDOS` incluso si la cita no existe o es inaccesible. El error informa solo de los campos inválidos.
- **Decisión de diseño (por confirmar con el equipo).** Las escrituras bloquean la cita con `SELECT … FOR UPDATE`. Se comprueba existencia y acceso, versión, transición y reglas restantes. El `UPDATE` repite los filtros de clínica, cita y versión e incrementa esta última.
- **Decisión de diseño (por confirmar con el equipo).** Se reprograman citas programadas con inicio con offset en múltiplos locales de 15 minutos, igual o posterior al reloj. Se conserva la duración, la zona y el veterinario salvo reasignación. Se excluye la propia cita y se rechaza un inicio idéntico con el mismo veterinario. Se conserva la información de Pacientes guardada al agendar. Se actualizan hora, copia del veterinario, `agendada_en`, versión y auditoría.
- **Decisión de diseño (por confirmar con el equipo).** Cambiar solo el veterinario permite reasignar una cita de un veterinario inactivo a otro activo con agenda en la sede. La prueba e2e cubre la reasignación de M2-001 T040.
- **Decisión de diseño (por confirmar con el equipo).** Se cancela desde `PROGRAMADA` o `EN_SALA`, incluidas las urgencias y las citas pasadas. Se guardan estado, hora y motivo. La observación se recorta y es obligatoria con `OTRO`. El límite de observación es 500 caracteres, como el motivo y las notas de M2-005.
- **Decisión de diseño (por confirmar con el equipo).** Las dos escrituras devuelven el mismo cuerpo de detalle que M2-006 con la versión actualizada. La pantalla refresca la agenda y el historial. Ante conflicto, muestra el mensaje y vuelve a solicitar el detalle.
- **Decisión de diseño (por confirmar con el equipo).** `cita_cambio` usa PK y FK compuestas por clínica e índice por clínica, cita y fecha. Guarda la copia del nombre del token y el autor, nulos para consumidores. Los `CHECK` validan tipos, motivos y los datos requeridos de cancelación y reprogramación. La migración manual es `20261210000200_reprogramar_o_cancelar_cita`. La fila de historial se escribe en la transacción del cambio. `INASISTENCIA` y `MASCOTA_INACTIVADA` quedan disponibles para M2-008 y M2-011.
- **Decisión de diseño (por confirmar con el equipo).** El historial ordena por instante e ID y devuelve horas con el offset de la zona del token. Los nombres de veterinarios se leen de `veterinario_agenda` en la misma clínica. Si no existe la copia, el veterinario se devuelve como nulo.
- **Decisión de diseño (por confirmar con el equipo).** Una tabla de dominio describe las transiciones de M2-007, M2-008, M2-009 y M2-011. Los endpoints usan las dos de M2-007. M2-010 registra el hecho con una operación aparte.
- **Decisión de diseño (por confirmar con el equipo).** `agendada_en` fija el instante para M2-017 y cancelar excluye la cita del conjunto de activas. La entrega y el reenvío de recordatorios se comprobarán con M2-017.
- **Decisión de diseño (por confirmar con el equipo).** El panel de detalle de `/agenda` muestra el historial a los tres roles de agenda. Recepción y administración ven acciones según estado. La disponibilidad existente admite `citaId` opcional con el servicio de la cita. Valida clínica y sede activa, conserva la duración y la zona de la cita al aplicar el horario, y excluye su espacio para permitir el desplazamiento parcial desde el panel.
- **Decisión de diseño (por confirmar con el equipo).** El filtro global traduce `TRANSICION_NO_PERMITIDA` a 409 con el mensaje del plan. El traductor compartido conserva los dos errores de exclusión de M2-005.
- **Decisión de diseño (por confirmar con el equipo).** Antes del `UPDATE` de reprogramación se adquieren bloqueos transaccionales consultivos en orden fijo, por veterinario de destino y mascota, ambos en la clínica. Evitan que dos movimientos escriban al mismo tiempo en la exclusión de un recurso compartido. El alta de M2-005 y los bloqueos de M2-001 conservan su orden de acceso.
