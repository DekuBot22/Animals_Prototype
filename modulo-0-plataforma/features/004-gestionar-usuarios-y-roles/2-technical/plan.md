# Implementation Plan: Gestionar usuarios y roles

**Date**: 2026-11-26  
**Spec**: [gestionar_usuarios_y_roles.md](../1-functional/gestionar_usuarios_y_roles.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `usuarios` · **Feature**: `M0-004` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 0  
**Depende de**: [M0-003 Gestionar sedes y datos de la clínica](../../003-gestionar-sedes-y-datos-de-la-clinica/1-functional/gestionar_sedes_y_datos_de_la_clinica.md)  

## Summary

El administrador crea los usuarios de su clínica, les asigna roles y sedes, los desactiva o reactiva y restablece su contraseña.

- Expone 5 endpoint(s) REST propios con guard de rol.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `plataforma`; no crea tablas; usa `usuario`, `usuario_sede`, `sede`, `clinica`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `plataforma` (puerto 3000)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5170)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Los cambios de roles y sedes aplican desde la siguiente sesión (máximo 60 minutos). — *técnico*: desde el siguiente token. Un usuario nunca se borra; se desactiva.  
**Scale/Scope**: 5 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/004-gestionar-usuarios-y-roles/
├── 1-functional/gestionar_usuarios_y_roles.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-004-gestionar-usuarios-y-roles.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── usuarios/
│   │       └── usuario.ts
│   ├── errors/
│   │   ├── tarjeta-profesional-requerida.error.ts
│   │   ├── sede-inactiva.error.ts
│   │   ├── usuario-no-encontrado.error.ts
│   │   └── ultimo-administrador.error.ts
│   └── ports/
│       └── in/
│           └── usuarios/
│               └── gestionar-usuarios-y-roles.use-case.ts
├── application/
│   └── services/
│       └── usuarios/
│           └── gestionar-usuarios-y-roles.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── usuarios/
    │               └── gestionar-usuarios-y-roles.controller.ts
    └── config/
        └── usuarios.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── usuarios/
│       └── gestionar-usuarios-y-roles.service.spec.ts
└── e2e/
    └── gestionar-usuarios-y-roles.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── usuarios/
            └── GestionarUsuariosYRolesPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M0-004`.

## Modelo de datos

**Tablas que usa sin crearlas**: `usuario` (base del módulo), `usuario_sede` (base del módulo), `sede` (base del módulo), `clinica` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /admin/usuarios` | ADMIN_CLINICA | No |
| `POST /admin/usuarios` | ADMIN_CLINICA | No |
| `PUT /admin/usuarios/{usuarioId}` | ADMIN_CLINICA | No |
| `PATCH /admin/usuarios/{usuarioId}/estado` | ADMIN_CLINICA | No |
| `POST /admin/usuarios/{usuarioId}/restablecer-contrasena` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /admin/usuarios` — Lista usuarios

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q, rol, activo, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página de `{ usuarioId, nombre, email, roles, sedes, tarjetaProfesional, activo, version }`

### `POST /admin/usuarios` — Crea un usuario

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| nombre | string | Sí |  |
| email | string | Sí | Único |
| roles | enum[] | Sí | Al menos uno |
| sedes | uuid[] | Sí | Al menos una activa |
| tarjetaProfesional | string | Si es veterinario |  |

**Respuesta**: 201 `{ usuarioId, contrasenaTemporal }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `EMAIL_DUPLICADO` | Ya existe un usuario con ese correo. |
| 400 | `TARJETA_PROFESIONAL_REQUERIDA` | Un veterinario necesita tarjeta profesional. |
| 409 | `SEDE_INACTIVA` | No se puede asignar una sede inactiva. |
| 409 | `LIMITE_PLAN_ALCANZADO` | El plan de la clínica no permite más sedes o usuarios. |

