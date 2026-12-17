<!-- Feature M3-008 -->
<!-- Feature M3-012 -->
# Implementation Plan: Registrar venta de mostrador

**Date**: 2026-11-26  
**Spec**: [registrar_venta_de_mostrador.md](../1-functional/registrar_venta_de_mostrador.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `caja` · **Feature**: `M3-008` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: [M3-007 Consultar productos y existencias (M4)](../../007-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md), [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md), [M3-011 Abrir y cerrar caja](../../011-abrir-y-cerrar-caja/1-functional/abrir_y_cerrar_caja.md)  

## Summary

El cajero vende productos sin receta (alimentos, accesorios, antiparasitarios de venta libre) con su caja abierta: toma precio, impuesto y existencia de M4, emite la factura en el mismo paso y publica `VENTA_MOSTRADOR_REGISTRADA` para que M4 descuente. Enseguida registra el pago (M3-012). «include» M3-007.

- Expone 1 endpoint(s) REST propios con guard de rol y de sede.
- Publica `VENTA_MOSTRADOR_REGISTRADA` por outbox en la misma transacción del cambio.
- Crea las tablas `venta_mostrador`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-003** — El sistema DEBE crear los cargos `VENTA_MOSTRADOR`, emitir la factura con el servicio de emisión de M3-010 y publicar `VENTA_MOSTRADOR_REGISTRADA`, todo junto o nada. — *técnico*: en una sola transacción, con escritura del outbox

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `facturacion`; crea `venta_mostrador`; usa `cargo`, `factura`, `factura_linea`, `sesion_caja`, `resolucion_numeracion`, `tarifa_impuesto`, `configuracion_fiscal`, `outbox_evento`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5173)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: M3 nunca descuenta existencias: lo hace M4 con el evento (regla 5). Los productos que requieren receta solo salen por dispensación (M4-009).  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 1 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/008-registrar-venta-de-mostrador/
├── 1-functional/registrar_venta_de_mostrador.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-VENTA_MOSTRADOR_REGISTRADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-008-registrar-venta-de-mostrador.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── caja/
│   │       └── venta-mostrador.ts
│   ├── errors/
│   │   ├── venta-sin-items.error.ts
│   │   └── producto-requiere-receta.error.ts
│   └── ports/
│       ├── in/
│       │   └── caja/
│       │       └── registrar-venta-de-mostrador.use-case.ts
│       └── out/
│           └── caja/
│               └── venta-mostrador.repository.port.ts
├── application/
│   └── services/
│       └── caja/
│           └── registrar-venta-de-mostrador.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── caja/
    │   │           └── registrar-venta-de-mostrador.controller.ts
    │   └── out/
    │       ├── persistence/
    │       │   └── caja/
    │       │       └── prisma-venta-mostrador.repository.ts
    │       └── messaging/   # usa el OutboxRepository y el relevo de la base
    └── config/
        └── caja.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── 20261220000000_registrar_venta_de_mostrador/
        └── migration.sql

test/
├── unit/
│   └── caja/
│       └── registrar-venta-de-mostrador.service.spec.ts
├── e2e/
│   └── registrar-venta-de-mostrador.e2e-spec.ts
├── integration/
│   └── caja/
│       └── registrar-venta-de-mostrador.repository.spec.ts
└── contract/
    └── venta-mostrador-registrada.publicacion.spec.ts

frontend/
└── src/
    └── pages/
        └── caja/
            └── RegistrarVentaDeMostradorPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M3-008`.

## Modelo de datos

### `venta_mostrador` — Ventas de mostrador

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `ventaId` |
| clinica_id, sede_id | uuid |  |
| sesion_caja_id | uuid | Caja abierta del cajero |
| factura_id | uuid | Factura emitida en la misma transacción |
| registrada_en, registrada_por |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `cargo` (de M3-004), `factura` (de M3-010), `factura_linea` (de M3-010), `sesion_caja` (de M3-011), `resolucion_numeracion` (de M3-001), `tarifa_impuesto` (de M3-001), `configuracion_fiscal` (de M3-001), `outbox_evento` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/ventas-mostrador` | CAJERO | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/ventas-mostrador` — Registra la venta y emite su factura

**Roles**: `CAJERO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| items[] | array | Sí | `{ productoId, cantidad }` |
| adquiriente | objeto | No | `{ tipo: CONSUMIDOR_FINAL \| OTRO, tipoDocumento?, numeroDocumento?, nombre?, email?, direccion?, ciudad? }` |

