# Implementation Plan: Registrar cargos de la atención

**Date**: 2026-11-26  
**Spec**: [registrar_cargos_de_la_atencion.md](../1-functional/registrar_cargos_de_la_atencion.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `cargos` · **Feature**: `M3-004` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 2  
**Depende de**: [M3-002 Configurar recargos](../../002-configurar-recargos/1-functional/configurar_recargos.md), [M3-003 Gestionar calendario de festivos](../../003-gestionar-calendario-de-festivos/1-functional/gestionar_calendario_de_festivos.md)  

## Summary

Al recibir `ATENCION_FINALIZADA`, crea un cargo por cada servicio (con el recargo que corresponda a la hora local de inicio) y por cada insumo facturable, en la cuenta del tutor y la sede. Los cargos de una evolución quedan agrupados en su hospitalización.

- Consume `ATENCION_FINALIZADA` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.
- Crea las tablas `cargo`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `facturacion`; crea `cargo`; usa `regla_recargo`, `festivo`, `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El evento se procesa en menos de 5 s.  
**Constraints**: M3 no cambia el precio base: solo suma el recargo y, al facturar, el impuesto. El recargo aplica solo a servicios.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/004-registrar-cargos-de-la-atencion/
├── 1-functional/registrar_cargos_de_la_atencion.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-ATENCION_FINALIZADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-004-registrar-cargos-de-la-atencion.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── cargos/
│   │       └── cargo.ts
│   └── ports/
│       ├── in/
│       │   └── cargos/
│       │       └── registrar-cargos-de-la-atencion.use-case.ts
│       └── out/
│           └── cargos/
│               └── cargo.repository.port.ts
├── application/
│   └── services/
│       └── cargos/
│           └── registrar-cargos-de-la-atencion.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── messaging/
    │   │       └── cargos/
    │   │           └── atencion-finalizada.consumer.ts
    │   └── out/
    │       └── persistence/
    │           └── cargos/
    │               └── prisma-cargo.repository.ts
    └── config/
        └── cargos.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_registrar_cargos_de_la_atencion/
        └── migration.sql

test/
├── unit/
│   └── cargos/
│       └── registrar-cargos-de-la-atencion.service.spec.ts
├── integration/
│   └── cargos/
│       └── registrar-cargos-de-la-atencion.consumer.spec.ts
└── contract/
    └── atencion-finalizada.consumo.contract-spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M3-004`.

## Modelo de datos

### `cargo` — Línea cobrable pendiente o ya facturada

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `cargoId` |
| clinica_id, sede_id | uuid |  |
| origen | text | `ATENCION` \| `ESTANCIA` \| `DISPENSACION` \| `VENTA_MOSTRADOR` |
| origen_id | uuid | atencionId, hospitalizacionId, dispensacionId o ventaId |
| origen_linea | text | lineaId o tramoId; UNIQUE(clinica_id, origen, origen_id, origen_linea) |
| tipo | text | `SERVICIO` \| `PRODUCTO` \| `ESTANCIA` |
| hospitalizacion_id | uuid | Si viene de una evolución o de una estancia |
| tutor_id, tutor_nombre, tutor_tipo_documento, tutor_numero_documento |  | Copia del evento; nulos en venta de mostrador |
| mascota_id, mascota_nombre |  | Copia del evento |
| codigo, descripcion | text |  |
| cantidad | numeric(10,2) | > 0 |
| precio_unitario | numeric(12,2) | Precio base congelado por su dueño |
| categoria_servicio | text | Solo `SERVICIO`, para el recargo |
| recargo_tipo, recargo_porcentaje, recargo_valor |  | Solo `SERVICIO`; se fija al registrar |
| categoria_impuesto | text |  |
| fecha_servicio | timestamptz |  |
| estado | text | `PENDIENTE` \| `FACTURADO` \| `DESCARTADO` |
| factura_id | uuid |  |
| motivo_descarte, descartado_por |  |  |
| creado_en | timestamptz |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `regla_recargo` (de M3-002), `festivo` (de M3-003), `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `ATENCION_FINALIZADA` en la cola `facturacion.atencion-finalizada` (enlazada a `pacientes.atencion.finalizada`), con `facturacion.atencion-finalizada.retry.30s` y `facturacion.atencion-finalizada.dlq` en `facturacion.direct`. Esquema y ejemplo: [contracts/evento-ATENCION_FINALIZADA.md](contracts/evento-ATENCION_FINALIZADA.md).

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
- Validación del sobre y de los datos con esquemas (`class-validator`); importes como texto decimal.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-004-registrar-cargos-de-la-atencion` desde `develop`
- [ ] T002 Migración Prisma `<fecha>_registrar_cargos_de_la_atencion` con `cargo` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera)
- [ ] T003 Registrar en `src/infrastructure/config/cargos.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [ ] T004 Declarar en la topología la cola `facturacion.atencion-finalizada`, `facturacion.atencion-finalizada.retry.30s` y `facturacion.atencion-finalizada.dlq`, enlazada a `pacientes.atencion.finalizada`

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T005 [P] Modelo de dominio en `src/domain/model/cargos/`: `Cargo` con sus invariantes (sin NestJS ni Prisma)
- [ ] T006 Puerto de entrada `RegistrarCargosDeLaAtencionUseCase` y puertos de salida (acceso a datos de `cargo`)
- [ ] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [ ] T008 Consumidor `AtencionFinalizadaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Lo que se atendió queda listo para cobrar (Prioridad: P1)

