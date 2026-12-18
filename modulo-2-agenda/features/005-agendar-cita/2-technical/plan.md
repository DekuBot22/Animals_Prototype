# Implementation Plan: Agendar cita
<!-- Feature M2-005 -->
<!-- Feature M2-007 -->

**Date**: 2026-11-26  
**Spec**: [agendar_cita.md](../1-functional/agendar_cita.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-005` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md), [M2-003 Consultar paciente y tutor (M1)](../../003-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md), [M2-004 Consultar catálogo de servicios (M1)](../../004-consultar-catalogo-de-servicios-m1/1-functional/consultar_catalogo_de_servicios_m1.md)  

## Summary

La recepcionista agenda una cita para una mascota activa con un servicio agendable y un veterinario, en un espacio libre de su horario; la duración sale del catálogo de M1. Una urgencia es una cita inmediata que entra directo a la sala de espera sin validar horario; la registran la recepción, el veterinario o el administrador. «include» M2-003 y M2-004.

- Expone 3 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `cita`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE calcular los espacios libres de un servicio en una fecha y sede (veterinario opcional) a partir del horario del veterinario, quitando los bloqueos y las citas activas (M2-001), sin ofrecer espacios pasados. — *técnico*: franjas menos bloqueos menos citas activas
- **FR-003** — El sistema DEBE registrar las urgencias como citas inmediatas que quedan `EN_SALA`, con inicio en el momento del registro, sin validar horario, y permitirlo a la recepción, al veterinario y al administrador de clínica. — *técnico*: cita con `tipo = URGENCIA`
- **FR-004** — El sistema DEBE copiar en la cita mascota, alertas, tutor, contacto, autorización de recordatorios, servicio, duración y zona horaria de la clínica. — *técnico*: zona horaria del token

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `agenda`; crea `cita`; usa `veterinario_agenda`, `horario_franja`, `bloqueo_agenda`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: Rendimiento: la consulta de espacios libres responde con rapidez, incluida la consulta a M1. — *técnico*: disponibilidad p95 < 400 ms incluida la consulta a M1.  
**Constraints**: Una urgencia es una cita inmediata, distinta de las citas programadas. — *técnico*: `tipo = URGENCIA`. No se agenda fuera del horario del veterinario ni en doble turno. La duración de la cita sale del catálogo de servicios de M1; M2 no guarda precios.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 3 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/005-agendar-cita/
├── 1-functional/agendar_cita.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-005-agendar-cita.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── citas/
│   │       ├── cita.ts
│   │       └── espacio-disponible.ts
│   ├── errors/
│   │   ├── servicio-no-agendable.error.ts
│   │   ├── fuera-de-horario.error.ts
│   │   ├── horario-ocupado.error.ts
│   │   ├── mascota-con-cita-en-ese-horario.error.ts
│   │   └── cita-en-el-pasado.error.ts
│   └── ports/
│       ├── in/
│       │   └── citas/
│       │       └── agendar-cita.use-case.ts
│       └── out/
│           └── citas/
│               └── cita.repository.port.ts
├── application/
│   └── services/
│       └── citas/
│           └── agendar-cita.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── citas/
    │   │           └── agendar-cita.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── citas/
    │               └── prisma-cita.repository.ts
    └── config/
        └── citas.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_agendar_cita/
        └── migration.sql

test/
├── unit/
│   └── citas/
│       └── agendar-cita.service.spec.ts
├── e2e/
│   └── agendar-cita.e2e-spec.ts
└── integration/
    └── citas/
        └── agendar-cita.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── citas/
            └── AgendarCitaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-005`.

## Modelo de datos

### `cita` — Citas y urgencias

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `citaId` |
| clinica_id, sede_id | uuid |  |
| tipo | text | `PROGRAMADA` \| `URGENCIA` |
| estado | text | `PROGRAMADA` \| `EN_SALA` \| `EN_ATENCION` \| `ATENDIDA` \| `CANCELADA` \| `NO_ASISTIO` |
| mascota_id, mascota_nombre, especie_nombre |  | Copia de M1 al agendar |
| alertas | jsonb | Copia de M1 al agendar |
| tutor_id, tutor_nombre, tutor_email, tutor_telefono |  | Copia de M1; la mantiene M2-018 |
| acepta_recordatorios | bool | Copia de M1; la mantiene M2-018 |
| contacto_actualizado_en | timestamptz | Último `actualizadoEn` aplicado. Nulo en el alta. |
| veterinario_id, veterinario_nombre |  | Obligatorio en `PROGRAMADA`; opcional en `URGENCIA` |
| servicio_id, servicio_codigo, servicio_nombre, duracion_min |  | Copia de M1; opcional en `URGENCIA` |
| inicio, fin | timestamptz | fin = inicio + duración en la programada. En urgencia ambos guardan el instante de registro. |
| zona_horaria | text | Zona de la clínica tomada del token al crear la cita; la usa el proceso de recordatorios (M2-017), que no tiene token |
| agendada_en | timestamptz | Momento en que se creó o reprogramó por última vez (M2-005, M2-007); el recordatorio de cita solo se envía si `inicio` − `agendada_en` ≥ 3 horas |
| motivo, notas | text |  |
| llegada_en, atencion_iniciada_en | timestamptz |  |
| atiende_veterinario_id, atiende_veterinario_nombre |  | Quien la tomó en la sala |
| atencion_id, atendida_en |  | De `ATENCION_FINALIZADA` |
| cancelada_en, motivo_cancelacion |  |  |
| version | int |  |
| auditoría |  |  |
| (restricciones) |  | EXCLUDE gist sin cruce por veterinario y por mascota para `tipo = PROGRAMADA` y estados activos (`PROGRAMADA`, `EN_SALA`, `EN_ATENCION`) |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `veterinario_agenda` (de M2-001), `horario_franja` (de M2-001), `bloqueo_agenda` (de M2-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/disponibilidad` | RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `POST /api/citas` | RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `POST /api/citas/urgencias` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/disponibilidad` — Espacios libres

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| servicioId | query uuid | Sí |  |
| fecha | query date | Sí | Fecha local |
| veterinarioId | query uuid | No |  |

**Respuesta**: 200 `{ duracionMin, espacios: [ { inicio, fin, veterinarioId, veterinarioNombre } ] }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `SERVICIO_NO_ENCONTRADO` | El servicio no existe o está archivado. |
| 409 | `SERVICIO_NO_AGENDABLE` | El servicio no se puede agendar. |
| 424 | `PACIENTES_NO_DISPONIBLE` | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |

### `POST /api/citas` — Agenda una cita

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| mascotaId | uuid | Sí |  |
| servicioId | uuid | Sí |  |
| veterinarioId | uuid | Sí |  |
| inicio | datetime | Sí | Con offset; múltiplo de 15 min |
| motivo, notas | string | No | Hasta 500 |

**Respuesta**: 201 `{ citaId, estado: "PROGRAMADA", inicio, fin, version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 409 | `MASCOTA_FALLECIDA` | La mascota está registrada como fallecida. |
| 404 | `SERVICIO_NO_ENCONTRADO` | El servicio no existe o está archivado. |
| 409 | `SERVICIO_NO_AGENDABLE` | El servicio no se puede agendar. |
| 404 | `VETERINARIO_NO_ENCONTRADO` | El usuario no es un veterinario activo de la clínica o no tiene agenda en la sede. |
| 409 | `FUERA_DE_HORARIO` | El espacio está fuera del horario del veterinario o dentro de un bloqueo. |
| 409 | `HORARIO_OCUPADO` | El veterinario ya tiene una cita que se cruza con ese espacio. |
| 409 | `MASCOTA_CON_CITA_EN_ESE_HORARIO` | La mascota ya tiene una cita que se cruza con ese espacio. |
| 400 | `CITA_EN_EL_PASADO` | No se agenda en una hora que ya pasó. |
| 424 | `PACIENTES_NO_DISPONIBLE` | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |

### `POST /api/citas/urgencias` — Registra una urgencia

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| mascotaId | uuid | Sí |  |
| motivo | string | Sí | Hasta 500 |
| veterinarioId | uuid | No |  |

**Respuesta**: 201 `{ citaId, tipo: "URGENCIA", estado: "EN_SALA", version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 409 | `MASCOTA_FALLECIDA` | La mascota está registrada como fallecida. |
| 404 | `VETERINARIO_NO_ENCONTRADO` | El usuario no es un veterinario activo de la clínica o no tiene agenda en la sede. **Decisión de diseño (por confirmar con el equipo).** Aplica cuando se envía el identificador. |
| 424 | `PACIENTES_NO_DISPONIBLE` | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CITA_EN_EL_PASADO` | 400 | No se agenda en una hora que ya pasó. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `FUERA_DE_HORARIO` | 409 | El espacio está fuera del horario del veterinario o dentro de un bloqueo. |
| `HORARIO_OCUPADO` | 409 | El veterinario ya tiene una cita que se cruza con ese espacio. |
| `MASCOTA_CON_CITA_EN_ESE_HORARIO` | 409 | La mascota ya tiene una cita que se cruza con ese espacio. |
| `MASCOTA_FALLECIDA` | 409 | La mascota está registrada como fallecida. |
| `MASCOTA_NO_ENCONTRADA` | 404 | La mascota no existe en la clínica. |
| `PACIENTES_NO_DISPONIBLE` | 424 | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |
| `SERVICIO_NO_AGENDABLE` | 409 | El servicio no se puede agendar. |
| `SERVICIO_NO_ENCONTRADO` | 404 | El servicio no existe o está archivado. |
| `VETERINARIO_NO_ENCONTRADO` | 404 | El usuario no es un veterinario activo de la clínica o no tiene agenda en la sede. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-005-agendar-cita` desde `develop`. Jorge gestiona la rama.
- [x] T002 Migración Prisma `<fecha>_agendar_cita` con `cita` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Esquema validado. Verificado por el orquestador en PostgreSQL el 10-dic-2026: integración 40 de 40 (la migración se aplica en limpio).
- [x] T003 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/citas/`: `Cita`, `EspacioDisponible` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `SERVICIO_NO_AGENDABLE` → 409, `FUERA_DE_HORARIO` → 409, `HORARIO_OCUPADO` → 409, `MASCOTA_CON_CITA_EN_ESE_HORARIO` → 409, `CITA_EN_EL_PASADO` → 400. Reutiliza `MASCOTA_NO_ENCONTRADA` (M2-003), `MASCOTA_FALLECIDA` (M2-003), `SERVICIO_NO_ENCONTRADO` (M2-004), `VETERINARIO_NO_ENCONTRADO` (M2-001)
- [x] T006 Puerto de entrada `AgendarCitaUseCase` y puertos de salida (acceso a datos de `cita`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Verificado por el orquestador en PostgreSQL el 10-dic-2026: integración 40 de 40, incluido «Aislamiento de lecturas y exclusiones por clínica y ámbito de la disponibilidad por sede».

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La recepcionista agenda en un espacio libre (Prioridad: P1)

**Goal**: Como recepcionista, quiero ver los espacios libres y agendar una cita, para que el tutor sepa cuándo venir.

**Independent Test**: Se puede consultar disponibilidad, agendar y ver la cita en la agenda (M2-006).

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Espacios»: dada la Dra. Gómez con franja 08:00–12:00 y una cita 09:00–09:30, cuando se pide disponibilidad de una consulta de 30 minutos, entonces se ofrecen inicios cada 15 minutos que no se cruzan con 09:00–09:30 (`test/e2e/agendar-cita.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Agendar»: dado un espacio libre a las 10:00, cuando agenda a Luna con la Dra. Gómez, entonces la cita queda `PROGRAMADA` de 10:00 a 10:30 con la copia de Luna, sus alertas y el contacto del tutor (`test/e2e/agendar-cita.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Doble reserva»: dadas dos recepcionistas que eligen el mismo espacio a la vez, cuando ambas confirman, entonces una queda agendada y la otra recibe `HORARIO_OCUPADO` (`test/e2e/agendar-cita.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Fuera de horario»: dada la Dra. Gómez, que no atiende los sábados, cuando se agenda un sábado, entonces se rechaza con `FUERA_DE_HORARIO` (`test/e2e/agendar-cita.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Mascota fallecida»: dada una mascota registrada como fallecida en M1, cuando se intenta agendar, entonces se rechaza con `MASCOTA_FALLECIDA` (`test/e2e/agendar-cita.e2e-spec.ts`)
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/agendar-cita.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/citas/agendar-cita.repository.spec.ts`). Verificado por el orquestador en PostgreSQL el 10-dic-2026: integración 40 de 40 (8 de 8 de esta suite).

### Implementation for User Story 1

- [x] T015 [US1] `GET /api/disponibilidad` (Espacios libres): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `SERVICIO_NO_ENCONTRADO`, `SERVICIO_NO_AGENDABLE`, `PACIENTES_NO_DISPONIBLE`
- [x] T016 [US1] `POST /api/citas` (Agenda una cita): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `MASCOTA_NO_ENCONTRADA`, `MASCOTA_FALLECIDA`, `SERVICIO_NO_ENCONTRADO`, `SERVICIO_NO_AGENDABLE`, `VETERINARIO_NO_ENCONTRADO`, `FUERA_DE_HORARIO`, `HORARIO_OCUPADO`, `MASCOTA_CON_CITA_EN_ESE_HORARIO`, `CITA_EN_EL_PASADO`, `PACIENTES_NO_DISPONIBLE`
- [x] T017 [US1] Migración SQL con `CREATE EXTENSION btree_gist` y dos `EXCLUDE USING gist` (veterinario y mascota con `tstzrange(inicio, fin, '[)')`) para `tipo = 'PROGRAMADA'` y estados `PROGRAMADA`, `EN_SALA`, `EN_ATENCION`; traducir el error `23P01` a `HORARIO_OCUPADO` o `MASCOTA_CON_CITA_EN_ESE_HORARIO`. Verificado por el orquestador en PostgreSQL el 10-dic-2026: integración 40 de 40. Ruptura controlada: sin las dos exclusiones fallan las 4 pruebas de concurrencia, y al romper la traducción por nombre fallan las dos del veterinario o las dos de la mascota; migración y acceso a datos restaurados con el mismo SHA-256.
- [x] T018 [US1] Servicio de dominio puro `CalculadoraDisponibilidad` (franjas, bloqueos, citas, duración, zona horaria) con pruebas unitarias de bordes
- [x] T019 [US1] `ValidadorEspacioCita` reutilizable por M2-007; adaptador Prisma de `CitasEnRangoPort` (reemplaza el vacío de M2-001). El validador y la inyección se probaron. Verificado por el orquestador en PostgreSQL el 10-dic-2026: integración 40 de 40, incluida «Urgencia 10:05: impide bloquear 10:00–12:00 pero permite disponibilidad y cita programada a las 10:00».
- [x] T020 [US1] `CalculadoraDisponibilidad` y `ValidadorEspacioCita`: unir las franjas contiguas del mismo veterinario, sede y día (fin de una = inicio de la siguiente) antes de calcular espacios; la cita completa (`inicio` a `fin`) debe caber en la franja resultante o `FUERA_DE_HORARIO`
- [x] T021 [US1] Al crear la cita guardar `zona_horaria` (del token) y `agendada_en` = ahora; M2-007 vuelve a fijar `agendada_en` al reprogramar. Con ellos el proceso de M2-017 decide el recordatorio sin token
- [x] T022 [US1] Pantalla «Agendar cita» (`/agenda/nueva`) en `frontend/src/pages/citas/AgendarCitaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — La recepcionista registra una urgencia (Prioridad: P1)

**Goal**: Como recepcionista o veterinario, quiero registrar una urgencia de inmediato, para que un veterinario la atienda primero.

**Independent Test**: Se puede registrar una urgencia y verla de primera en la sala de espera (M2-009).

### Tests for User Story 2

- [x] T023 [P] [US2] Prueba «Urgencia»: dada una mascota que llega grave, cuando la recepcionista registra la urgencia con el motivo, entonces se crea una cita de urgencia que queda `EN_SALA`, sin veterinario obligatorio, de primera en la sala de espera — técnico: cita con `tipo = URGENCIA` y `estado = EN_SALA` (`test/e2e/agendar-cita.e2e-spec.ts`). Verificados el alta, el tipo, el estado y el instante de llegada. La posición en sala queda en T040.
- [x] T024 [P] [US2] Prueba «M1 caído»: dado que M1 no responde, cuando se registra la urgencia, entonces se informa `PACIENTES_NO_DISPONIBLE`; el veterinario atiende y la registra cuando M1 vuelva — técnico: responde `424 PACIENTES_NO_DISPONIBLE` (`test/e2e/agendar-cita.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T025 [US2] `POST /api/citas/urgencias` (Registra una urgencia): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `MASCOTA_NO_ENCONTRADA`, `MASCOTA_FALLECIDA`, `VETERINARIO_NO_ENCONTRADO` y `PACIENTES_NO_DISPONIBLE`
- [x] T026 [US2] `POST /api/citas/urgencias` admite `RECEPCIONISTA`, `VETERINARIO` y `ADMIN_CLINICA`; la urgencia usa `tipo = URGENCIA`, `estado = EN_SALA` y no pasa por el validador de horario ni entra en las restricciones de exclusión. Los roles y el alta fuera de horario pasaron en e2e. Verificado por el orquestador en PostgreSQL el 10-dic-2026: integración 40 de 40: la urgencia coexiste con una programada a las 10:00.

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: User Story 3 — Validaciones de la cita (Prioridad: P2)

**Goal**: Como recepcionista, quiero que el sistema me impida agendar citas imposibles, para no cometer errores.

**Independent Test**: Se puede intentar cada caso inválido y ver su rechazo.

### Tests for User Story 3

- [x] T027 [P] [US3] Prueba «Servicio no agendable»: dado un servicio que no se puede agendar, cuando se agenda, entonces se rechaza con `SERVICIO_NO_AGENDABLE` — técnico: `agendable = false` (`test/e2e/agendar-cita.e2e-spec.ts`)
- [x] T028 [P] [US3] Prueba «En el pasado»: dado que son las 11:00, cuando se agenda a las 10:00 de hoy, entonces se rechaza con `CITA_EN_EL_PASADO` (`test/e2e/agendar-cita.e2e-spec.ts`)
- [x] T029 [P] [US3] Prueba «Mascota ocupada»: dado Luna con cita a las 10:00 con otro veterinario, cuando se agenda a Luna a las 10:15, entonces se rechaza con `MASCOTA_CON_CITA_EN_ESE_HORARIO` (`test/e2e/agendar-cita.e2e-spec.ts`)
- [x] T030 [P] [US3] Prueba «La cita no cabe»: dada la Dra. Gómez con franja 08:00–12:00, cuando se agenda una consulta de 30 minutos a las 11:45, entonces se rechaza con `FUERA_DE_HORARIO`: la cita debe caber completa en el horario (`test/e2e/agendar-cita.e2e-spec.ts`)
- [x] T031 [P] [US3] Prueba «Franjas seguidas»: dada la Dra. Gómez con franjas 08:00–12:00 y 12:00–14:00 en la misma sede, cuando se agenda una consulta de 30 minutos a las 11:45, entonces la cita queda `PROGRAMADA` de 11:45 a 12:15, porque las dos franjas cuentan como una sola (`test/e2e/agendar-cita.e2e-spec.ts`)

### Implementation for User Story 3


**Checkpoint**: la historia 3 funciona y se puede demostrar sola.

---

## Phase 6: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T032 Cubrir con prueba y código: Los espacios se ofrecen cada 15 minutos y duran lo que dice el servicio.
- [x] T033 Cubrir con prueba y código: Las urgencias no ocupan la agenda del veterinario: pueden coexistir con citas programadas. Las pruebas locales pasaron. Verificado por el orquestador en PostgreSQL el 10-dic-2026: integración 40 de 40 con las exclusiones reales.
- [x] T034 Cubrir con prueba y código: Una cita debe caber completa en el horario del veterinario: dos franjas seguidas de la misma sede (por ejemplo 08:00–12:00 y 12:00–14:00) cuentan como una sola.
- [x] T035 Cubrir con prueba y código: La copia de alertas y contacto se toma al agendar; M2-018 mantiene al día el contacto y la autorización. La copia se verificó localmente. La lectura de la fila en PostgreSQL se verificó (integración 40 de 40, 10-dic-2026). Queda la actualización posterior, que es de M2-018. Cerrada por el orquestador el 16-dic-2026: M2-018 mantiene el contacto y la autorización (`actualizar-contacto-del-tutor.consumer.spec.ts`, agenda 199 de 199).
- [x] T036 Cubrir con prueba y código: Desde esta pantalla se enlaza a M1 para registrar un tutor o una mascota nuevos (navegación, no llamada).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T037 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T038 Verificar NFR-001 — Concurrencia: el sistema garantiza que no haya cruces aun cuando dos personas agenden a la vez. — *técnico*: la base de datos lo garantiza con una restricción de exclusión. Verificado por el orquestador en PostgreSQL el 10-dic-2026: integración 40 de 40: dos inserciones simultáneas y dos llamadas concurrentes al caso de uso (veterinario y mascota) dejan una sola cita; ruptura controlada hecha (ver T017).
- [x] T039 Verificar NFR-002 — Rendimiento: la consulta de espacios libres responde con rapidez, incluida la consulta a M1. — *técnico*: disponibilidad p95 < 400 ms incluida la consulta a M1. Medido el 17-dic-2026 con M1 real, con `npm run medir` de la suite `integracion/`: p95 de 83,3 ms con 200 consultas, y M1 recibió cada una. El detalle está en `implementacion.md`.
- [x] T040 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature. SC-001 verificado en PostgreSQL con las exclusiones reales y su ruptura controlada (10-dic-2026). SC-002 verifica el alta `EN_SALA` y el instante de llegada en memoria. El orden de la sala llega con M2-009. Cerrada por el orquestador el 16-dic-2026: el orden de la sala (urgencias primero y después por llegada) lo verifican la e2e y la unitaria de `consultar-sala-de-espera` (M2-009).
- [x] T041 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-005-agendar-cita.md` con `docs/test-case-template.md`
- [x] T042 Revisar la marca `// Feature M2-005` en todos los archivos y que `npm test` y `npm run lint` pasen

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
- **User Story 3 (P2)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md) — aporta `veterinario_agenda`, `horario_franja`, `bloqueo_agenda`.
- [M2-003 Consultar paciente y tutor (M1)](../../003-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md).
- [M2-004 Consultar catálogo de servicios (M1)](../../004-consultar-catalogo-de-servicios-m1/1-functional/consultar_catalogo_de_servicios_m1.md).

<!-- Feature M2-011 -->
## Notes

- Corrección posterior del tramo M2-011. Agendar una `PROGRAMADA` comparte los bloqueos transaccionales de reprogramación. Adquiere veterinario (20701) y después mascota (20702) antes del INSERT. La integración observa el bloqueo y repite veinte veces el cruce de veterinarios por mascota.

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): una cita debe caber completa en el horario del veterinario, y dos franjas seguidas de la misma sede (por ejemplo 08:00–12:00 y 12:00–14:00) cuentan como una sola.
- Decisión de diseño (por confirmar con el equipo). La cita guarda el momento en que se agendó o reprogramó por última vez (columna nueva `agendada_en`) para aplicar la regla de las 3 horas del recordatorio (M2-017) sin depender de la sesión del usuario.
- El cliente de S-M1-02 conserva `agendable` como booleano validado en `obtenerServicio`. El catálogo que consume la pantalla conserva su proyección de identificador, código, nombre y duración.
- **Decisión de diseño (por confirmar con el equipo).** Una urgencia tiene `inicio = fin = llegada_en` con el instante de registro. Se guardan nulos `servicio_*` y `duracion_min`. Por disponibilidad, validación de espacio y exclusiones GiST solo cuentan las programadas activas. Para `CITAS_EN_BLOQUEO` el acceso a datos busca una urgencia activa por su instante `inicio` en el rango semiabierto del bloqueo. El veterinario opcional debe estar activo y tener agenda en la sede.
- **Decisión de diseño (por confirmar con el equipo).** La disponibilidad con un veterinario que carece de franja en la fecha y sede devuelve una lista vacía. Sin veterinario se ordena por inicio y, en caso de empate, por nombre e identificador.
- **Decisión de diseño (por confirmar con el equipo).** M2-007 amplió `GET /api/disponibilidad` con el parámetro opcional `citaId` para calcular los espacios al reprogramar. Sin `citaId` se aplica el comportamiento de M2-005.
- **Decisión de diseño (por confirmar con el equipo).** `VITE_PACIENTES_FRONTEND_URL` apunta al frontend de M1 y tiene por defecto `http://localhost:5171`. Recepción y administración pueden navegar a `/mascotas` y `/tutores`, donde M1 permite registrar.
- **Decisión de diseño (por confirmar con el equipo).** Un usuario cuyo único rol es `VETERINARIO` ve únicamente «Registrar urgencia» en la pantalla de Agenda.
- **Decisión de diseño (por confirmar con el equipo).** Se evalúa `CITA_EN_EL_PASADO` antes de consultar a M1. Un inicio pasado con una mascota inexistente devuelve 400 `CITA_EN_EL_PASADO` antes de que se pueda devolver 404 `MASCOTA_NO_ENCONTRADA`.
- **Decisión de diseño (por confirmar con el equipo).** La exclusión del veterinario se aplica por clínica sin incluir la sede. Impide que un veterinario tenga citas que se crucen en sedes distintas de la misma clínica.
- **Decisión de diseño (por confirmar con el equipo).** Las restricciones `cita_datos_por_tipo` y `cita_veterinario_completo` exigen veterinario, servicio y duración positiva en una cita programada, con `fin - inicio = duracion_min` en minutos. En una urgencia, los datos del servicio y la duración son nulos y `llegada_en = inicio = fin`. El identificador y el nombre del veterinario se guardan juntos o ambos quedan nulos. Si una feature futura necesita un servicio en una urgencia, deberá flexibilizar `cita_datos_por_tipo` mediante una migración.
- **Hueco del contrato.** La ficha de Pacientes entrega contacto y autorización sin un instante de actualización del tutor. `contacto_actualizado_en` representa el último evento de contacto aplicado y comienza nulo. M2-018 debe resolver cómo distinguir un evento previo a la copia inicial. [Ficha de Pacientes](../../../../docs/contratos-integracion.md#s-m1-01-consultar-paciente-y-tutor) · [Contrato de TUTOR_ACTUALIZADO](../../../../docs/contratos-integracion.md#tutor_actualizado-tutoractualizado)
