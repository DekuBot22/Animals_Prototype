# Implementation Plan: Actualizar contacto del tutor

**Date**: 2026-11-26  
**Spec**: [actualizar_contacto_del_tutor.md](../1-functional/actualizar_contacto_del_tutor.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `recordatorios` · **Feature**: `M2-018` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 3  
**Depende de**: [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md), [M2-016 Programar aviso de próxima vacuna](../../016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md)  

## Summary

Al recibir `TUTOR_ACTUALIZADO`, actualiza el contacto y la autorización copiados en las citas futuras y en los avisos de vacuna pendientes: los de ese tutor (`DATOS_DE_CONTACTO`) o los de la mascota que cambió de tutor (`CAMBIO_DE_TUTOR`). Retirar la autorización detiene los envíos pendientes y darla activa los avisos guardados.

- Consume `TUTOR_ACTUALIZADO` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-006** — Si el mismo aviso llega más de una vez, el resultado DEBE ser el mismo que si hubiera llegado una sola vez. — *técnico*: idempotente

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `cita`, `aviso_vacuna`, `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El aviso se atiende en pocos segundos. — *técnico*: menos de 5 s.  
**Constraints**: M1 es el dueño del contacto y de la autorización; M2 solo mantiene sus copias.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/018-actualizar-contacto-del-tutor/
├── 1-functional/actualizar_contacto_del_tutor.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-TUTOR_ACTUALIZADO.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-018-actualizar-contacto-del-tutor.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── recordatorios/
│   │       └── contacto-copiado.ts
│   └── ports/
│       └── in/
│           └── recordatorios/
│               └── actualizar-contacto-del-tutor.use-case.ts
├── application/
│   └── services/
│       └── recordatorios/
│           └── actualizar-contacto-del-tutor.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── messaging/
    │           └── recordatorios/
    │               └── tutor-actualizado.consumer.ts
    └── config/
        └── recordatorios.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── recordatorios/
│       └── actualizar-contacto-del-tutor.service.spec.ts
├── integration/
│   └── recordatorios/
│       └── actualizar-contacto-del-tutor.consumer.spec.ts
└── contract/
    └── tutor-actualizado.consumo.contract-spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M2-018`.

## Modelo de datos

**Tablas que usa sin crearlas**: `cita` (de M2-005), `aviso_vacuna` (de M2-016), `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `TUTOR_ACTUALIZADO` en la cola `agenda.tutor-actualizado` (enlazada a `pacientes.tutor.actualizado`), con `agenda.tutor-actualizado.retry.30s` y `agenda.tutor-actualizado.dlq` en `agenda.direct`. Esquema y ejemplo: [contracts/evento-TUTOR_ACTUALIZADO.md](contracts/evento-TUTOR_ACTUALIZADO.md).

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
- Orden: se compara `actualizadoEn` con `contacto_actualizado_en` de cada fila, así un evento que llega tarde no pisa uno más nuevo.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-018-actualizar-contacto-del-tutor` desde `develop`
- [ ] T002 Registrar en `src/infrastructure/config/recordatorios.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [ ] T003 Declarar en la topología la cola `agenda.tutor-actualizado`, `agenda.tutor-actualizado.retry.30s` y `agenda.tutor-actualizado.dlq`, enlazada a `pacientes.tutor.actualizado`

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T004 [P] Modelo de dominio en `src/domain/model/recordatorios/`: `ContactoCopiado` con sus invariantes (sin NestJS ni Prisma)
- [ ] T005 Puerto de entrada `ActualizarContactoDelTutorUseCase` y puertos de salida
- [ ] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [ ] T007 Consumidor `TutorActualizadoConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Los recordatorios respetan la autorización y el contacto vigentes (Prioridad: P1)

**Goal**: Como tutor, quiero que si retiro mi autorización o cambio mi correo, la clínica lo respete en todos los avisos pendientes, para que mis datos se usen como yo decidí.

**Independent Test**: Se puede publicar un `TUTOR_ACTUALIZADO` de ejemplo y ver las copias actualizadas.

### Tests for User Story 1

- [ ] T008 [P] [US1] Prueba «Retiro de autorización»: dado un tutor con una cita futura y un aviso `PROGRAMADO`, cuando llega el evento con `aceptaRecordatorios = false`, entonces la cita queda sin recordatorio y el aviso pasa a `SIN_AUTORIZACION` (`test/integration/recordatorios/actualizar-contacto-del-tutor.consumer.spec.ts`)
- [ ] T009 [P] [US1] Prueba «Nueva autorización»: dado un aviso `SIN_AUTORIZACION` con fecha futura, cuando llega el evento con `aceptaRecordatorios = true`, entonces el aviso pasa a `PROGRAMADO` (`test/integration/recordatorios/actualizar-contacto-del-tutor.consumer.spec.ts`)
- [ ] T010 [P] [US1] Prueba «Cambio de correo»: dadas dos citas futuras del tutor, cuando llega el evento con un correo nuevo, entonces ambas citas guardan el correo nuevo (`test/integration/recordatorios/actualizar-contacto-del-tutor.consumer.spec.ts`)
- [ ] T011 [P] [US1] Prueba «Cambio de tutor»: dado Luna con una cita futura y un aviso del tutor Ana, cuando llega el evento `CAMBIO_DE_TUTOR` de Luna con el tutor Carlos, entonces la cita y el aviso de Luna quedan con los datos de Carlos (`test/integration/recordatorios/actualizar-contacto-del-tutor.consumer.spec.ts`)
- [ ] T012 [P] [US1] Prueba «Evento viejo»: dado copias actualizadas con un evento de las 10:00, cuando llega un evento de las 09:00, entonces se ignora (`test/integration/recordatorios/actualizar-contacto-del-tutor.consumer.spec.ts`)
- [ ] T013 [P] [US1] Prueba «Reenvío»: dado un aviso de tutor actualizado ya procesado, cuando llega otra vez, entonces no cambia nada (`test/integration/recordatorios/actualizar-contacto-del-tutor.consumer.spec.ts`)
- [ ] T014 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/recordatorios/actualizar-contacto-del-tutor.service.spec.ts`)
- [ ] T015 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `TUTOR_ACTUALIZADO` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/tutor-actualizado.consumo.contract-spec.ts`)

