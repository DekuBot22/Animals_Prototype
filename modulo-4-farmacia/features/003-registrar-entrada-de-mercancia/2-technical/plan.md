# Implementation Plan: Registrar entrada de mercancía

**Date**: 2026-11-26  
**Spec**: [registrar_entrada_de_mercancia.md](../1-functional/registrar_entrada_de_mercancia.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `inventario` · **Feature**: `M4-003` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: [M4-001 Gestionar proveedores](../../001-gestionar-proveedores/1-functional/gestionar_proveedores.md), [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md)  

## Summary

El auxiliar registra la mercancía que llega de un proveedor a su sede: por cada producto, el lote y su vencimiento (obligatorios en medicamentos y vacunas), la cantidad y el costo. Cada ítem suma al lote y queda en el kardex.

- Expone 3 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `lote`, `movimiento_inventario`, `entrada_mercancia`, `entrada_item`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `farmacia`; crea `lote`, `movimiento_inventario`, `entrada_mercancia`, `entrada_item`; usa `producto`, `proveedor`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5174)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Vacunas y medicamentos exigen lote y fecha de vencimiento. Todo cambio de existencia queda en el kardex.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 4 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/003-registrar-entrada-de-mercancia/
├── 1-functional/registrar_entrada_de_mercancia.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-003-registrar-entrada-de-mercancia.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── inventario/
│   │       ├── entrada-mercancia.ts
│   │       ├── lote.ts
│   │       └── movimiento-inventario.ts
│   ├── errors/
│   │   ├── proveedor-inactivo.error.ts
│   │   ├── lote-obligatorio.error.ts
│   │   ├── lote-vencido.error.ts
│   │   ├── lote-con-otro-vencimiento.error.ts
│   │   ├── cantidad-invalida.error.ts
│   │   └── lote-no-valido.error.ts
│   └── ports/
│       ├── in/
│       │   └── inventario/
│       │       └── registrar-entrada-de-mercancia.use-case.ts
│       └── out/
│           └── inventario/
│               ├── lote.repository.port.ts
│               ├── movimiento-inventario.repository.port.ts
│               ├── entrada-mercancia.repository.port.ts
│               └── entrada-item.repository.port.ts
├── application/
│   └── services/
│       └── inventario/
│           └── registrar-entrada-de-mercancia.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── inventario/
    │   │           └── registrar-entrada-de-mercancia.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── inventario/
    │               ├── prisma-lote.repository.ts
    │               ├── prisma-movimiento-inventario.repository.ts
    │               ├── prisma-entrada-mercancia.repository.ts
    │               └── prisma-entrada-item.repository.ts
    └── config/
        └── inventario.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_registrar_entrada_de_mercancia/
        └── migration.sql

test/
├── unit/
│   └── inventario/
│       └── registrar-entrada-de-mercancia.service.spec.ts
├── e2e/
│   └── registrar-entrada-de-mercancia.e2e-spec.ts
└── integration/
    └── inventario/
        └── registrar-entrada-de-mercancia.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── inventario/
            └── RegistrarEntradaDeMercanciaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M4-003`.

## Modelo de datos

### `lote` — Existencia por producto, sede y lote

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `loteId` |
| clinica_id, sede_id, producto_id | uuid |  |
| codigo_lote | text | UNIQUE(clinica_id, sede_id, producto_id, codigo_lote); `SIN-LOTE` es el lote técnico |
| fecha_vencimiento | date | Obligatoria si el producto maneja lote; nula en el lote técnico |
| cantidad_disponible | numeric(12,2) | Puede quedar negativa (hechos que no se rechazan) |
| es_tecnico | bool |  |
| creado_en | timestamptz |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `movimiento_inventario` — Kardex: cada entrada y salida (solo inserción)

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id, sede_id, producto_id, lote_id | uuid |  |
| tipo | text | `ENTRADA` \| `SALIDA_ATENCION` \| `SALIDA_DISPENSACION` \| `SALIDA_VENTA` \| `AJUSTE_POSITIVO` \| `AJUSTE_NEGATIVO` |
| cantidad | numeric(12,2) | Con signo |
| saldo_lote | numeric(12,2) | Saldo del lote después del movimiento |
| origen_tipo | text | `ENTRADA` \| `ATENCION` \| `DISPENSACION` \| `VENTA_MOSTRADOR` \| `AJUSTE` |
| origen_id | uuid |  |
| origen_linea_id | uuid | UNIQUE(clinica_id, origen_tipo, origen_linea_id, lote_id) |
| referencia | text | Texto para el kardex |
| costo_unitario | numeric(12,2) | Solo entradas |
| ocurrido_en | timestamptz | Hora del hecho (del evento o del servidor) |
| registrado_por | uuid | Nulo si lo registró un consumidor |
| registrado_en | timestamptz | now() |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `entrada_mercancia` — Recepciones de mercancía

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id, sede_id | uuid |  |
| proveedor_id | uuid | FK |
| documento_proveedor | text | Factura o remisión del proveedor |
| orden_compra_id | uuid | La agrega M4-012; nula si no viene de una orden |
| recibida_en, recibida_por |  |  |
| observaciones | text |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `entrada_item` — Ítems recibidos

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `origen_linea_id` del movimiento |
| entrada_id | uuid | FK |
| producto_id, lote_id | uuid |  |
| cantidad | numeric(12,2) | > 0 |
| costo_unitario | numeric(12,2) | >= 0 |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `producto` (de M4-002), `proveedor` (de M4-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/entradas` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `GET /api/entradas` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `GET /api/entradas/{entradaId}` | AUX_FARMACIA, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/entradas` — Registra una entrada

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| proveedorId | uuid | Sí |  |
| documentoProveedor | string | Sí |  |
| items[] | array | Sí | `{ productoId, codigoLote?, fechaVencimiento?, cantidad, costoUnitario }` |
| observaciones | string | No |  |

**Respuesta**: 201 `{ entradaId, lotes: [ { productoId, loteId, cantidadDisponible } ] }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `PROVEEDOR_NO_ENCONTRADO` | El proveedor no existe en la clínica. |
| 409 | `PROVEEDOR_INACTIVO` | El proveedor está inactivo. |
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |
| 400 | `LOTE_OBLIGATORIO` | Este producto exige código de lote y fecha de vencimiento. |
| 409 | `LOTE_VENCIDO` | El lote está vencido. |
| 409 | `LOTE_CON_OTRO_VENCIMIENTO` | Ese código de lote ya existe con otra fecha de vencimiento. |
| 400 | `CANTIDAD_INVALIDA` | La cantidad debe ser > 0 con máximo 2 decimales. |

