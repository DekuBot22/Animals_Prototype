# Implementation Plan: Registrar clínica y suscripción

**Date**: 2026-11-26  
**Spec**: [registrar_clinica_y_suscripcion.md](../1-functional/registrar_clinica_y_suscripcion.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `clinicas` · **Feature**: `M0-002` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 0  
**Depende de**: [M0-001 Iniciar sesión](../../001-iniciar-sesion/1-functional/iniciar_sesion.md)  

## Summary

El superadministrador da de alta una clínica con su plan, su primera sede y su primer administrador, y puede suspenderla, reactivarla o cambiarle el plan.

- Expone 5 endpoint(s) REST propios con guard de rol.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE permitir solo al `SUPERADMIN` registrar clínicas, con razón social, nombre comercial, NIT, plan, primera sede y primer administrador. La zona horaria es opcional: si no se indica, queda la hora de Colombia. — *técnico*: `zonaHoraria` opcional; por defecto `America/Bogota`
- **FR-006** — El sistema DEBE validar que la zona horaria indicada exista. — *técnico*: zona IANA válida
- **Clínica** — Cliente del servicio, con datos legales, zona horaria, plan y estado. — *técnico*: tenant

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `plataforma`; no crea tablas; usa `clinica`, `sede`, `usuario`, `usuario_sede`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `plataforma` (puerto 3000)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5170)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Toda clínica nace `ACTIVA`, con al menos una sede y un administrador. Los límites del plan se validan al crear sedes o usuarios (M0-003, M0-004).  
**Scale/Scope**: 5 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/002-registrar-clinica-y-suscripcion/
├── 1-functional/registrar_clinica_y_suscripcion.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-002-registrar-clinica-y-suscripcion.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── clinicas/
│   │       ├── clinica.ts
│   │       └── plan-suscripcion.ts
│   ├── errors/
│   │   ├── nit-duplicado.error.ts
│   │   ├── email-duplicado.error.ts
│   │   ├── zona-horaria-invalida.error.ts
│   │   ├── clinica-no-encontrada.error.ts
│   │   └── limite-plan-alcanzado.error.ts
│   └── ports/
│       └── in/
│           └── clinicas/
│               └── registrar-clinica-y-suscripcion.use-case.ts
├── application/
│   └── services/
│       └── clinicas/
│           └── registrar-clinica-y-suscripcion.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── clinicas/
    │               └── registrar-clinica-y-suscripcion.controller.ts
    └── config/
        └── clinicas.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── clinicas/
│       └── registrar-clinica-y-suscripcion.service.spec.ts
└── e2e/
    └── registrar-clinica-y-suscripcion.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── clinicas/
            └── RegistrarClinicaYSuscripcionPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M0-002`.

## Modelo de datos

**Tablas que usa sin crearlas**: `clinica` (base del módulo), `sede` (base del módulo), `usuario` (base del módulo), `usuario_sede` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /admin/clinicas` | SUPERADMIN | No |
| `GET /admin/clinicas` | SUPERADMIN | No |
| `GET /admin/clinicas/{clinicaId}` | SUPERADMIN | No |
| `PATCH /admin/clinicas/{clinicaId}/estado` | SUPERADMIN | No |
| `PATCH /admin/clinicas/{clinicaId}/plan` | SUPERADMIN | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /admin/clinicas` — Registra clínica, primera sede y administrador

**Roles**: `SUPERADMIN` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| razonSocial | string | Sí |  |
| nombreComercial | string | Sí |  |
| nit | string | Sí | Se normaliza |
| zonaHoraria | string | No | IANA; default `America/Bogota` |
| plan | enum | Sí | `BASICO` \| `PRO` |
| primeraSede | objeto | Sí | `{ nombre, direccion, ciudad, telefono }` |
| administrador | objeto | Sí | `{ nombre, email }` |

**Respuesta**: 201 `{ clinicaId, sedeId, administrador: { usuarioId, email, contrasenaTemporal } }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `NIT_DUPLICADO` | Ya existe una clínica con ese NIT. |
| 409 | `EMAIL_DUPLICADO` | Ya existe un usuario con ese correo. |
| 400 | `ZONA_HORARIA_INVALIDA` | La zona horaria no es una zona IANA válida. |

### `GET /admin/clinicas` — Lista clínicas

**Roles**: `SUPERADMIN` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q, estado, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página de `{ clinicaId, nombreComercial, nit, plan, estado, sedes, usuariosActivos }`

### `GET /admin/clinicas/{clinicaId}` — Detalle

**Roles**: `SUPERADMIN` · **Historia**: US1

