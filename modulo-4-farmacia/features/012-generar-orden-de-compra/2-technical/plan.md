<!-- // Feature M4-012 -->
# Implementation Plan: Generar orden de compra

**Date**: 2026-11-26  
**Spec**: [generar_orden_de_compra.md](../1-functional/generar_orden_de_compra.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `compras` · **Feature**: `M4-012` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 3  
**Depende de**: [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md), [M4-011 Consultar alertas de stock y vencimiento](../../011-consultar-alertas-de-stock-y-vencimiento/1-functional/consultar_alertas_de_stock_y_vencimiento.md)  

## Summary

El administrador arma una orden de compra para un proveedor (con sugerencia a partir de los productos bajo el mínimo), la envía por correo y farmacia registra su recepción, que crea la entrada de mercancía (M4-003) y actualiza lo recibido.

- Expone 7 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `orden_compra`, `orden_compra_item`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-003** — El sistema DEBE enviar la orden: asignarle su número consecutivo, enviar el correo al proveedor y dejarla enviada. — *técnico*: consecutivo `OC-NNNNNN`, estado `ENVIADA`
- **FR-004** — El sistema DEBE registrar recepciones de una orden enviada o recibida en parte, creando la entrada de mercancía (M4-003) y acumulando lo recibido. — *técnico*: la entrada se crea con `RegistrarEntradaDeMercanciaService` (M4-003); estados `ENVIADA` y `RECIBIDA_PARCIAL`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `nodemailer`  
**Storage**: PostgreSQL 16, base `farmacia`; crea `orden_compra`, `orden_compra_item`; usa `proveedor`, `producto`, `producto_sede`, `lote`, `entrada_mercancia`, `contador_consecutivo`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5174)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Una orden enviada no se edita. La recepción es una entrada de mercancía con referencia a la orden.  
**Scale/Scope**: 7 endpoint(s) propios, 0 de servicio, 2 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/012-generar-orden-de-compra/
├── 1-functional/generar_orden_de_compra.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-012-generar-orden-de-compra.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── compras/
│   │       └── orden-compra.ts
│   ├── errors/
│   │   ├── orden-no-encontrada.error.ts
│   │   ├── orden-no-editable.error.ts
│   │   ├── orden-sin-items.error.ts
│   │   ├── proveedor-sin-email.error.ts
│   │   └── producto-no-esta-en-la-orden.error.ts
│   └── ports/
│       ├── in/
│       │   └── compras/
│       │       └── generar-orden-de-compra.use-case.ts
│       └── out/
│           └── compras/
│               ├── orden-compra.repository.port.ts
│               └── orden-compra-item.repository.port.ts
├── application/
│   └── services/
│       └── compras/
│           └── generar-orden-de-compra.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── compras/
    │   │           └── generar-orden-de-compra.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── compras/
    │               ├── prisma-orden-compra.repository.ts
    │               └── prisma-orden-compra-item.repository.ts
    └── config/
        └── compras.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_generar_orden_de_compra/
        └── migration.sql

test/
├── unit/
│   └── compras/
│       └── generar-orden-de-compra.service.spec.ts
├── e2e/
│   └── generar-orden-de-compra.e2e-spec.ts
└── integration/
    └── compras/
        └── generar-orden-de-compra.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── compras/
            └── GenerarOrdenDeCompraPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M4-012`.

## Modelo de datos

### `orden_compra` — Órdenes de compra

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id, sede_id | uuid |  |
| numero | text | `OC-000001`; UNIQUE(clinica_id, numero) |
| proveedor_id | uuid | FK |
| direccion_entrega | text | Precargada en la app con la sede de M0, editable |
| estado | text | `BORRADOR` \| `ENVIADA` \| `RECIBIDA_PARCIAL` \| `RECIBIDA` \| `CANCELADA` |
| observaciones | text |  |
| enviada_en, enviada_por |  |  |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `orden_compra_item` — Ítems de la orden

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| orden_id | uuid | FK |
| producto_id | uuid | UNIQUE(orden_id, producto_id) |
| cantidad | numeric(12,2) | > 0 |
| costo_estimado | numeric(12,2) | Opcional |
| cantidad_recibida | numeric(12,2) | Acumulada |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `proveedor` (de M4-001), `producto` (de M4-002), `producto_sede` (de M4-002), `lote` (de M4-003), `entrada_mercancia` (de M4-003), `contador_consecutivo` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/ordenes-compra/sugerencia` | ADMIN_CLINICA | No |
| `POST /api/ordenes-compra` | ADMIN_CLINICA | No |
| `PUT /api/ordenes-compra/{ordenId}` | ADMIN_CLINICA | No |
| `POST /api/ordenes-compra/{ordenId}/envio` | ADMIN_CLINICA | No |
| `POST /api/ordenes-compra/{ordenId}/cancelacion` | ADMIN_CLINICA | No |
| `POST /api/ordenes-compra/{ordenId}/recepciones` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `GET /api/ordenes-compra` | ADMIN_CLINICA, AUX_FARMACIA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/ordenes-compra/sugerencia` — Productos sugeridos

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| proveedorId | query uuid | Sí |  |
| sedeId | query uuid | Sí | Debe estar en el token |

**Respuesta**: 200 `{ items: [ { productoId, nombre, existencia, stockMinimo, cantidadSugerida } ] }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `PROVEEDOR_NO_ENCONTRADO` | El proveedor no existe en la clínica. |
| 403 | `SEDE_NO_PERMITIDA` | No tiene acceso a la sede seleccionada. |