### `GET /api/entradas` — Entradas de la sede

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| desde, hasta, proveedorId, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página

### `GET /api/entradas/{entradaId}` — Detalle

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CANTIDAD_INVALIDA` | 400 | La cantidad debe ser > 0 con máximo 2 decimales. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `LOTE_CON_OTRO_VENCIMIENTO` | 409 | Ese código de lote ya existe con otra fecha de vencimiento. |
| `LOTE_NO_VALIDO` | 409 | El lote no pertenece al producto, no está en la sede o está vencido. |
| `LOTE_OBLIGATORIO` | 400 | Este producto exige código de lote y fecha de vencimiento. |
| `LOTE_VENCIDO` | 409 | El lote está vencido. |
| `PRODUCTO_NO_ENCONTRADO` | 404 | El producto no existe en la clínica o está archivado. |
| `PROVEEDOR_INACTIVO` | 409 | El proveedor está inactivo. |
| `PROVEEDOR_NO_ENCONTRADO` | 404 | El proveedor no existe en la clínica. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-003-registrar-entrada-de-mercancia` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_registrar_entrada_de_mercancia` con `lote`, `movimiento_inventario`, `entrada_mercancia`, `entrada_item` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/registrar-entrada-de-mercancia.repository.spec.ts` («una entrada guarda lote, ítem, movimiento y entrada juntos, con importes y saldo exactos», «el índice único de lote por (clínica, sede, producto, código) y el de origen del movimiento rechazan repetidos», «el kardex es de solo inserción: UPDATE y DELETE los rechaza el disparador; los CHECK de signo y costo también»).
- [x] T003 Registrar en `src/infrastructure/config/inventario.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/inventario/`: `EntradaMercancia`, `Lote`, `MovimientoInventario` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `PROVEEDOR_INACTIVO` → 409, `LOTE_OBLIGATORIO` → 400, `LOTE_VENCIDO` → 409, `LOTE_CON_OTRO_VENCIMIENTO` → 409, `CANTIDAD_INVALIDA` → 400, `LOTE_NO_VALIDO` → 409. Reutiliza `PROVEEDOR_NO_ENCONTRADO` (M4-001), `PRODUCTO_NO_ENCONTRADO` (M4-002)
- [x] T006 Puerto de entrada `RegistrarEntradaDeMercanciaUseCase` y puertos de salida (acceso a datos de `lote`, `movimiento_inventario`, `entrada_mercancia`, `entrada_item`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/registrar-entrada-de-mercancia.repository.spec.ts` («aislamiento: las consultas llevan clinicaId (el verificador lo exige) y una clínica no ve entradas de otra»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El auxiliar recibe mercancía (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero registrar lo que llega con su lote y su vencimiento, para tener existencias reales y trazables.

**Independent Test**: Se puede registrar una entrada y ver los lotes en las existencias (M4-004).

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Entrada»: dada una factura del proveedor con 100 tabletas del lote AMX0925 que vence en 2027-09, cuando se registra la entrada, entonces el lote queda con 100 unidades en la sede y el kardex muestra la `ENTRADA` con su costo (`test/e2e/registrar-entrada-de-mercancia.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Lote existente»: dado el lote AMX0925 con 20 unidades, cuando llegan 50 más del mismo lote y vencimiento, entonces el lote queda con 70 (`test/e2e/registrar-entrada-de-mercancia.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Otro vencimiento»: dado el lote AMX0925 con vencimiento 2027-09, cuando llega con vencimiento 2027-10, entonces se rechaza con `LOTE_CON_OTRO_VENCIMIENTO` (`test/e2e/registrar-entrada-de-mercancia.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Sin lote»: dada una vacuna sin código de lote, cuando se registra, entonces se rechaza con `LOTE_OBLIGATORIO` (`test/e2e/registrar-entrada-de-mercancia.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Vencido»: dado un lote que ya venció, cuando se registra, entonces se rechaza con `LOTE_VENCIDO` (`test/e2e/registrar-entrada-de-mercancia.e2e-spec.ts`)
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/inventario/registrar-entrada-de-mercancia.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/inventario/registrar-entrada-de-mercancia.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («NFR-001: entradas simultáneas al mismo lote no pierden cantidades (incremento en la base) y los saldos del kardex son distintos», «todo o nada: un ítem rechazado deshace la entrada, el lote y los movimientos anteriores», «aislamiento: las consultas llevan clinicaId (el verificador lo exige) y una clínica no ve entradas de otra»).

### Implementation for User Story 1

- [x] T015 [US1] `POST /api/entradas` (Registra una entrada): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `PROVEEDOR_NO_ENCONTRADO`, `PROVEEDOR_INACTIVO`, `PRODUCTO_NO_ENCONTRADO`, `LOTE_OBLIGATORIO`, `LOTE_VENCIDO`, `LOTE_CON_OTRO_VENCIMIENTO`, `CANTIDAD_INVALIDA`
- [x] T016 [US1] `GET /api/entradas` (Entradas de la sede): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos
- [x] T017 [US1] `GET /api/entradas/{entradaId}` (Detalle): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T018 [US1] Servicio de aplicación `RegistrarEntradaDeMercanciaService` reutilizable por M4-012 (recepción de órdenes)
- [x] T019 [US1] Acceso a datos `InventarioRepository.mover(loteId, cantidadConSigno, origen)` único para todas las entradas, salidas y ajustes del módulo; valida que el lote sea del producto y de la sede (`LOTE_NO_VALIDO`) (implementado en `MovimientoInventarioRepositoryPort`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/registrar-entrada-de-mercancia.repository.spec.ts` («mover rechaza un lote de otra sede, producto o clínica con LOTE_NO_VALIDO sin cambiar la existencia»).
- [x] T020 [US1] Pantalla «Entradas de mercancía» (`/inventario/entradas`) en `frontend/src/pages/inventario/RegistrarEntradaDeMercanciaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica (hecho: pantalla `/inventario/entradas` con lista, filtros, detalle y formulario, estados de carga, vacío y error, fechas en la zona de la clínica, build y 10 pruebas verdes; completado en M4-006: `productosParaEntrada` ahora usa `GET /api/productos` (S-M4-01) con `X-Sede-Id`, que sí pueden consultar el auxiliar de farmacia y el administrador, y pide todas las páginas de 100; probado en `RegistrarEntradaDeMercanciaPage.test.tsx` («productos del formulario: GET /api/productos…», 3 pruebas nuevas; las rutas simuladas de las pruebas anteriores pasaron de `/admin/productos` a `/api/productos`); `VERSION_EN_CONFLICTO` no aplica porque las entradas no se editan)

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T021 Cubrir con prueba y código: Un producto que no maneja lote se registra en el lote técnico `SIN-LOTE` de la sede.
- [x] T022 Cubrir con prueba y código: Si un lote tenía existencia negativa, la entrada la compensa.
- [x] T023 Cubrir con prueba y código: Una entrada no se edita: un error se corrige con un ajuste (M4-005).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T024 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T025 Verificar NFR-001 — Consistencia: la cantidad del lote y su movimiento en el kardex se guardan juntos, y no se pierden cantidades cuando dos personas registran mercancía del mismo lote a la vez. — *técnico*: el lote se actualiza con `UPDATE … SET cantidad = cantidad + :n` y el movimiento guarda el saldo devuelto, en la misma transacción. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/registrar-entrada-de-mercancia.repository.spec.ts` («una entrada guarda lote, ítem, movimiento y entrada juntos, con importes y saldo exactos», «NFR-001: entradas simultáneas al mismo lote no pierden cantidades (incremento en la base) y los saldos del kardex son distintos»).
- [x] T026 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T027 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-003-registrar-entrada-de-mercancia.md` con `docs/test-case-template.md`
- [x] T028 Revisar la marca `// Feature M4-003` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M4-001 Gestionar proveedores](../../001-gestionar-proveedores/1-functional/gestionar_proveedores.md) — aporta `proveedor`.
- [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md) — aporta `producto`.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