**Respuesta**: 200 con `version`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CLINICA_NO_ENCONTRADA` | La clínica no existe. |

### `PATCH /admin/clinicas/{clinicaId}/estado` — Suspende o reactiva

**Roles**: `SUPERADMIN` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| estado | enum | Sí | `ACTIVA` \| `SUSPENDIDA` |
| motivo | string | Si suspende |  |
| version | int | Sí |  |

**Respuesta**: 200 con la clínica

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CLINICA_NO_ENCONTRADA` | La clínica no existe. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `PATCH /admin/clinicas/{clinicaId}/plan` — Cambia el plan

**Roles**: `SUPERADMIN` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| plan | enum | Sí |  |
| version | int | Sí |  |

**Respuesta**: 200 con la clínica

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CLINICA_NO_ENCONTRADA` | La clínica no existe. |
| 409 | `LIMITE_PLAN_ALCANZADO` | El plan de la clínica no permite más sedes o usuarios. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CLINICA_NO_ENCONTRADA` | 404 | La clínica no existe. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `EMAIL_DUPLICADO` | 409 | Ya existe un usuario con ese correo. |
| `LIMITE_PLAN_ALCANZADO` | 409 | El plan de la clínica no permite más sedes o usuarios. |
| `NIT_DUPLICADO` | 409 | Ya existe una clínica con ese NIT. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |
| `ZONA_HORARIA_INVALIDA` | 400 | La zona horaria no es una zona IANA válida. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M0-002-registrar-clinica-y-suscripcion` desde `develop` (la crea el usuario)
- [x] T002 Registrar en `src/infrastructure/config/clinicas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/clinicas/`: `Clinica`, `PlanSuscripcion` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `NIT_DUPLICADO` → 409, `EMAIL_DUPLICADO` → 409, `ZONA_HORARIA_INVALIDA` → 400, `CLINICA_NO_ENCONTRADA` → 404, `LIMITE_PLAN_ALCANZADO` → 409
- [x] T005 Puerto de entrada `RegistrarClinicaYSuscripcionUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas (`PrismaClinicaRepository` hecho y probado con un cliente falso; su prueba de integración está escrita, pero se omite sin `TEST_DATABASE_URL`: no se ejecutó contra PostgreSQL) Cerrada por el orquestador el 16-dic-2026 con PostgreSQL (`pruebas-reales.ps1 -Modulos plataforma`: 7 suites, 63 pasan y 9 omitidas de outbox e inbox, que M0 no usa): `clinicas.repository.spec.ts` («aislamiento: los conteos de sedes y usuarios activos son de cada clínica»), con el hasheador real y su ruptura.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El superadministrador registra una clínica (Prioridad: P1)

**Goal**: Como superadministrador, quiero registrar una clínica con su plan, su primera sede y su primer administrador, para que pueda empezar a usar la plataforma.