### `PUT /admin/usuarios/{usuarioId}` — Edita nombre, roles, sedes y tarjeta

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| nombre, roles, sedes, tarjetaProfesional |  | Sí |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `USUARIO_NO_ENCONTRADO` | El usuario no existe en la clínica. |
| 400 | `TARJETA_PROFESIONAL_REQUERIDA` | Un veterinario necesita tarjeta profesional. |
| 409 | `ULTIMO_ADMINISTRADOR` | La clínica debe conservar al menos un administrador activo. |
| 409 | `SEDE_INACTIVA` | No se puede asignar una sede inactiva. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `PATCH /admin/usuarios/{usuarioId}/estado` — Activa o desactiva

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| activo | boolean | Sí |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `USUARIO_NO_ENCONTRADO` | El usuario no existe en la clínica. |
| 409 | `ULTIMO_ADMINISTRADOR` | La clínica debe conservar al menos un administrador activo. |
| 409 | `LIMITE_PLAN_ALCANZADO` | El plan de la clínica no permite más sedes o usuarios. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `POST /admin/usuarios/{usuarioId}/restablecer-contrasena` — Genera contraseña temporal

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 `{ contrasenaTemporal }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `USUARIO_NO_ENCONTRADO` | El usuario no existe en la clínica. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `EMAIL_DUPLICADO` | 409 | Ya existe un usuario con ese correo. |
| `LIMITE_PLAN_ALCANZADO` | 409 | El plan de la clínica no permite más sedes o usuarios. |
| `SEDE_INACTIVA` | 409 | No se puede asignar una sede inactiva. |
| `TARJETA_PROFESIONAL_REQUERIDA` | 400 | Un veterinario necesita tarjeta profesional. |
| `ULTIMO_ADMINISTRADOR` | 409 | La clínica debe conservar al menos un administrador activo. |
| `USUARIO_NO_ENCONTRADO` | 404 | El usuario no existe en la clínica. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M0-004-gestionar-usuarios-y-roles` desde `develop` (la ejecuta el usuario)
- [x] T002 Registrar en `src/infrastructure/config/usuarios.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/usuarios/`: `Usuario` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `TARJETA_PROFESIONAL_REQUERIDA` → 400, `SEDE_INACTIVA` → 409, `USUARIO_NO_ENCONTRADO` → 404, `ULTIMO_ADMINISTRADOR` → 409. Reutiliza `EMAIL_DUPLICADO` (M0-002), `LIMITE_PLAN_ALCANZADO` (M0-002)
- [x] T005 Puerto de entrada `GestionarUsuariosYRolesUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas (hecho y probado con un cliente falso; la prueba de integración de aislamiento está escrita en `test/integration/usuarios/usuarios.repository.spec.ts` pero se omite sin `TEST_DATABASE_URL`: no se ejecutó contra PostgreSQL) Cerrada por el orquestador el 16-dic-2026 con PostgreSQL (`pruebas-reales.ps1 -Modulos plataforma`: 7 suites, 63 pasan y 9 omitidas de outbox e inbox, que M0 no usa): `usuarios.repository.spec.ts` («aislamiento: un administrador no ve, edita, desactiva ni restablece…»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador crea y edita usuarios (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero crear usuarios con sus roles y sedes, para que cada persona vea solo lo que le corresponde.

**Independent Test**: Se puede crear un veterinario y comprobar que inicia sesión y su sesión trae el rol y la tarjeta profesional. — *técnico*: el token trae el rol y la tarjeta

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Crear veterinario»: dada una clínica con cupo de usuarios, cuando crea un usuario con rol `VETERINARIO`, tarjeta profesional y una sede, entonces el usuario queda activo con contraseña temporal y aparece en la lista de veterinarios que consultan los demás módulos — técnico: `GET /api/usuarios?rol=VETERINARIO` (`test/e2e/gestionar-usuarios-y-roles.e2e-spec.ts`) (comprobada con `GET /admin/usuarios?rol=VETERINARIO`; `GET /api/usuarios` es de M0-005)
- [x] T008 [P] [US1] Prueba «Límite de usuarios del plan»: dada una clínica con plan `BASICO` y 10 usuarios activos, cuando crea un usuario más, entonces se rechaza con `LIMITE_PLAN_ALCANZADO` (`test/e2e/gestionar-usuarios-y-roles.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Veterinario sin tarjeta»: dado un formulario con rol `VETERINARIO`, cuando se envía sin tarjeta profesional, entonces se rechaza con `TARJETA_PROFESIONAL_REQUERIDA` (`test/e2e/gestionar-usuarios-y-roles.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Varios roles»: dada una clínica pequeña, cuando asigna `RECEPCIONISTA` y `CAJERO` a la misma persona, entonces su sesión trae ambos roles — técnico: el token trae ambos roles (`test/e2e/gestionar-usuarios-y-roles.e2e-spec.ts`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/usuarios/gestionar-usuarios-y-roles.service.spec.ts`)

