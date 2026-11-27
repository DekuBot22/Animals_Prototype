# Implementation Plan: Cancelar citas de mascota inactiva

**Date**: 2026-11-26  
**Spec**: [cancelar_citas_de_mascota_inactiva.md](../1-functional/cancelar_citas_de_mascota_inactiva.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-011` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 3  
**Depende de**: [M2-007 Reprogramar o cancelar cita](../../007-reprogramar-o-cancelar-cita/1-functional/reprogramar_o_cancelar_cita.md), [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md), [M2-016 Programar aviso de próxima vacuna](../../016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md)  

## Summary

Al recibir `MASCOTA_INACTIVADA` (fallecimiento), cancela las citas futuras de la mascota, cancela sus avisos de vacuna pendientes y, si está hospitalizada, marca la estancia como "requiere alta" para que el veterinario la cierre.

- Consume `MASCOTA_INACTIVADA` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-002** — El sistema DEBE cancelar las citas `PROGRAMADA` y `EN_SALA` de la mascota con motivo «mascota inactivada» y registrarlo en el historial. — *técnico*: `motivo = MASCOTA_INACTIVADA`; este motivo solo lo escribe el sistema, nunca el endpoint de cancelar
- **FR-005** — Si el mismo aviso llega más de una vez, el resultado DEBE ser el mismo que si hubiera llegado una sola vez. — *técnico*: idempotente

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `cita`, `cita_cambio`, `aviso_vacuna`, `hospitalizacion`, `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El aviso se atiende en pocos segundos. — *técnico*: menos de 5 s.  
**Constraints**: M2 nunca reactiva lo que canceló por este evento.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/011-cancelar-citas-de-mascota-inactiva/
├── 1-functional/cancelar_citas_de_mascota_inactiva.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-MASCOTA_INACTIVADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-011-cancelar-citas-de-mascota-inactiva.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── citas/
│   │       └── cancelacion-inactivacion.ts
│   └── ports/
│       └── in/
│           └── citas/
│               └── cancelar-citas-de-mascota-inactiva.use-case.ts
├── application/
│   └── services/
│       └── citas/
│           └── cancelar-citas-de-mascota-inactiva.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── messaging/
    │           └── citas/
    │               └── mascota-inactivada.consumer.ts
    └── config/
        └── citas.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── citas/
│       └── cancelar-citas-de-mascota-inactiva.service.spec.ts
├── integration/
│   └── citas/
│       └── cancelar-citas-de-mascota-inactiva.consumer.spec.ts
└── contract/
    └── mascota-inactivada.consumo.contract-spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M2-011`.

## Modelo de datos

**Tablas que usa sin crearlas**: `cita` (de M2-005), `cita_cambio` (de M2-007), `aviso_vacuna` (de M2-016), `hospitalizacion` (de M2-012), `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `MASCOTA_INACTIVADA` en la cola `agenda.mascota-inactivada` (enlazada a `pacientes.mascota.inactivada`), con `agenda.mascota-inactivada.retry.30s` y `agenda.mascota-inactivada.dlq` en `agenda.direct`. Esquema y ejemplo: [contracts/evento-MASCOTA_INACTIVADA.md](contracts/evento-MASCOTA_INACTIVADA.md).

| Situación | Resultado en `evento_procesado` | Mensaje |
|---|---|---|
| Procesado o ya procesado | `PROCESADO` | ack |
| Falla transitoria (base de datos, red) | — | a `.retry.30s` hasta 5 veces; luego DLQ |
| Sobre o datos inválidos | `RECHAZADO` con el motivo | DLQ sin reintentos |
| Referencia desconocida o estado imposible | `REVISION_MANUAL` con el `codigoError` | DLQ sin reintentos |

## Reglas de procesamiento

- Cola, reintento (30 s × 5) y DLQ según el plan de plataforma; ack manual después de confirmar la transacción.
- Idempotencia: `evento_procesado` en la misma transacción que el efecto, más la clave natural indicada en cada feature.
- No llama por REST a ningún módulo: todo lo necesario viene en el evento (regla 3 de la plataforma).
- Clave natural: (`mascotaId`, `motivo`), donde `motivo` es el campo del aviso `MASCOTA_INACTIVADA` (hoy solo `FALLECIMIENTO`; el contrato lo define como parte de la clave) y no el motivo de cancelación de la cita (`MASCOTA_INACTIVADA`); las transiciones a `CANCELADA` y `CANCELADO` son idempotentes por sí mismas.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-011-cancelar-citas-de-mascota-inactiva` desde `develop`
- [ ] T002 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [ ] T003 Declarar en la topología la cola `agenda.mascota-inactivada`, `agenda.mascota-inactivada.retry.30s` y `agenda.mascota-inactivada.dlq`, enlazada a `pacientes.mascota.inactivada`

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T004 [P] Modelo de dominio en `src/domain/model/citas/`: `CancelacionInactivacion` con sus invariantes (sin NestJS ni Prisma)
- [ ] T005 Puerto de entrada `CancelarCitasDeMascotaInactivaUseCase` y puertos de salida
- [ ] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [ ] T007 Consumidor `MascotaInactivadaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Nada más se agenda ni se avisa para una mascota fallecida (Prioridad: P1)

**Goal**: Como clínica, quiero que al registrar un fallecimiento se cancele todo lo pendiente, para no causar dolor a la familia con avisos.

**Independent Test**: Se puede publicar un `MASCOTA_INACTIVADA` de ejemplo y ver citas y avisos cancelados.

### Tests for User Story 1

- [ ] T008 [P] [US1] Prueba «Citas futuras»: dadas dos citas `PROGRAMADA` de Luna, cuando llega el evento, entonces ambas quedan `CANCELADA` con motivo «mascota inactivada» y no se envían recordatorios — técnico: `motivo = MASCOTA_INACTIVADA` (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`)
- [ ] T009 [P] [US1] Prueba «Cita en sala»: dada una cita `EN_SALA` de Luna, cuando llega el evento, entonces queda `CANCELADA` con motivo «mascota inactivada» — técnico: `motivo = MASCOTA_INACTIVADA` (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`)
- [ ] T010 [P] [US1] Prueba «Avisos»: dado un aviso de vacuna `PROGRAMADO`, cuando llega el evento, entonces queda `CANCELADO` (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`)
- [ ] T011 [P] [US1] Prueba «Aviso sin autorización»: dado un aviso de vacuna `SIN_AUTORIZACION`, cuando llega el evento, entonces queda `CANCELADO` (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`)
- [ ] T012 [P] [US1] Prueba «Hospitalizada»: dado Luna hospitalizada, cuando llega el evento, entonces la estancia queda con "requiere alta" destacado en el tablero (M2-013) (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`)
- [ ] T013 [P] [US1] Prueba «Reenvío»: dado el evento ya procesado, cuando llega otra vez, entonces no cambia nada (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`)
- [ ] T014 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/cancelar-citas-de-mascota-inactiva.service.spec.ts`)
- [ ] T015 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `MASCOTA_INACTIVADA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/mascota-inactivada.consumo.contract-spec.ts`)

### Implementation for User Story 1

- [ ] T016 [US1] Caso de uso `CancelarCitasDeMascotaInactivaService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T017 Cubrir con prueba y código: Se cancelan citas `PROGRAMADA` y `EN_SALA`; una `EN_ATENCION` se deja para que la atención en curso (por ejemplo, una eutanasia) se finalice.
- [ ] T018 Cubrir con prueba y código: El alta de la estancia la registra el veterinario (M2-015) para que se cobre.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T019 Verificar NFR-001 — El aviso se atiende en pocos segundos. — *técnico*: menos de 5 s
- [ ] T020 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [ ] T021 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-011-cancelar-citas-de-mascota-inactiva.md` con `docs/test-case-template.md`
- [ ] T022 Revisar la marca `// Feature M2-011` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-007 Reprogramar o cancelar cita](../../007-reprogramar-o-cancelar-cita/1-functional/reprogramar_o_cancelar_cita.md) — aporta `cita_cambio`.
- [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md) — aporta `hospitalizacion`.
- [M2-016 Programar aviso de próxima vacuna](../../016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md) — aporta `aviso_vacuna`.
- `cita` la crea [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md) (dependencia indirecta).

### Integración con otros módulos

- `MASCOTA_INACTIVADA` lo publica `M1-005` Registrar fallecimiento (repo `modulo-1-pacientes`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
