# Implementation Plan: Marcar cita como atendida
<!-- Feature M2-010 -->

**Date**: 2026-11-26  
**Spec**: [marcar_cita_como_atendida.md](../1-functional/marcar_cita_como_atendida.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-010` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 2  
**Depende de**: [M2-009 Consultar sala de espera](../../009-consultar-sala-de-espera/1-functional/consultar_sala_de_espera.md)  

## Summary

Al recibir `ATENCION_FINALIZADA` con `citaId`, marca la cita `ATENDIDA` con la referencia a la atención. Es el registro de un hecho (la atención ya ocurrió), por eso puede cerrar también una cita `CANCELADA` o `NO_ASISTIO`, a diferencia de los cambios manuales de M2-008. Los avisos sin cita (evoluciones de hospitalizados, atenciones directas) se registran como procesados sin efecto.

- Consume `ATENCION_FINALIZADA` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-002** — Si trae la cita, el sistema DEBE pasarla a `ATENDIDA` desde cualquier otro estado, incluidos `CANCELADA` y `NO_ASISTIO`, guardando la referencia a la atención y la hora en que se atendió. — *técnico*: guardando `atencionId` y `atendidaEn`
- **FR-005** — Si el mismo aviso llega más de una vez, el resultado DEBE ser el mismo que si hubiera llegado una sola vez. — *técnico*: idempotente

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `cita`, `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El aviso se atiende en pocos segundos en condiciones normales. — *técnico*: menos de 5 s.  
**Constraints**: Los hechos no se rechazan: una cita cancelada o que figuraba como no asistida y que igual se atendió queda `ATENDIDA`.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/010-marcar-cita-como-atendida/
├── 1-functional/marcar_cita_como_atendida.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-ATENCION_FINALIZADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-010-marcar-cita-como-atendida.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── citas/
│   │       └── cita-atendida.ts
│   └── ports/
│       └── in/
│           └── citas/
│               └── marcar-cita-como-atendida.use-case.ts
├── application/
│   └── services/
│       └── citas/
│           └── marcar-cita-como-atendida.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── messaging/
    │           └── citas/
    │               └── atencion-finalizada.consumer.ts
    └── config/
        ├── citas.module.ts
        └── citas-eventos.module.ts

test/
├── unit/
│   └── citas/
│       └── marcar-cita-como-atendida.service.spec.ts
├── integration/
│   └── citas/
│       └── marcar-cita-como-atendida.consumer.spec.ts
└── contract/
    └── atencion-finalizada.consumo.contract.spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M2-010`.

## Modelo de datos

**Tablas que usa sin crearlas**: `cita` (de M2-005), `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `ATENCION_FINALIZADA` en la cola `agenda.atencion-finalizada` (enlazada a `pacientes.atencion.finalizada`), con `agenda.atencion-finalizada.retry.30s` y `agenda.atencion-finalizada.dlq` en `agenda.direct`. Esquema y ejemplo: [contracts/evento-ATENCION_FINALIZADA.md](contracts/evento-ATENCION_FINALIZADA.md).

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
- Clave natural: la cita misma (`atencion_id` se fija una sola vez).
- No pasa por la máquina de estados de las transiciones manuales (M2-007): usa `registrarAtencion()` y acepta cualquier estado salvo `ATENDIDA`.

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CITA_NO_ENCONTRADA` | 404 | La cita no existe en la clínica. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-010-marcar-cita-como-atendida` desde `develop`. Rama a cargo de Jorge.
- [x] T002 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Declarar en la topología la cola `agenda.atencion-finalizada`, `agenda.atencion-finalizada.retry.30s` y `agenda.atencion-finalizada.dlq`, enlazada a `pacientes.atencion.finalizada`

**Checkpoint**: se verifican la topología existente y el registro del caso de uso en el módulo de citas.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/citas/`: `CitaAtendida` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Reutiliza los errores de dominio `CITA_NO_ENCONTRADA` (M2-006); no crea errores nuevos
- [x] T006 Puerto de entrada `MarcarCitaComoAtendidaUseCase` y puertos de salida
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. SQL verificado con dobles. Aislamiento físico verificado en PostgreSQL y RabbitMQ el 12-dic (76 de 76).
- [x] T008 Consumidor `AtencionFinalizadaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería). `CitasEventosModule` está conectado en `AppModule`. La prueba de contrato comprueba que Agenda resuelve el consumidor desde `AppModule` con RabbitMQ desactivado. El consumo real verificado en PostgreSQL y RabbitMQ el 12-dic (76 de 76).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La cita se cierra sola al finalizar la atención (Prioridad: P1)