**Respuesta**: 201 `{ ventaId, factura: { facturaId, numero, total, saldo }, advertencias: [ { productoId, codigo: "EXISTENCIA_INSUFICIENTE" } ] }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 400 | `VENTA_SIN_ITEMS` | La venta necesita al menos un producto. |
| 409 | `CAJA_NO_ABIERTA` | El usuario no tiene una caja abierta en la sede. |
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en Farmacia. |
| 409 | `PRODUCTO_REQUIERE_RECETA` | El producto requiere receta: se entrega por Farmacia. |
| 409 | `DATOS_ADQUIRIENTE_INCOMPLETOS` | Faltan datos del adquiriente para la factura (documento, nombre o, con facturación electrónica, correo). |
| 409 | `CONFIGURACION_FISCAL_INCOMPLETA` | Faltan los datos del emisor, la numeración vigente o las tarifas de impuesto. |
| 409 | `SIN_RESOLUCION_VIGENTE` | No hay una numeración vigente con números disponibles para este documento. |
| 424 | `FARMACIA_NO_DISPONIBLE` | Farmacia no respondió a tiempo. Intente de nuevo en unos segundos. |

## Mensajería

- **Publica** `VENTA_MOSTRADOR_REGISTRADA` con routing key `facturacion.venta-mostrador.registrada` en `veterinaria.events`, escrito en `outbox_evento` dentro de la transacción; lo consumen `M4-010` (`farmacia.venta-mostrador-registrada`). Esquema y ejemplo: [contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md](contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CAJA_NO_ABIERTA` | 409 | El usuario no tiene una caja abierta en la sede. |
| `CONFIGURACION_FISCAL_INCOMPLETA` | 409 | Faltan los datos del emisor, la numeración vigente o las tarifas de impuesto. |
| `DATOS_ADQUIRIENTE_INCOMPLETOS` | 409 | Faltan datos del adquiriente para la factura (documento, nombre o, con facturación electrónica, correo). |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `FARMACIA_NO_DISPONIBLE` | 424 | Farmacia no respondió a tiempo. Intente de nuevo en unos segundos. |
| `PRODUCTO_NO_ENCONTRADO` | 404 | El producto no existe en Farmacia. |
| `PRODUCTO_REQUIERE_RECETA` | 409 | El producto requiere receta: se entrega por Farmacia. |
| `SIN_RESOLUCION_VIGENTE` | 409 | No hay una numeración vigente con números disponibles para este documento. |
| `VENTA_SIN_ITEMS` | 400 | La venta necesita al menos un producto. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-008-registrar-venta-de-mostrador` desde `develop` — Rama a cargo de Jorge.
- [x] T002 Migración Prisma `20261220000000_registrar_venta_de_mostrador` con `venta_mostrador` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) — Verificado por el orquestador el 15-dic-2026: la migración se aplica desde cero con las otras 7 y `prisma migrate diff` contra el esquema sale vacío.
- [x] T003 Registrar en `src/infrastructure/config/caja.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 Registrar `VENTA_MOSTRADOR_REGISTRADA` (routing `facturacion.venta-mostrador.registrada`) en el catálogo de eventos del relevo del outbox

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/caja/`: `VentaMostrador` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `VENTA_SIN_ITEMS` → 400, `PRODUCTO_REQUIERE_RECETA` → 409. Reutiliza `CAJA_NO_ABIERTA` (M3-011), `PRODUCTO_NO_ENCONTRADO` (M3-007), `DATOS_ADQUIRIENTE_INCOMPLETOS` (M3-010), `CONFIGURACION_FISCAL_INCOMPLETA` (M3-001), `SIN_RESOLUCION_VIGENTE` (M3-001)
- [x] T007 Puerto de entrada `RegistrarVentaDeMostradorUseCase` y puertos de salida (acceso a datos de `venta_mostrador`)
- [x] T008 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «aislamiento entre clínicas incluso con el mismo cajero y sede» pasa.
- [x] T009 Mapeador `SobreEvento<VentaMostradorRegistradaDatos>` con los campos del contrato (importes como texto, fechas con offset, `zonaHoraria` del token) y escritura en `outbox_evento`

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El cajero vende en mostrador (Prioridad: P1)

**Goal**: Como cajero, quiero vender productos de la tienda y facturarlos en un paso, para atender rápido al cliente.

**Independent Test**: Se puede vender dos bolsas de alimento y ver la factura emitida y el aviso enviado a farmacia. — *técnico*: evento `VENTA_MOSTRADOR_REGISTRADA` en la cola de M4

### Tests for User Story 1

- [x] T010 [P] [US1] Prueba «Venta»: dada una caja abierta y alimento a 85.000 `GENERAL` con existencia 10, cuando vende 2 bolsas a consumidor final, entonces se emite la factura con IVA, se publica `VENTA_MOSTRADOR_REGISTRADA` y la pantalla pasa al cobro (`test/e2e/registrar-venta-de-mostrador.e2e-spec.ts`) — La e2e en memoria, la entrega real por RabbitMQ y Vitest pasan (verificado por el orquestador el 15-dic-2026). La e2e «Cobrar la factura de la venta en la misma caja» verifica el destino en M3-012. La navegación en la nueva pantalla queda para Vitest.
- [x] T011 [P] [US1] Prueba «Requiere receta»: dado un antibiótico con `requiereReceta = true`, cuando se intenta vender, entonces se rechaza con `PRODUCTO_REQUIERE_RECETA` (`test/e2e/registrar-venta-de-mostrador.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Sin existencia»: dado M4 informa existencia 0, cuando el cliente tiene el producto en la mano, entonces se vende con advertencia; M4 genera la alerta (`test/e2e/registrar-venta-de-mostrador.e2e-spec.ts`) — La venta, la advertencia y el aviso pasan en M3. La alerta de inventario queda para M4. Cerrada por el orquestador el 16-dic-2026: M4 descuenta la venta sin existencia y deja el lote en negativo (`descontar-productos-vendidos.consumer.spec.ts`), y la alerta `EXISTENCIA_NEGATIVA` aparece en `consultar-alertas-de-stock-y-vencimiento` (farmacia 115 de 115).
- [x] T013 [P] [US1] Prueba «Sin caja»: dado un cajero sin caja abierta, cuando intenta vender, entonces se rechaza con `CAJA_NO_ABIERTA` (`test/e2e/registrar-venta-de-mostrador.e2e-spec.ts`)
- [x] T014 [P] [US1] Prueba «M4 caído»: dado M4 no responde, cuando se intenta vender, entonces responde `424 FARMACIA_NO_DISPONIBLE` y no se registra nada (`test/e2e/registrar-venta-de-mostrador.e2e-spec.ts`)
- [x] T015 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/caja/registrar-venta-de-mostrador.service.spec.ts`)
- [x] T016 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/caja/registrar-venta-de-mostrador.repository.spec.ts`) — Verificado por el orquestador el 15-dic-2026 con PostgreSQL y RabbitMQ: las 5 pruebas de `registrar-venta-de-mostrador.repository.spec.ts` pasan (100 de 100 en el módulo). Sin el `FOR SHARE` de la caja falla «venta simultánea con el cierre»; restaurado con el mismo SHA-256.
- [x] T017 [P] [US1] Prueba de contrato: el sobre de `VENTA_MOSTRADOR_REGISTRADA` escrito en el outbox coincide con el esquema y el ejemplo del contrato (`test/contract/venta-mostrador-registrada.publicacion.spec.ts`)

