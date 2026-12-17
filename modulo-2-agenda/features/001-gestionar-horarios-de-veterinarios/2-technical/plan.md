<!-- Feature M2-001 -->
<!-- Feature M2-006 -->
<!-- Feature M2-005 -->
# Implementation Plan: Gestionar horarios de veterinarios

**Date**: 2026-11-26  
**Spec**: [gestionar_horarios_de_veterinarios.md](../1-functional/gestionar_horarios_de_veterinarios.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `horarios` · **Feature**: `M2-001` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

El administrador define las franjas semanales de cada veterinario por sede y registra bloqueos (vacaciones, permisos). Los veterinarios y las sedes vienen de M0; M2 guarda una copia mínima para agendar sin llamar a M0 y para los mensajes de recordatorio, que no pueden consultar a otro módulo. — *técnico*: datos de M0 vía S-M0-01

- Expone 7 endpoint(s) REST propios con guard de rol y de sede.
- Consulta `S-M0-01` con un cliente HTTP con timeout de 500 ms y circuit breaker (`opossum`).
- Crea las tablas `veterinario_agenda`, `horario_franja`, `bloqueo_agenda`, `datos_clinica`, `datos_sede`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE listar al administrador de clínica los veterinarios activos de la plataforma (M0) con sus franjas, marcando los que tienen franjas pero ya no están activos en M0; si M0 no responde, DEBE mostrar la copia guardada indicando que es una copia. — *técnico*: `GET /api/usuarios?rol=VETERINARIO` de S-M0-01; si falla, `GET /admin/veterinarios` responde `200` con `origen: "COPIA_LOCAL"` y `sincronizadoEn`
- **FR-002** — El sistema DEBE reemplazar las franjas semanales de un veterinario (sede, día, hora de inicio y de fin), validando que esté activo en M0, que cada sede esté entre sus sedes en M0 y que sus franjas no se crucen, ni siquiera entre sedes; mientras M0 no responda, no se guardan cambios. — *técnico*: si M0 no responde, `424 PLATAFORMA_NO_DISPONIBLE`
- **FR-004** — El sistema DEBE sincronizar la copia de la clínica (nombre comercial, zona horaria) y de las sedes (nombre, dirección, teléfono, activa) desde la plataforma (M0). — *técnico*: S-M0-01

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `@nestjs/axios`, `opossum`  
**Storage**: PostgreSQL 16, base `agenda`; crea `veterinario_agenda`, `horario_franja`, `bloqueo_agenda`, `datos_clinica`, `datos_sede`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: M0 es el dueño de usuarios y sedes; M2 solo guarda la copia mínima que necesita. Solo se agenda a un veterinario con franjas en la sede (M2-005).  
**Scale/Scope**: 7 endpoint(s) propios, 0 de servicio, 5 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 3 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/001-gestionar-horarios-de-veterinarios/
├── 1-functional/gestionar_horarios_de_veterinarios.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── S-M0-01-consultar-datos-de-plataforma.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-001-gestionar-horarios-de-veterinarios.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── horarios/
│   │       ├── agenda-veterinario.ts
│   │       ├── franja.ts
│   │       ├── bloqueo.ts
│   │       └── datos-clinica-sede.ts
│   ├── errors/
│   │   ├── veterinario-no-encontrado.error.ts
│   │   ├── sede-no-encontrada.error.ts
│   │   ├── franja-invalida.error.ts
│   │   ├── franja-superpuesta.error.ts
│   │   ├── bloqueo-invalido.error.ts
│   │   ├── bloqueo-no-encontrado.error.ts
│   │   └── citas-en-bloqueo.error.ts
│   └── ports/
│       ├── in/
│       │   └── horarios/
│       │       └── gestionar-horarios-de-veterinarios.use-case.ts
│       └── out/
│           ├── horarios/
│           │   ├── veterinario-agenda.repository.port.ts
│           │   ├── horario-franja.repository.port.ts
│           │   ├── bloqueo-agenda.repository.port.ts
│           │   ├── datos-clinica.repository.port.ts
│           │   └── datos-sede.repository.port.ts
│           └── plataforma.port.ts
├── application/
│   └── services/
│       └── horarios/
│           └── gestionar-horarios-de-veterinarios.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── horarios/
    │   │           └── gestionar-horarios-de-veterinarios.controller.ts
    │   └── out/
    │       ├── persistence/
    │       │   └── horarios/
    │       │       ├── prisma-veterinario-agenda.repository.ts
    │       │       ├── prisma-horario-franja.repository.ts
    │       │       ├── prisma-bloqueo-agenda.repository.ts
    │       │       ├── prisma-datos-clinica.repository.ts
    │       │       └── prisma-datos-sede.repository.ts
    │       └── http/
    │           └── plataforma-http.client.ts
    └── config/
        └── horarios.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_gestionar_horarios_de_veterinarios/
        └── migration.sql

test/
├── unit/
│   └── horarios/
│       └── gestionar-horarios-de-veterinarios.service.spec.ts
├── e2e/
│   └── gestionar-horarios-de-veterinarios.e2e-spec.ts
├── integration/
│   └── horarios/
│       └── gestionar-horarios-de-veterinarios.repository.spec.ts
└── contract/
    └── s-m0-01.client.contract-spec.ts

frontend/
└── src/
    └── pages/
        └── horarios/
            └── GestionarHorariosDeVeterinariosPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-001`.

## Modelo de datos

### `veterinario_agenda` — Copia mínima de cada veterinario de M0 que tiene agenda

| Columna | Tipo | Regla |
|---|---|---|
| veterinario_id | uuid | PK (usuarioId de M0) |
| clinica_id | uuid |  |
| nombre | text | Copia de M0 |
| sedes | uuid[] | Copia de M0 |
| activo_en_m0 | bool | false si dejó de aparecer en S-M0-01 |
| sincronizado_en | timestamptz |  |
| version | int | Control optimista de sus franjas |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `horario_franja` — Franjas semanales de atención

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| veterinario_id | uuid | FK veterinario_agenda |
| sede_id | uuid |  |
| dia_semana | int | 1 (lunes) a 7 (domingo) |
| hora_inicio, hora_fin | time | Múltiplos de 15 min; inicio < fin; no cruza medianoche |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `bloqueo_agenda` — Vacaciones, permisos y otros bloqueos

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| veterinario_id | uuid |  |
| inicio, fin | timestamptz | inicio < fin |
| motivo | text | `VACACIONES` \| `PERMISO` \| `CAPACITACION` \| `OTRO` |
| observacion | text |  |
| creado_por, creado_en |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `datos_clinica` — Copia de datos de la clínica (M0) para los mensajes

| Columna | Tipo | Regla |
|---|---|---|
| clinica_id | uuid | PK |
| nombre_comercial | text |  |
| zona_horaria | text |  |
| sincronizado_en | timestamptz |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `datos_sede` — Copia de las sedes (M0) para validar y para los mensajes

| Columna | Tipo | Regla |
|---|---|---|
| sede_id | uuid | PK |
| clinica_id | uuid |  |
| nombre, direccion, telefono | text |  |
| activa | bool |  |
| sincronizado_en | timestamptz |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /admin/veterinarios` | ADMIN_CLINICA | No |
| `PUT /admin/veterinarios/{veterinarioId}/franjas` | ADMIN_CLINICA | No |
| `GET /admin/bloqueos` | ADMIN_CLINICA | No |
| `POST /admin/bloqueos` | ADMIN_CLINICA | No |
| `DELETE /admin/bloqueos/{bloqueoId}` | ADMIN_CLINICA | No |
| `POST /admin/plataforma/sincronizar` | ADMIN_CLINICA | No |
| `GET /api/veterinarios` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /admin/veterinarios` — Veterinarios de M0 con sus franjas en M2

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 `{ origen: "PLATAFORMA" | "COPIA_LOCAL", sincronizadoEn, sedes: [ { sedeId, nombre, activa } ], items: [ { veterinarioId, nombre, sedes, activoEnM0, franjas: [ { sedeId, diaSemana, horaInicio, horaFin } ], version } ] }`. La lista de sedes viene de M0 si responde. Si M0 no está disponible, la respuesta usa `origen: "COPIA_LOCAL"` y las sedes guardadas en `datos_sede`.

### `PUT /admin/veterinarios/{veterinarioId}/franjas` — Reemplaza las franjas (exige M0: responde 424 si no responde)

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| franjas[] | array | Sí | `{ sedeId, diaSemana (1-7), horaInicio "HH:MM", horaFin "HH:MM" }`. Vacío elimina todas, incluso si el veterinario dejó de estar activo en M0 y existe en la copia local. |
| version | int | Si ya tiene franjas |  |

**Respuesta**: 200 `{ version, citasFueraDeHorario: [ { citaId, inicio, mascotaNombre } ] }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `VETERINARIO_NO_ENCONTRADO` | Para asignar franjas, el veterinario debe estar activo en M0. Para quitarlas todas, debe estar activo en M0 o existir en la copia local. |
| 404 | `SEDE_NO_ENCONTRADA` | La sede no existe en la clínica o está inactiva. |
| 400 | `FRANJA_INVALIDA` | La franja debe tener inicio menor que fin, en múltiplos de 15 minutos y sin cruzar la medianoche. |
| 409 | `FRANJA_SUPERPUESTA` | El veterinario ya tiene una franja que se cruza con esa (en esta u otra sede). |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |
| 424 | `PLATAFORMA_NO_DISPONIBLE` | Plataforma no respondió a tiempo. Intente de nuevo en unos segundos. |

### `GET /admin/bloqueos` — Lista bloqueos

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| veterinarioId, desde, hasta | query | No |  |

**Respuesta**: 200 `{ items }`. Los campos `inicio`, `fin` y `creadoEn` se devuelven con el offset de la clínica.

### `POST /admin/bloqueos` — Registra un bloqueo

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| veterinarioId | uuid | Sí |  |
| inicio, fin | datetime | Sí | Con offset |
| motivo | enum | Sí | `VACACIONES` \| `PERMISO` \| `CAPACITACION` \| `OTRO` |
| observacion | string | No |  |

**Respuesta**: 201 `{ bloqueoId }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `VETERINARIO_NO_ENCONTRADO` | El usuario no es un veterinario activo de la clínica o no tiene agenda en la sede. |
| 400 | `BLOQUEO_INVALIDO` | El bloqueo debe terminar después de empezar. |
| 409 | `CITAS_EN_BLOQUEO` | Hay citas activas en ese rango; reprográmelas antes de bloquear. |

### `DELETE /admin/bloqueos/{bloqueoId}` — Elimina un bloqueo

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 204

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `BLOQUEO_NO_ENCONTRADO` | El bloqueo no existe. |

### `POST /admin/plataforma/sincronizar` — Actualiza la copia de clínica y sedes desde M0

**Roles**: `ADMIN_CLINICA` · **Historia**: US3

**Respuesta**: 200 `{ clinica: { nombreComercial, zonaHoraria }, sedes: [ { sedeId, nombre, direccion, telefono, activa } ] }` (`direccion` y `telefono` son `string|null`)

| HTTP | codigoError | Cuándo |
|---|---|---|
| 424 | `PLATAFORMA_NO_DISPONIBLE` | Plataforma no respondió a tiempo. Intente de nuevo en unos segundos. |

### `GET /api/veterinarios` — Veterinarios con franjas en la sede activa

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

**Respuesta**: 200 `{ items: [ { veterinarioId, nombre } ] }`

## Integración REST saliente

### `S-M0-01` Consultar datos de plataforma (`M0-005`)

- Base: `PLATAFORMA_BASE_URL`; timeout `PLATAFORMA_TIMEOUT_MS` (500 ms); circuit breaker de 5 fallos y 30 s.
- Cabeceras: `Authorization` (token del usuario), `X-Modulo-Cliente: AGENDA`, `X-Correlacion-Id`.
- Endpoints: `GET /api/usuarios`, `GET /api/sedes`, `GET /api/clinica`.

| Respuesta del proveedor | Qué hace este módulo |
|---|---|
| 200 con cuerpo válido (importes como texto) | Usa los datos |
| 404 con `ErrorApi` estructurado | Error de negocio con el mismo código (no cuenta para el circuito) |
| Timeout, 5xx, error de red, cuerpo malformado u otro 4xx | `424 PLATAFORMA_NO_DISPONIBLE`; nunca un valor supuesto |
| Circuito abierto | `424 PLATAFORMA_NO_DISPONIBLE` sin llamar |

Contrato: [contracts/S-M0-01-consultar-datos-de-plataforma.md](contracts/S-M0-01-consultar-datos-de-plataforma.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `BLOQUEO_INVALIDO` | 400 | El bloqueo debe terminar después de empezar. |
| `BLOQUEO_NO_ENCONTRADO` | 404 | El bloqueo no existe. |
| `CITAS_EN_BLOQUEO` | 409 | Hay citas activas en ese rango; reprográmelas antes de bloquear. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `FRANJA_INVALIDA` | 400 | La franja debe tener inicio menor que fin, en múltiplos de 15 minutos y sin cruzar la medianoche. |
| `FRANJA_SUPERPUESTA` | 409 | El veterinario ya tiene una franja que se cruza con esa (en esta u otra sede). |
| `PLATAFORMA_NO_DISPONIBLE` | 424 | Plataforma no respondió a tiempo. Intente de nuevo en unos segundos. |
| `SEDE_NO_ENCONTRADA` | 404 | La sede no existe en la clínica o está inactiva. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |
| `VETERINARIO_NO_ENCONTRADO` | 404 | El usuario no es un veterinario activo de la clínica o no tiene agenda en la sede. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-001-gestionar-horarios-de-veterinarios` desde `develop` **Pendiente.** Jorge gestiona la rama.
- [x] T002 Migración Prisma `<fecha>_gestionar_horarios_de_veterinarios` con `veterinario_agenda`, `horario_franja`, `bloqueo_agenda`, `datos_clinica`, `datos_sede` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) Aplicada en PostgreSQL con `pruebas-reales.ps1` (9-dic-2026).
- [x] T003 Registrar en `src/infrastructure/config/horarios.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 Agregar `PLATAFORMA_BASE_URL` y `PLATAFORMA_TIMEOUT_MS` a `.env.example` y a la validación de configuración
- [x] T005 Cliente `PlataformaHttpClient` para S-M0-01 con `PLATAFORMA_BASE_URL`, `PLATAFORMA_TIMEOUT_MS` (500 ms) y circuit breaker; reenvía el token del administrador y traduce fallas a `PLATAFORMA_NO_DISPONIBLE` (solo `PUT /admin/veterinarios/{veterinarioId}/franjas` y `POST /admin/plataforma/sincronizar` lo devuelven como 424)

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T006 [P] Modelo de dominio en `src/domain/model/horarios/`: `AgendaVeterinario`, `Franja`, `Bloqueo`, `DatosClinicaSede` con sus invariantes (sin NestJS ni Prisma)
- [x] T007 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `VETERINARIO_NO_ENCONTRADO` → 404, `SEDE_NO_ENCONTRADA` → 404, `FRANJA_INVALIDA` → 400, `FRANJA_SUPERPUESTA` → 409, `BLOQUEO_INVALIDO` → 400, `BLOQUEO_NO_ENCONTRADO` → 404, `CITAS_EN_BLOQUEO` → 409
- [x] T008 Puerto de entrada `GestionarHorariosDeVeterinariosUseCase` y puertos de salida (acceso a datos de `veterinario_agenda`, `horario_franja`, `bloqueo_agenda`, `datos_clinica`, `datos_sede`)
- [x] T009 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas Aislamiento verificado en PostgreSQL; una ruptura controlada del filtro hace fallar la prueba.
- [x] T010 Puerto y adaptador HTTP para `S-M0-01` con la tabla de traducción de [Integración REST saliente](#integración-rest-saliente)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador define las franjas de cada veterinario (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero definir en qué días, horas y sedes atiende cada veterinario, para que la recepción solo agende en espacios reales.

**Independent Test**: Se puede definir una franja y verla como disponibilidad en la pantalla de agendar.

### Tests for User Story 1

- [x] T011 [P] [US1] Prueba «Franjas por sede»: dada la Dra. Gómez activa en M0 con las sedes A y B, cuando define lunes a viernes 08:00–12:00 en A y 14:00–18:00 en B, entonces quedan guardadas y la recepción ve sus espacios en cada sede (`test/e2e/gestionar-horarios-de-veterinarios.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Franja superpuesta»: dada una franja del lunes 08:00–12:00 en A, cuando agrega el lunes 11:00–13:00 en B, entonces se rechaza con `FRANJA_SUPERPUESTA`: un veterinario no está en dos sedes a la vez (`test/e2e/gestionar-horarios-de-veterinarios.e2e-spec.ts`)
- [x] T013 [P] [US1] Prueba «Veterinario retirado»: dado un veterinario con franjas que fue desactivado en M0, cuando el administrador abre la pantalla, entonces aparece marcado "inactivo en M0" para que elimine sus franjas (`test/e2e/gestionar-horarios-de-veterinarios.e2e-spec.ts`). Las e2e comprueban el borrado con versión, la conservación de la copia inactiva y el informe de citas. Vitest verifica el botón en la vista de solo lectura. El caso adicional pasó en PostgreSQL con el orquestador.
- [x] T014 [P] [US1] Prueba «M0 no responde»: dado que M0 está caído, cuando el administrador abre la pantalla, entonces se muestra la copia guardada con un aviso de que son datos guardados y no se pueden guardar cambios en las franjas hasta que M0 vuelva — técnico: la consulta responde `200` con `origen: "COPIA_LOCAL"` y `sincronizadoEn`; solo guardar franjas responde `424 PLATAFORMA_NO_DISPONIBLE` (`test/e2e/gestionar-horarios-de-veterinarios.e2e-spec.ts`)
- [x] T015 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/horarios/gestionar-horarios-de-veterinarios.service.spec.ts`)
- [x] T016 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/horarios/gestionar-horarios-de-veterinarios.repository.spec.ts`). Aprobada en PostgreSQL por el orquestador: 5 de 5 casos, incluidos el borrado y la sincronización anterior.
- [x] T017 [P] [US1] Prueba de contrato del cliente de `S-M0-01` contra un stub con 200, 404, 5xx, timeout y cuerpo malformado (`test/contract/s-m0-01.client.contract-spec.ts`)