**Goal**: Como recepcionista, quiero que la cita quede atendida cuando el veterinario finaliza la atención, para no cerrarla a mano.

**Independent Test**: Se puede publicar un `ATENCION_FINALIZADA` de ejemplo y ver la cita `ATENDIDA`.

### Tests for User Story 1

- [x] T009 [P] [US1] Prueba «Cierre»: dada una cita `EN_ATENCION`, cuando llega `ATENCION_FINALIZADA` con su `citaId`, entonces queda `ATENDIDA` con la referencia a la atención y la hora en que finalizó — técnico: `atencionId` y `atendidaEn` = `finalizadaEn` (`test/integration/citas/marcar-cita-como-atendida.consumer.spec.ts`). Prueba escrita. Verificado en PostgreSQL y RabbitMQ el 12-dic (76 de 76).
- [x] T010 [P] [US1] Prueba «Sin cita»: dada una evolución sin cita, cuando llega el evento, entonces se registra como procesado sin efecto — técnico: `citaId` nulo (`test/integration/citas/marcar-cita-como-atendida.consumer.spec.ts`). Prueba escrita. Verificado en PostgreSQL y RabbitMQ el 12-dic (76 de 76).
- [x] T011 [P] [US1] Prueba «Reenvío»: dado un evento ya procesado, cuando llega otra vez, entonces no cambia nada (`test/integration/citas/marcar-cita-como-atendida.consumer.spec.ts`). Prueba escrita. Verificado en PostgreSQL y RabbitMQ el 12-dic (76 de 76).
- [x] T012 [P] [US1] Prueba «Cita cancelada»: dada una cita cancelada mientras se atendía, cuando llega el evento, entonces queda `ATENDIDA`: el hecho ocurrió (`test/integration/citas/marcar-cita-como-atendida.consumer.spec.ts`). Prueba escrita, incluye el espacio ya ocupado. Verificado en PostgreSQL y RabbitMQ el 12-dic (76 de 76).
- [x] T013 [P] [US1] Prueba «Cita que no asistió»: dada una cita `NO_ASISTIO` cuyo paciente llegó tarde y se atendió igual, cuando llega el evento, entonces queda `ATENDIDA`: el hecho ocurrió (`test/integration/citas/marcar-cita-como-atendida.consumer.spec.ts`). Prueba escrita. Verificado en PostgreSQL y RabbitMQ el 12-dic (76 de 76).
- [x] T014 [P] [US1] Prueba «Cita inexistente»: dado un `citaId` que no existe en la clínica, cuando llega el evento, entonces el aviso queda para revisión manual porque la cita no existe en la clínica — técnico: va a la DLQ como `REVISION_MANUAL` con `CITA_NO_ENCONTRADA` (`test/integration/citas/marcar-cita-como-atendida.consumer.spec.ts`). Prueba escrita, incluye el UUID existente en otra clínica. Verificado en PostgreSQL y RabbitMQ el 12-dic (76 de 76).
- [x] T015 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/marcar-cita-como-atendida.service.spec.ts`)
- [x] T016 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `ATENCION_FINALIZADA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/atencion-finalizada.consumo.contract.spec.ts`)

### Implementation for User Story 1

- [x] T017 [US1] Caso de uso `MarcarCitaComoAtendidaService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T018 Cubrir con prueba y código: Una cita ya `ATENDIDA` con la misma atención se ignora; si llega con otra atención, el aviso queda para revisión manual. — *técnico*: con otro `atencionId` va a `REVISION_MANUAL`
- [x] T019 Cubrir con prueba y código: A diferencia de los cambios manuales de M2-008 (que rechazan las demás transiciones), este aviso registra un hecho: por eso puede cerrar una cita `CANCELADA` o `NO_ASISTIO`.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T020 Verificar NFR-001 — El aviso se atiende en pocos segundos en condiciones normales. — *técnico*: menos de 5 s. Medición escrita desde la publicación hasta observar la cita atendida. Verificado en PostgreSQL y RabbitMQ el 12-dic (76 de 76). El cierre tardó menos de 5 s.
- [x] T021 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature. Cierre e idempotencia verificados con dobles. Verificado en PostgreSQL y RabbitMQ el 12-dic (76 de 76). Pasaron «Cierre» (SC-001) y «Reenvío» (SC-002).
- [x] T022 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-010-marcar-cita-como-atendida.md` con `docs/test-case-template.md`
- [x] T023 Revisar la marca `// Feature M2-010` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-009 Consultar sala de espera](../../009-consultar-sala-de-espera/1-functional/consultar_sala_de_espera.md).
- `cita` la crea [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md) (dependencia indirecta).

