# Implementation Plan: Consultar existencias y kardex

**Date**: 2026-11-26  
**Spec**: [consultar_existencias_y_kardex.md](../1-functional/consultar_existencias_y_kardex.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `inventario` · **Feature**: `M4-004` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md)  

## Summary

El auxiliar consulta las existencias de su sede por producto y por lote (con vencimientos) y el kardex de un producto: cada entrada, salida y ajuste con su origen y el saldo resultante. Desde aquí se registra un ajuste (M4-005).

- Expone 2 endpoint(s) REST propios con guard de rol y de sede.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `farmacia`; no crea tablas; usa `lote`, `movimiento_inventario`, `producto`, `producto_sede`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5174)  
**Performance Goals**: Rendimiento: la consulta de existencias responde de forma ágil aunque el catálogo sea grande. — *técnico*: existencias p95 < 300 ms con 3.000 productos.  
**Constraints**: Las salidas toman primero el lote que vence antes (FEFO).  
**Scale/Scope**: 2 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/004-consultar-existencias-y-kardex/
├── 1-functional/consultar_existencias_y_kardex.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-004-consultar-existencias-y-kardex.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── inventario/
│   │       ├── existencia-disponible.ts
│   │       └── kardex.ts
│   └── ports/
│       └── in/
│           └── inventario/
│               └── consultar-existencias-y-kardex.use-case.ts
├── application/
│   └── services/
│       └── inventario/
│           └── consultar-existencias-y-kardex.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── inventario/
    │               └── consultar-existencias-y-kardex.controller.ts
    └── config/
        └── inventario.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── inventario/
│       └── consultar-existencias-y-kardex.service.spec.ts
└── e2e/
    └── consultar-existencias-y-kardex.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── inventario/
            └── ConsultarExistenciasYKardexPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M4-004`.

## Modelo de datos

**Tablas que usa sin crearlas**: `lote` (de M4-003), `movimiento_inventario` (de M4-003), `producto` (de M4-002), `producto_sede` (de M4-002)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/existencias` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `GET /api/kardex` | AUX_FARMACIA, ADMIN_CLINICA | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/existencias` — Existencias de la sede

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q, categoria, soloBajoMinimo, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página de `{ productoId, codigo, nombre, unidad, stockMinimo, existencia, lotes: [ { loteId, codigoLote, fechaVencimiento, cantidadDisponible, vencido } ] }`

### `GET /api/kardex` — Kardex de un producto

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| productoId | query uuid | Sí |  |
| desde, hasta | query date | Sí | Máx. 1 año |
| loteId | query uuid | No |  |
| pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página de movimientos

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `PRODUCTO_NO_ENCONTRADO` | 404 | El producto no existe en la clínica o está archivado. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-004-consultar-existencias-y-kardex` desde `develop` (la ejecuta el usuario)
- [x] T002 Registrar en `src/infrastructure/config/inventario.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/inventario/`: `ExistenciaDisponible`, `Kardex` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Reutiliza los errores de dominio `PRODUCTO_NO_ENCONTRADO` (M4-002); no crea errores nuevos
- [x] T005 Puerto de entrada `ConsultarExistenciasYKardexUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/consultar-existencias-y-kardex.repository.spec.ts` («aislamiento: otra clínica no ve productos ni movimientos, y otra sede no ve los lotes»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El auxiliar consulta existencias (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero ver cuánto hay de cada producto y en qué lotes, para atender y planear compras.

**Independent Test**: Se puede registrar una entrada y verla reflejada en las existencias.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Existencias»: dado amoxicilina con dos lotes en la sede, cuando se consulta, entonces se ve la existencia disponible (la suma de los lotes no vencidos), el mínimo y cada lote con su vencimiento en orden FEFO (`test/e2e/consultar-existencias-y-kardex.e2e-spec.ts`)
- [x] T008 [P] [US1] Prueba «Negativa»: dado un lote con −3, cuando se consulta, entonces aparece en rojo con la indicación de ajustar y resta de la existencia disponible (`test/e2e/consultar-existencias-y-kardex.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Vencido»: dado un producto con un lote vencido con existencia, cuando se consulta, entonces el lote vencido se lista aparte, señalado, y no suma a la existencia disponible (`test/e2e/consultar-existencias-y-kardex.e2e-spec.ts`)
- [x] T010 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/inventario/consultar-existencias-y-kardex.service.spec.ts`)

### Implementation for User Story 1

- [x] T011 [US1] `GET /api/existencias` (Existencias de la sede): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos
- [x] T012 [US1] Pantalla «Existencias y kardex» (`/inventario`) en `frontend/src/pages/inventario/ConsultarExistenciasYKardexPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica — Pantalla de solo lectura: la recarga ante `VERSION_EN_CONFLICTO` no aplica; sí recarga al cambiar la sede activa.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El auxiliar consulta el kardex (Prioridad: P1)

**Goal**: Como auxiliar, quiero ver el kardex de un producto, para explicar cada cambio de existencia.

**Independent Test**: Se puede filtrar el kardex de un producto por fechas y lote.

### Tests for User Story 2

- [x] T013 [P] [US2] Prueba «Kardex»: dado entradas, salidas por atención y una dispensación, cuando se consulta el kardex del mes, entonces se ven los movimientos en orden con tipo, origen (por ejemplo `RX-000045`), cantidad y saldo del lote (`test/e2e/consultar-existencias-y-kardex.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T014 [US2] `GET /api/kardex` (Kardex de un producto): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `PRODUCTO_NO_ENCONTRADO`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T015 Cubrir con prueba y código: La existencia disponible de la sede suma los lotes no vencidos, incluidos los negativos y el lote técnico «sin lote»; los vencidos se muestran aparte y no suman.
- [x] T016 Cubrir con prueba y código: Una consulta de kardex abarca como máximo un año.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T017 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T018 Verificar NFR-001 — Rendimiento: la consulta de existencias responde de forma ágil aunque el catálogo sea grande. — *técnico*: existencias p95 < 300 ms con 3.000 productos. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/consultar-existencias-y-kardex.repository.spec.ts` («NFR-001: existencias con 3.000 productos responde con p95 < 300 ms»).
- [x] T019 Medir los criterios de éxito SC-001 con las pruebas de esta feature. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/consultar-existencias-y-kardex.repository.spec.ts` («SC-001 y existencias: el saldo de cada lote es la suma de sus movimientos; el vencido no suma; el negativo resta»).
- [x] T020 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-004-consultar-existencias-y-kardex.md` con `docs/test-case-template.md`
- [x] T021 Revisar la marca `// Feature M4-004` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) — aporta `lote`, `movimiento_inventario`.
- `producto` la crea [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md) (dependencia indirecta).
- `producto_sede` la crea [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): la existencia disponible de un producto en una sede es la suma de los lotes no vencidos, incluidos los lotes negativos y el lote técnico «sin lote»; los lotes vencidos se listan aparte y no suman.
