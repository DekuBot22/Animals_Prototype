<!-- Feature M2-011 -->
# Implementation Plan: Cancelar citas de mascota inactiva

**Date**: 2026-11-26  
**Spec**: [cancelar_citas_de_mascota_inactiva.md](../1-functional/cancelar_citas_de_mascota_inactiva.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-011` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 3  
**Depende de**: [M2-007 Reprogramar o cancelar cita](../../007-reprogramar-o-cancelar-cita/1-functional/reprogramar_o_cancelar_cita.md), [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md), [M2-016 Programar aviso de próxima vacuna](../../016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md)  

## Summary

Al recibir `MASCOTA_INACTIVADA` (fallecimiento), cancela las citas `PROGRAMADA` y `EN_SALA` de la mascota de cualquier fecha, cancela sus avisos de vacuna pendientes y, si está hospitalizada, marca la estancia como "requiere alta" para que el veterinario la cierre.

- Consume `MASCOTA_INACTIVADA` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-002** — El sistema DEBE cancelar las citas `PROGRAMADA` y `EN_SALA` de la mascota con motivo «mascota inactivada» y registrarlo en el historial. — *técnico*: `motivo = MASCOTA_INACTIVADA`; este motivo solo lo escribe el sistema, nunca el endpoint de cancelar
- **FR-005** — Si el mismo aviso llega más de una vez, el resultado DEBE ser el mismo que si hubiera llegado una sola vez. — *técnico*: idempotente

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `agenda`; crea `mascota_inactivada` y usa `cita`, `cita_cambio`, `aviso_vacuna`, `hospitalizacion`, `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El aviso se atiende en pocos segundos. — *técnico*: menos de 5 s.  
**Constraints**: M2 nunca reactiva lo que canceló por este evento.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 1 tabla nueva, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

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
│       ├── in/citas/cancelar-citas-de-mascota-inactiva.use-case.ts
│       └── out/citas/{bloqueos-agenda.port,mascota-inactivada.repository.port}.ts
├── application/
│   └── services/
│       └── citas/
│           └── cancelar-citas-de-mascota-inactiva.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/messaging/citas/mascota-inactivada.consumer.ts
    │   └── out/persistence/citas/
    │       ├── prisma-bloqueos-agenda.ts
    │       └── prisma-mascota-inactivada.repository.ts
    └── config/citas-eventos.module.ts

test/
├── unit/
│   └── citas/
│       └── cancelar-citas-de-mascota-inactiva.service.spec.ts
├── integration/
│   └── citas/
│       └── cancelar-citas-de-mascota-inactiva.consumer.spec.ts
└── contract/
    └── mascota-inactivada.consumo.contract.spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M2-011`.

## Modelo de datos

**Tablas que usa sin crearlas**: `cita` (de M2-005), `cita_cambio` (de M2-007), `aviso_vacuna` (de M2-016), `hospitalizacion` (de M2-012), `evento_procesado` (base del módulo)

**Tabla nueva** `mascota_inactivada`. La clave primaria es `(clinica_id, mascota_id, motivo)`. Los dos identificadores son UUID y el motivo admite `FALLECIMIENTO`. Guarda `fecha` como DATE, `registrada_en` y `procesado_en` como TIMESTAMPTZ, y el UUID `evento_id` de la primera entrega que inserte la constancia. El INSERT conserva esa fila en caso de conflicto.

## Mensajería

- **Consume** `MASCOTA_INACTIVADA` en la cola `agenda.mascota-inactivada` (enlazada a `pacientes.mascota.inactivada`), con `agenda.mascota-inactivada.retry.30s` y `agenda.mascota-inactivada.dlq` en `agenda.direct`. Esquema y ejemplo: [contracts/evento-MASCOTA_INACTIVADA.md](contracts/evento-MASCOTA_INACTIVADA.md).

| Situación | Resultado en `evento_procesado` | Mensaje |
|---|---|---|
| Procesado o ya procesado | `PROCESADO` | ack |
| Falla transitoria (base de datos, red) | — | a `.retry.30s` hasta 5 veces; luego DLQ |
| Sobre o datos inválidos | `RECHAZADO` con el motivo | DLQ sin reintentos |
| Reintentos agotados o error permanente de persistencia | `REVISION_MANUAL` técnico del procesador estándar | DLQ |

## Reglas de procesamiento

- Cola, reintento (30 s × 5) y DLQ según el plan de plataforma; ack manual después de confirmar la transacción.
- Idempotencia con `evento_procesado` en la misma transacción que los efectos y una constancia por clave natural.
- No llama por REST a ningún módulo: todo lo necesario viene en el evento (regla 3 de la plataforma).
- Clave natural por clínica: (`clinicaId`, `mascotaId`, `motivo`), donde `motivo` es el campo del aviso `MASCOTA_INACTIVADA` (hoy solo `FALLECIMIENTO`; el contrato lo define como parte de la clave) y no el motivo de cancelación de la cita (`MASCOTA_INACTIVADA`); las transiciones a `CANCELADA` y `CANCELADO` son idempotentes por sí mismas.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-011-cancelar-citas-de-mascota-inactiva` desde `develop`. Pendiente de Jorge.
- [x] T002 Registrar en `src/infrastructure/config/citas-eventos.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Comprobar con una prueba que la topología ya declara la cola `agenda.mascota-inactivada`, `agenda.mascota-inactivada.retry.30s` y `agenda.mascota-inactivada.dlq`, enlazada a `pacientes.mascota.inactivada`

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/citas/`: `CancelacionInactivacion` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 Puerto de entrada `CancelarCitasDeMascotaInactivaUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [x] T007 Consumidor `MascotaInactivadaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Nada más se agenda ni se avisa para una mascota fallecida (Prioridad: P1)

**Goal**: Como clínica, quiero que al registrar un fallecimiento se cancele todo lo pendiente, para no causar dolor a la familia con avisos.

**Independent Test**: Se puede publicar un `MASCOTA_INACTIVADA` de ejemplo y ver citas y avisos cancelados.

### Tests for User Story 1

<!-- Feature M2-017 -->
- [x] T008 [P] [US1] Prueba «Citas futuras»: dadas dos citas `PROGRAMADA` de Luna, cuando llega el evento, entonces ambas quedan `CANCELADA` con motivo «mascota inactivada» y no se envían recordatorios — técnico: `motivo = MASCOTA_INACTIVADA` (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`). La cancelación y el historial pasaron con PostgreSQL y RabbitMQ. M2-017 comprobó que omite los envíos incluso con el origen vigente en PostgreSQL en `test/integration/recordatorios/enviar-recordatorios.job.spec.ts`.
- [x] T009 [P] [US1] Prueba «Cita en sala»: dada una cita `EN_SALA` de Luna, cuando llega el evento, entonces queda `CANCELADA` con motivo `MASCOTA_INACTIVADA`. La integración con PostgreSQL y RabbitMQ verificó también una cita `URGENCIA` en sala y su fila en `cita_cambio` (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`).
- [x] T010 [P] [US1] Prueba «Avisos»: dado un aviso de vacuna `PROGRAMADO`, cuando llega el evento, entonces queda `CANCELADO` (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`)
- [x] T011 [P] [US1] Prueba «Aviso sin autorización»: dado un aviso de vacuna `SIN_AUTORIZACION`, cuando llega el evento, entonces queda `CANCELADO` (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`)
- [x] T012 [P] [US1] Prueba «Hospitalizada»: dado Luna hospitalizada, cuando llega el evento, entonces la estancia queda marcada para alta. PostgreSQL verificó el ingreso por M2-012, el procesamiento de `MASCOTA_INACTIVADA` por M2-011 y `requiereAlta: true` en la consulta del tablero de M2-013 (`test/integration/hospitalizacion/consultar-tablero-de-hospitalizacion.repository.spec.ts`).
- [x] T013 [P] [US1] Prueba «Reenvío»: dado el evento ya procesado, cuando llega otra vez, entonces no cambia nada (`test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`)
- [x] T014 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/cancelar-citas-de-mascota-inactiva.service.spec.ts`)
- [x] T015 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `MASCOTA_INACTIVADA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/mascota-inactivada.consumo.contract.spec.ts`)

### Implementation for User Story 1

- [x] T016 [US1] Caso de uso `CancelarCitasDeMascotaInactivaService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T017 Cubrir con prueba y código: Se cancelan citas `PROGRAMADA` y `EN_SALA`; una `EN_ATENCION` se deja para que la atención en curso (por ejemplo, una eutanasia) se finalice.
<!-- Feature M2-015 -->
- [x] T018 Verificar el alta hospitalaria por el veterinario (M2-015). La integración de M2-015 comprobó en PostgreSQL que `MASCOTA_INACTIVADA` marca la estancia activa y que el alta por `FALLECIMIENTO` cierra la estancia y el tramo, y guarda `ALTA_REGISTRADA` en el outbox.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T019 Verificar NFR-001 — El aviso se atiende en pocos segundos. — *técnico*: menos de 5 s
<!-- Feature M2-017 -->
- [x] T020 Medir SC-001. La integración confirmó la cancelación de citas y avisos y el bloqueo de avisos tardíos. M2-017 verificó cero envíos para una cita y un aviso aún vigentes con constancia de fallecimiento en PostgreSQL en `test/integration/recordatorios/enviar-recordatorios.job.spec.ts`. «omite %s si registra el fallecimiento entre la lectura y el envío», para `CITA` y `VACUNA`, también confirma la constancia después de la selección y comprueba cero correos y cero filas de envío para cada origen.
- [x] T021 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-011-cancelar-citas-de-mascota-inactiva.md` con `docs/test-case-template.md`
- [x] T022 Revisar la marca `// Feature M2-011` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- **Decisión de diseño (por confirmar con el equipo).** Una cita (M2-005) o un ingreso (M2-012) guardado mientras se procesa el fallecimiento puede quedar activo. M1 ya rechaza citas e ingresos de mascotas fallecidas, por lo que se acepta esa ventana mínima. M2-017 debe consultar `mascota_inactivada` antes de enviar cualquier recordatorio.

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo)**. Cancela `PROGRAMADA` y `EN_SALA` de cualquier fecha. Usa el reloj para la cancelación, la actualización y el historial. Incrementa la versión, conserva `actualizado_por` y registra un cambio del sistema con motivo `MASCOTA_INACTIVADA`, sin observación ni autor.
- **Decisión de diseño (por confirmar con el equipo)**. Cancela los avisos `PROGRAMADO` y `SIN_AUTORIZACION` y actualiza su marca de tiempo.
- Después de bloquear las citas por id y tomar el bloqueo de mascota, `cancelarAvisos` bloquea los avisos por id con `ORDER BY id FOR UPDATE` antes de cancelarlos. <!-- Feature M2-018 -->
- **Decisión de diseño (por confirmar con el equipo)**. En la hospitalización `ACTIVA`, la primera marca de alta guarda `FALLECIMIENTO` e incrementa la versión. Conserva el autor previo y el estado `ACTIVA` para el alta de M2-015.
- **Decisión de diseño (por confirmar con el equipo)**. Inserta la primera constancia por clínica, mascota y motivo con `ON CONFLICT DO NOTHING`. Otro ID de evento aplica de nuevo las transiciones elegibles. M2-017 podrá consultar la constancia al enviar.
- **Decisión de diseño (por confirmar con el equipo)**. M2-016 conserva el reemplazo de pendientes según sus reglas y registra `PROCESADO` sin insertar aviso si existe constancia.
- **Decisión de diseño (por confirmar con el equipo)**. M2-011 bloquea primero las citas por ID y luego la mascota. M2-016 toma el bloqueo de mascota antes de leer avisos o constancia. El puerto comparte el SQL con M2-005 y M2-007, que toman veterinario antes de mascota.
- **Decisión de diseño (por confirmar con el equipo)**. Valida la versión 1 de Pacientes, UUID de mascota, nombre no vacío, motivo `FALLECIMIENTO`, fecha de calendario y fecha-hora ISO con offset. Un aviso inválido queda `RECHAZADO` y va directo a DLQ. Una mascota sin registros deja constancia y queda `PROCESADO`.
- **Decisión de diseño (por confirmar con el equipo)**. El consumidor vive en `citas-eventos.module.ts`. Reutiliza el proveedor de cambios de `CitasModule` y el procesador estándar de eventos.
- **Decisión de diseño (por confirmar con el equipo)**. La prueba de contrato usa `test/contract/mascota-inactivada.consumo.contract.spec.ts` para que Jest la recoja.
