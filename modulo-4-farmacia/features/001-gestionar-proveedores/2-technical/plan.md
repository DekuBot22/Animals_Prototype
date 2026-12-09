# Implementation Plan: Gestionar proveedores

**Date**: 2026-11-26  
**Spec**: [gestionar_proveedores.md](../1-functional/gestionar_proveedores.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `catalogo` · **Feature**: `M4-001` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

El administrador mantiene los proveedores de medicamentos e insumos: NIT único, razón social, contacto y correo (necesario para enviar órdenes de compra).

- Expone 3 endpoint(s) REST propios con guard de rol.
- Crea las tablas `proveedor`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `farmacia`; crea `proveedor`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5174)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Una entrada o una orden solo se registra con un proveedor activo.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/001-gestionar-proveedores/
├── 1-functional/gestionar_proveedores.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-001-gestionar-proveedores.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── catalogo/
│   │       └── proveedor.ts
│   ├── errors/
│   │   ├── proveedor-no-encontrado.error.ts
│   │   ├── proveedor-duplicado.error.ts
│   │   └── nit-invalido.error.ts
│   └── ports/
│       ├── in/
│       │   └── catalogo/
│       │       └── gestionar-proveedores.use-case.ts
│       └── out/
│           └── catalogo/
│               └── proveedor.repository.port.ts
├── application/
│   └── services/
│       └── catalogo/
│           └── gestionar-proveedores.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── catalogo/
    │   │           └── gestionar-proveedores.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── catalogo/
    │               └── prisma-proveedor.repository.ts
    └── config/
        └── catalogo.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_gestionar_proveedores/
        └── migration.sql

test/
├── unit/
│   └── catalogo/
│       └── gestionar-proveedores.service.spec.ts
├── e2e/
│   └── gestionar-proveedores.e2e-spec.ts
└── integration/
    └── catalogo/
        └── gestionar-proveedores.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── catalogo/
            └── GestionarProveedoresPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M4-001`.

## Modelo de datos

### `proveedor` — Proveedores de insumos

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| nit | text | UNIQUE(clinica_id, nit) |
| razon_social | text |  |
| contacto, email, telefono, direccion, ciudad | text | El correo es necesario para enviar órdenes |
| dias_entrega | int | Opcional |
| activo | bool |  |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/proveedores` | AUX_FARMACIA, ADMIN_CLINICA | No |
| `POST /admin/proveedores` | ADMIN_CLINICA | No |
| `PUT /admin/proveedores/{proveedorId}` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/proveedores` — Lista proveedores

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q, activo, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página con `version`

### `POST /admin/proveedores` — Crea proveedor

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| nit, digitoVerificacion, razonSocial | string | Sí |  |
| contacto, email, telefono, direccion, ciudad | string | No |  |
| diasEntrega | int | No |  |

**Respuesta**: 201 `{ proveedorId, version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `PROVEEDOR_DUPLICADO` | Ya existe un proveedor con ese NIT. |
| 400 | `NIT_INVALIDO` | El NIT o su dígito de verificación no son válidos. |

### `PUT /admin/proveedores/{proveedorId}` — Edita, inactiva o reactiva

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| (mismos campos) |  |  |  |
| activo | bool | Sí |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `PROVEEDOR_NO_ENCONTRADO` | El proveedor no existe en la clínica. |
| 409 | `PROVEEDOR_DUPLICADO` | Ya existe un proveedor con ese NIT. |
| 400 | `NIT_INVALIDO` | El NIT o su dígito de verificación no son válidos. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `NIT_INVALIDO` | 400 | El NIT o su dígito de verificación no son válidos. |
| `PROVEEDOR_DUPLICADO` | 409 | Ya existe un proveedor con ese NIT. |
| `PROVEEDOR_NO_ENCONTRADO` | 404 | El proveedor no existe en la clínica. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-001-gestionar-proveedores` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_gestionar_proveedores` con `proveedor` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/catalogo/gestionar-proveedores.repository.spec.ts` («SC-001: el índice único (clínica, NIT) rechaza el repetido, también en una carrera», «los CHECK de la migración son la última defensa (NIT, teléfono, correo, días de entrega)»).
- [x] T003 Registrar en `src/infrastructure/config/catalogo.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/catalogo/`: `Proveedor` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `PROVEEDOR_NO_ENCONTRADO` → 404, `PROVEEDOR_DUPLICADO` → 409, `NIT_INVALIDO` → 400
- [x] T006 Puerto de entrada `GestionarProveedoresUseCase` y puertos de salida (acceso a datos de `proveedor`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/catalogo/gestionar-proveedores.repository.spec.ts` («aislamiento entre clínicas: lista, búsqueda y edición no cruzan; el verificador no salta»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador mantiene los proveedores (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero registrar a mis proveedores, para recibir mercancía y enviarles órdenes de compra.

**Independent Test**: Se puede crear un proveedor y elegirlo al registrar una entrada.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Crear»: dado un NIT que no existe, cuando registra el proveedor con correo, entonces queda activo y disponible para entradas y órdenes (`test/e2e/gestionar-proveedores.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «NIT repetido»: dado un proveedor con el mismo NIT, cuando se registra otro, entonces se rechaza con `PROVEEDOR_DUPLICADO` (`test/e2e/gestionar-proveedores.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «NIT inválido»: dado un dígito de verificación incorrecto, cuando se registra, entonces se rechaza con `NIT_INVALIDO` (`test/e2e/gestionar-proveedores.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Inactivar»: dado un proveedor activo, cuando se inactiva, entonces no se ofrece para entradas ni órdenes nuevas; su historial se conserva (`test/e2e/gestionar-proveedores.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Reactivar»: dado un proveedor inactivo, cuando se reactiva, entonces vuelve a ofrecerse para entradas y órdenes nuevas (`test/e2e/gestionar-proveedores.e2e-spec.ts`)
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/catalogo/gestionar-proveedores.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/catalogo/gestionar-proveedores.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («aislamiento entre clínicas: lista, búsqueda y edición no cruzan; el verificador no salta»).

### Implementation for User Story 1

- [x] T015 [US1] `GET /api/proveedores` (Lista proveedores): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T016 [US1] `POST /admin/proveedores` (Crea proveedor): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `PROVEEDOR_DUPLICADO`, `NIT_INVALIDO`
- [x] T017 [US1] `PUT /admin/proveedores/{proveedorId}` (Edita, inactiva o reactiva): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `PROVEEDOR_NO_ENCONTRADO`, `PROVEEDOR_DUPLICADO`, `NIT_INVALIDO`, `VERSION_EN_CONFLICTO`
- [x] T018 [US1] VO `Nit` con dígito de verificación (mismo algoritmo que M3-001; código propio del módulo, no compartido)
- [x] T019 [US1] Pantalla «Proveedores» (`/configuracion/proveedores`) en `frontend/src/pages/catalogo/GestionarProveedoresPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T020 Cubrir con prueba y código: Un proveedor no se borra; se inactiva.
- [x] T021 Cubrir con prueba y código: El NIT se guarda sin puntos y con su dígito de verificación aparte.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T022 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T023 Verificar NFR-001 — Auditoría de cambios.
- [x] T024 Medir los criterios de éxito SC-001 con las pruebas de esta feature. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/catalogo/gestionar-proveedores.repository.spec.ts` («SC-001: el índice único (clínica, NIT) rechaza el repetido, también en una carrera»).
- [x] T025 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-001-gestionar-proveedores.md` con `docs/test-case-template.md`
- [x] T026 Revisar la marca `// Feature M4-001` en todos los archivos y que `npm test` y `npm run lint` pasen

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

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
