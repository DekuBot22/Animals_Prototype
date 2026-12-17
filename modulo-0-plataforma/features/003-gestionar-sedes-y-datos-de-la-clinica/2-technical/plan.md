# Implementation Plan: Gestionar sedes y datos de la clínica

**Date**: 2026-11-26  
**Spec**: [gestionar_sedes_y_datos_de_la_clinica.md](../1-functional/gestionar_sedes_y_datos_de_la_clinica.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `clinicas` · **Feature**: `M0-003` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 0  
**Depende de**: [M0-002 Registrar clínica y suscripción](../../002-registrar-clinica-y-suscripcion/1-functional/registrar_clinica_y_suscripcion.md)  

## Summary

El administrador de la clínica actualiza los datos de su clínica (incluida la zona horaria) y crea, edita, desactiva o reactiva sedes dentro de los límites de su plan.

- Expone 6 endpoint(s) REST propios con guard de rol.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **SC-001** — El 100% de las sedes creadas aparece en la lista de sedes de M0-005. — *técnico*: `GET /api/sedes`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `plataforma`; no crea tablas; usa `clinica`, `sede`, `usuario_sede`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `plataforma` (puerto 3000)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5170)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Una clínica conserva siempre al menos una sede activa. Una sede nunca se borra.  
**Scale/Scope**: 6 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/003-gestionar-sedes-y-datos-de-la-clinica/
├── 1-functional/gestionar_sedes_y_datos_de_la_clinica.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-003-gestionar-sedes-y-datos-de-la-clinica.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── clinicas/
│   │       └── sede.ts
│   ├── errors/
│   │   ├── sede-no-encontrada.error.ts
│   │   ├── sede-duplicada.error.ts
│   │   └── usuario-sin-sedes.error.ts
│   └── ports/
│       └── in/
│           └── clinicas/
│               └── gestionar-sedes-y-datos-de-la-clinica.use-case.ts
├── application/
│   └── services/
│       └── clinicas/
│           └── gestionar-sedes-y-datos-de-la-clinica.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── clinicas/
    │               └── gestionar-sedes-y-datos-de-la-clinica.controller.ts
    └── config/
        └── clinicas.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── clinicas/