### `POST /api/ordenes-compra` — Crea una orden en borrador

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| sedeId | uuid | Sí |  |
| proveedorId | uuid | Sí |  |
| direccionEntrega | string | Sí |  |
| items[] | array | Sí | `{ productoId, cantidad, costoEstimado? }` |
| observaciones | string | No |  |

**Respuesta**: 201 `{ ordenId, estado: "BORRADOR", version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 400 | `ORDEN_SIN_ITEMS` | La orden necesita al menos un producto. |
| 404 | `PROVEEDOR_NO_ENCONTRADO` | El proveedor no existe en la clínica. |
| 409 | `PROVEEDOR_INACTIVO` | El proveedor está inactivo. |
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |
| 403 | `SEDE_NO_PERMITIDA` | No tiene acceso a la sede seleccionada. |

### `PUT /api/ordenes-compra/{ordenId}` — Edita el borrador

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| (mismos campos) |  |  |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `ORDEN_NO_ENCONTRADA` | La orden de compra no existe. |
| 409 | `ORDEN_NO_EDITABLE` | La orden ya no está en borrador o está cerrada. |
| 400 | `ORDEN_SIN_ITEMS` | La orden necesita al menos un producto. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `POST /api/ordenes-compra/{ordenId}/envio` — Envía la orden al proveedor

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| version | int | Sí |  |

**Respuesta**: 200 `{ numero, estado: "ENVIADA" }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `ORDEN_NO_ENCONTRADA` | La orden de compra no existe. |
| 409 | `ORDEN_NO_EDITABLE` | La orden ya no está en borrador o está cerrada. |
| 409 | `PROVEEDOR_SIN_EMAIL` | El proveedor no tiene correo para enviar la orden. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `POST /api/ordenes-compra/{ordenId}/cancelacion` — Cancela

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| motivo | string | Sí |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `ORDEN_NO_ENCONTRADA` | La orden de compra no existe. |
| 409 | `ORDEN_NO_EDITABLE` | La orden ya no está en borrador o está cerrada. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `POST /api/ordenes-compra/{ordenId}/recepciones` — Registra lo recibido

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| documentoProveedor | string | Sí |  |
| items[] | array | Sí | Igual que en M4-003 |