**Goal**: Como cajero, quiero que lo atendido aparezca solo en la cuenta del tutor, para cobrar sin digitar nada.

**Independent Test**: Se puede publicar el `ATENCION_FINALIZADA` de ejemplo y ver los cargos en la cuenta de Ana Pérez.

### Tests for User Story 1

- [ ] T009 [P] [US1] Prueba «Cargos»: dada una urgencia con un servicio de 95.000 y un insumo facturable de 18.000, cuando llega el evento, entonces se crean dos cargos `PENDIENTE` en la cuenta del tutor en la sede de la atención (`test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts`)
- [ ] T010 [P] [US1] Prueba «Recargo»: dado recargo nocturno de 30 % desde las 19:00 para `URGENCIA`, cuando la urgencia inició a las 22:55, entonces el cargo del servicio lleva recargo de 28.500 y el del insumo no lleva (`test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts`)
- [ ] T011 [P] [US1] Prueba «Insumo no facturable»: dado un insumo con `facturable = false`, cuando llega el evento, entonces no se crea cargo para él (`test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts`)
- [ ] T012 [P] [US1] Prueba «Evolución»: dada una evolución con `hospitalizacionId`, cuando llega el evento, entonces los cargos quedan ligados a la hospitalización (`test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts`)
- [ ] T013 [P] [US1] Prueba «Reenvío»: dado el mismo evento, cuando llega otra vez, entonces no se duplica ningún cargo (`test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts`)
- [ ] T014 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/cargos/registrar-cargos-de-la-atencion.service.spec.ts`)
- [ ] T015 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `ATENCION_FINALIZADA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/atencion-finalizada.consumo.contract-spec.ts`)

### Implementation for User Story 1

- [ ] T016 [US1] Caso de uso `RegistrarCargosDeLaAtencionService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T017 Cubrir con prueba y código: El recargo se calcula con la hora de inicio de la atención en la zona horaria de la clínica que trae el aviso. — *técnico*: `iniciadaEn` en la `zonaHoraria` del sobre
- [ ] T018 Cubrir con prueba y código: Un evento con datos inválidos va directo a la DLQ como `RECHAZADO`.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T019 Verificar NFR-001 — El evento se procesa en menos de 5 s.
- [ ] T020 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [ ] T021 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-004-registrar-cargos-de-la-atencion.md` con `docs/test-case-template.md`
- [ ] T022 Revisar la marca `// Feature M3-004` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M3-002 Configurar recargos](../../002-configurar-recargos/1-functional/configurar_recargos.md) — aporta `regla_recargo`.
- [M3-003 Gestionar calendario de festivos](../../003-gestionar-calendario-de-festivos/1-functional/gestionar_calendario_de_festivos.md) — aporta `festivo`.

### Integración con otros módulos

- `ATENCION_FINALIZADA` lo publica `M1-009` Registrar atención clínica (repo `modulo-1-pacientes`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
