# Implementation Plan: Registrar receta por dispensar

**Date**: 2026-11-26  
**Spec**: [registrar_receta_por_dispensar.md](../1-functional/registrar_receta_por_dispensar.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `dispensacion` · **Feature**: `M4-008` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 2  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

Al recibir `RECETA_EMITIDA`, guarda la receta con sus ítems como pendiente de dispensar. Los ítems sin producto del catálogo quedan marcados como "se compra afuera".

- Consume `RECETA_EMITIDA` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.
- Crea las tablas `receta_por_dispensar`, `receta_item_por_dispensar`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `farmacia`; crea `receta_por_dispensar`, `receta_item_por_dispensar`; usa `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El aviso se procesa de inmediato, sin que nadie tenga que esperar. — *técnico*: el evento se procesa en menos de 5 s.  
**Constraints**: M1 es el dueño de la receta; M4 guarda lo que necesita para dispensar.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 2 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/008-registrar-receta-por-dispensar/
├── 1-functional/registrar_receta_por_dispensar.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-RECETA_EMITIDA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-008-registrar-receta-por-dispensar.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── dispensacion/
│   │       └── receta-dispensar.ts
│   └── ports/
│       ├── in/
│       │   └── dispensacion/
│       │       └── registrar-receta-por-dispensar.use-case.ts
│       └── out/
│           └── dispensacion/
│               ├── receta-por-dispensar.repository.port.ts
│               └── receta-item-por-dispensar.repository.port.ts
├── application/
│   └── services/
│       └── dispensacion/
│           └── registrar-receta-por-dispensar.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── messaging/
    │   │       └── dispensacion/
    │   │           └── receta-emitida.consumer.ts
    │   └── out/
    │       └── persistence/
    │           └── dispensacion/
    │               ├── prisma-receta-por-dispensar.repository.ts
    │               └── prisma-receta-item-por-dispensar.repository.ts
    └── config/
        └── dispensacion.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_registrar_receta_por_dispensar/
        └── migration.sql

test/
├── unit/
│   └── dispensacion/
│       └── registrar-receta-por-dispensar.service.spec.ts
├── integration/
│   └── dispensacion/
│       └── registrar-receta-por-dispensar.consumer.spec.ts
└── contract/
    └── receta-emitida.consumo.contract-spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M4-008`.

## Modelo de datos

### `receta_por_dispensar` — Recetas recibidas de M1

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `recetaId`: clave de idempotencia |
| clinica_id | uuid |  |
| codigo | text | `RX-000045` |
| sede_emision_id | uuid |  |
| atencion_id | uuid |  |
| mascota_id, mascota_nombre, especie_codigo |  |  |
| tutor_id, tutor_nombre, tutor_tipo_documento, tutor_numero_documento |  |  |
| veterinario_nombre, tarjeta_profesional | text |  |
| emitida_en | timestamptz |  |
| vence_en | date |  |
| estado | text | `PENDIENTE` \| `PARCIAL` \| `DISPENSADA` |
| recibida_en | timestamptz |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `receta_item_por_dispensar` — Ítems de la receta

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `itemId` de M1 |
| receta_id | uuid | FK |
| producto_id | uuid | Nulo si se compra afuera |
| descripcion, unidad, indicaciones | text |  |
| cantidad_prescrita | numeric(10,2) |  |
| cantidad_dispensada | numeric(10,2) | Acumulada |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `RECETA_EMITIDA` en la cola `farmacia.receta-emitida` (enlazada a `pacientes.receta.emitida`), con `farmacia.receta-emitida.retry.30s` y `farmacia.receta-emitida.dlq` en `farmacia.direct`. Esquema y ejemplo: [contracts/evento-RECETA_EMITIDA.md](contracts/evento-RECETA_EMITIDA.md).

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
- Clave natural: `receta_por_dispensar.id = recetaId`.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-008-registrar-receta-por-dispensar` desde `develop`
- [ ] T002 Migración Prisma `<fecha>_registrar_receta_por_dispensar` con `receta_por_dispensar`, `receta_item_por_dispensar` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera)
- [ ] T003 Registrar en `src/infrastructure/config/dispensacion.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [ ] T004 Declarar en la topología la cola `farmacia.receta-emitida`, `farmacia.receta-emitida.retry.30s` y `farmacia.receta-emitida.dlq`, enlazada a `pacientes.receta.emitida`

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T005 [P] Modelo de dominio en `src/domain/model/dispensacion/`: `RecetaDispensar` con sus invariantes (sin NestJS ni Prisma)
- [ ] T006 Puerto de entrada `RegistrarRecetaPorDispensarUseCase` y puertos de salida (acceso a datos de `receta_por_dispensar`, `receta_item_por_dispensar`)
- [ ] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [ ] T008 Consumidor `RecetaEmitidaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La receta llega a la farmacia (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero ver las recetas emitidas por los veterinarios, para entregarlas cuando el tutor llegue.

**Independent Test**: Se puede publicar el `RECETA_EMITIDA` de ejemplo y ver la receta pendiente.

### Tests for User Story 1

- [ ] T009 [P] [US1] Prueba «Receta»: dada una receta con amoxicilina del catálogo, cuando llega el evento, entonces queda `PENDIENTE` con su ítem dispensable (`test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts`)
- [ ] T010 [P] [US1] Prueba «Medicamento externo»: dado un ítem sin `productoId`, cuando llega el evento, entonces queda marcado "se compra afuera" y no es dispensable (`test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts`)
- [ ] T011 [P] [US1] Prueba «Reenvío»: dada la misma `recetaId`, cuando llega otra vez, entonces no se duplica (`test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts`)
- [ ] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/dispensacion/registrar-receta-por-dispensar.service.spec.ts`)
- [ ] T013 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `RECETA_EMITIDA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/receta-emitida.consumo.contract-spec.ts`)

### Implementation for User Story 1

- [ ] T014 [US1] Caso de uso `RegistrarRecetaPorDispensarService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T015 Cubrir con prueba y código: La receta se puede dispensar en cualquier sede de la clínica.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T016 Verificar NFR-001 — El aviso se procesa de inmediato, sin que nadie tenga que esperar. — *técnico*: el evento se procesa en menos de 5 s
- [ ] T017 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [ ] T018 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-008-registrar-receta-por-dispensar.md` con `docs/test-case-template.md`
- [ ] T019 Revisar la marca `// Feature M4-008` en todos los archivos y que `npm test` y `npm run lint` pasen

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


### Integración con otros módulos

- `RECETA_EMITIDA` lo publica `M1-011` Emitir receta (repo `modulo-1-pacientes`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
