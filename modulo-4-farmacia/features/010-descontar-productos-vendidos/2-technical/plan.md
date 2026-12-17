<!-- Feature M4-010 -->
# Implementation Plan: Descontar productos vendidos

**Date**: 2026-11-26  
**Spec**: [descontar_productos_vendidos.md](../1-functional/descontar_productos_vendidos.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `inventario` · **Feature**: `M4-010` · **Tipo**: Reacción a un evento recibido por cola (sin pantalla) · **Fase global**: 2  
**Depende de**: [M4-009 Dispensar receta](../../009-dispensar-receta/1-functional/dispensar_receta.md)  

## Summary

Al recibir `VENTA_MOSTRADOR_REGISTRADA`, descuenta cada producto de los lotes no vencidos de la sede en orden FEFO. Si no alcanza (también si solo hay lotes vencidos), el faltante se registra en el lote técnico `SIN-LOTE` (queda negativo) y aparece como alerta.

- Consume `VENTA_MOSTRADOR_REGISTRADA` con inbox (`evento_procesado`), reintento 30 s × 5 y DLQ.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `farmacia`; no crea tablas; usa `lote`, `movimiento_inventario`, `evento_procesado`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: El aviso se procesa de inmediato, sin que nadie tenga que esperar. — *técnico*: el evento se procesa en menos de 5 s.  
**Constraints**: Los hechos no se rechazan: se registran y se alerta.  
**Scale/Scope**: 0 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 1 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/010-descontar-productos-vendidos/
├── 1-functional/descontar_productos_vendidos.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-VENTA_MOSTRADOR_REGISTRADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-010-descontar-productos-vendidos.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── inventario/
│   │       └── salida-venta.ts
│   └── ports/
│       └── in/
│           └── inventario/
│               └── descontar-productos-vendidos.use-case.ts
├── application/
│   └── services/
│       └── inventario/
│           └── descontar-productos-vendidos.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── messaging/
    │           └── inventario/
    │               └── venta-mostrador-registrada.consumer.ts
    └── config/
        └── inventario.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── inventario/
│       └── descontar-productos-vendidos.service.spec.ts
├── integration/
│   └── inventario/
│       └── descontar-productos-vendidos.consumer.spec.ts
└── contract/
    └── venta-mostrador-registrada.consumo.contract-spec.ts
```

**Structure Decision**: Reacción a evento: consumidor en `infrastructure/adapters/in/messaging` que solo traduce el sobre y llama al caso de uso; toda la lógica y la idempotencia están en `application/` y la base de datos. Todo archivo nuevo empieza con `// Feature M4-010`.

## Modelo de datos

**Tablas que usa sin crearlas**: `lote` (de M4-003), `movimiento_inventario` (de M4-003), `evento_procesado` (base del módulo)

## Mensajería

- **Consume** `VENTA_MOSTRADOR_REGISTRADA` en la cola `farmacia.venta-mostrador-registrada` (enlazada a `facturacion.venta-mostrador.registrada`), con `farmacia.venta-mostrador-registrada.retry.30s` y `farmacia.venta-mostrador-registrada.dlq` en `farmacia.direct`. Esquema y ejemplo: [contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md](contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md).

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
- Clave natural: antes de repartir, se verifica que no existan movimientos con `origen_tipo = VENTA_MOSTRADOR` y ese `origen_linea_id`; la restricción única de `movimiento_inventario` es la red de seguridad.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-010-descontar-productos-vendidos` desde `develop` (la ejecuta el usuario)
- [x] T002 Registrar en `src/infrastructure/config/inventario.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Declarar en la topología la cola `farmacia.venta-mostrador-registrada`, `farmacia.venta-mostrador-registrada.retry.30s` y `farmacia.venta-mostrador-registrada.dlq`, enlazada a `facturacion.venta-mostrador.registrada`. `test/integration/mensajeria/rabbit.integracion.spec.ts` verificó la topología de prueba de Agenda con RabbitMQ 3.13 real el 8-dic-2026. La configuración de esta cola ya está cubierta en e2e y contrato. Falta verificar en el broker real la declaración y el enlace de las tres colas de Farmacia para este evento. Prueba de cierre en `test/integration/mensajeria/topologia-modulo.integracion.spec.ts`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (farmacia 125 de 125).

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/inventario/`: `SalidaVenta` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 Puerto de entrada `DescontarProductosVendidosUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts` («un producto de otra clínica es desconocido: no se toca nada y no queda nada del aviso (todo o nada)», «un lote de otra sede de la misma clínica no se toca»).
- [x] T007 Consumidor `VentaMostradorRegistradaConsumer`: valida el sobre, abre la transacción con `evento_procesado` y llama al caso de uso; clasifica errores según [Mensajería](#mensajería)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Lo vendido en caja sale del inventario (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero que las ventas de mostrador se descuenten solas, para no contar a mano.

**Independent Test**: Se puede publicar el `VENTA_MOSTRADOR_REGISTRADA` de ejemplo y ver la salida en el kardex.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Descuento»: dado alimento con un lote de 10, cuando llega una venta de 2, entonces el lote queda en 8 con una `SALIDA_VENTA` (`test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Descuento»: el lote de 10 queda en 8 y el kardex guarda la SALIDA_VENTA con el saldo»).
- [x] T009 [P] [US1] Prueba «Varios lotes»: dado lotes de 1 y de 5, cuando llega una venta de 3, entonces salen 1 del primero y 2 del segundo (FEFO) (`test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Varios lotes»: una línea sale de dos lotes (FEFO) y la clave única admite dos movimientos con la misma línea»).
- [x] T010 [P] [US1] Prueba «No alcanza»: dado un lote con 1, cuando llega una venta de 3, entonces sale 1 del lote y 2 del lote técnico `SIN-LOTE`, que queda en −2 con alerta (`test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts`). M4-011 comprueba ese saldo y la alerta `EXISTENCIA_NEGATIVA` con el consumidor real y acceso a datos en memoria. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «No alcanza»: sale 1 del lote y 2 del técnico, que se crea y queda en -2»). <!-- Feature M4-011 -->
- [x] T011 [P] [US1] Prueba «Solo vencidos»: dado un producto con un único lote vencido y existencia, cuando llega una venta de 2, entonces el lote vencido conserva su saldo y salen 2 del lote técnico `SIN-LOTE`, que queda en negativo con alerta (`test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts`). M4-011 comprueba ambos saldos y la alerta con el consumidor real y acceso a datos en memoria. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Solo vencidos»: el lote vencido no se toca y todo sale del técnico»). <!-- Feature M4-011 -->
- [x] T012 [P] [US1] Prueba «Reenvío»: dada la misma venta, cuando llega otra vez, entonces no se descuenta dos veces (`test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Escenario «Reenvío»: la misma venta dos veces, también simultánea, descuenta una sola vez»).
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/inventario/descontar-productos-vendidos.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de contrato: el consumidor procesa el ejemplo de `VENTA_MOSTRADOR_REGISTRADA` del contrato y manda a la DLQ un sobre sin `clinicaId` (`test/contract/venta-mostrador-registrada.consumo.contract-spec.ts`) (el archivo se llama `venta-mostrador-registrada.consumo.spec.ts` porque Jest solo recoge `*.spec.ts`)