### Integración con otros módulos

- `ATENCION_FINALIZADA` lo publica `M1-009` Registrar atención clínica (repo `modulo-1-pacientes`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo)**. `registrarAtencion()` acepta `PROGRAMADA`, `EN_SALA`, `EN_ATENCION`, `CANCELADA` y `NO_ASISTIO`. Una cita atendida con el mismo UUID de atención queda intacta. Otra atención produce `TRANSICION_NO_PERMITIDA` y revisión manual. La comparación usa el UUID sin distinguir mayúsculas.
- **Decisión de diseño (por confirmar con el equipo)**. Con `citaId` nulo o ausente, el aviso se registra como procesado sin consultar la agenda. Con cita, se toma un `FOR UPDATE` por clínica e ID en la transacción del inbox. `CITA_NO_ENCONTRADA` deja el aviso en revisión manual.
- **Decisión de diseño (por confirmar con el equipo)**. `atendida_en` toma `finalizadaEn`. `actualizado_por` toma `veterinario.usuarioId` y `actualizado_en` toma el reloj de la agenda.
- **Decisión de diseño (por confirmar con el equipo)**. La sede y la mascota del aviso pueden diferir de las de la cita. La búsqueda se acota a la clínica del sobre.
- **Decisión de diseño (por confirmar con el equipo)**. El cierre conserva llegada, asignación de atención y cancelación. `cita_cambio` sigue registrando las acciones manuales definidas en M2-007 y M2-008.
- **Decisión de diseño (por confirmar con el equipo)**. `ATENDIDA` está fuera del predicado de las exclusiones de veterinario y mascota. La prueba de integración prepara otra cita en el mismo espacio antes de publicar el cierre.
- **Decisión de diseño (por confirmar con el equipo)**. El cierre y las acciones manuales se serializan en la fila. Si la acción manual ocurre primero, el aviso aplica sobre el estado que dejó. Con el cierre primero, cancelar comprueba la versión antes de la transición y devolver comprueba primero la transición. La prueba cubre `VERSION_EN_CONFLICTO` al cancelar con la versión anterior y `TRANSICION_NO_PERMITIDA` al intentar cancelar con la versión vigente.
- **Decisión de diseño (por confirmar con el equipo). Versión del aviso.** Agenda envía a la DLQ sin reintentos los avisos cuyo origen es distinto de Pacientes o cuya versión es distinta de 1. `docs/contratos-integracion.md` establece que un cambio incompatible publica una versión nueva en paralelo. Agenda admite los campos de otros consumidores y procesa el ejemplo común completo. Los datos inválidos se rechazan y se publican directamente en la DLQ.
- **Decisión de diseño (por confirmar con el equipo). Procesador.** El procesador de revisión manual de M2 construye su propio `ProcesarEventoService` y traduce `RECHAZADO` a `REVISION_MANUAL` antes de persistir y publicar en la DLQ. M2 escribe el estado definitivo en una sola operación. M4 escribe `RECHAZADO` y después lo sobrescribe. El procesador usa el mismo `esErrorPermanentePrisma` que la fábrica de `mensajeria.module.ts`. Cualquier cambio en esa fábrica debe reflejarse en este procesador.
- **Decisión de diseño (por confirmar con el equipo)**. La prueba del contrato usa `.consumo.contract.spec.ts` para ajustarse al `testRegex` de Jest, que exige el sufijo `.spec.ts`.
- **Decisión de diseño (por confirmar con el equipo)**. La nota de T020 en M2-008 registra la verificación con dobles de `registrarAtencion()`. La marca de esa tarea corresponde al orquestador.
