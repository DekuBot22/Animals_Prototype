# Implementation Plan: Dispensar receta

**Date**: 2026-11-26  
**Spec**: [dispensar_receta.md](../1-functional/dispensar_receta.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `dispensacion` · **Feature**: `M4-009` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: [M4-008 Registrar receta por dispensar](../../008-registrar-receta-por-dispensar/1-functional/registrar_receta_por_dispensar.md), [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md)  

## Summary

El auxiliar busca la receta del tutor y entrega los medicamentos por lote (FEFO sugerido); puede entregar todo o una parte. Cada entrega descuenta del inventario y publica `PRODUCTOS_DISPENSADOS` con el precio base para que M3 cobre.

- Expone 3 endpoint(s) REST propios con guard de rol y de sede.
- Publica `PRODUCTOS_DISPENSADOS` por outbox en la misma transacción del cambio.
- Crea las tablas `dispensacion`, `dispensacion_item`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-004** — El sistema DEBE descontar cada línea (`SALIDA_DISPENSACION`), actualizar lo dispensado y el estado de la receta y publicar `PRODUCTOS_DISPENSADOS` con el precio base y la categoría de impuesto vigentes del producto, todo junto: si algo falla, no se guarda nada. — *técnico*: en una transacción

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `farmacia`; crea `dispensacion`, `dispensacion_item`; usa `receta_por_dispensar`, `receta_item_por_dispensar`, `lote`, `movimiento_inventario`, `producto`, `outbox_evento`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5174)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Las salidas toman primero el lote que vence antes (FEFO). M4 no factura: le avisa a M3 por evento.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 2 tabla(s) nuevas, 1 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/009-dispensar-receta/
├── 1-functional/dispensar_receta.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-PRODUCTOS_DISPENSADOS.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-009-dispensar-receta.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── dispensacion/
│   │       ├── dispensacion.ts
│   │       └── linea-dispensada.ts
│   ├── errors/
│   │   ├── receta-no-encontrada.error.ts
│   │   ├── receta-vencida.error.ts
│   │   ├── receta-completa.error.ts
│   │   ├── item-no-encontrado.error.ts
│   │   ├── item-no-dispensable.error.ts
│   │   └── cantidad-excede-pendiente.error.ts
│   └── ports/
│       ├── in/
│       │   └── dispensacion/
│       │       └── dispensar-receta.use-case.ts
│       └── out/
│           └── dispensacion/
│               ├── dispensacion.repository.port.ts
│               └── dispensacion-item.repository.port.ts
├── application/
│   └── services/
│       └── dispensacion/
│           └── dispensar-receta.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── dispensacion/
    │   │           └── dispensar-receta.controller.ts
    │   └── out/
    │       ├── persistence/
    │       │   └── dispensacion/
    │       │       ├── prisma-dispensacion.repository.ts
    │       │       └── prisma-dispensacion-item.repository.ts
    │       └── messaging/   # usa el OutboxRepository y el relevo de la base
    └── config/
        └── dispensacion.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_dispensar_receta/
        └── migration.sql

test/
├── unit/
│   └── dispensacion/
│       └── dispensar-receta.service.spec.ts
├── e2e/
│   └── dispensar-receta.e2e-spec.ts
├── integration/
│   └── dispensacion/
│       └── dispensar-receta.repository.spec.ts
└── contract/
    └── productos-dispensados.publicacion.contract-spec.ts

frontend/
└── src/
    └── pages/
        └── dispensacion/
            └── DispensarRecetaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M4-009`.

## Modelo de datos

### `dispensacion` — Entregas de farmacia

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `dispensacionId` |
| clinica_id, sede_id | uuid | Sede donde se entregó |
| receta_id | uuid | FK |
| dispensada_en, dispensada_por |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `dispensacion_item` — Producto y lote entregados

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `lineaId` del evento |
| dispensacion_id | uuid | FK |
| item_id | uuid | Ítem de la receta |
| producto_id, lote_id, codigo_lote |  |  |
| cantidad | numeric(10,2) | > 0 |
| precio_base | numeric(12,2) | Del producto al dispensar |
| categoria_impuesto | text |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `receta_por_dispensar` (de M4-008), `receta_item_por_dispensar` (de M4-008), `lote` (de M4-003), `movimiento_inventario` (de M4-003), `producto` (de M4-002), `outbox_evento` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/recetas-por-dispensar` | AUX_FARMACIA, ADMIN_CLINICA | No |
| `GET /api/recetas-por-dispensar/{recetaId}` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `POST /api/recetas-por-dispensar/{recetaId}/dispensaciones` | AUX_FARMACIA | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/recetas-por-dispensar` — Recetas pendientes

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q | query | No | Código, mascota o documento |
| estado | query | No |  |
| pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página

### `GET /api/recetas-por-dispensar/{recetaId}` — Detalle con lotes sugeridos

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

**Respuesta**: 200 `{ receta, items: [ { itemId, descripcion, pendiente, dispensable, lotesSugeridos: [ { loteId, codigoLote, fechaVencimiento, cantidad, existencia } ], lotesSinExistencia: [ { loteId, codigoLote, fechaVencimiento, existencia } ], sinCubrir } ] }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `RECETA_NO_ENCONTRADA` | La receta no existe. |