### Implementation for User Story 1

- [x] T018 [US1] `GET /admin/veterinarios` (Veterinarios de M0 con sus franjas en M2): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T019 [US1] `PUT /admin/veterinarios/{veterinarioId}/franjas` (Reemplaza las franjas (exige M0: responde 424 si no responde)): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `VETERINARIO_NO_ENCONTRADO`, `SEDE_NO_ENCONTRADA`, `FRANJA_INVALIDA`, `FRANJA_SUPERPUESTA`, `VERSION_EN_CONFLICTO`, `PLATAFORMA_NO_DISPONIBLE`
- [x] T020 [US1] `GET /api/veterinarios` (Veterinarios con franjas en la sede activa): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos
- [x] T021 [US1] `GET /admin/veterinarios`: si el cliente de M0 falla, responder `200` con la copia de `veterinario_agenda` y `origen: "COPIA_LOCAL"` más `sincronizadoEn`; con M0 disponible, `origen: "PLATAFORMA"` y actualizar la copia
- [x] T022 [US1] Agregado `AgendaVeterinario.reemplazarFranjas()` con la validación de cruces entre todas sus franjas (todas las sedes)
- [x] T023 [US1] Veterinario con `activo_en_m0 = false` y citas activas: no cancelar ni mover citas; devolverlo marcado `activoEnM0: false` en `GET /admin/veterinarios` y en la agenda (M2-006) Marcado y conservación verificados en M2-001. En la agenda, M2-006 devuelve `veterinario.activo: false` en la lista y en el detalle tras retirar al veterinario (integración «Aísla la lista por clínica y sede y el detalle por clínica con ids repetidos»), verificado por el orquestador en PostgreSQL el 10-dic-2026 (44 de 44).
- [x] T024 [US1] Pantalla «Horarios de veterinarios» (`/configuracion/horarios`) en `frontend/src/pages/horarios/GestionarHorariosDeVeterinariosPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador bloquea la agenda (Prioridad: P2)

**Goal**: Como administrador, quiero bloquear la agenda de un veterinario por vacaciones o permisos, para que no se le asignen citas.

**Independent Test**: Se puede bloquear un rango y comprobar que no se ofrecen espacios en él.

### Tests for User Story 2

- [x] T025 [P] [US2] Prueba «Bloqueo»: dado el Dr. Ruiz sin citas del 20 al 27, cuando se registran vacaciones en ese rango, entonces no se ofrecen espacios suyos en esas fechas (`test/e2e/gestionar-horarios-de-veterinarios.e2e-spec.ts`)
- [x] T026 [P] [US2] Prueba «Citas en el rango»: dadas dos citas programadas del Dr. Ruiz el 21, cuando se intenta bloquear del 20 al 27, entonces se rechaza con `CITAS_EN_BLOQUEO` y la lista de citas para reprogramarlas (M2-007) (`test/e2e/gestionar-horarios-de-veterinarios.e2e-spec.ts`)
- [x] T027 [P] [US2] Prueba «Quitar un bloqueo»: dadas unas vacaciones del Dr. Ruiz registradas del 20 al 27, cuando el administrador elimina el bloqueo, entonces vuelven a ofrecerse espacios suyos en esas fechas (`test/e2e/gestionar-horarios-de-veterinarios.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T028 [US2] `GET /admin/bloqueos` (Lista bloqueos): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T029 [US2] `POST /admin/bloqueos` (Registra un bloqueo): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `VETERINARIO_NO_ENCONTRADO`, `BLOQUEO_INVALIDO`, `CITAS_EN_BLOQUEO`
- [x] T030 [US2] `DELETE /admin/bloqueos/{bloqueoId}` (Elimina un bloqueo): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `BLOQUEO_NO_ENCONTRADO`
- [x] T031 [US2] Puerto `CitasEnRangoPort` (contexto horarios) con un adaptador vacío; M2-005 lo reemplaza por el adaptador Prisma sobre `cita`
- [x] T032 [US2] Definir "cita activa" en un solo lugar del dominio (`estado` en `PROGRAMADA`, `EN_SALA`, `EN_ATENCION`, con `tipo` `PROGRAMADA` o `URGENCIA`) y usarla en `CITAS_EN_BLOQUEO`, en la disponibilidad (M2-005) y en las consultas del veterinario inactivo. M2-005 reutiliza los estados activos. La disponibilidad y el alta programada solo descuentan programadas activas. `CITAS_EN_BLOQUEO` incluye urgencias activas como instantes. Los casos con memoria pasaron. La consulta real en PostgreSQL la verificó el orquestador el 10-dic-2026 (integración de M2-005, 40 de 40). M2-006 verifica la vista del inactivo con la API en memoria y la pantalla en Vitest, y el orquestador comprobó esa proyección contra PostgreSQL el 10-dic-2026 (integración de M2-006, 42 de 42). M2-007 reutiliza la misma regla al reprogramar y reasignar (`ValidadorEspacioCita` y `listarProgramadas`); el orquestador lo verificó en PostgreSQL el 10-dic-2026 (integración de M2-007, 53 de 53).

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: User Story 3 — M2 conserva los datos de la clínica y de las sedes (Prioridad: P2)

