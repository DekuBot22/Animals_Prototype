<!-- // Feature M4-005 -->
<!-- // Feature M4-012 -->
# Implementation Plan: Registrar ajuste de inventario

**Date**: 2026-11-26  
**Spec**: [registrar_ajuste_de_inventario.md](../1-functional/registrar_ajuste_de_inventario.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `inventario` · **Feature**: `M4-005` · **Tipo**: Extensión «extend» de otro caso de uso, con pantalla · **Fase global**: 1  
**Depende de**: [M4-004 Consultar existencias y kardex](../../004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md)  

## Summary

Extiende las existencias cuando lo físico no coincide con el sistema o hay que dar de baja: registra un ajuste positivo o negativo de un lote (o un conteo físico, que calcula la diferencia) con motivo obligatorio; queda en el kardex.

- Expone 1 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `ajuste_inventario`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `farmacia`; crea `ajuste_inventario`; usa `lote`, `movimiento_inventario`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5174)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Todo ajuste lleva motivo y queda en el kardex.  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/005-registrar-ajuste-de-inventario/
├── 1-functional/registrar_ajuste_de_inventario.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-005-registrar-ajuste-de-inventario.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── inventario/
│   │       └── ajuste-inventario.ts
│   ├── errors/
│   │   ├── lote-no-encontrado.error.ts
│   │   └── ajuste-excede-existencia.error.ts
│   └── ports/
│       ├── in/
│       │   └── inventario/
│       │       └── registrar-ajuste-de-inventario.use-case.ts
│       └── out/
│           └── inventario/
│               └── ajuste-inventario.repository.port.ts
├── application/
│   └── services/
│       └── inventario/
│           └── registrar-ajuste-de-inventario.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── inventario/
    │   │           └── registrar-ajuste-de-inventario.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── inventario/
    │               └── prisma-ajuste-inventario.repository.ts
    └── config/
        └── inventario.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_registrar_ajuste_de_inventario/
        └── migration.sql

test/
├── unit/
│   └── inventario/
│       └── registrar-ajuste-de-inventario.service.spec.ts
├── e2e/
│   └── registrar-ajuste-de-inventario.e2e-spec.ts
└── integration/
    └── inventario/
        └── registrar-ajuste-de-inventario.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── inventario/
            └── components/
                └── RegistrarAjusteDeInventario.tsx   # dentro de ConsultarExistenciasYKardexPage
```

**Structure Decision**: Extensión de M4-004: agrega endpoints y un componente a la pantalla del caso base; no modifica el código de la feature base, se conecta por sus puertos de extensión si los hay. Todo archivo nuevo empieza con `// Feature M4-005`.

## Modelo de datos

### `ajuste_inventario` — Ajustes con su motivo

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id, sede_id, producto_id, lote_id | uuid |  |
| tipo | text | `POSITIVO` \| `NEGATIVO` |
| cantidad | numeric(12,2) | > 0 |
| cantidad_contada | numeric(12,2) | Si se registró como conteo físico |
| motivo | text | `CONTEO_FISICO` \| `VENCIMIENTO` \| `DANO` \| `PERDIDA` \| `DEVOLUCION_CLIENTE` \| `CORRECCION` \| `OTRO` |
| observacion | text |  |
| registrado_por, registrado_en |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `lote` (de M4-003), `movimiento_inventario` (de M4-003)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/ajustes` | AUX_FARMACIA, ADMIN_CLINICA | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/ajustes` — Registra un ajuste o un conteo

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| productoId, loteId | uuid | Sí |  |
| tipo | enum | Si no hay conteo | `POSITIVO` \| `NEGATIVO` |
| cantidad | decimal | Si no hay conteo | > 0 |
| cantidadContada | decimal | Para conteo | >= 0 |
| motivo | enum | Sí |  |
| observacion | string | Si es OTRO |  |

