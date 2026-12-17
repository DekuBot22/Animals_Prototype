<!-- Feature M4-007 -->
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

- [ ] T001 Crear la rama `feature/M4-007-descontar-insumos-aplicados` desde `develop` (la ejecuta el usuario)
- [x] T002 Registrar en `src/infrastructure/config/inventario.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Declarar en la topología la cola `farmacia.atencion-finalizada`, `farmacia.atencion-finalizada.retry.30s` y `farmacia.atencion-finalizada.dlq`, enlazada a `pacientes.atencion.finalizada`. `test/integration/mensajeria/rabbit.integracion.spec.ts` verificó la topología de prueba de Agenda con RabbitMQ 3.13 real el 8-dic-2026. La configuración de esta cola ya está cubierta en e2e. Falta verificar en el broker real la declaración y el enlace de las tres colas de Farmacia para este evento. Prueba de cierre en `test/integration/mensajeria/topologia-modulo.integracion.spec.ts`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (farmacia 125 de 125).

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/inventario/`: `SalidaAtencion` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Reutiliza los errores de dominio `LOTE_NO_VALIDO` (M4-003); no crea errores nuevos
- [x] T006 Puerto de entrada `DescontarInsumosAplicadosUseCase` y puertos de salida
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts` («Escenario «Lote desconocido»: un lote de otra clínica no se toca y no queda nada del aviso (todo o nada)»).
- [x] T008 Consumidor `AtencionFinalizadaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Lo usado en consulta sale del inventario (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero que lo que usa el veterinario se descuente solo, para que la existencia sea real.

**Independent Test**: Se puede publicar el `ATENCION_FINALIZADA` de ejemplo y ver la salida en el kardex.

### Tests for User Story 1

- [x] T009 [P] [US1] Prueba «Descuento»: dado el lote L2309A con 10 ampollas, cuando llega una atención con 1 ampolla de ese lote, entonces el lote queda en 9 con una `SALIDA_ATENCION` (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Descuento»: el lote de 10 queda en 9 y el kardex guarda la SALIDA_ATENCION con el saldo»).
- [x] T010 [P] [US1] Prueba «Sin existencia»: dado un lote con 0, cuando llega una atención que usó 1, entonces el lote queda en −1 y aparece la alerta `EXISTENCIA_NEGATIVA` (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`). M4-011 verifica el saldo −1 y la alerta con el consumidor real y acceso a datos en memoria. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Sin existencia»: el lote en 0 queda en -1 y el movimiento se registra (no hay CHECK de existencia mínima)»). <!-- Feature M4-011 -->
- [x] T011 [P] [US1] Prueba «No facturable»: dado gasas que no se cobran aparte, cuando llega el aviso, entonces también se descuentan — técnico: `facturable = false` (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «No facturable»: el insumo que no se cobra aparte también se descuenta (la facturación no cambia la salida)»).
- [x] T012 [P] [US1] Prueba «Sin insumos»: dada una atención sin insumos, cuando llega el evento, entonces se registra como procesado sin efecto (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`). El registro como procesado está cubierto en e2e. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Sin insumos»: la atención sin insumos no escribe nada»).
- [x] T013 [P] [US1] Prueba «Lote desconocido»: dado un lote que no es de ese producto o de esa sede, cuando llega el aviso, entonces no se descuenta nada y queda para revisión manual del administrador de clínica — técnico: va a la DLQ como `REVISION_MANUAL` con `LOTE_NO_VALIDO` (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`). La revisión manual y la DLQ están cubiertas en e2e. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Lote desconocido»: un lote de otro producto o de otra sede de la misma clínica se rechaza sin tocar nada»).
- [x] T014 [P] [US1] Prueba «Reenvío»: dada la misma atención, cuando llega otra vez, entonces no se descuenta dos veces (`test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Reenvío»: el mismo aviso dos veces, también simultáneo, descuenta una sola vez»).
- [x] T015 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/inventario/descontar-insumos-aplicados.service.spec.ts`)
- [x] T016 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `ATENCION_FINALIZADA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/atencion-finalizada.consumo.contract-spec.ts`) (el archivo se llama `atencion-finalizada.consumo.spec.ts` porque Jest solo recoge `*.spec.ts`)

### Implementation for User Story 1

- [x] T017 [US1] Caso de uso `DescontarInsumosAplicadosService` con la reacción de los requisitos funcionales y su clave natural de idempotencia

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T018 Cubrir con prueba y código: El lote lo eligió el veterinario (M1-010); M4 no lo cambia.
- [x] T019 Cubrir con prueba y código: Un lote vencido usado igual se descuenta (hecho) y queda en el kardex.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T020 Verificar NFR-001 — El aviso se procesa de inmediato, sin que nadie tenga que esperar. — *técnico*: el evento se procesa en menos de 5 s. El e2e cumple el límite con mensajería en memoria. `test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts` verificó el efecto con PostgreSQL 16 real el 8-dic-2026. Falta medir la latencia de punta a punta con RabbitMQ y PostgreSQL reales. Prueba de cierre en `test/integration/mensajeria/consumidores-farmacia.integracion.spec.ts`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (farmacia 125 de 125), en 89 ms.
- [x] T021 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T022 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-007-descontar-insumos-aplicados.md` con `docs/test-case-template.md`
- [x] T023 Revisar la marca `// Feature M4-007` en todos los archivos y que `npm test` y `npm run lint` pasen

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