### Implementation for User Story 1

- [x] T015 [US1] Caso de uso `DescontarProductosVendidosService` con la reacción de los requisitos funcionales y su clave natural de idempotencia. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts` («dos ventas simultáneas del mismo lote reparten sobre el saldo bloqueado: lote 5, ventas de 3 y 3 → el lote queda en 0 y el técnico en -1», «avisos simultáneos con los mismos lotes en distinto orden de líneas no se interbloquean», «Escenario «Reenvío»: la misma venta dos veces, también simultánea, descuenta una sola vez»).

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T016 Cubrir con prueba y código: La venta sale de los lotes no vencidos en orden FEFO. El faltante, incluso si solo hay lotes vencidos, sale del lote técnico «sin lote» y puede dejarlo en negativo con alerta. Las pruebas de M4-010 cubren el reparto FEFO. Las e2e «No alcanza» y «Solo vencidos» de M4-011 verifican `EXISTENCIA_NEGATIVA` en `SIN-LOTE`. <!-- Feature M4-011 -->
- [x] T017 Cubrir con prueba y código: Si la línea ya tiene movimientos, no se vuelve a repartir (idempotencia por línea). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts` («Escenario «Reenvío»: la misma venta dos veces, también simultánea, descuenta una sola vez»).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T018 Verificar NFR-001 — El aviso se procesa de inmediato, sin que nadie tenga que esperar. — *técnico*: el evento se procesa en menos de 5 s. El e2e cumple el límite con mensajería en memoria. `test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts` verificó el efecto con PostgreSQL 16 real el 8-dic-2026. Falta medir la latencia de punta a punta con RabbitMQ y PostgreSQL reales. Prueba de cierre en `test/integration/mensajeria/consumidores-farmacia.integracion.spec.ts`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (farmacia 125 de 125), en 66 ms.
- [x] T019 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T020 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-010-descontar-productos-vendidos.md` con `docs/test-case-template.md`
- [x] T021 Revisar la marca `// Feature M4-010` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M4-009 Dispensar receta](../../009-dispensar-receta/1-functional/dispensar_receta.md).
- `lote` la crea [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) (dependencia indirecta).
- `movimiento_inventario` la crea [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) (dependencia indirecta).