**Goal**: Como administrador, quiero que M2 tenga al día el nombre de la clínica y las sedes, para que los recordatorios digan a dónde ir.

**Independent Test**: Se puede cambiar el nombre comercial en M0, abrir esta pantalla y ver el nombre nuevo en un recordatorio.

### Tests for User Story 3

<!-- Feature M2-017 -->
- [x] T033 [P] [US3] Prueba «Sincronización»: dado que la clínica cambió su nombre comercial en M0, cuando el administrador abre la pantalla de horarios, entonces M2 actualiza su copia y los siguientes recordatorios usan el nombre nuevo (`test/e2e/gestionar-horarios-de-veterinarios.e2e-spec.ts`). Copia y sincronización verificadas. M2-017 verificó en PostgreSQL el uso del nombre actualizado en `test/integration/recordatorios/enviar-recordatorios.job.spec.ts`.

### Implementation for User Story 3

- [x] T034 [US3] `POST /admin/plataforma/sincronizar` (Actualiza la copia de clínica y sedes desde M0): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `PLATAFORMA_NO_DISPONIBLE`
- [x] T035 [US3] Upsert de `datos_clinica` y `datos_sede`; la pantalla llama a `POST /admin/plataforma/sincronizar` al abrir

**Checkpoint**: la historia 3 funciona y se puede demostrar sola.

