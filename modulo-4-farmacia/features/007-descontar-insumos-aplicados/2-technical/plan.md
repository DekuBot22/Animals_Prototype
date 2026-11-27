# Implementation Plan: Descontar insumos aplicados

**Date**: 2026-11-26  
**Spec**: [descontar_insumos_aplicados.md](../1-functional/descontar_insumos_aplicados.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `inventario` · **Feature**: `M4-007` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 2  
**Depende de**: [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md)  

## Summary

Al recibir `ATENCION_FINALIZADA`, descuenta cada insumo del lote que eligió el veterinario (facturable o no). Si la existencia no alcanza, el descuento se registra igual (el hecho ocurrió) y el lote queda negativo para ajustarlo.

- Consume `ATENCION_FINALIZADA` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-002** — El sistema DEBE registrar la salida de cada insumo en el lote indicado, aunque la existencia quede negativa. — *técnico*: un movimiento `SALIDA_ATENCION` por insumo

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `farmacia`; no crea tablas; usa `lote`, `movimiento_inventario`, `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El aviso se procesa de inmediato, sin que nadie tenga que esperar. — *técnico*: el evento se procesa en menos de 5 s.  
**Constraints**: Los hechos no se rechazan: se registran y se alerta (regla 6).  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/007-descontar-insumos-aplicados/
├── 1-functional/descontar_insumos_aplicados.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-ATENCION_FINALIZADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-007-descontar-insumos-aplicados.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── inventario/
│   │       └── salida-atencion.ts
│   └── ports/
│       └── in/
│           └── inventario/
│               └── descontar-insumos-aplicados.use-case.ts
├── application/
│   └── services/
│       └── inventario/
│           └── descontar-insumos-aplicados.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── messaging/
    │           └── inventario/
    │               └── atencion-finalizada.consumer.ts
    └── config/
        └── inventario.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── inventario/
│       └── descontar-insumos-aplicados.service.spec.ts
├── integration/
│   └── inventario/
│       └── descontar-insumos-aplicados.consumer.spec.ts
└── contract/
    └── atencion-finalizada.consumo.contract-spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M4-007`.

## Modelo de datos

**Tablas que usa sin crearlas**: `lote` (de M4-003), `movimiento_inventario` (de M4-003), `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `ATENCION_FINALIZADA` en la cola `farmacia.atencion-finalizada` (enlazada a `pacientes.atencion.finalizada`), con `farmacia.atencion-finalizada.retry.30s` y `farmacia.atencion-finalizada.dlq` en `farmacia.direct`. Esquema y ejemplo: [contracts/evento-ATENCION_FINALIZADA.md](contracts/evento-ATENCION_FINALIZADA.md).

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
- Clave natural: `movimiento_inventario(clinica_id, origen_tipo = ATENCION, origen_linea_id = lineaId, lote_id)`.
- `LOTE_NO_VALIDO` aquí solo cubre un lote de otro producto o de otra sede; un lote vencido no se rechaza, se descuenta (el mensaje del error, compartido con M4-009, menciona "vencido" porque allí sí se rechaza).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `LOTE_NO_VALIDO` | 409 | El lote no pertenece al producto, no está en la sede o está vencido. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-007-descontar-insumos-aplicados` desde `develop`
- [ ] T002 Registrar en `src/infrastructure/config/inventario.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [ ] T003 Declarar en la topología la cola `farmacia.atencion-finalizada`, `farmacia.atencion-finalizada.retry.30s` y `farmacia.atencion-finalizada.dlq`, enlazada a `pacientes.atencion.finalizada`

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T004 [P] Modelo de dominio en `src/domain/model/inventario/`: `SalidaAtencion` con sus invariantes (sin NestJS ni Prisma)
- [ ] T005 [P] Reutiliza los errores de dominio `LOTE_NO_VALIDO` (M4-003); no crea errores nuevos
- [ ] T006 Puerto de entrada `DescontarInsumosAplicadosUseCase` y puertos de salida
- [ ] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [ ] T008 Consumidor `AtencionFinalizadaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Lo usado en consulta sale del inventario (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero que lo que usa el veterinario se descuente solo, para que la existencia sea real.

**Independent Test**: Se puede publicar el `ATENCION_FINALIZADA` de ejemplo y ver la salida en el kardex.

### Tests for User Story 1

- [ ] T009 [P] [US1] Prueba «Descuento»: dado el lote L2309A con 10 ampollas, cuando llega una atención con 1 ampolla de ese lote, entonces el lote queda en 9 con una `SALIDA_ATENCION` (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`)
- [ ] T010 [P] [US1] Prueba «Sin existencia»: dado un lote con 0, cuando llega una atención que usó 1, entonces el lote queda en −1 y aparece la alerta `EXISTENCIA_NEGATIVA` (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`)
- [ ] T011 [P] [US1] Prueba «No facturable»: dado gasas que no se cobran aparte, cuando llega el aviso, entonces también se descuentan — técnico: `facturable = false` (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`)
- [ ] T012 [P] [US1] Prueba «Sin insumos»: dada una atención sin insumos, cuando llega el evento, entonces se registra como procesado sin efecto (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`)
- [ ] T013 [P] [US1] Prueba «Lote desconocido»: dado un lote que no es de ese producto o de esa sede, cuando llega el aviso, entonces no se descuenta nada y queda para revisión manual del administrador de clínica — técnico: va a la DLQ como `REVISION_MANUAL` con `LOTE_NO_VALIDO` (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`)
- [ ] T014 [P] [US1] Prueba «Reenvío»: dada la misma atención, cuando llega otra vez, entonces no se descuenta dos veces (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`)
- [ ] T015 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/inventario/descontar-insumos-aplicados.service.spec.ts`)
- [ ] T016 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `ATENCION_FINALIZADA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/atencion-finalizada.consumo.contract-spec.ts`)

### Implementation for User Story 1

- [ ] T017 [US1] Caso de uso `DescontarInsumosAplicadosService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T018 Cubrir con prueba y código: El lote lo eligió el veterinario (M1-010); M4 no lo cambia.
- [ ] T019 Cubrir con prueba y código: Un lote vencido usado igual se descuenta (hecho) y queda en el kardex.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T020 Verificar NFR-001 — El aviso se procesa de inmediato, sin que nadie tenga que esperar. — *técnico*: el evento se procesa en menos de 5 s
- [ ] T021 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [ ] T022 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-007-descontar-insumos-aplicados.md` con `docs/test-case-template.md`
- [ ] T023 Revisar la marca `// Feature M4-007` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) — aporta `lote`, `movimiento_inventario`.

### Integración con otros módulos

- `ATENCION_FINALIZADA` lo publica `M1-009` Registrar atención clínica (repo `modulo-1-pacientes`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