### Implementation for User Story 1

- [x] T018 [US1] `POST /api/ventas-mostrador` (Registra la venta y emite su factura): controller con `@Roles(CAJERO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `VENTA_SIN_ITEMS`, `CAJA_NO_ABIERTA`, `PRODUCTO_NO_ENCONTRADO`, `PRODUCTO_REQUIERE_RECETA`, `DATOS_ADQUIRIENTE_INCOMPLETOS`, `CONFIGURACION_FISCAL_INCOMPLETA`, `SIN_RESOLUCION_VIGENTE`, `FARMACIA_NO_DISPONIBLE`
- [x] T019 [US1] Consultar los productos a M4 antes de abrir la transacción; dentro de ella crear cargos, emitir con `EmisionFacturaService` (M3-010) y escribir el outbox
- [x] T020 [US1] Pantalla «Venta de mostrador» (`/caja/venta`) en `frontend/src/pages/caja/RegistrarVentaDeMostradorPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica — Verificado por el orquestador el 15-dic-2026: `vite build` y Vitest pasan (15 archivos), con las 6 pruebas de la pantalla.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — La factura sale a nombre de quien la pide (Prioridad: P2)

**Goal**: Como cajero, quiero facturar a nombre de una persona o empresa si el cliente lo pide, para que pueda soportar su compra.

**Independent Test**: Se puede vender a un adquiriente `OTRO` con NIT y ver sus datos en la factura.

### Tests for User Story 2

- [x] T021 [P] [US2] Prueba «Con NIT»: dado un cliente empresa, cuando se vende con adquiriente `OTRO` y su NIT, entonces la factura sale a su nombre (`test/e2e/registrar-venta-de-mostrador.e2e-spec.ts`)
- [x] T022 [P] [US2] Prueba «Datos incompletos»: dado adquiriente `OTRO` sin documento, cuando se vende, entonces se rechaza con `DATOS_ADQUIRIENTE_INCOMPLETOS` (`test/e2e/registrar-venta-de-mostrador.e2e-spec.ts`)

### Implementation for User Story 2