**Independent Test**: Se puede registrar una clínica y comprobar que su administrador inicia sesión con la contraseña temporal entregada.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Registro completo»: dado un NIT que no existe, cuando el superadministrador registra la clínica con su sede y su administrador, entonces se crean la clínica, su primera sede y su administrador a la vez (si algo falla no se crea nada) y se entrega la contraseña temporal una única vez — técnico: usuario `ADMIN_CLINICA`, todo en una sola transacción (`test/e2e/registrar-clinica-y-suscripcion.e2e-spec.ts`)
- [x] T008 [P] [US1] Prueba «Registro sin zona horaria»: dado un NIT que no existe, cuando el superadministrador registra la clínica sin indicar zona horaria, entonces la clínica queda con la hora de Colombia — técnico: `America/Bogota` (`test/e2e/registrar-clinica-y-suscripcion.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «NIT repetido»: dada una clínica con el mismo NIT, cuando se intenta registrar otra, entonces se rechaza con `NIT_DUPLICADO` sin crear nada (`test/e2e/registrar-clinica-y-suscripcion.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Correo del administrador repetido»: dado un usuario con ese correo, cuando se registra la clínica, entonces se rechaza con `EMAIL_DUPLICADO` sin crear nada (`test/e2e/registrar-clinica-y-suscripcion.e2e-spec.ts`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/clinicas/registrar-clinica-y-suscripcion.service.spec.ts`)

### Implementation for User Story 1

- [x] T012 [US1] `POST /admin/clinicas` (Registra clínica, primera sede y administrador): controller con `@Roles(SUPERADMIN)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `NIT_DUPLICADO`, `EMAIL_DUPLICADO`, `ZONA_HORARIA_INVALIDA`
- [x] T013 [US1] `GET /admin/clinicas` (Lista clínicas): controller con `@Roles(SUPERADMIN)` → caso de uso → acceso a datos
- [x] T014 [US1] `GET /admin/clinicas/{clinicaId}` (Detalle): controller con `@Roles(SUPERADMIN)` → caso de uso → acceso a datos — errores: `CLINICA_NO_ENCONTRADA`
- [x] T015 [US1] Implementar el VO `Nit` (normalización) y `ZonaHoraria` (valida con `Intl.supportedValuesOf('timeZone')`)
- [x] T016 [US1] Generar la contraseña temporal (16 caracteres aleatorios) y guardar solo su hash con `debe_cambiar_contrasena = true`
- [x] T017 [US1] Pantalla «Clínicas suscritas» (`/admin/clinicas`) en `frontend/src/pages/clinicas/RegistrarClinicaYSuscripcionPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El superadministrador suspende, reactiva o cambia el plan (Prioridad: P2)

**Goal**: Como superadministrador, quiero suspender o reactivar una clínica y cambiar su plan, para gestionar la suscripción.

**Independent Test**: Se puede suspender una clínica y verificar que sus usuarios ya no inician sesión.

### Tests for User Story 2

- [x] T018 [P] [US2] Prueba «Suspensión»: dada una clínica activa, cuando se suspende con un motivo, entonces sus usuarios no inician sesión (`CLINICA_SUSPENDIDA`) y sus datos se conservan (`test/e2e/registrar-clinica-y-suscripcion.e2e-spec.ts`)
- [x] T019 [P] [US2] Prueba «Reactivación»: dada una clínica suspendida, cuando el superadministrador la reactiva, entonces sus usuarios vuelven a iniciar sesión y sus datos siguen como estaban (`test/e2e/registrar-clinica-y-suscripcion.e2e-spec.ts`)
- [x] T020 [P] [US2] Prueba «Bajar de plan con exceso de sedes»: dada una clínica con plan `PRO` y 4 sedes, cuando se cambia al plan `BASICO` (máximo 2 sedes), entonces se rechaza con `LIMITE_PLAN_ALCANZADO` (`test/e2e/registrar-clinica-y-suscripcion.e2e-spec.ts`)
- [x] T021 [P] [US2] Prueba «Bajar de plan con exceso de usuarios»: dada una clínica con plan `PRO` y 12 usuarios activos, cuando se cambia al plan `BASICO` (máximo 10 usuarios activos), entonces se rechaza con `LIMITE_PLAN_ALCANZADO` (`test/e2e/registrar-clinica-y-suscripcion.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T022 [US2] `PATCH /admin/clinicas/{clinicaId}/estado` (Suspende o reactiva): controller con `@Roles(SUPERADMIN)` → caso de uso → acceso a datos — errores: `CLINICA_NO_ENCONTRADA`, `VERSION_EN_CONFLICTO`
- [x] T023 [US2] `PATCH /admin/clinicas/{clinicaId}/plan` (Cambia el plan): controller con `@Roles(SUPERADMIN)` → caso de uso → acceso a datos — errores: `CLINICA_NO_ENCONTRADA`, `LIMITE_PLAN_ALCANZADO`, `VERSION_EN_CONFLICTO`
- [x] T024 [US2] Implementar `LimitesPlan` como constante de dominio y la validación al cambiar de plan

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T025 Cubrir con prueba y código: El NIT se normaliza (sin puntos, espacios ni guion del dígito de verificación) antes de comparar.
- [x] T026 Cubrir con prueba y código: Suspender no invalida las sesiones vigentes; dejan de emitirse nuevas. — *técnico*: los tokens vigentes siguen siendo válidos
- [x] T027 Cubrir con prueba y código: Una clínica nunca se borra.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T028 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T029 Verificar NFR-001 — Atomicidad: el registro crea todo o nada (con acceso a datos en memoria con rollback real, unitaria y e2e; el rollback en PostgreSQL lo cubre la prueba de integración, sin ejecutar)
- [x] T030 Verificar NFR-002 — Seguridad: la contraseña temporal no se guarda en texto plano ni se vuelve a mostrar.
- [x] T031 Medir los criterios de éxito SC-001, SC-002, SC-003 con las pruebas de esta feature
- [x] T032 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-002-registrar-clinica-y-suscripcion.md` con `docs/test-case-template.md`
- [x] T033 Revisar la marca `// Feature M0-002` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M0-001 Iniciar sesión](../../001-iniciar-sesion/1-functional/iniciar_sesion.md).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
