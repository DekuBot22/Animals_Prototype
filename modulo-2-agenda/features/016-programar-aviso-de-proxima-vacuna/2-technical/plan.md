# Implementation Plan: Programar aviso de próxima vacuna

**Date**: 2026-11-26  
**Spec**: [programar_aviso_de_proxima_vacuna.md](../1-functional/programar_aviso_de_proxima_vacuna.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `recordatorios` · **Feature**: `M2-016` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 3  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

Al recibir `VACUNA_APLICADA` con próxima dosis, programa un aviso al tutor para 7 días antes de la próxima dosis (si esa fecha ya pasó, para hoy). Si el tutor no autorizó recordatorios, el aviso se guarda como `SIN_AUTORIZACION` y solo se activa si después autoriza (M2-018). Una aplicación nueva de la misma vacuna (la misma mascota y el mismo código de dosis del esquema de vacunación) reemplaza el aviso pendiente, aunque no traiga próxima dosis.

- Consume `VACUNA_APLICADA` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.
- Crea las tablas `aviso_vacuna`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-002** — Si hay próxima dosis, el sistema DEBE crear un aviso con su fecha de envío, el contacto del tutor y la zona horaria de la clínica, para que el envío use esa zona: `PROGRAMADO` si el tutor autorizó, `SIN_AUTORIZACION` si no. — *técnico*: la `zonaHoraria` del sobre se guarda en `aviso_vacuna.zona_horaria`
- **FR-003** — El sistema DEBE marcar `REEMPLAZADO` el aviso pendiente de la misma mascota y la misma vacuna (el mismo código de dosis del esquema de vacunación) cada vez que se aplica de nuevo, aunque la nueva aplicación no traiga próxima dosis y no se cree un aviso nuevo. — *técnico*: coincidencia por `mascota_id` y `dosis_codigo`
- **FR-004** — Si llega otra vez el aviso de la misma aplicación, el sistema DEBE dejar todo como estaba. — *técnico*: idempotente por `aplicacionId`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `agenda`; crea `aviso_vacuna`; usa `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El aviso se atiende en pocos segundos. — *técnico*: menos de 5 s.  
**Constraints**: M2 no envía nada a quien no autorizó; guarda el aviso para activarlo si autoriza.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/016-programar-aviso-de-proxima-vacuna/
├── 1-functional/programar_aviso_de_proxima_vacuna.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-VACUNA_APLICADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-016-programar-aviso-de-proxima-vacuna.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── recordatorios/
│   │       └── aviso-vacuna.ts
│   └── ports/
│       ├── in/
│       │   └── recordatorios/
│       │       └── programar-aviso-de-proxima-vacuna.use-case.ts
│       └── out/
│           └── recordatorios/
│               └── aviso-vacuna.repository.port.ts
├── application/
│   └── services/
│       └── recordatorios/
│           └── programar-aviso-de-proxima-vacuna.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── messaging/
    │   │       └── recordatorios/
    │   │           └── vacuna-aplicada.consumer.ts
    │   └── out/
    │       └── persistence/
    │           └── recordatorios/
    │               └── prisma-aviso-vacuna.repository.ts
    └── config/
        └── recordatorios.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_programar_aviso_de_proxima_vacuna/
        └── migration.sql

test/
├── unit/
│   └── recordatorios/
│       └── programar-aviso-de-proxima-vacuna.service.spec.ts
├── integration/
│   └── recordatorios/
│       └── programar-aviso-de-proxima-vacuna.consumer.spec.ts
└── contract/
    └── vacuna-aplicada.consumo.contract-spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M2-016`.

## Modelo de datos

### `aviso_vacuna` — Avisos de próxima dosis

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id, sede_id | uuid |  |
| aplicacion_id | uuid | UNIQUE: clave de idempotencia |
| mascota_id, mascota_nombre |  |  |
| tutor_id, tutor_nombre, tutor_email, tutor_telefono |  | Copia; la mantiene M2-018 |
| acepta_recordatorios | bool |  |
| contacto_actualizado_en | timestamptz |  |
| vacuna_nombre, dosis_codigo, dosis_nombre | text |  |
| proxima_dosis_fecha, fecha_envio | date | fecha_envio = próxima − 7 días, o hoy si ya pasó |
| zona_horaria | text | Zona de la clínica tomada del sobre al crear el aviso; la usa el proceso de recordatorios (M2-017), que no tiene sobre |
| estado | text | `PROGRAMADO` \| `SIN_AUTORIZACION` \| `ENVIADO` \| `NO_ENVIADO` \| `REEMPLAZADO` \| `CANCELADO` |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `VACUNA_APLICADA` en la cola `agenda.vacuna-aplicada` (enlazada a `pacientes.vacuna.aplicada`), con `agenda.vacuna-aplicada.retry.30s` y `agenda.vacuna-aplicada.dlq` en `agenda.direct`. Esquema y ejemplo: [contracts/evento-VACUNA_APLICADA.md](contracts/evento-VACUNA_APLICADA.md).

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
- Clave natural: `aviso_vacuna.aplicacion_id` UNIQUE.
- Reemplazo: al procesar `VACUNA_APLICADA`, marcar `REEMPLAZADO` los avisos `PROGRAMADO` o `SIN_AUTORIZACION` de la misma `mascota_id` y `dosis_codigo` ("la misma vacuna"), tenga o no `proximaDosisFecha`; solo se crea un aviso nuevo si trae próxima dosis.
- Zona horaria: `aviso_vacuna.zona_horaria` = `zonaHoraria` del sobre; `fecha_envio` y «hoy» se calculan con esa zona.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-016-programar-aviso-de-proxima-vacuna` desde `develop`
- [ ] T002 Migración Prisma `<fecha>_programar_aviso_de_proxima_vacuna` con `aviso_vacuna` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera)
- [ ] T003 Registrar en `src/infrastructure/config/recordatorios.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [ ] T004 Declarar en la topología la cola `agenda.vacuna-aplicada`, `agenda.vacuna-aplicada.retry.30s` y `agenda.vacuna-aplicada.dlq`, enlazada a `pacientes.vacuna.aplicada`

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T005 [P] Modelo de dominio en `src/domain/model/recordatorios/`: `AvisoVacuna` con sus invariantes (sin NestJS ni Prisma)
- [ ] T006 Puerto de entrada `ProgramarAvisoDeProximaVacunaUseCase` y puertos de salida (acceso a datos de `aviso_vacuna`)
- [ ] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [ ] T008 Consumidor `VacunaAplicadaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El tutor recibe el aviso de la próxima dosis (Prioridad: P1)

**Goal**: Como clínica, quiero avisar al tutor antes de la próxima dosis, para que la mascota siga protegida y vuelva a la clínica.

**Independent Test**: Se puede publicar un `VACUNA_APLICADA` de ejemplo y ver el aviso programado.

### Tests for User Story 1

- [ ] T009 [P] [US1] Prueba «Programar»: dada una próxima dosis el 2 de diciembre de 2027 y tutor que autorizó, cuando llega el evento, entonces queda un aviso `PROGRAMADO` para el 25 de noviembre de 2027 (`test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts`)
- [ ] T010 [P] [US1] Prueba «Sin próxima dosis»: dada una aplicación sin próxima dosis, cuando llega el evento, entonces no se crea aviso — técnico: `proximaDosisFecha` nula (`test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts`)
- [ ] T011 [P] [US1] Prueba «Sin autorización»: dado un tutor que no autorizó recordatorios, cuando llega el evento, entonces el aviso queda `SIN_AUTORIZACION` y no se envía — técnico: `aceptaRecordatorios = false` (`test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts`)
- [ ] T012 [P] [US1] Prueba «Próxima dosis muy cercana»: dada una próxima dosis dentro de 3 días y tutor que autorizó, cuando llega el evento, entonces queda un aviso `PROGRAMADO` para hoy, porque la fecha de 7 días antes ya pasó (`test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts`)
- [ ] T013 [P] [US1] Prueba «Reemplazo»: dado un aviso pendiente de la vacuna de rabia de Luna, cuando llega otra aplicación de la misma vacuna, entonces el anterior queda `REEMPLAZADO` y se programa el nuevo — técnico: dosis `RABIA` (`test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts`)
- [ ] T014 [P] [US1] Prueba «Reemplazo sin nueva dosis»: dado un aviso pendiente de la vacuna de rabia de Luna, cuando llega otra aplicación de la misma vacuna sin próxima dosis, entonces el aviso pendiente queda `REEMPLAZADO` aunque no se cree uno nuevo (`test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts`)
- [ ] T015 [P] [US1] Prueba «Reenvío»: dada una aplicación ya procesada, cuando llega el mismo aviso otra vez, entonces no cambia nada — técnico: la misma `aplicacionId` (`test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts`)
- [ ] T016 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/recordatorios/programar-aviso-de-proxima-vacuna.service.spec.ts`)
- [ ] T017 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `VACUNA_APLICADA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/vacuna-aplicada.consumo.contract-spec.ts`)