**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T023 Cubrir con prueba y código: Por defecto el adquiriente es consumidor final.
- [x] T024 Cubrir con prueba y código: Anular la factura de una venta (M3-014) no devuelve productos al inventario: si regresan, farmacia registra un ajuste (M4-005) con motivo `DEVOLUCION_CLIENTE`. — Se comprueba al implementar M3-014. M3-008 no modifica inventario. Cerrada con M3-014: la e2e «Venta de mostrador» de `anular-factura.e2e-spec.ts` comprueba que anular la factura de una venta deja los cargos `DESCARTADO` sin filas nuevas en el outbox ni consultas a farmacia.
- [x] T025 Cubrir con prueba y código: Los productos no llevan recargo.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T026 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T027 Verificar NFR-001 — Atomicidad: venta, factura y evento se guardan juntos o no se guarda nada. — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «NFR-001 revierte cargos, factura, venta, outbox y numeración si falla el efecto» pasa.
- [x] T028 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature — Verificado por el orquestador el 15-dic-2026: SC-001 con PostgreSQL y RabbitMQ («el relevo entrega en veterinaria.events el mismo sobre del outbox») y SC-002 en las pruebas locales.
- [x] T029 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-008-registrar-venta-de-mostrador.md` con `docs/test-case-template.md`
- [x] T030 Revisar la marca `// Feature M3-008` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P2)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M3-007 Consultar productos y existencias (M4)](../../007-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md).
- [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md) — aporta `factura`, `factura_linea`.
- [M3-011 Abrir y cerrar caja](../../011-abrir-y-cerrar-caja/1-functional/abrir_y_cerrar_caja.md) — aporta `sesion_caja`.
- `cargo` la crea [M3-004 Registrar cargos de la atención](../../004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md) (dependencia indirecta).
- `resolucion_numeracion` la crea [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md) (dependencia indirecta).
- `tarifa_impuesto` la crea [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md) (dependencia indirecta).
- `configuracion_fiscal` la crea [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md) (dependencia indirecta).

### Integración con otros módulos

- Para probar `VENTA_MOSTRADOR_REGISTRADA` de punta a punta hacen falta sus consumidores: `M4-010` Descontar productos vendidos (repo `modulo-4-farmacia`).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.

### Decisiones de Orquestación para M3-008

1. **Decisión de diseño (por confirmar con el equipo)**. La migración `20261220000000_registrar_venta_de_mostrador` crea la venta con UUID, clínica, sede, sesión, factura, autor y hora de PostgreSQL. Las dos claves foráneas usan NO ACTION y nombres explícitos en SQL y Prisma. La factura es única por clínica.
2. **Decisión de diseño (por confirmar con el equipo)**. POST requiere CAJERO y sede. Una lista ausente, inválida o de más de 100 elementos, un UUID inválido o repetido y una cantidad que no sea texto decimal positivo de hasta dos decimales y que quepa en numeric(10,2) dan 400 DATOS_INVALIDOS. La lista vacía da VENTA_SIN_ITEMS. Consumidor final es el valor predeterminado. Otro sigue M3-010. FR-004 excluye TUTOR, que da 400 DATOS_INVALIDOS.
3. **Decisión de diseño (por confirmar con el equipo)**. Validar, comprobar la caja de la sede y consultar cada producto a Farmacia antes de la transacción. Se propagan 404 y 424. Se rechaza la receta y se avisa por existencia insuficiente sin bloquear. No se consulta a Pacientes. En una sola transacción se vuelve a comprobar y bloquear la sesión abierta con FOR SHARE, se insertan los cargos y se emite con M3-010, incluida la siembra, el bloqueo ordenado de cargos y la numeración. Cada PRODUCTO nace PENDIENTE con precio, código, nombre e impuesto de Farmacia, fecha de servicio de PostgreSQL, origen VENTA_MOSTRADOR y sin tutor, mascota, hospitalización ni recargo. El UUID de venta y los UUID de línea se comparten con el aviso. Se guarda la venta y el outbox con hora de registro de la transacción, cantidades en texto, unidad del producto, reloj, zona y correlación del contexto. El 201 incluye ventaId, factura con número, id, total y saldo en texto y advertencias.
4. **Decisión de diseño (por confirmar con el equipo)**. Para PRODUCTO_REQUIERE_RECETA se adopta el mensaje del plan «El producto requiere receta: se entrega por Farmacia.» por la errata de la especificación.
5. **Decisión de diseño (por confirmar con el equipo)**. La ruta existente del outbox publica en `veterinaria.events`. Se contrasta el sobre con el contrato común y el lector de M4-010. El descuento y la alerta pertenecen a Farmacia.
6. **Decisión de diseño (por confirmar con el equipo)**. La anulación se comprueba con M3-014. Una devolución física se tramita en Farmacia.
7. **Decisión de diseño (por confirmar con el equipo)**. En `/caja/venta` el cajero usa la sede activa, ve un enlace a Mi caja si falta la apertura y busca con M3-007. No puede agregar productos con receta. Ve las advertencias antes de vender y en el resumen, elige consumidor final u otro y usa «Vender y facturar». «Cobrar» enlaza con `/caja/facturas/{facturaId}/pago` de M3-012.