---

## Phase 6: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T036 Cubrir con prueba y código: Las franjas van de 00:00 a 24:00 en múltiplos de 15 minutos y no cruzan la medianoche (una guardia nocturna son dos franjas).
- [x] T037 Cubrir con prueba y código: Cambiar las franjas no mueve citas: la respuesta lista las citas que quedaron fuera de horario para reprogramarlas.
- [x] T038 Cubrir con prueba y código: Las urgencias no dependen del horario (M2-005). Verificado con las e2e de M2-005 para un sábado sin veterinario y una urgencia asignada antes de la primera franja.
- [x] T039 Cubrir con prueba y código: El nombre del veterinario se actualiza en la copia cada vez que se sincroniza con M0.
- [x] T040 Cubrir con prueba y código: Si un veterinario queda inactivo en M0 y tiene citas programadas, esas citas no se cancelan solas: la agenda lo muestra como inactivo y la recepción reasigna o cancela cada cita (M2-007). Retiro verificado con dobles. M2-006 muestra al veterinario inactivo en la agenda (`activo: false`, PostgreSQL 44 de 44). M2-007 reasigna la cita a otro veterinario activo con el mismo inicio (e2e «Permite reasignar a un veterinario activo en la sede aunque el anterior esté inactivo» e integración «Reasigna al veterinario activo sin mover el inicio y conserva ambos nombres en el historial», PostgreSQL 53 de 53, con ruptura controlada detectada) o la cancela. Verificado por el orquestador el 10-dic-2026.
- [x] T041 Cubrir con prueba y código: Una cita activa es la que está `PROGRAMADA`, `EN_SALA` o `EN_ATENCION`, incluidas las urgencias.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T042 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T043 Verificar NFR-001 — Resiliencia: si M0 no responde, la agenda sigue funcionando con la copia guardada; solo se bloquea la edición de franjas.
- [x] T044 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature. **Pendiente.** El orquestador verificó SC-001 en PostgreSQL. Las e2e de M2-005 comprueban que una programada cabe completa en las franjas y queda fuera de bloqueos. El alta real con PostgreSQL la verificó el orquestador el 10-dic-2026 (integración de M2-005, 40 de 40). Queda la confirmación del denominador de SC-002 dada la regla de urgencias. Cerrada por el orquestador el 16-dic-2026: SC-002 se mide sobre las citas `PROGRAMADA`, porque la urgencia no valida horario ni ocupa agenda (FR-003 de M2-005); ver la decisión en las Notes. Evidencia: e2e de `agendar-cita` (fuera de horario, franjas y bloqueos) e integración `agendar-cita.repository.spec.ts`.
- [x] T045 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-001-gestionar-horarios-de-veterinarios.md` con `docs/test-case-template.md`
- [x] T046 Revisar la marca `// Feature M2-001` en todos los archivos y que `npm test` y `npm run lint` pasen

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
- **User Story 3 (P2)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Integración con otros módulos