### Implementation for User Story 1

- [ ] T016 [US1] Caso de uso `ActualizarContactoDelTutorService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T017 Cubrir con prueba y código: No cambia citas pasadas, atendidas o canceladas ni avisos enviados, reemplazados o cancelados.
- [ ] T018 Cubrir con prueba y código: No cambia la estancia en curso: se cobra al tutor que la ingresó (M2-012).
- [ ] T019 Cubrir con prueba y código: Dos avisos distintos pueden llegar en un orden diferente al que se generaron: si un aviso de vacuna aplicada generado antes del cambio se atiende después de este aviso, su aviso de vacuna queda con el contacto anterior hasta el siguiente cambio. La ventana es de segundos y se acepta en la versión 1. — *técnico*: las colas no garantizan orden entre eventos distintos

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T020 Verificar NFR-001 — El aviso se atiende en pocos segundos. — *técnico*: menos de 5 s
- [ ] T021 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [ ] T022 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-018-actualizar-contacto-del-tutor.md` con `docs/test-case-template.md`
- [ ] T023 Revisar la marca `// Feature M2-018` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md) — aporta `cita`.
- [M2-016 Programar aviso de próxima vacuna](../../016-programar-aviso-de-proxima-vacuna/1-functional/programar_aviso_de_proxima_vacuna.md) — aporta `aviso_vacuna`.

### Integración con otros módulos

- `TUTOR_ACTUALIZADO` lo publica `M1-003` Gestionar tutores (repo `modulo-1-pacientes`), `M1-004` Gestionar mascotas (repo `modulo-1-pacientes`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