**Respuesta**: 201 `{ entradaId, estadoOrden, advertencias }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `ORDEN_NO_ENCONTRADA` | La orden de compra no existe. |
| 409 | `ORDEN_NO_EDITABLE` | La orden ya no está en borrador o está cerrada. |
| 409 | `PRODUCTO_NO_ESTA_EN_LA_ORDEN` | El producto recibido no está en la orden. |
| 400 | `LOTE_OBLIGATORIO` | Este producto exige código de lote y fecha de vencimiento. |
| 409 | `LOTE_VENCIDO` | El lote está vencido. |
| 409 | `LOTE_CON_OTRO_VENCIMIENTO` | Ese código de lote ya existe con otra fecha de vencimiento. |
| 400 | `CANTIDAD_INVALIDA` | La cantidad debe ser > 0 con máximo 2 decimales. |

### `GET /api/ordenes-compra` — Lista órdenes

**Roles**: `ADMIN_CLINICA`, `AUX_FARMACIA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| estado, proveedorId, desde, hasta, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CANTIDAD_INVALIDA` | 400 | La cantidad debe ser > 0 con máximo 2 decimales. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `LOTE_CON_OTRO_VENCIMIENTO` | 409 | Ese código de lote ya existe con otra fecha de vencimiento. |
| `LOTE_OBLIGATORIO` | 400 | Este producto exige código de lote y fecha de vencimiento. |
| `LOTE_VENCIDO` | 409 | El lote está vencido. |
| `ORDEN_NO_EDITABLE` | 409 | La orden ya no está en borrador o está cerrada. |
| `ORDEN_NO_ENCONTRADA` | 404 | La orden de compra no existe. |
| `ORDEN_SIN_ITEMS` | 400 | La orden necesita al menos un producto. |
| `PRODUCTO_NO_ENCONTRADO` | 404 | El producto no existe en la clínica o está archivado. |
| `PRODUCTO_NO_ESTA_EN_LA_ORDEN` | 409 | El producto recibido no está en la orden. |
| `PROVEEDOR_INACTIVO` | 409 | El proveedor está inactivo. |
| `PROVEEDOR_NO_ENCONTRADO` | 404 | El proveedor no existe en la clínica. |
| `PROVEEDOR_SIN_EMAIL` | 409 | El proveedor no tiene correo para enviar la orden. |
| `SEDE_NO_PERMITIDA` | 403 | No tiene acceso a la sede seleccionada. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-012-generar-orden-de-compra` desde `develop`
- [x] T002 Migración Prisma `<fecha>_generar_orden_de_compra` con `orden_compra`, `orden_compra_item` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/compras/generar-orden-de-compra.repository.spec.ts` («reúsa la agregación de existencias y aísla las órdenes por clínica y sede», «recepciones simultáneas acumulan ambas cantidades, guardan las entradas y cierran la orden»).
- [x] T003 Registrar en `src/infrastructure/config/compras.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 Migración que agrega `entrada_mercancia.orden_compra_id` (nula, FK a `orden_compra`). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/compras/generar-orden-de-compra.repository.spec.ts` («recepciones simultáneas acumulan ambas cantidades, guardan las entradas y cierran la orden»).

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/compras/`: `OrdenCompra` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `ORDEN_NO_ENCONTRADA` → 404, `ORDEN_NO_EDITABLE` → 409, `ORDEN_SIN_ITEMS` → 400, `PROVEEDOR_SIN_EMAIL` → 409, `PRODUCTO_NO_ESTA_EN_LA_ORDEN` → 409. Reutiliza `PROVEEDOR_NO_ENCONTRADO` (M4-001), `PROVEEDOR_INACTIVO` (M4-003), `PRODUCTO_NO_ENCONTRADO` (M4-002), `LOTE_OBLIGATORIO` (M4-003), `LOTE_VENCIDO` (M4-003), `LOTE_CON_OTRO_VENCIMIENTO` (M4-003), `CANTIDAD_INVALIDA` (M4-003)
- [x] T007 Puerto de entrada `GenerarOrdenDeCompraUseCase` y puertos de salida (acceso a datos de `orden_compra`, `orden_compra_item`)
- [x] T008 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/compras/generar-orden-de-compra.repository.spec.ts` («reúsa la agregación de existencias y aísla las órdenes por clínica y sede»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador pide mercancía (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero generar y enviar órdenes de compra, para reponer a tiempo.

**Independent Test**: Se puede generar una orden sugerida, enviarla y ver el correo en Mailpit.

### Tests for User Story 1

- [x] T009 [P] [US1] Prueba «Sugerencia»: dados tres productos del proveedor bajo el mínimo, cuando se pide la sugerencia, entonces se propone cada uno con cantidad = 2 × mínimo − existencia (`test/e2e/generar-orden-de-compra.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Enviar»: dada una orden en borrador, cuando se envía, entonces recibe el número OC-000001, queda `ENVIADA` y el proveedor recibe el correo con el detalle y la dirección de entrega (`test/e2e/generar-orden-de-compra.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Sin correo»: dado un proveedor sin correo, cuando se intenta enviar, entonces se rechaza con `PROVEEDOR_SIN_EMAIL` (`test/e2e/generar-orden-de-compra.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Editar enviada»: dada una orden `ENVIADA`, cuando se intenta editar, entonces se rechaza con `ORDEN_NO_EDITABLE` (`test/e2e/generar-orden-de-compra.e2e-spec.ts`)
- [x] T013 [P] [US1] Prueba «Cancelar»: dada una orden en borrador o enviada, cuando el administrador la cancela con un motivo, entonces queda cancelada y ya no se puede recibir — técnico: estado `CANCELADA`; recibir se rechaza con `ORDEN_NO_EDITABLE` (`test/e2e/generar-orden-de-compra.e2e-spec.ts`)
- [x] T014 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/compras/generar-orden-de-compra.service.spec.ts`)
- [x] T015 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/compras/generar-orden-de-compra.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («reúsa la agregación de existencias y aísla las órdenes por clínica y sede», «recepciones simultáneas acumulan ambas cantidades, guardan las entradas y cierran la orden», «un fallo al actualizar cantidades revierte la entrada, el lote y el kardex de M4-003»).

### Implementation for User Story 1

- [x] T016 [US1] `GET /api/ordenes-compra/sugerencia` (Productos sugeridos): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `PROVEEDOR_NO_ENCONTRADO`, `SEDE_NO_PERMITIDA`
- [x] T017 [US1] `POST /api/ordenes-compra` (Crea una orden en borrador): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `ORDEN_SIN_ITEMS`, `PROVEEDOR_NO_ENCONTRADO`, `PROVEEDOR_INACTIVO`, `PRODUCTO_NO_ENCONTRADO`, `SEDE_NO_PERMITIDA`
- [x] T018 [US1] `PUT /api/ordenes-compra/{ordenId}` (Edita el borrador): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ORDEN_NO_ENCONTRADA`, `ORDEN_NO_EDITABLE`, `ORDEN_SIN_ITEMS`, `VERSION_EN_CONFLICTO`
- [x] T019 [US1] `POST /api/ordenes-compra/{ordenId}/envio` (Envía la orden al proveedor): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ORDEN_NO_ENCONTRADA`, `ORDEN_NO_EDITABLE`, `PROVEEDOR_SIN_EMAIL`, `VERSION_EN_CONFLICTO`
- [x] T020 [US1] `POST /api/ordenes-compra/{ordenId}/cancelacion` (Cancela): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ORDEN_NO_ENCONTRADA`, `ORDEN_NO_EDITABLE`, `VERSION_EN_CONFLICTO`
- [x] T021 [US1] `GET /api/ordenes-compra` (Lista órdenes): controller con `@Roles(ADMIN_CLINICA, AUX_FARMACIA)` → caso de uso → acceso a datos
- [x] T022 [US1] Puerto `CorreoProveedor` con adaptador SMTP (Mailpit en local) y plantilla en español. Prueba de cierre en `test/integration/compras/smtp-correo-proveedor.integracion.spec.ts`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 con Mailpit (farmacia 125 de 125).
- [x] T023 [US1] Pantalla «Órdenes de compra» (`/compras/ordenes`) en `frontend/src/pages/compras/GenerarOrdenDeCompraPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — Farmacia recibe la orden (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero registrar lo que llega de una orden, para que entre al inventario y se sepa qué falta.

**Independent Test**: Se puede recibir parte de una orden y ver `RECIBIDA_PARCIAL`.

### Tests for User Story 2

- [x] T024 [P] [US2] Prueba «Recepción parcial»: dada una orden de 100 unidades de un producto y 50 de otro, cuando llegan las 100 del primero y 20 del segundo, entonces se crea la entrada y la orden queda recibida en parte — técnico: estado `RECIBIDA_PARCIAL` (`test/e2e/generar-orden-de-compra.e2e-spec.ts`)
- [x] T025 [P] [US2] Prueba «Completa»: dado lo que faltaba, cuando llega, entonces la orden queda `RECIBIDA` (`test/e2e/generar-orden-de-compra.e2e-spec.ts`)
- [x] T026 [P] [US2] Prueba «Producto ajeno»: dado un producto que no está en la orden, cuando se recibe, entonces se rechaza con `PRODUCTO_NO_ESTA_EN_LA_ORDEN` (`test/e2e/generar-orden-de-compra.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T027 [US2] `POST /api/ordenes-compra/{ordenId}/recepciones` (Registra lo recibido): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `ORDEN_NO_ENCONTRADA`, `ORDEN_NO_EDITABLE`, `PRODUCTO_NO_ESTA_EN_LA_ORDEN`, `LOTE_OBLIGATORIO`, `LOTE_VENCIDO`, `LOTE_CON_OTRO_VENCIMIENTO`, `CANTIDAD_INVALIDA`
- [x] T028 [US2] Recepción: llamar a `RegistrarEntradaDeMercanciaService` de M4-003 con `ordenCompraId` y actualizar `cantidad_recibida` en la misma transacción

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T029 Cubrir con prueba y código: La dirección de entrega la precarga la app con la sede de M0 (S-M0-01 desde el frontend) y se guarda en la orden; el backend de M4 no llama a M0.
- [x] T030 Cubrir con prueba y código: La sugerencia usa la existencia tal cual está, incluso si es negativa: la fórmula no la corrige.
- [x] T031 Cubrir con prueba y código: Recibir más de lo pedido se permite con advertencia.
- [x] T032 Cubrir con prueba y código: Una orden cancelada no se reabre.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T033 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T034 Verificar NFR-001 — El correo al proveedor se envía solo cuando la orden ya quedó guardada; si el envío falla, la orden queda enviada con la opción de reenviar. — *técnico*: el envío ocurre después de confirmar la transacción; la orden queda `ENVIADA`
- [x] T035 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T036 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-012-generar-orden-de-compra.md` con `docs/test-case-template.md`
- [x] T037 Revisar la marca `// Feature M4-012` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) — aporta `lote`, `entrada_mercancia`.
- [M4-011 Consultar alertas de stock y vencimiento](../../011-consultar-alertas-de-stock-y-vencimiento/1-functional/consultar_alertas_de_stock_y_vencimiento.md).
- `proveedor` la crea [M4-001 Gestionar proveedores](../../001-gestionar-proveedores/1-functional/gestionar_proveedores.md) (dependencia indirecta).
- `producto` la crea [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md) (dependencia indirecta).
- `producto_sede` la crea [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo)**. La sugerencia usa el saldo tal cual, incluso negativo, y redondea hacia arriba a dos decimales. Reutiliza la consulta de M4-011 para filtrar por proveedor preferido.
- **Decisión de diseño (por confirmar con el equipo)**. `POST /api/ordenes-compra/{ordenId}/envio` acepta `reenviar: true` con la versión vigente y devuelve `correoPendiente`. El reenvío conserva número y estado. Se ofrece en `ENVIADA`, `RECIBIDA_PARCIAL` y `RECIBIDA` mientras haya correo pendiente. El intento usa una reserva de 60 segundos para evitar despachos simultáneos. El envío inicial comprueba el correo antes de pedir el consecutivo y confirma la transacción antes de llamar a SMTP.
- **Decisión de diseño (por confirmar con el equipo)**. La lista incluye el detalle de cada orden y aplica el intervalo de fechas a su creación en la zona de la clínica. El borrador admite hasta 200 ítems y exige uno por producto. La recepción acumula líneas repetidas por producto y devuelve la advertencia identificada con `CANTIDAD_SUPERA_PEDIDO`.
- **Decisión de diseño (por confirmar con el equipo)**. La cancelación guarda el motivo y se permite solo desde `BORRADOR` o `ENVIADA`. La recepción usa `RECIBIDA_PARCIAL` y permite `AUX_FARMACIA` y `ADMIN_CLINICA`, según el contrato HTTP del plan.
- **Decisión de diseño (por confirmar con el equipo)**. La recepción registra la mercancía que llegó para una orden `ENVIADA` o `RECIBIDA_PARCIAL` aunque el proveedor se haya desactivado después del envío. El endpoint de entrada directa de M4-003 exige un proveedor activo.
- **Decisión de diseño (por confirmar con el equipo)**. Se agruparon las dos tablas y la referencia de la entrada en una migración. M0 ya publica la dirección en `GET /api/sedes`; una dirección vacía se puede completar en el borrador.
- **Verificación**. T001 queda a cargo de Jorge. T002, T004, T008 y T015 se verificaron con PostgreSQL 16 real el 8-dic-2026. T022 tiene adaptador y configuración de ejemplo, con prueba real en Mailpit pendiente.