- `S-M0-01` lo expone `M0-005` Consultar datos de plataforma (repo `modulo-0-plataforma`); mientras no exista, se prueba con un stub del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): si un veterinario queda inactivo en M0 con citas programadas, las citas no se cancelan solas; la agenda lo muestra como inactivo y la recepción reasigna o cancela cada cita. Cita activa = «Programada», «En sala» o «En atención», incluidas las urgencias.
- T026, T031 y el uso de la regla de T032 en `CITAS_EN_BLOQUEO` se verificaron con el doble de citas o el adaptador vacío, según el escenario. M2-005 conecta el almacenamiento de citas y reutiliza la regla de cita activa. T037 comprueba la respuesta y T041 verifica los estados con dobles.
- T011, T025 y T027 verifican las rutas de M2-001 y la disponibilidad en el dominio. La pantalla y la creación de citas corresponden a M2-005.
- **Decisión de diseño (por confirmar con el equipo).** Un acceso a datos reúne los cinco modelos. La versión controla la escritura atómica y la exclusión GiST protege los cruces entre sedes. Las horas se leen y escriben como texto por SQL parametrizado para conservar `24:00`.
- **Decisión de diseño (por confirmar con el equipo).** Los rangos incluyen el inicio y excluyen el fin. Para una hora local repetida se usa el primer instante. Las horas locales inexistentes se rechazan.
- **Decisión de diseño (por confirmar con el equipo).** `CITAS_EN_BLOQUEO` entrega `citas: [{ citaId, inicio, mascotaNombre }]` como datos extra del error de dominio. El filtro genérico los incorpora en la respuesta HTTP y reserva los campos estándar de `ErrorApi`. La copia de veterinarios vacía devuelve `sincronizadoEn: null`.
- **Decisión de diseño (por confirmar con el equipo).** Las validaciones de FR-002 sobre actividad, sedes y cruces se aplican al asignar franjas. Con M0 disponible, una lista vacía permite quitarlas de un retirado que existe en la copia local. El borrado verifica la versión y conserva el estado de la copia. Si M0 falla, el PUT devuelve 424.
- **Decisión de diseño (por confirmar con el equipo).** `citasFueraDeHorario` solo considera citas futuras. Un veterinario sin franjas no se puede bloquear.
- **Decisión de diseño (por confirmar con el equipo).** `GET /admin/veterinarios` añade `sedes: [{ sedeId, nombre, activa }]`, de M0 si responde o de la copia local si no, para que la pantalla muestre nombres de sede con M0 caído.
- **Decisión de diseño (por confirmar con el equipo).** SC-002 («el 100% de las citas nuevas cae dentro de una franja y fuera de los bloqueos») se mide sobre las citas `PROGRAMADA`. La urgencia se registra en el momento, sin validar horario y sin ocupar agenda (FR-003 de M2-005), así que no entra en el denominador. Decidida por el orquestador el 16-dic-2026, por delegación de Jorge.
- SC-002 habla de todas las citas nuevas y la spec permite urgencias fuera de horario. El denominador de la medición queda por confirmar con M2-005.
- Jest recoge la prueba de contrato como `test/contract/s-m0-01.client.contract.spec.ts`. Las dos variables de T004 ya estaban declaradas en la base.