### Implementation for User Story 1

- [x] T012 [US1] `GET /admin/usuarios` (Lista usuarios): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T013 [US1] `POST /admin/usuarios` (Crea un usuario): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `EMAIL_DUPLICADO`, `TARJETA_PROFESIONAL_REQUERIDA`, `SEDE_INACTIVA`, `LIMITE_PLAN_ALCANZADO`
- [x] T014 [US1] `PUT /admin/usuarios/{usuarioId}` (Edita nombre, roles, sedes y tarjeta): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `USUARIO_NO_ENCONTRADO`, `TARJETA_PROFESIONAL_REQUERIDA`, `ULTIMO_ADMINISTRADOR`, `SEDE_INACTIVA`, `VERSION_EN_CONFLICTO`
- [x] T015 [US1] Pantalla «Usuarios y roles» (`/usuarios`) en `frontend/src/pages/usuarios/GestionarUsuariosYRolesPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador desactiva usuarios y restablece contraseñas (Prioridad: P2)

**Goal**: Como administrador, quiero desactivar a quien ya no trabaja y restablecer contraseñas olvidadas, para mantener la clínica segura.

**Independent Test**: Se puede desactivar un usuario y comprobar que su siguiente inicio de sesión falla.

### Tests for User Story 2

- [x] T016 [P] [US2] Prueba «Desactivar»: dado un usuario activo, cuando el administrador lo desactiva, entonces su siguiente inicio de sesión responde `USUARIO_INACTIVO` (`test/e2e/gestionar-usuarios-y-roles.e2e-spec.ts`)
- [x] T017 [P] [US2] Prueba «Último administrador»: dada una clínica con un solo administrador activo, cuando se le quita el rol o se desactiva, entonces se rechaza con `ULTIMO_ADMINISTRADOR` (`test/e2e/gestionar-usuarios-y-roles.e2e-spec.ts`)
- [x] T018 [P] [US2] Prueba «Restablecer contraseña»: dado un usuario activo que olvidó su contraseña, cuando el administrador la restablece, entonces el usuario queda con una contraseña temporal, que se muestra una sola vez, y debe cambiarla al entrar (`test/e2e/gestionar-usuarios-y-roles.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T019 [US2] `PATCH /admin/usuarios/{usuarioId}/estado` (Activa o desactiva): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `USUARIO_NO_ENCONTRADO`, `ULTIMO_ADMINISTRADOR`, `LIMITE_PLAN_ALCANZADO`, `VERSION_EN_CONFLICTO`
- [x] T020 [US2] `POST /admin/usuarios/{usuarioId}/restablecer-contrasena` (Genera contraseña temporal): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `USUARIO_NO_ENCONTRADO`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T021 Cubrir con prueba y código: El correo es único en toda la plataforma (un usuario pertenece a una sola clínica).
- [x] T022 Cubrir con prueba y código: Un usuario necesita al menos un rol y al menos una sede activa.
- [x] T023 Cubrir con prueba y código: Reactivar un usuario cuenta contra el límite del plan.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T024 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T025 Verificar NFR-001 — Seguridad: ninguna respuesta incluye el hash de la contraseña.
- [x] T026 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T027 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-004-gestionar-usuarios-y-roles.md` con `docs/test-case-template.md`
- [x] T028 Revisar la marca `// Feature M0-004` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M0-003 Gestionar sedes y datos de la clínica](../../003-gestionar-sedes-y-datos-de-la-clinica/1-functional/gestionar_sedes_y_datos_de_la_clinica.md).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