### `POST /api/recetas-por-dispensar/{recetaId}/dispensaciones` — Registra una entrega

**Roles**: `AUX_FARMACIA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| items[] | array | Sí | `{ itemId, loteId, cantidad }`; un ítem puede venir en varias líneas (varios lotes) |

**Respuesta**: 201 `{ dispensacionId, estadoReceta, advertencias: [ { loteId, codigo: "EXISTENCIA_INSUFICIENTE" } ] }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `RECETA_NO_ENCONTRADA` | La receta no existe. |
| 409 | `RECETA_VENCIDA` | La receta venció; el veterinario debe emitir una nueva. |
| 409 | `RECETA_COMPLETA` | La receta ya se dispensó completa. |
| 404 | `ITEM_NO_ENCONTRADO` | El ítem no pertenece a la receta. |
| 409 | `ITEM_NO_DISPENSABLE` | El ítem no está en el catálogo de la farmacia (se compra afuera). |
| 409 | `CANTIDAD_EXCEDE_PENDIENTE` | La cantidad supera lo pendiente por dispensar. |
| 409 | `LOTE_NO_VALIDO` | El lote no pertenece al producto, no está en la sede o está vencido. |
| 400 | `CANTIDAD_INVALIDA` | La cantidad debe ser > 0 con máximo 2 decimales. |

## Mensajería