### Integración con otros módulos

- `VENTA_MOSTRADOR_REGISTRADA` lo publica `M3-008` Registrar venta de mostrador (repo `modulo-3-facturacion`); mientras no exista, se prueba con el ejemplo del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): la venta sale de los lotes no vencidos en orden FEFO; lo que falte, incluso si solo hay lotes vencidos, sale del lote técnico «sin lote», que puede quedar en negativo y genera una alerta.
- Decisión de diseño (por confirmar con el equipo): reparto por línea. Para cada línea, primero se toman los candados de todos los lotes candidatos del producto en la sede (vigentes con existencia y el técnico) y después se calcula el reparto FEFO con las existencias que devuelve el candado, para que dos avisos simultáneos no repartan sobre saldos viejos. Un aviso con varias líneas junta los lotes de todas las líneas y los bloquea una sola vez, en orden ascendente de `loteId`, antes de mover nada; las líneas siguientes reparten sobre el saldo que dejó la anterior. Lo que falte, también si solo hay lotes vencidos, sale del lote técnico `SIN-LOTE`, que puede quedar negativo. Antes de tomar cualquier candado se asegura el lote técnico de TODOS los productos de las líneas pendientes (con y sin manejo de lote), en orden ascendente de `productoId`, con `Lote.nuevo` + `asegurar` como M4-007, y esos ids entran con los demás candidatos al bloqueo en orden ascendente de `loteId`: ningún INSERT ocurre después del primer candado, así dos avisos con productos en orden cruzado no se interbloquean.
- Decisión de diseño (por confirmar con el equipo): puede quedar un lote técnico en 0 para un producto con manejo de lote que nunca tuvo faltante; M4-006 ya lo excluye de lo que se ofrece.
- Decisión de diseño (por confirmar con el equipo): producto sin manejo de lote: todo sale del lote técnico `SIN-LOTE` de la sede (se crea si falta), aunque haya otros lotes.
- Decisión de diseño (por confirmar con el equipo): idempotencia por línea. Una línea puede generar varios movimientos (uno por lote). `uq_movimiento_origen_linea` ya es única sobre `(clinica_id, origen_tipo, origen_linea_id, lote_id)` (M4-003), así que admite varios lotes por la misma línea y no hace falta migración nueva. La revisión «la línea ya tiene movimientos» (`origen_tipo = VENTA_MOSTRADOR`) se hace antes y después de tomar los candados.
- Decisión de diseño (por confirmar con el equipo): producto desconocido en la clínica: el aviso completo va a revisión manual (`REVISION_MANUAL` con `PRODUCTO_NO_ENCONTRADO`, DLQ sin reintentos) y no se descuenta nada. Producto archivado: se descuenta igual (BR-001). Sede desconocida: M4 no tiene catálogo de sedes ni llama a otros módulos, así que no puede reconocerla; hoy una sede sin lotes se trata como cualquier otra (todo el faltante va al técnico de esa sede). El orquestador decidió aceptar la sede tal como venga: los hechos no se rechazan y M3 valida la sede del cajero; por eso la decisión 4 del encargo sobre sede desconocida no se cumple.
- Decisión de diseño (por confirmar con el equipo): «vencido» se decide con el día local de la clínica en el momento de la venta (`registradaEn` en la `zonaHoraria` del sobre), no con la hora de procesamiento: el día del vencimiento todavía cuenta.
- Decisión de diseño (por confirmar con el equipo): «alerta». M4-011 calcula `EXISTENCIA_NEGATIVA` a partir del saldo del lote técnico. El kárdex y la consulta de existencias también muestran el saldo negativo y el consumidor registra una advertencia, como M4-007.
- Decisión de diseño (por confirmar con el equipo): violaciones permanentes de la base al escribir el movimiento (CHECK, clave foránea, valor fuera de rango) se lanzan como `MOVIMIENTO_NO_REGISTRABLE` (409) para ir a `REVISION_MANUAL` + DLQ en vez de reintentarse cinco veces, con el mismo criterio de M4-008. La traducción vive solo dentro de M4-010 (`PrismaMovimientoVentaRepository`, usado solo por este servicio); el `mover` compartido de M4-003 quedó como estaba y la solución general para todo el módulo queda pendiente. La violación de `uq_movimiento_origen_linea` no cuenta: es una carrera entre avisos de la misma línea y el reintento la resuelve.