### Decisiones de diseño (por confirmar con el equipo)

- **Decisión de diseño (por confirmar con el equipo)**: consumo con inbox (`evento_procesado`) sobre `ConsumidorBase`, cola con `.retry.30s` y `.dlq` como las demás. El efecto corre dentro de la transacción del inbox: si falla, no queda nada del aviso.
- **Decisión de diseño (por confirmar con el equipo)**: un insumo con `loteId` descuenta de ese lote con `movimientos.mover` (el mismo servicio de M4-003 y M4-005), bloqueando el lote con `bloquearLote` de M4-005 antes de mover.
- **Decisión de diseño (por confirmar con el equipo)**: un insumo con `loteId` nulo descuenta del lote técnico `SIN-LOTE` del producto en la sede (`CODIGO_LOTE_TECNICO`). Si el producto sí maneja lote y llega nulo (`LOTE_OBLIGATORIO`), el producto no existe (`PRODUCTO_NO_ENCONTRADO`), el lote no existe o es de otro producto o sede (`LOTE_NO_VALIDO`), el aviso no descuenta nada. Un producto sin manejo de lote que aún no tiene lote técnico en la sede no es error: ver la decisión de abajo.
- **Decisión de diseño (por confirmar con el equipo)**: «revisión manual del administrador de clínica» es el mecanismo de la spec: `evento_procesado` queda en `REVISION_MANUAL` con el `codigoError` y el mensaje va a la DLQ sin reintentos. El procesador de la base lo registra como `RECHAZADO` para los errores de negocio; el consumidor lo reclasifica a `REVISION_MANUAL` solo para esos tres códigos, y así el aviso se puede reprocesar cuando el dato se corrija (un `RECHAZADO` no se reprocesa). No hay pantalla ni tabla nueva (la spec no las pide).
- **Decisión de diseño (por confirmar con el equipo)**: todo o nada por aviso. La spec dice «no se descuenta nada» ante un lote desconocido: si una línea no se puede resolver, ninguna línea del aviso se descuenta y, al reprocesarlo, la idempotencia por línea evita duplicar lo que ya hubiera salido.
- **Decisión de diseño (por confirmar con el equipo)**: un lote vencido usado igual se descuenta (el hecho ocurrió); `mover` y `bloquearLote` no revisan vencimiento.
- **Decisión de diseño (por confirmar con el equipo)**: la existencia negativa se permite (BR-001, FR-002): el movimiento se registra y el lote queda negativo, visible en el kárdex con su saldo. El consumidor deja una advertencia en el registro; la alerta `EXISTENCIA_NEGATIVA` es de M4-011.
- **Decisión de diseño (por confirmar con el equipo)**: idempotencia por evento (inbox) y por línea (`movimiento_inventario` con `origen_tipo = ATENCION` y `origen_linea_id = lineaId`, respaldada por `uq_movimiento_origen_linea`). La revisión por línea se hace antes y después de tomar el candado del lote, para que dos avisos con la misma línea y distinto `eventoId` que llegan a la vez no descuenten dos veces.
- **Decisión de diseño (por confirmar con el equipo)**: producto sin manejo de lote cuyo lote técnico `SIN-LOTE` aún no existe en la sede. Los hechos no se rechazan (BR-001): el lote técnico se crea dentro de la misma transacción con la misma regla de M4-003 (`Lote.nuevo` con `CODIGO_LOTE_TECNICO` y sin vencimiento, y `LoteRepositoryPort.asegurar`, que hace `INSERT … ON CONFLICT DO NOTHING` y vuelve a leer) y el descuento lo deja con existencia negativa, visible en el kárdex. Si dos avisos lo crean a la vez, gana uno y el otro lee el ya creado: no falla. Los técnicos faltantes de un aviso se crean en orden de `productoId`.
- **Decisión de diseño (por confirmar con el equipo)**: orden de candados contra el interbloqueo. `descontar` revisa la idempotencia de cada línea, resuelve todas las líneas pendientes a su `loteId` (incluido el técnico), ordena los ids únicos, toma los candados con `bloquearLote` en ese orden ascendente y solo entonces hace el bucle de `mover`. Después de cada candado se conserva la segunda revisión de idempotencia por línea.
- **Decisión de diseño (por confirmar con el equipo)**: una misma `lineaId` repetida dentro de `insumos[]` del mismo aviso es `DATOS_INVALIDOS` (campo `insumos[i].lineaId`, sin descontar nada); antes se saltaba en silencio. Se valida en `leerInsumosDeAtencion`.
- **Decisión de diseño (por confirmar con el equipo)**: un producto archivado se descuenta igual (BR-001: el hecho ya ocurrió); el caso de uso solo exige que el producto exista en la clínica.
- **Contrato**: `insumos[].cantidad` es «> 0, máx. 2 decimales» en `docs/contratos-integracion.md`; M4 rechaza como `DATOS_INVALIDOS` una cantidad con más decimales (`NUMERIC(12,2)` del movimiento).
- **Sin migración**: la spec y el plan no crean tablas ni columnas (`lote`, `movimiento_inventario` y `evento_procesado` ya existen).
- **Sin pantalla**: la spec la declara «sin pantalla».