- **Publica** `PRODUCTOS_DISPENSADOS` con routing key `farmacia.productos.dispensados` en `veterinaria.events`, escrito en `outbox_evento` dentro de la transacción; lo consumen `M3-006` (`facturacion.productos-dispensados`). Esquema y ejemplo: [contracts/evento-PRODUCTOS_DISPENSADOS.md](contracts/evento-PRODUCTOS_DISPENSADOS.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CANTIDAD_EXCEDE_PENDIENTE` | 409 | La cantidad supera lo pendiente por dispensar. |
| `CANTIDAD_INVALIDA` | 400 | La cantidad debe ser > 0 con máximo 2 decimales. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `ITEM_NO_DISPENSABLE` | 409 | El ítem no está en el catálogo de la farmacia (se compra afuera). |
| `ITEM_NO_ENCONTRADO` | 404 | El ítem no pertenece a la receta. |
| `LOTE_NO_VALIDO` | 409 | El lote no pertenece al producto, no está en la sede o está vencido. |
| `RECETA_COMPLETA` | 409 | La receta ya se dispensó completa. |
| `RECETA_NO_ENCONTRADA` | 404 | La receta no existe. |
| `RECETA_VENCIDA` | 409 | La receta venció; el veterinario debe emitir una nueva. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-009-dispensar-receta` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_dispensar_receta` con `dispensacion`, `dispensacion_item` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/dispensacion/dispensar-receta.repository.spec.ts` («Escenario «Dispensar»: guarda la dispensación, la línea, el kardex, el saldo, el estado y el aviso juntos», «la migración: una dispensación y sus líneas no se editan ni se borran; las CHECK rechazan cantidades <= 0»).
- [x] T003 Registrar en `src/infrastructure/config/dispensacion.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 Registrar `PRODUCTOS_DISPENSADOS` (routing `farmacia.productos.dispensados`) en el catálogo de eventos del relevo del outbox

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/dispensacion/`: `Dispensacion`, `LineaDispensada` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `RECETA_NO_ENCONTRADA` → 404, `RECETA_VENCIDA` → 409, `RECETA_COMPLETA` → 409, `ITEM_NO_ENCONTRADO` → 404, `ITEM_NO_DISPENSABLE` → 409, `CANTIDAD_EXCEDE_PENDIENTE` → 409. Reutiliza `LOTE_NO_VALIDO` (M4-003), `CANTIDAD_INVALIDA` (M4-003)
- [x] T007 Puerto de entrada `DispensarRecetaUseCase` y puertos de salida (acceso a datos de `dispensacion`, `dispensacion_item`)
- [x] T008 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/dispensacion/dispensar-receta.repository.spec.ts` («aislamiento: otra clínica no ve ni dispensa la receta ni usa su lote»).
- [x] T009 Mapeador `SobreEvento<ProductosDispensadosDatos>` con los campos del contrato (importes como texto, fechas con offset, `zonaHoraria` del token) y escritura en `outbox_evento`

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El auxiliar entrega los medicamentos (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero entregar lo recetado desde el lote correcto, para que el tutor se lleve el tratamiento y caja lo cobre.

**Independent Test**: Se puede dispensar la receta del ejemplo y ver el cargo en M3.

### Tests for User Story 1

- [x] T010 [P] [US1] Prueba «Dispensar»: dada la receta RX-000045 con 14 tabletas, cuando se entregan 14 del lote que vence primero, entonces la receta queda `DISPENSADA`, se descuenta el lote y se publica `PRODUCTOS_DISPENSADOS` con precio 1.200 (`test/e2e/dispensar-receta.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Parcial»: dado 14 tabletas recetadas y 10 en existencia, cuando se entregan 10, entonces la receta queda `PARCIAL` con 4 pendientes (`test/e2e/dispensar-receta.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Dos lotes»: dado un lote con 6 y otro con 20, cuando se entregan 14, entonces se sugieren 6 del primero y 8 del segundo (FEFO) (`test/e2e/dispensar-receta.e2e-spec.ts`)
- [x] T013 [P] [US1] Prueba «Vencida»: dada una receta vencida, cuando se intenta dispensar, entonces se rechaza con `RECETA_VENCIDA` (`test/e2e/dispensar-receta.e2e-spec.ts`)
- [x] T014 [P] [US1] Prueba «Excede»: dado 4 pendientes, cuando se intenta entregar 5, entonces se rechaza con `CANTIDAD_EXCEDE_PENDIENTE` (`test/e2e/dispensar-receta.e2e-spec.ts`)
- [x] T015 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/dispensacion/dispensar-receta.service.spec.ts`)
- [x] T016 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/dispensacion/dispensar-receta.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («dos entregas a la vez de lo mismo: el candado de la receta deja pasar una y la otra ve lo pendiente», «NFR-001: si el outbox falla, no queda nada (ni dispensación, ni kardex, ni descuento, ni estado)», «aislamiento: otra clínica no ve ni dispensa la receta ni usa su lote»).
- [x] T017 [P] [US1] Prueba de contrato: el sobre de `PRODUCTOS_DISPENSADOS` escrito en el outbox coincide con el esquema y el ejemplo del contrato (`test/contract/productos-dispensados.publicacion.spec.ts`; se llama `.spec.ts` porque Jest solo recoge `*.spec.ts`)

### Implementation for User Story 1

- [x] T018 [US1] `GET /api/recetas-por-dispensar` (Recetas pendientes): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T019 [US1] `GET /api/recetas-por-dispensar/{recetaId}` (Detalle con lotes sugeridos): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `RECETA_NO_ENCONTRADA`
- [x] T020 [US1] `POST /api/recetas-por-dispensar/{recetaId}/dispensaciones` (Registra una entrega): controller con `@Roles(AUX_FARMACIA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `RECETA_NO_ENCONTRADA`, `RECETA_VENCIDA`, `RECETA_COMPLETA`, `ITEM_NO_ENCONTRADO`, `ITEM_NO_DISPENSABLE`, `CANTIDAD_EXCEDE_PENDIENTE`, `LOTE_NO_VALIDO`, `CANTIDAD_INVALIDA`
- [x] T021 [US1] Servicio de dominio puro `AsignadorFefo` (lotes ordenados por vencimiento, excluye vencidos) reutilizado por M4-010
- [x] T022 [US1] Pantalla «Recetas por dispensar» (`/farmacia/recetas`) en `frontend/src/pages/dispensacion/DispensarRecetaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T023 Cubrir con prueba y código: Solo se dispensan ítems con producto del catálogo y del mismo producto recetado.
- [x] T024 Cubrir con prueba y código: Si el sistema dice que no hay existencia pero el producto está en la mano, se entrega con advertencia y el lote queda negativo (hecho físico).
- [x] T025 Cubrir con prueba y código: Nunca se entrega de un lote vencido.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T026 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T027 Verificar NFR-001 — Confiabilidad: el evento sale si y solo si la dispensación quedó guardada (outbox).. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/dispensacion/dispensar-receta.repository.spec.ts` («Escenario «Dispensar»: guarda la dispensación, la línea, el kardex, el saldo, el estado y el aviso juntos», «NFR-001: si el outbox falla, no queda nada (ni dispensación, ni kardex, ni descuento, ni estado)»).
- [x] T028 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T029 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-009-dispensar-receta.md` con `docs/test-case-template.md`
- [x] T030 Revisar la marca `// Feature M4-009` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M4-008 Registrar receta por dispensar](../../008-registrar-receta-por-dispensar/1-functional/registrar_receta_por_dispensar.md) — aporta `receta_por_dispensar`, `receta_item_por_dispensar`.
- [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) — aporta `lote`, `movimiento_inventario`.
- `producto` la crea [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md) (dependencia indirecta).

