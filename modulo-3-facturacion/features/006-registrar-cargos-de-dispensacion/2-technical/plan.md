# Implementation Plan: Registrar cargos de dispensación

**Date**: 2026-11-26  
**Spec**: [registrar_cargos_de_dispensacion.md](../1-functional/registrar_cargos_de_dispensacion.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `cargos` · **Feature**: `M3-006` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 2  
**Depende de**: [M3-004 Registrar cargos de la atención](../../004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md)  

## Summary

Al recibir `PRODUCTOS_DISPENSADOS`, crea un cargo por cada producto entregado con el precio base que fijó M4 al dispensar, en la cuenta del tutor de la receta y la sede donde se entregó.

- Consume `PRODUCTOS_DISPENSADOS` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `facturacion`; no crea tablas; usa `cargo`, `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El evento se procesa en menos de 5 s.  
**Constraints**: El precio de los productos lo da M4.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/006-registrar-cargos-de-dispensacion/
├── 1-functional/registrar_cargos_de_dispensacion.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-PRODUCTOS_DISPENSADOS.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-006-registrar-cargos-de-dispensacion.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── cargos/
│   │       └── cargo-dispensacion.ts
│   └── ports/
│       └── in/
│           └── cargos/
│               └── registrar-cargos-de-dispensacion.use-case.ts
├── application/
│   └── services/
│       └── cargos/
│           └── registrar-cargos-de-dispensacion.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── messaging/
    │           └── cargos/
    │               └── productos-dispensados.consumer.ts
    └── config/
        └── cargos.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── cargos/
│       └── registrar-cargos-de-dispensacion.service.spec.ts
├── integration/
│   └── cargos/
│       └── registrar-cargos-de-dispensacion.consumer.spec.ts
└── contract/
    └── productos-dispensados.consumo.contract-spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M3-006`.

## Modelo de datos

**Tablas que usa sin crearlas**: `cargo` (de M3-004), `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `PRODUCTOS_DISPENSADOS` en la cola `facturacion.productos-dispensados` (enlazada a `farmacia.productos.dispensados`), con `facturacion.productos-dispensados.retry.30s` y `facturacion.productos-dispensados.dlq` en `facturacion.direct`. Esquema y ejemplo: [contracts/evento-PRODUCTOS_DISPENSADOS.md](contracts/evento-PRODUCTOS_DISPENSADOS.md).

| Situación | Resultado en `evento_procesado` | Mensaje |
|---|---|---|
| Procesado o ya procesado | `PROCESADO` | ack |
| Falla transitoria (base de datos, red) | — | a `.retry.30s` hasta 5 veces; luego DLQ |
| Sobre o datos inválidos | `RECHAZADO` con el motivo | DLQ sin reintentos |
| Referencia desconocida o estado imposible | `REVISION_MANUAL` con el `codigoError` | DLQ sin reintentos |

## Reglas de procesamiento

- Cola, reintento (30 s × 5) y DLQ según el plan de plataforma; ack manual después de confirmar la transacción.
- Idempotencia: `evento_procesado` más la clave natural `cargo(clinica_id, origen, origen_id, origen_linea)`.
- No llama por REST a ningún módulo: el precio base y los datos del tutor vienen congelados en el evento (reglas 3 y 4 de la plataforma).

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-006-registrar-cargos-de-dispensacion` desde `develop`
- [ ] T002 Registrar en `src/infrastructure/config/cargos.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [ ] T003 Declarar en la topología la cola `facturacion.productos-dispensados`, `facturacion.productos-dispensados.retry.30s` y `facturacion.productos-dispensados.dlq`, enlazada a `farmacia.productos.dispensados`

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T004 [P] Modelo de dominio en `src/domain/model/cargos/`: `CargoDispensacion` con sus invariantes (sin NestJS ni Prisma)
- [ ] T005 Puerto de entrada `RegistrarCargosDeDispensacionUseCase` y puertos de salida
- [ ] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [ ] T007 Consumidor `ProductosDispensadosConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Lo dispensado queda listo para cobrar (Prioridad: P1)

**Goal**: Como cajero, quiero que los medicamentos entregados por farmacia aparezcan en la cuenta del tutor, para cobrarlos.

**Independent Test**: Se puede publicar el `PRODUCTOS_DISPENSADOS` de ejemplo y ver el cargo en la cuenta.

### Tests for User Story 1

- [ ] T008 [P] [US1] Prueba «Cargo»: dado 14 tabletas de amoxicilina a 1.200, cuando llega el evento, entonces se crea un cargo `PRODUCTO` de 14 × 1.200 en la cuenta del tutor (`test/integration/cargos/registrar-cargos-de-dispensacion.consumer.spec.ts`)
- [ ] T009 [P] [US1] Prueba «Dispensación parcial»: dadas dos entregas de la misma receta, cuando llegan dos eventos, entonces se crean los cargos de cada una (`test/integration/cargos/registrar-cargos-de-dispensacion.consumer.spec.ts`)
- [ ] T010 [P] [US1] Prueba «Reenvío»: dado el mismo evento, cuando llega otra vez, entonces no se duplica nada (`test/integration/cargos/registrar-cargos-de-dispensacion.consumer.spec.ts`)
- [ ] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/cargos/registrar-cargos-de-dispensacion.service.spec.ts`)
- [ ] T012 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `PRODUCTOS_DISPENSADOS` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/productos-dispensados.consumo.contract-spec.ts`)

### Implementation for User Story 1

- [ ] T013 [US1] Caso de uso `RegistrarCargosDeDispensacionService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T014 Cubrir con prueba y código: Los productos no llevan recargo.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T015 Verificar NFR-001 — El evento se procesa en menos de 5 s.
- [ ] T016 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [ ] T017 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-006-registrar-cargos-de-dispensacion.md` con `docs/test-case-template.md`
- [ ] T018 Revisar la marca `// Feature M3-006` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M3-004 Registrar cargos de la atención](../../004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md) — aporta `cargo`.

### Integración con otros módulos

- `PRODUCTOS_DISPENSADOS` lo publica `M4-009` Dispensar receta (repo `modulo-4-farmacia`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): para la idempotencia del cargo, `origen_id` = `datos.dispensacionId` y `origen_linea` = `datos.items[].lineaId` del aviso `PRODUCTOS_DISPENSADOS`.
