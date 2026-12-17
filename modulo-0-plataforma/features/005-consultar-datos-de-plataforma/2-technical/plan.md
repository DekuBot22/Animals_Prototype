# Implementation Plan: Consultar datos de plataforma

**Date**: 2026-11-26  
**Spec**: [consultar_datos_de_plataforma.md](../1-functional/consultar_datos_de_plataforma.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `usuarios` · **Feature**: `M0-005` · **Tipo**: Servicio REST que este módulo expone a otros módulos · **Fase global**: 0  
**Depende de**: [M0-004 Gestionar usuarios y roles](../../004-gestionar-usuarios-y-roles/1-functional/gestionar_usuarios_y_roles.md)  

## Summary

Servicio de solo lectura que usan los demás módulos: la lista de usuarios por rol (M2 la usa para asignar horarios a los veterinarios), las sedes y los datos básicos de la clínica para mostrar en las apps.

- Implementa el servicio `S-M0-01` exactamente como lo define el contrato de integración.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE ofrecer la lista de usuarios filtrada por rol (obligatorio), sede y estado, solo para el administrador de clínica. M2 la consulta con la sesión del administrador que está usando su pantalla; no tiene acceso propio. — *técnico*: `GET /api/usuarios`; M2 reenvía el token del administrador (`Authorization: Bearer`) y no usa credencial propia
- **FR-002** — El sistema DEBE ofrecer la lista de sedes, con su nombre, ciudad, dirección y teléfono (si lo tienen), y los datos de la clínica a cualquier usuario autenticado de la clínica. — *técnico*: `GET /api/sedes` (`items[].telefono` es `string|null`) y `GET /api/clinica`
- **FR-004** — El sistema DEBE entregar los datos con la forma acordada con los demás módulos. — *técnico*: contrato S-M0-01 de `contratos-integracion.md`
- **SC-001** — El 100% de las respuestas cumple lo acordado con los demás módulos. — *técnico*: contrato S-M0-01 (prueba de contrato)

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `plataforma`; no crea tablas; usa `usuario`, `usuario_sede`, `sede`, `clinica`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `plataforma` (puerto 3000)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: Rendimiento: la consulta responde de forma inmediata para quien la usa. — *técnico*: p95 < 200 ms.  
**Constraints**: Este servicio es de solo lectura; los datos se editan en M0-003 y M0-004.  
**Scale/Scope**: 0 endpoint(s) propios, 3 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/005-consultar-datos-de-plataforma/
├── 1-functional/consultar_datos_de_plataforma.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── S-M0-01-consultar-datos-de-plataforma.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-005-consultar-datos-de-plataforma.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── usuarios/
│   │       └── resumen-usuario.ts
│   └── ports/
│       └── in/
│           └── usuarios/
│               └── consultar-datos-de-plataforma.use-case.ts
├── application/
│   └── services/
│       └── usuarios/
│           └── consultar-datos-de-plataforma.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── usuarios/
    │               └── consultar-datos-de-plataforma.controller.ts
    └── config/
        └── usuarios.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── usuarios/
│       └── consultar-datos-de-plataforma.service.spec.ts
└── contract/
    └── s-m0-01.contract-spec.ts
```

**Structure Decision**: Servicio entre módulos: controller de solo lectura que cumple el contrato al pie de la letra; los cambios de forma solo se hacen acordándolos (ver contrato). Todo archivo nuevo empieza con `// Feature M0-005`.

## Modelo de datos

**Tablas que usa sin crearlas**: `usuario` (base del módulo), `usuario_sede` (base del módulo), `sede` (base del módulo), `clinica` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/usuarios` | ADMIN_CLINICA | No |
| `GET /api/sedes` | CUALQUIER_ROL | No |
| `GET /api/clinica` | CUALQUIER_ROL | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/usuarios` — S-M0-01: Consultar datos de plataforma

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| Parámetros | query |  | `rol` (obligatorio, por ejemplo `VETERINARIO`), `sedeId` (opcional), `activo` (por defecto `true`) |

**Respuesta**: 200 con `items[].usuarioId`, `items[].nombre`, `items[].email`, `items[].roles[]`, `items[].sedes[]`, `items[].tarjetaProfesional`, `items[].activo`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

### `GET /api/sedes` — S-M0-01: Consultar datos de plataforma

**Roles**: `CUALQUIER_ROL` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| Parámetros | query |  | `activa` (opcional) |

**Respuesta**: 200 con `items[].sedeId`, `items[].nombre`, `items[].ciudad`, `items[].direccion`, `items[].telefono`, `items[].activa`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |

### `GET /api/clinica` — S-M0-01: Consultar datos de plataforma

**Roles**: `CUALQUIER_ROL` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| Parámetros | query |  | — |

**Respuesta**: 200 con `clinicaId`, `nombreComercial`, `razonSocial`, `nit`, `zonaHoraria`, `plan`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |

## Servicio expuesto

`S-M0-01` Consultar datos de plataforma — lo consumen `M2-001` y las pantallas de las apps de M1 a M4 (nombre de la clínica y lista de sedes). Contrato: [contracts/S-M0-01-consultar-datos-de-plataforma.md](contracts/S-M0-01-consultar-datos-de-plataforma.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `NO_AUTENTICADO` | 401 | Su sesión no es válida o venció; inicie sesión de nuevo. |
| `PROHIBIDO` | 403 | El rol del usuario no permite esta operación o el recurso no le corresponde. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M0-005-consultar-datos-de-plataforma` desde `develop` (la ejecuta el usuario)
- [x] T002 Registrar en `src/infrastructure/config/usuarios.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/usuarios/`: `ResumenUsuario` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 Puerto de entrada `ConsultarDatosDePlataformaUseCase` y puertos de salida
- [x] T005 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas (los adaptadores ya existían de M0-003 y M0-004 y se agregó `listarPorRol` a `PrismaUsuarioRepository`, probado con un cliente falso; su prueba de integración de aislamiento está escrita en `test/integration/usuarios/consultar-datos-de-plataforma.repository.spec.ts` pero se omite sin `TEST_DATABASE_URL`: no se ejecutó contra PostgreSQL) Cerrada por el orquestador el 16-dic-2026 con PostgreSQL (`pruebas-reales.ps1 -Modulos plataforma`: 7 suites, 63 pasan y 9 omitidas de outbox e inbox, que M0 no usa): `consultar-datos-de-plataforma.repository.spec.ts` (filtro de rol de `listarPorRol` y aislamiento).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Los módulos consultan el personal y las sedes (Prioridad: P1)

**Goal**: Como módulo de la plataforma, quiero consultar los usuarios por rol y las sedes de la clínica, para no duplicar esos datos.

**Independent Test**: Se puede consultar la lista de veterinarios como administrador de clínica y compararla con los usuarios creados. — *técnico*: `GET /api/usuarios?rol=VETERINARIO` con un token de administrador

### Tests for User Story 1

- [x] T006 [P] [US1] Prueba «Veterinarios de una sede»: dada una clínica con tres veterinarios, dos en la sede A, cuando M2, en nombre del administrador que usa su pantalla, pide los veterinarios de la sede A, entonces recibe los dos veterinarios activos de la sede A — técnico: consulta con `rol=VETERINARIO&sedeId=A` (`test/contract/s-m0-01.contract-spec.ts`) (la prueba de contrato está en `test/contract/s-m0-01.e2e-spec.ts`, no en `.contract-spec.ts`, para que la corra `npm run test:e2e`; la unitaria, en `test/unit/usuarios/`)
- [x] T007 [P] [US1] Prueba «Otra clínica»: dado un usuario de la clínica X, cuando consulta usuarios, entonces nunca recibe usuarios de otra clínica — técnico: token de la clínica X (`test/contract/s-m0-01.contract-spec.ts`)
- [x] T008 [P] [US1] Prueba «Datos de la clínica»: dado cualquier usuario autenticado, cuando consulta los datos de la clínica, entonces recibe nombre, NIT, zona horaria y plan — técnico: `GET /api/clinica` (`test/contract/s-m0-01.contract-spec.ts`)
- [x] T009 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/usuarios/consultar-datos-de-plataforma.service.spec.ts`)
- [x] T010 [P] [US1] Prueba de contrato de `S-M0-01`: cada endpoint responde los campos, tipos y errores del contrato (`test/contract/s-m0-01.contract-spec.ts`)

### Implementation for User Story 1

- [x] T011 [US1] `GET /api/usuarios` (S-M0-01: Consultar datos de plataforma): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `NO_AUTENTICADO`, `PROHIBIDO`
- [x] T012 [US1] `GET /api/sedes` (S-M0-01: Consultar datos de plataforma): controller con `@Roles(CUALQUIER_ROL)` → caso de uso → acceso a datos — errores: `NO_AUTENTICADO`
- [x] T013 [US1] `GET /api/clinica` (S-M0-01: Consultar datos de plataforma): controller con `@Roles(CUALQUIER_ROL)` → caso de uso → acceso a datos — errores: `NO_AUTENTICADO`
- [x] T014 [US1] M2 consulta `GET /api/usuarios` reenviando el token del administrador de clínica que usa su pantalla (`Authorization: Bearer`); M2 no usa credencial propia ni token de servicio, y el guard valida el rol `ADMIN_CLINICA` sobre ese token (comprobado de punta a punta con el token del administrador; el cliente de M2 es de M2-001)

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T015 Cubrir con prueba y código: Si no se indica el rol, la consulta de usuarios se rechaza porque los datos no cumplen las reglas: no se entrega la lista completa por error. — *técnico*: sin `rol`, `GET /api/usuarios` responde `DATOS_INVALIDOS`
- [x] T016 Cubrir con prueba y código: Los usuarios inactivos solo aparecen si se pide expresamente. — *técnico*: filtro `activo=false` explícito

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T017 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T018 Verificar NFR-001 — Rendimiento: la consulta responde de forma inmediata para quien la usa. — *técnico*: p95 < 200 ms (medido con acceso a datos en memoria: mide la capa HTTP y el caso de uso; contra PostgreSQL no se midió)
- [x] T019 Verificar NFR-002 — Aislamiento por clínica: cada clínica solo ve sus propios datos. — *técnico*: comprobado con prueba de integración (el aislamiento está comprobado con pruebas e2e y unitarias en memoria y con el verificador de filtro por clínica; la prueba de integración con PostgreSQL está escrita pero no se ejecutó) Cerrada por el orquestador el 16-dic-2026 con PostgreSQL (`pruebas-reales.ps1 -Modulos plataforma`: 7 suites, 63 pasan y 9 omitidas de outbox e inbox, que M0 no usa): `consultar-datos-de-plataforma.repository.spec.ts` («Otra clínica (SC-002)»).
- [x] T020 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T021 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-005-consultar-datos-de-plataforma.md` con `docs/test-case-template.md`
- [x] T022 Revisar la marca `// Feature M0-005` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M0-004 Gestionar usuarios y roles](../../004-gestionar-usuarios-y-roles/1-functional/gestionar_usuarios_y_roles.md).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