### Implementation for User Story 1

- [ ] T018 [US1] Caso de uso `ProgramarAvisoDeProximaVacunaService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T019 Cubrir con prueba y código: La fecha de envío es la de la próxima dosis menos 7 días; si esa fecha ya pasó, es hoy (fecha local de la clínica, con la zona que trae el aviso). — *técnico*: `zona_horaria` del sobre, guardada en `aviso_vacuna.zona_horaria`
- [ ] T020 Cubrir con prueba y código: «La misma vacuna» significa la misma mascota y el mismo código de dosis del esquema de vacunación. — *técnico*: `mascota_id` y `dosis_codigo`
- [ ] T021 Cubrir con prueba y código: Un aviso pendiente es uno `PROGRAMADO` o `SIN_AUTORIZACION`.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T022 Verificar NFR-001 — El aviso se atiende en pocos segundos. — *técnico*: menos de 5 s
- [ ] T023 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [ ] T024 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-016-programar-aviso-de-proxima-vacuna.md` con `docs/test-case-template.md`
- [ ] T025 Revisar la marca `// Feature M2-016` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- `VACUNA_APLICADA` lo publica `M1-010` Registrar servicios e insumos aplicados (repo `modulo-1-pacientes`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): si se aplica de nuevo la misma vacuna sin próxima dosis, el aviso pendiente de esa vacuna para la mascota queda «Reemplazado» aunque no se cree uno nuevo. «La misma vacuna» es la misma mascota y el mismo código de dosis del esquema.
- Decisión de diseño (por confirmar con el equipo): el aviso guarda la zona horaria de la clínica al crearse, porque el proceso de envío no tiene sesión ni aviso de origen; «hoy» se compara con la fecha local en esa zona.
