<!-- Feature M4-008 -->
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
| id | uuid | PK propia, generada por M4 (el `itemId` de M1 no es global: puede repetirse entre recetas) |
| clinica_id | uuid |  |
| receta_id | uuid | FK |
| item_id | uuid | `itemId` de M1; `UNIQUE (clinica_id, receta_id, item_id)` |
| orden | integer | Desde 1; `UNIQUE (clinica_id, receta_id, orden)` |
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
| Referencia desconocida o estado imposible (`RECETA_EN_CONFLICTO`) | `REVISION_MANUAL` con el `codigoError` | DLQ sin reintentos |
| Violación permanente de la base (`RECETA_NO_GUARDABLE`: única distinta de la idempotencia por `recetaId`, clave foránea, CHECK, valor demasiado largo) | `REVISION_MANUAL` con el `codigoError` | DLQ sin reintentos (nunca a `.retry.30s`) |

## Reglas de procesamiento

- Cola, reintento (30 s × 5) y DLQ según el plan de plataforma; ack manual después de confirmar la transacción.
- Idempotencia: `evento_procesado` más la clave natural de cada feature.
- No llama por REST a ningún módulo; un producto o lote desconocido va a `REVISION_MANUAL` en la DLQ.
- Clave natural: `receta_por_dispensar.id = recetaId`.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-008-registrar-receta-por-dispensar` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_registrar_receta_por_dispensar` con `receta_por_dispensar`, `receta_item_por_dispensar` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts` («Escenario «Receta»: con amoxicilina del catálogo queda PENDIENTE con su ítem dispensable y todo pendiente», «auditoría 1a: el mismo itemId en dos recetas se guarda en las dos (PK propia, único por clínica+receta+itemId)», «migración: los CHECK impiden un estado desconocido, dispensado de más y «se compra afuera» incoherente», «migración: la pendiente debe cuadrar con prescrita menos dispensada (M4-009 actualiza ambas juntas)»).
- [x] T003 Registrar en `src/infrastructure/config/dispensacion.module.ts` los tokens de los puertos de esta feature y sus adaptadores (`DispensacionModule` y `DispensacionEventosModule`, importados en `app.module.ts`; el arranque del `AppModule` real en `app-completa.e2e-spec.ts` y la e2e de la feature comprueban el cableado)
- [x] T004 Declarar en la topología la cola `farmacia.receta-emitida`, `farmacia.receta-emitida.retry.30s` y `farmacia.receta-emitida.dlq`, enlazada a `pacientes.receta.emitida`. `test/integration/mensajeria/rabbit.integracion.spec.ts` verificó la topología de prueba de Agenda con RabbitMQ 3.13 real el 8-dic-2026. La configuración de esta cola ya está cubierta en e2e. Falta verificar en el broker real la declaración y el enlace de las tres colas de Farmacia para este evento. Prueba de cierre en `test/integration/mensajeria/topologia-modulo.integracion.spec.ts`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (farmacia 125 de 125).

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/dispensacion/`: `RecetaDispensar` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 Puerto de entrada `RegistrarRecetaPorDispensarUseCase` y puertos de salida (acceso a datos de `receta_por_dispensar`, `receta_item_por_dispensar`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts` («auditoría 1b: una violación permanente de la base (clave foránea, única) sale como RecetaNoGuardableError, no como falla transitoria», «aislamiento por clínica: una clínica no ve la receta de otra (existe = false)»).
- [x] T008 Consumidor `RecetaEmitidaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería) (`RecetaEmitidaConsumer` reutiliza `ProcesadorConRevisionManual`, que ahora vive en el archivo compartido `src/infrastructure/adapters/in/messaging/procesador-con-revision-manual.ts` (marcado M4-007 y M4-008) y acepta un conjunto de códigos propio; M4-007 lo importa de ahí sin cambio de comportamiento)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La receta llega a la farmacia (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero ver las recetas emitidas por los veterinarios, para entregarlas cuando el tutor llegue.

**Independent Test**: Se puede publicar el `RECETA_EMITIDA` de ejemplo y ver la receta pendiente.

### Tests for User Story 1

- [x] T009 [P] [US1] Prueba «Receta»: dada una receta con amoxicilina del catálogo, cuando llega el evento, entonces queda `PENDIENTE` con su ítem dispensable (`test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Receta»: con amoxicilina del catálogo queda PENDIENTE con su ítem dispensable y todo pendiente»).
- [x] T010 [P] [US1] Prueba «Medicamento externo»: dado un ítem sin `productoId`, cuando llega el evento, entonces queda marcado "se compra afuera" y no es dispensable (`test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Medicamento externo»: sin productoId o con uno que no está en el catálogo queda «se compra afuera»»).
- [x] T011 [P] [US1] Prueba «Reenvío»: dada la misma `recetaId`, cuando llega otra vez, entonces no se duplica (`test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Reenvío» (decisión 1): el mismo recetaId con otro eventoId no duplica la receta ni los ítems», «avisos simultáneos de la misma receta: la PK deja pasar a uno y el otro se trata como reenvío (sin error, sin duplicar)»).
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/dispensacion/registrar-receta-por-dispensar.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `RECETA_EMITIDA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/receta-emitida.consumo.contract-spec.ts`) (el archivo se llama `receta-emitida.consumo.spec.ts` porque Jest solo recoge `*.spec.ts`)

### Implementation for User Story 1

- [x] T014 [US1] Caso de uso `RegistrarRecetaPorDispensarService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T015 Cubrir con prueba y código: La receta se puede dispensar en cualquier sede de la clínica.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T016 Verificar NFR-001 — El aviso se procesa de inmediato, sin que nadie tenga que esperar. — *técnico*: el evento se procesa en menos de 5 s. El e2e cumple el límite con mensajería en memoria. `test/integration/dispensacion/registrar-receta-por-dispensar.consumer.spec.ts` verificó el efecto con PostgreSQL 16 real el 8-dic-2026. Falta medir la latencia de punta a punta con RabbitMQ y PostgreSQL reales. Prueba de cierre en `test/integration/mensajeria/consumidores-farmacia.integracion.spec.ts`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (farmacia 125 de 125), en 42 ms.
- [x] T017 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T018 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-008-registrar-receta-por-dispensar.md` con `docs/test-case-template.md`
- [x] T019 Revisar la marca `// Feature M4-008` en todos los archivos y que `npm test` y `npm run lint` pasen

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

### Decisiones de diseño (por confirmar con el equipo)

- **Decisión de diseño (por confirmar con el equipo)**: consumo con inbox (`evento_procesado`) sobre `ConsumidorBase`, con la clasificación de M4-007: `DATOS_INVALIDOS` va a `RECHAZADO` y DLQ; un error de negocio reprocesable va a `REVISION_MANUAL` y DLQ (aquí `RECETA_EN_CONFLICTO` y `RECETA_NO_GUARDABLE`); una falla transitoria va a `.retry.30s` hasta 5 veces y luego DLQ. El efecto corre dentro de la transacción del inbox: si falla, no queda nada del aviso.
- **Decisión de diseño (por confirmar con el equipo)**: idempotencia por `recetaId` además del inbox por `eventoId`. Un reenvío con otro `eventoId` no duplica la receta ni sus ítems. Se respalda con la PK de `receta_por_dispensar` (`id = recetaId`) y la restricción única `uq_receta_por_dispensar_clinica_receta (clinica_id, id)`; el insert es `INSERT … ON CONFLICT DO NOTHING` (`createMany` con `skipDuplicates`), de modo que dos avisos simultáneos no fallan ni duplican. Si el `recetaId` ya existe en otra clínica, el aviso va a `REVISION_MANUAL` con `RECETA_EN_CONFLICTO` y no se guarda nada.
- **Decisión de diseño (por confirmar con el equipo)**: identidad del ítem. El `itemId` de M1 solo es único dentro de su receta, así que no puede ser la PK global (un `itemId` ya usado en otra receta daba P2002, tratado como falla transitoria y reintentado 5 veces sin resolverse). `receta_item_por_dispensar` tiene PK propia `id` generada por M4 (puerto `GeneradorIdPort`, como el resto de tablas: los ids los genera el dueño del dato) y `UNIQUE (clinica_id, receta_id, item_id)`; el `orden` también es único con `clinica_id`. Dos recetas con el mismo `itemId` se guardan sin chocar.
- **Decisión de diseño (por confirmar con el equipo)**: violaciones permanentes de la base. El acceso a datos de M4-008 captura P2002 (única que no sea la idempotencia por `recetaId`), P2003 (clave foránea), P2004 y las violaciones de CHECK sin código `P20xx` (SQLSTATE 23514), y P2000 (valor demasiado largo) y las lanza como `RecetaNoGuardableError` (`RECETA_NO_GUARDABLE`, error de negocio sin datos internos en el mensaje); el consumidor lo manda a `REVISION_MANUAL` y DLQ, nunca a reintento. Una violación de la idempotencia por `recetaId` no se considera permanente (con `skipDuplicates` ni se lanza): si llegara, se trata como falla simple y el reintento la encuentra guardada.
- **Decisión de implementación (por confirmar)**: un `itemId` repetido dentro del mismo aviso se rechaza como `DATOS_INVALIDOS` (no se guarda nada de la receta), en vez de quedarse con uno o fusionarlos; la spec y el contrato no dicen qué hacer en ese caso.
- **Para M4-009 (cómo enlazar)**: `features/009-dispensar-receta/2-technical/plan.md` dice que `dispensacion_item.item_id` es el «ítem de la receta» y que la API usa `itemId`. La PK de `receta_item_por_dispensar` ya no es el `itemId` de M1: M4-009 debe resolver el ítem del cuerpo de la petición por `(clinica_id, receta_id, item_id)` (si no existe, `ITEM_NO_ENCONTRADO`) y guardar en `dispensacion_item.item_id` la PK `receta_item_por_dispensar.id` (con su clave foránea). Si prefiere guardar el `itemId` de M1, debe acompañarlo de `receta_id` y referenciar el único `(clinica_id, receta_id, item_id)`. Al responder `GET` de la receta, `itemId` es el de M1 (columna `item_id`), no `id`.
- **Decisión de diseño (por confirmar con el equipo)**: un ítem sin `productoId`, o con un `productoId` que no existe en el catálogo de la clínica, se guarda marcado «se compra afuera» (`se_compra_afuera = true`, `producto_id` nulo) y no es dispensable. La receta nunca se frena por eso (SC-001: el 100% de las recetas aparece en farmacia). Una CHECK de la migración mantiene `se_compra_afuera = (producto_id IS NULL)`. El `productoId` desconocido no se conserva en la fila (M1 es el dueño de la receta).
- **Decisión de diseño (por confirmar con el equipo)**: un ítem con producto archivado se guarda dispensable; si se puede entregar o no lo decide M4-009.
- **Decisión de diseño (por confirmar con el equipo)**: la receta no tiene sede de dispensación: se puede dispensar en cualquier sede de la clínica (caso límite de la spec). `sede_emision_id` es solo un dato informativo y ninguna consulta de M4-008 filtra por sede.
- **Decisión de diseño (por confirmar con el equipo)**: las tablas guardan lo que la dispensación necesita. `receta_por_dispensar.estado` nace `PENDIENTE` (M4-009 lo pasa a `PARCIAL` o `DISPENSADA`) y `receta_item_por_dispensar` agrega `cantidad_pendiente` (= prescrita − dispensada, con una CHECK que lo exige), `se_compra_afuera` y `orden`. Índices para el listado de M4-009: `(clinica_id, estado, vence_en)`, `(clinica_id, codigo)` y `(clinica_id, tutor_numero_documento)`.
- **Decisión de diseño (por confirmar con el equipo)**: una receta que llega ya vencida también se guarda (SC-001); M4-009 la rechaza al dispensar (`RECETA_VENCIDA`).
- **Contrato**: `items[].cantidad` es «> 0, máx. 2 decimales» en `docs/contratos-integracion.md`; M4 rechaza como `DATOS_INVALIDOS` una cantidad que no cumpla (también sobre el tope de `NUMERIC(10,2)`), un `itemId` repetido en el aviso, una receta sin ítems y un `codigo` que no sea `RX-` más al menos 6 dígitos.
- **Migración**: `20261204000800_registrar_receta_por_dispensar`, posterior a la última existente (`20261204000500`); no se editó ninguna migración anterior.
- **Sin pantalla**: la spec la declara «sin pantalla»; no hay endpoints ni cambios en `frontend/`.