**Respuesta**: 201 `{ ajusteId, tipo, cantidad, saldoLote }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |
| 404 | `LOTE_NO_ENCONTRADO` | El lote no existe en la sede. |
| 400 | `CANTIDAD_INVALIDA` | La cantidad debe ser > 0 con máximo 2 decimales. |
| 409 | `AJUSTE_EXCEDE_EXISTENCIA` | Un ajuste negativo no puede dejar el lote por debajo de cero. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `AJUSTE_EXCEDE_EXISTENCIA` | 409 | Un ajuste negativo no puede dejar el lote por debajo de cero. |
| `CANTIDAD_INVALIDA` | 400 | La cantidad debe ser > 0 con máximo 2 decimales. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `LOTE_NO_ENCONTRADO` | 404 | El lote no existe en la sede. |
| `PRODUCTO_NO_ENCONTRADO` | 404 | El producto no existe en la clínica o está archivado. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-005-registrar-ajuste-de-inventario` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_registrar_ajuste_de_inventario` con `ajuste_inventario` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/registrar-ajuste-de-inventario.repository.spec.ts` («un ajuste guarda el ajuste, el movimiento del kardex y el saldo del lote juntos (Escenario «Daño»)», «caso límite «no se edita ni se borra»: UPDATE y DELETE los rechaza el disparador; los CHECK de cantidad, motivo OTRO y conteo también»).
- [x] T003 Registrar en `src/infrastructure/config/inventario.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/inventario/`: `AjusteInventario` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `LOTE_NO_ENCONTRADO` → 404, `AJUSTE_EXCEDE_EXISTENCIA` → 409. Reutiliza `PRODUCTO_NO_ENCONTRADO` (M4-002), `CANTIDAD_INVALIDA` (M4-003)
- [x] T006 Puerto de entrada `RegistrarAjusteDeInventarioUseCase` y puertos de salida (acceso a datos de `ajuste_inventario`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/registrar-ajuste-de-inventario.repository.spec.ts` («aislamiento: el lote de otra clínica o de otra sede es LOTE_NO_ENCONTRADO y no se toca»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El auxiliar ajusta el inventario (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero corregir la existencia de un lote con un motivo, para que el sistema refleje lo que hay en el estante.

**Independent Test**: Se puede registrar un conteo y ver el ajuste en el kardex.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Conteo»: dado un lote con 10 en el sistema, cuando se cuenta 8 en el estante, entonces se registra un `AJUSTE_NEGATIVO` de 2 con motivo `CONTEO_FISICO` (`test/e2e/registrar-ajuste-de-inventario.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Baja por vencimiento»: dado un lote vencido con 5 unidades, cuando se dan de baja, entonces queda en 0 con motivo `VENCIMIENTO` (`test/e2e/registrar-ajuste-de-inventario.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Corrige negativo»: dado un lote en −3 tras una venta, cuando se ajusta +3 con motivo `CORRECCION`, entonces queda en 0 y la alerta desaparece (`test/e2e/registrar-ajuste-de-inventario.e2e-spec.ts`, con el consumidor de ventas de M4-010 y el módulo de alertas de M4-011)
- [x] T011 [P] [US1] Prueba «Excede»: dado un lote con 2, cuando se intenta un ajuste negativo de 5, entonces se rechaza con `AJUSTE_EXCEDE_EXISTENCIA` (`test/e2e/registrar-ajuste-de-inventario.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Daño»: dado un lote con 10 unidades de las que 2 se dañaron, cuando se registra un ajuste negativo de 2 con motivo `DANO`, entonces el lote queda en 8 y el kardex muestra el ajuste con el motivo daño (`test/e2e/registrar-ajuste-de-inventario.e2e-spec.ts`)
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/inventario/registrar-ajuste-de-inventario.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/inventario/registrar-ajuste-de-inventario.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («FR-003 / NFR-001: ajustes negativos simultáneos del mismo lote se serializan y nunca lo dejan por debajo de cero», «aislamiento: el lote de otra clínica o de otra sede es LOTE_NO_ENCONTRADO y no se toca», «todo o nada: si el kardex rechaza el movimiento, el ajuste y el saldo se deshacen»).

### Implementation for User Story 1

- [x] T015 [US1] `POST /api/ajustes` (Registra un ajuste o un conteo): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `PRODUCTO_NO_ENCONTRADO`, `LOTE_NO_ENCONTRADO`, `CANTIDAD_INVALIDA`, `AJUSTE_EXCEDE_EXISTENCIA`
- [x] T016 [US1] Componente `RegistrarAjusteDeInventario` dentro de la pantalla de M4-004 (`/inventario`), visible solo cuando aplica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T017 Cubrir con prueba y código: Un ajuste no se edita ni se borra: se compensa con otro. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/registrar-ajuste-de-inventario.repository.spec.ts` («caso límite «no se edita ni se borra»: UPDATE y DELETE los rechaza el disparador; los CHECK de cantidad, motivo OTRO y conteo también»).
- [x] T018 Cubrir con prueba y código: El motivo `OTRO` exige observación.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T019 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T020 Verificar NFR-001 — Auditoría completa.
- [x] T021 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T022 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-005-registrar-ajuste-de-inventario.md` con `docs/test-case-template.md`
- [x] T023 Revisar la marca `// Feature M4-005` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M4-004 Consultar existencias y kardex](../../004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md).
- `lote` la crea [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) (dependencia indirecta).
- `movimiento_inventario` la crea [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
