# Implementation Plan: Descontar productos vendidos

**Date**: 2026-11-26  
**Spec**: [descontar_productos_vendidos.md](../1-functional/descontar_productos_vendidos.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `inventario` · **Feature**: `M4-010` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 2  
**Depende de**: [M4-009 Dispensar receta](../../009-dispensar-receta/1-functional/dispensar_receta.md)  

## Summary

Al recibir `VENTA_MOSTRADOR_REGISTRADA`, descuenta cada producto de los lotes no vencidos de la sede en orden FEFO. Si no alcanza (también si solo hay lotes vencidos), el faltante se registra en el lote técnico `SIN-LOTE` (queda negativo) y aparece como alerta.

- Consume `VENTA_MOSTRADOR_REGISTRADA` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `farmacia`; no crea tablas; usa `lote`, `movimiento_inventario`, `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El aviso se procesa de inmediato, sin que nadie tenga que esperar. — *técnico*: el evento se procesa en menos de 5 s.  
**Constraints**: Los hechos no se rechazan: se registran y se alerta.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/010-descontar-productos-vendidos/
├── 1-functional/descontar_productos_vendidos.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-VENTA_MOSTRADOR_REGISTRADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-010-descontar-productos-vendidos.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── inventario/
│   │       └── salida-venta.ts
│   └── ports/
│       └── in/
│           └── inventario/
│               └── descontar-productos-vendidos.use-case.ts
├── application/
│   └── services/
│       └── inventario/
│           └── descontar-productos-vendidos.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── messaging/
    │           └── inventario/
    │               └── venta-mostrador-registrada.consumer.ts
    └── config/
        └── inventario.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── inventario/
│       └── descontar-productos-vendidos.service.spec.ts
├── integration/
│   └── inventario/
│       └── descontar-productos-vendidos.consumer.spec.ts
└── contract/
    └── venta-mostrador-registrada.consumo.contract-spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M4-010`.

## Modelo de datos

**Tablas que usa sin crearlas**: `lote` (de M4-003), `movimiento_inventario` (de M4-003), `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `VENTA_MOSTRADOR_REGISTRADA` en la cola `farmacia.venta-mostrador-registrada` (enlazada a `facturacion.venta-mostrador.registrada`), con `farmacia.venta-mostrador-registrada.retry.30s` y `farmacia.venta-mostrador-registrada.dlq` en `farmacia.direct`. Esquema y ejemplo: [contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md](contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md).

| Situación | Resultado en `evento_procesado` | Mensaje |
|---|---|---|
| Procesado o ya procesado | `PROCESADO` | ack |
| Falla transitoria (base de datos, red) | — | a `.retry.30s` hasta 5 veces; luego DLQ |
| Sobre o datos inválidos | `RECHAZADO` con el motivo | DLQ sin reintentos |
| Referencia desconocida o estado imposible | `REVISION_MANUAL` con el `codigoError` | DLQ sin reintentos |

## Reglas de procesamiento

- Cola, reintento (30 s × 5) y DLQ según el plan de plataforma; ack manual después de confirmar la transacción.
- Idempotencia: `evento_procesado` más la clave natural de cada feature.
- No llama por REST a ningún módulo; un producto o lote desconocido va a `REVISION_MANUAL` en la DLQ.
- Clave natural: antes de repartir, se verifica que no existan movimientos con `origen_tipo = VENTA_MOSTRADOR` y ese `origen_linea_id`; la restricción única de `movimiento_inventario` es la red de seguridad.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-010-descontar-productos-vendidos` desde `develop`
- [ ] T002 Registrar en `src/infrastructure/config/inventario.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [ ] T003 Declarar en la topología la cola `farmacia.venta-mostrador-registrada`, `farmacia.venta-mostrador-registrada.retry.30s` y `farmacia.venta-mostrador-registrada.dlq`, enlazada a `facturacion.venta-mostrador.registrada`

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T004 [P] Modelo de dominio en `src/domain/model/inventario/`: `SalidaVenta` con sus invariantes (sin NestJS ni Prisma)
- [ ] T005 Puerto de entrada `DescontarProductosVendidosUseCase` y puertos de salida
- [ ] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [ ] T007 Consumidor `VentaMostradorRegistradaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Lo vendido en caja sale del inventario (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero que las ventas de mostrador se descuenten solas, para no contar a mano.

**Independent Test**: Se puede publicar el `VENTA_MOSTRADOR_REGISTRADA` de ejemplo y ver la salida en el kardex.

### Tests for User Story 1

- [ ] T008 [P] [US1] Prueba «Descuento»: dado alimento con un lote de 10, cuando llega una venta de 2, entonces el lote queda en 8 con una `SALIDA_VENTA` (`test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts`)
- [ ] T009 [P] [US1] Prueba «Varios lotes»: dado lotes de 1 y de 5, cuando llega una venta de 3, entonces salen 1 del primero y 2 del segundo (FEFO) (`test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts`)
- [ ] T010 [P] [US1] Prueba «No alcanza»: dado un lote con 1, cuando llega una venta de 3, entonces sale 1 del lote y 2 del lote técnico `SIN-LOTE`, que queda en −2 con alerta (`test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts`)
- [ ] T011 [P] [US1] Prueba «Solo vencidos»: dado un producto con un único lote, vencido, y existencia, cuando llega una venta de 2, entonces no se toca el lote vencido: salen 2 del lote técnico `SIN-LOTE`, que queda en negativo con alerta (`test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts`)
- [ ] T012 [P] [US1] Prueba «Reenvío»: dada la misma venta, cuando llega otra vez, entonces no se descuenta dos veces (`test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts`)
- [ ] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/inventario/descontar-productos-vendidos.service.spec.ts`)
- [ ] T014 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `VENTA_MOSTRADOR_REGISTRADA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/venta-mostrador-registrada.consumo.contract-spec.ts`)

### Implementation for User Story 1

- [ ] T015 [US1] Caso de uso `DescontarProductosVendidosService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T016 Cubrir con prueba y código: La venta sale de los lotes no vencidos en orden FEFO; lo que falte (también si solo hay lotes vencidos) sale del lote técnico «sin lote», que puede quedar en negativo con alerta.
- [ ] T017 Cubrir con prueba y código: Si la línea ya tiene movimientos, no se vuelve a repartir (idempotencia por línea).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T018 Verificar NFR-001 — El aviso se procesa de inmediato, sin que nadie tenga que esperar. — *técnico*: el evento se procesa en menos de 5 s
- [ ] T019 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [ ] T020 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-010-descontar-productos-vendidos.md` con `docs/test-case-template.md`
- [ ] T021 Revisar la marca `// Feature M4-010` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M4-009 Dispensar receta](../../009-dispensar-receta/1-functional/dispensar_receta.md).
- `lote` la crea [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) (dependencia indirecta).
- `movimiento_inventario` la crea [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) (dependencia indirecta).

### Integración con otros módulos

- `VENTA_MOSTRADOR_REGISTRADA` lo publica `M3-008` Registrar venta de mostrador (repo `modulo-3-facturacion`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): la venta sale de los lotes no vencidos en orden FEFO; lo que falte, incluso si solo hay lotes vencidos, sale del lote técnico «sin lote», que puede quedar en negativo y genera una alerta.
