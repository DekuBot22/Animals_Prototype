<!-- Feature M3-005 -->
# Implementation Plan: Liquidar estancia hospitalaria

**Date**: 2026-11-26  
**Spec**: [liquidar_estancia_hospitalaria.md](../1-functional/liquidar_estancia_hospitalaria.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `cargos` · **Feature**: `M3-005` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 3  
**Depende de**: [M3-004 Registrar cargos de la atención](../../004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md)  

## Summary

Al recibir `ALTA_REGISTRADA`, crea un cargo de estancia por cada tramo (cantidad = noches del tramo, precio = su tarifa congelada) y marca la hospitalización como liquidada, lo que libera para facturar también los cargos de sus evoluciones.

- Consume `ALTA_REGISTRADA` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.
- Crea las tablas `estancia`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `facturacion`; crea `estancia`; usa `cargo`, `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El evento se procesa en menos de 5 s.  
**Constraints**: Los cargos de una hospitalización no se facturan hasta que llega su alta (M3-010).  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/005-liquidar-estancia-hospitalaria/
├── 1-functional/liquidar_estancia_hospitalaria.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-ALTA_REGISTRADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-005-liquidar-estancia-hospitalaria.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── cargos/
│   │       └── estancia-liquidada.ts
│   └── ports/
│       ├── in/
│       │   └── cargos/
│       │       └── liquidar-estancia-hospitalaria.use-case.ts
│       └── out/
│           └── cargos/
│               └── estancia.repository.port.ts
├── application/
│   └── services/
│       └── cargos/
│           └── liquidar-estancia-hospitalaria.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── messaging/
    │   │       └── cargos/
    │   │           └── alta-registrada.consumer.ts
    │   └── out/
    │       └── persistence/
    │           └── cargos/
    │               └── prisma-estancia.repository.ts
    └── config/
        └── cargos.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── 20261222000000_liquidar_estancia_hospitalaria/
        └── migration.sql

test/
├── unit/
│   └── cargos/
│       └── liquidar-estancia-hospitalaria.service.spec.ts
├── integration/
│   └── cargos/
│       └── liquidar-estancia-hospitalaria.consumer.spec.ts
└── contract/
    └── alta-registrada.consumo.spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M3-005`.

## Modelo de datos

### `estancia` — Hospitalizaciones con alta recibida

| Columna | Tipo | Regla |
|---|---|---|
| hospitalizacion_id | uuid | PK junto con clinica_id |
| clinica_id, sede_id | uuid |  |
| tutor_id, mascota_id | uuid |  |
| mascota_nombre | text |  |
| ingreso_en, alta_en | timestamptz | alta_en >= ingreso_en |
| motivo_alta | text | Cuatro motivos del contrato |
| noches | int | Total positivo |
| procesada_en | timestamptz | now() |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `cargo` (de M3-004), `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `ALTA_REGISTRADA` en la cola `facturacion.alta-registrada` (enlazada a `agenda.alta.registrada`), con `facturacion.alta-registrada.retry.30s` y `facturacion.alta-registrada.dlq` en `facturacion.direct`. Esquema y ejemplo: [contracts/evento-ALTA_REGISTRADA.md](contracts/evento-ALTA_REGISTRADA.md).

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
- Clave natural adicional: `estancia(clinica_id, hospitalizacion_id)` PK.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-005-liquidar-estancia-hospitalaria` desde `develop` — Rama a cargo de Jorge.
- [x] T002 Migración Prisma `20261222000000_liquidar_estancia_hospitalaria` con `estancia` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) — Verificado por el orquestador el 15-dic-2026: la migración se aplica desde cero con las otras 9 y `prisma migrate diff` contra el esquema sale vacío.
- [x] T003 Registrar en `src/infrastructure/config/cargos.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 Declarar en la topología la cola `facturacion.alta-registrada`, `facturacion.alta-registrada.retry.30s` y `facturacion.alta-registrada.dlq`, enlazada a `agenda.alta.registrada` — Verificado por el orquestador el 15-dic-2026 con RabbitMQ: «declara el exchange común, el directo y las tres colas de cada evento consumido» pasa, y el aviso publicado con `agenda.alta.registrada` llega al consumidor.

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/cargos/`: `EstanciaLiquidada` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 Puerto de entrada `LiquidarEstanciaHospitalariaUseCase` y puertos de salida (acceso a datos de `estancia`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «T007 aísla la misma hospitalización entre clínicas» pasa.
- [x] T008 Consumidor `AltaRegistradaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería) — Verificado por el orquestador el 15-dic-2026 con PostgreSQL y RabbitMQ: entrega real hasta `PROCESADO` y «Sobre inválido en la DLQ sin estancia ni cargos» pasan.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La estancia se cobra al alta (Prioridad: P1)

**Goal**: Como cajero, quiero que al alta aparezca la estancia en la cuenta, para cobrar todo junto.

**Independent Test**: Se puede publicar el `ALTA_REGISTRADA` de ejemplo y ver la estancia en la cuenta.

### Tests for User Story 1

- [x] T009 [P] [US1] Prueba «Estancia»: dados dos noches en G-03 a 80.000, cuando llega el alta, entonces se crea un cargo de estancia de 2 × 80.000 y la hospitalización queda liquidada (`test/integration/cargos/liquidar-estancia-hospitalaria.consumer.spec.ts`) — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «Estancia» pasa.
- [x] T010 [P] [US1] Prueba «Con traslado»: dada una noche en G-03 a 80.000 y una en UCI-01 a 150.000, cuando llega el alta, entonces se crean dos cargos, uno por tramo (`test/integration/cargos/liquidar-estancia-hospitalaria.consumer.spec.ts`) — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «Con traslado» pasa.
- [x] T011 [P] [US1] Prueba «Libera evoluciones»: dados tres cargos de evoluciones de esa hospitalización, cuando llega el alta, entonces ya se pueden facturar junto con la estancia (`test/integration/cargos/liquidar-estancia-hospitalaria.consumer.spec.ts`) — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «Libera evoluciones» pasa.
- [x] T012 [P] [US1] Prueba «Reenvío»: dada la misma hospitalización, cuando llega otra vez, entonces no se duplica nada (`test/integration/cargos/liquidar-estancia-hospitalaria.consumer.spec.ts`) — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «Reenvío» y «Dos altas concurrentes con distintos eventoId» pasan; sin el `ON CONFLICT` de la estancia fallan las dos, y se restauró con el mismo SHA-256.
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/cargos/liquidar-estancia-hospitalaria.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `ALTA_REGISTRADA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/alta-registrada.consumo.spec.ts`)

### Implementation for User Story 1

- [x] T015 [US1] Caso de uso `LiquidarEstanciaHospitalariaService` con la reacción de los requisitos funcionales y su clave natural de idempotencia
- [x] T016 [US1] Adaptador Prisma de `EstanciasLiquidadasPort` sobre `estancia`, que reemplaza el adaptador neutro de M3-010 — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «Libera evoluciones» factura las evoluciones con la estancia tras el alta.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T017 Cubrir con prueba y código: La estancia no lleva recargos.
- [x] T018 Cubrir con prueba y código: Las noches de un tramo comparten tarifa porque se congela al abrir el tramo (M2-012, M2-014).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T019 Verificar NFR-001 — El evento se procesa en menos de 5 s. — Verificado por el orquestador el 15-dic-2026 con PostgreSQL y RabbitMQ: «NFR-001 y SC-001 desde la publicación hasta PROCESADO en menos de 5 s» pasa.
- [x] T020 Medir los criterios de éxito SC-001 con las pruebas de esta feature — Verificado por el orquestador el 15-dic-2026 con PostgreSQL y RabbitMQ: SC-001 en la misma prueba y en «Estancia» y «Con traslado» (116 de 116 en el módulo).
- [x] T021 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-005-liquidar-estancia-hospitalaria.md` con `docs/test-case-template.md`
- [x] T022 Revisar la marca `// Feature M3-005` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- `ALTA_REGISTRADA` lo publica `M2-015` Registrar alta hospitalaria (repo `modulo-2-agenda`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.

### Decisión de diseño (por confirmar con el equipo)

1. En `20261222000000_liquidar_estancia_hospitalaria`, la clave es clínica y hospitalización. La estancia guarda la sede, el tutor, la mascota y su nombre, fechas ordenadas, motivo del contrato, total positivo de noches y hora de proceso de PostgreSQL.
2. El inbox comprueba el sobre. El lector exige Agenda v1, UUID, textos no vacíos al recortar y sin carácter nulo, fechas con offset, enumeraciones del contrato y entre 1 y 1000 noches con fecha local válida. Admite GENERAL, REDUCIDA, EXENTO y EXCLUIDO. Una fecha repetida, una jaula, código, área, tarifa o impuesto que cambie dentro del tramo, una tarifa inválida o un total que exceda numeric(12,2) implican RECHAZADO y DLQ sin efectos de negocio.
3. En la transacción del inbox se intenta primero la estancia con `ON CONFLICT (clinica_id, hospitalizacion_id) DO NOTHING RETURNING`. Si ya existe, se conserva la primera alta y se confirma el evento. Si se inserta, cada tramo deja un cargo ESTANCIA pendiente por su número de noches y tarifa congelada, con el impuesto, tutor, mascota y sede del aviso. La línea identifica el tramo y el origen identifica la hospitalización. Se usa la fecha del alta y el código y área legible de la jaula, sin categoría de servicio ni recargo. La clave natural de cargo conserva la primera fila.
4. El puerto de M3-010 consulta `estancia` por ambas claves en la transacción recibida. Se retira el adaptador neutro de estancias.
5. El orden estancia y después cargos evita que dos altas concurrentes compitan por los tramos. Ambas deben quedar PROCESADO con una estancia y un cargo por tramo.
6. El ejemplo común es el que compara M2-015 con su outbox, salvo el eventoId generado. M3 verifica la copia local y consume ambas variantes. Los límites ausentes del contrato se documentan en la implementación.
7. Para escribir los cargos se reutiliza el acceso a datos de `cargo` de M3-004 y M3-006 (`CARGO_REPOSITORY`) con un tipo especializado, `CargoEstancia`, y el puerto `CargosEstanciaPort`, sin modificar esas features. El mismo adaptador de `estancia` inserta la estancia y responde la consulta de M3-010.
8. La primera noche de cada tramo se toma por fecha local, aunque las noches lleguen desordenadas. Las tarifas se normalizan a dos decimales antes de compararlas dentro de un tramo. La prueba de contrato usa el sufijo `.consumo.spec.ts`, como las demás de M3.