### Integración con otros módulos

- Para probar `PRODUCTOS_DISPENSADOS` de punta a punta hacen falta sus consumidores: `M3-006` Registrar cargos de dispensación (repo `modulo-3-facturacion`).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.

### Decisiones de diseño (por confirmar con el equipo)

Las tomó el orquestador porque la spec no las cubre; se pueden cambiar sin tocar la spec.

1. **Producto sin manejo de lote**: se dispensa sin elegir lote, descuenta del lote técnico `SIN-LOTE` de la sede activa (se crea en la misma transacción si falta) y el aviso lleva `loteId` y `codigoLote` en `null`. Mandar `loteId` para un producto sin lote, o no mandarlo para uno con lote, es `DATOS_INVALIDOS` (campo `items[n].loteId`).
2. **Ítem «se compra afuera»**: `ITEM_NO_DISPENSABLE` (409) con el mensaje del plan.
3. **Producto archivado**: se dispensa si hay un lote válido; el precio base y la categoría de impuesto son los vigentes del producto al dispensar.
4. **Concurrencia**: se bloquea la receta (`SELECT … FOR UPDATE`) antes de validar lo pendiente y después los lotes en orden ascendente de `loteId` (evita bloqueos cruzados). La segunda entrega simultánea espera, ve lo pendiente de la primera y recibe `RECETA_COMPLETA` o `CANTIDAD_EXCEDE_PENDIENTE`.
5. **Estado**: «Dispensada» cuando todos los ítems dispensables quedan en 0 pendiente (los «se compra afuera» no cuentan); si no, «Parcial».
6. **Vencida**: `venceEn` anterior al día de hoy en la zona de la clínica (reloj inyectado); el mismo día del vencimiento todavía se dispensa.
7. **Mensajes de error**: exactamente los de la tabla de esta spec y del contrato.
8. **Migración nueva** con fecha posterior a la última; no se editó ninguna existente.
9. **Lo que necesita PostgreSQL o RabbitMQ reales** (migración aplicada, integración, relevo del outbox) queda sin marcar con su nota.

Decisiones propias del constructor, también por confirmar:

- **Identidad del ítem**: la API recibe el `itemId` de M1; se resuelve por `(clinica_id, receta_id, item_id)` y la línea guarda la PK `receta_item_por_dispensar.id` (así lo dejó M4-008).
- **Lotes en 0 o negativos en el detalle** (FR-005, caso límite 2): después de `lotesSugeridos` (FEFO, solo con existencia), cada ítem con lote trae `lotesSinExistencia`: los lotes vigentes de la sede del mismo producto con existencia 0 o negativa, en FEFO, nunca vencidos ni el técnico. Es la misma regla de S-M4-01 de M4-006 (`lotesSinExistencia` en `producto-con-existencia.ts`, que M4-006 también usa). La sugerencia automática de cantidades sigue usando solo los lotes con existencia; la pantalla permite poner cantidad en los otros con una advertencia visible que no bloquea.
- **Una línea por ítem y lote**; el tope de pendiente se revisa sobre la suma de las líneas del mismo ítem. Máximo 200 líneas por entrega.
- **Orden de los errores**: forma (400) → cantidades (400) → receta (404; completa 409; vencida 409) → ítems (404, 409, 400) → pendiente (409) → lotes (409).
- **Sin tope de existencia** (FR-005): si el lote no alcanza se entrega y queda negativo, con la advertencia `EXISTENCIA_INSUFICIENTE` en la respuesta.
- **Lotes que no se pueden elegir**: de otro producto, de otra sede o clínica, vencidos y el técnico para un producto con lote (`LOTE_NO_VALIDO`). El día del vencimiento del lote todavía se entrega.
- **Roles**: listar y ver el detalle, `AUX_FARMACIA` y `ADMIN_CLINICA`; entregar, solo `AUX_FARMACIA`. La pantalla es solo de `AUX_FARMACIA` (el administrador consulta por la API).
- **El listado** solo trae «Pendiente» y «Parcial» no vencidas, las que vencen antes primero; `?estado=DISPENSADA` es `DATOS_INVALIDOS`.
- **El ejemplo del contrato** muestra `"cantidad": "14"` y M4 emite `"14.00"` (dos decimales, como el resto de M4); ambos cumplen «decimal como texto, máx. 2 decimales».