│       └── gestionar-sedes-y-datos-de-la-clinica.service.spec.ts
└── e2e/
    └── gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── clinicas/
            └── GestionarSedesYDatosDeLaClinicaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M0-003`.

## Modelo de datos

**Tablas que usa sin crearlas**: `clinica` (base del módulo), `sede` (base del módulo), `usuario_sede` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /admin/clinica` | ADMIN_CLINICA | No |
| `PUT /admin/clinica` | ADMIN_CLINICA | No |
| `GET /admin/sedes` | ADMIN_CLINICA | No |
| `POST /admin/sedes` | ADMIN_CLINICA | No |
| `PUT /admin/sedes/{sedeId}` | ADMIN_CLINICA | No |
| `PATCH /admin/sedes/{sedeId}/estado` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /admin/clinica` — Datos editables de la clínica

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 con `version`

### `PUT /admin/clinica` — Actualiza datos de la clínica

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| nombreComercial, telefono, direccion, ciudad | string | Sí/No |  |
| zonaHoraria | string | Sí | IANA |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 400 | `ZONA_HORARIA_INVALIDA` | La zona horaria no es una zona IANA válida. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `GET /admin/sedes` — Lista todas las sedes (activas e inactivas)

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 `{ items }`

### `POST /admin/sedes` — Crea una sede

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| nombre | string | Sí | Único |
| direccion, ciudad, telefono | string | No |  |

**Respuesta**: 201 con la sede

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `SEDE_DUPLICADA` | Ya existe una sede con ese nombre. |
| 409 | `LIMITE_PLAN_ALCANZADO` | El plan de la clínica no permite más sedes o usuarios. |

### `PUT /admin/sedes/{sedeId}` — Edita una sede

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| nombre, direccion, ciudad, telefono | string |  |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `SEDE_NO_ENCONTRADA` | La sede no existe en la clínica. |
| 409 | `SEDE_DUPLICADA` | Ya existe una sede con ese nombre. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `PATCH /admin/sedes/{sedeId}/estado` — Activa o desactiva

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| activa | boolean | Sí |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `SEDE_NO_ENCONTRADA` | La sede no existe en la clínica. |
| 409 | `USUARIO_SIN_SEDES` | El usuario quedaría sin ninguna sede activa. |
| 409 | `LIMITE_PLAN_ALCANZADO` | El plan de la clínica no permite más sedes o usuarios. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `LIMITE_PLAN_ALCANZADO` | 409 | El plan de la clínica no permite más sedes o usuarios. |
| `SEDE_DUPLICADA` | 409 | Ya existe una sede con ese nombre. |
| `SEDE_NO_ENCONTRADA` | 404 | La sede no existe en la clínica. |
| `USUARIO_SIN_SEDES` | 409 | El usuario quedaría sin ninguna sede activa. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |
| `ZONA_HORARIA_INVALIDA` | 400 | La zona horaria no es una zona IANA válida. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M0-003-gestionar-sedes-y-datos-de-la-clinica` desde `develop` (la crea el usuario)
- [x] T002 Registrar en `src/infrastructure/config/clinicas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/clinicas/`: `Sede` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `SEDE_NO_ENCONTRADA` → 404, `SEDE_DUPLICADA` → 409, `USUARIO_SIN_SEDES` → 409. Reutiliza `LIMITE_PLAN_ALCANZADO` (M0-002), `ZONA_HORARIA_INVALIDA` (M0-002)
- [x] T005 Puerto de entrada `GestionarSedesYDatosDeLaClinicaUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas (`PrismaSedeRepository` hecho y probado con un cliente falso; su prueba de integración está escrita, pero se omite sin `TEST_DATABASE_URL`: no se ejecutó contra PostgreSQL) Cerrada por el orquestador el 16-dic-2026 con PostgreSQL (`pruebas-reales.ps1 -Modulos plataforma`: 7 suites, 63 pasan y 9 omitidas de outbox e inbox, que M0 no usa): `sedes.repository.spec.ts` («aislamiento: un administrador lista, lee y edita solo su clínica»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador gestiona las sedes (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero crear y mantener las sedes, para organizar agenda, jaulas, caja e inventario por lugar.

**Independent Test**: Se puede crear una sede y verla en la lista de sedes que consultan los demás módulos. — *técnico*: `GET /api/sedes`

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Crear sede»: dada una clínica con cupo en su plan, cuando crea una sede con nombre único, entonces la sede queda activa y disponible para asignar usuarios (`test/e2e/gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts`)
- [x] T008 [P] [US1] Prueba «Límite del plan»: dada una clínica con plan `BASICO` y 2 sedes activas, cuando crea una tercera, entonces se rechaza con `LIMITE_PLAN_ALCANZADO` (`test/e2e/gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Desactivar sede»: dada una sede activa, cuando la desactiva, entonces deja de aparecer en las listas operativas; sus datos históricos se conservan (`test/e2e/gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Reactivar sede»: dada una sede desactivada y una clínica con cupo en su plan, cuando la reactiva, entonces vuelve a quedar activa y disponible para asignar usuarios (`test/e2e/gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Reactivar sin cupo»: dada una clínica con plan `BASICO`, 2 sedes activas y una desactivada, cuando intenta reactivar la desactivada, entonces se rechaza con `LIMITE_PLAN_ALCANZADO` (`test/e2e/gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/clinicas/gestionar-sedes-y-datos-de-la-clinica.service.spec.ts`)

### Implementation for User Story 1

- [x] T013 [US1] `GET /admin/sedes` (Lista todas las sedes (activas e inactivas)): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T014 [US1] `POST /admin/sedes` (Crea una sede): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `SEDE_DUPLICADA`, `LIMITE_PLAN_ALCANZADO`
- [x] T015 [US1] `PUT /admin/sedes/{sedeId}` (Edita una sede): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `SEDE_NO_ENCONTRADA`, `SEDE_DUPLICADA`, `VERSION_EN_CONFLICTO`
- [x] T016 [US1] `PATCH /admin/sedes/{sedeId}/estado` (Activa o desactiva): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `SEDE_NO_ENCONTRADA`, `USUARIO_SIN_SEDES`, `LIMITE_PLAN_ALCANZADO`, `VERSION_EN_CONFLICTO`
- [x] T017 [US1] Pantalla «Mi clínica y sedes» (`/clinica`) en `frontend/src/pages/clinicas/GestionarSedesYDatosDeLaClinicaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador actualiza los datos de la clínica (Prioridad: P2)

**Goal**: Como administrador, quiero actualizar el nombre comercial, el contacto y la zona horaria, para que todos los módulos usen la hora local correcta.

**Independent Test**: Se puede cambiar la zona horaria y verla en la siguiente sesión. — *técnico*: en el siguiente token

### Tests for User Story 2

- [x] T018 [P] [US2] Prueba «Cambio de zona horaria»: dada una clínica en la hora de Colombia, cuando la cambia a otra zona válida, entonces la siguiente sesión y los avisos usan la nueva zona — técnico: `America/Bogota`; el siguiente token y los eventos (`test/e2e/gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts`)
- [x] T019 [P] [US2] Prueba «NIT no editable»: dado un administrador de clínica, cuando intenta cambiar el NIT, entonces el campo no existe en su pantalla; solo el superadministrador lo corrige (`test/e2e/gestionar-sedes-y-datos-de-la-clinica.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T020 [US2] `GET /admin/clinica` (Datos editables de la clínica): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T021 [US2] `PUT /admin/clinica` (Actualiza datos de la clínica): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `ZONA_HORARIA_INVALIDA`, `VERSION_EN_CONFLICTO`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T022 Cubrir con prueba y código: Desactivar una sede no desactiva usuarios, pero un usuario no puede quedar sin ninguna sede activa (`USUARIO_SIN_SEDES`).
- [x] T023 Cubrir con prueba y código: Los nombres de sede se comparan sin distinguir mayúsculas.
- [x] T024 Cubrir con prueba y código: El cambio de zona horaria no reescribe datos ya guardados (todo se guarda con offset).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T025 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T026 Verificar NFR-001 — Aislamiento: un administrador solo ve y edita su clínica.
- [x] T027 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T028 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-003-gestionar-sedes-y-datos-de-la-clinica.md` con `docs/test-case-template.md`
- [x] T029 Revisar la marca `// Feature M0-003` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M0-002 Registrar clínica y suscripción](../../002-registrar-clinica-y-suscripcion/1-functional/registrar_clinica_y_suscripcion.md).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
