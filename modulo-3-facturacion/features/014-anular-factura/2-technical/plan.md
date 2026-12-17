<!-- Feature M3-014 -->
# Implementation Plan: Anular factura

**Date**: 2026-11-26  
**Spec**: [anular_factura.md](../1-functional/anular_factura.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `facturas` · **Feature**: `M3-014` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 3  
**Depende de**: [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md), [M3-012 Registrar pago](../../012-registrar-pago/1-functional/registrar_pago.md)  

## Summary

El administrador anula una factura emitiendo una nota crédito por el total (una factura nunca se borra). Puede liberar los cargos para facturarlos de nuevo o refacturarlos en el mismo paso a otro adquiriente. Una factura con pagos vigentes requiere primero devolverlos (M3-012).

- Expone 1 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `nota_credito`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-003** — El sistema DEBE devolver los cargos a `PENDIENTE` si se liberan, o marcarlos `DESCARTADO` si no. Al anular una factura de venta de mostrador sus cargos quedan siempre `DESCARTADO`: para corregir la venta se registra una venta nueva. La anulación no devuelve existencias a farmacia. — *técnico*: para `factura.origen = VENTA_MOSTRADOR` se ignora `liberarCargos` y no se admite `refacturar`
- **FR-004** — El sistema DEBE permitir refacturar junto con la anulación los mismos cargos a otro adquiriente, salvo en las ventas de mostrador. — *técnico*: en la misma transacción, con `EmisionFacturaService`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `facturacion`; crea `nota_credito`; usa `factura`, `factura_linea`, `cargo`, `pago`, `resolucion_numeracion`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5173)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Una factura nunca se borra. Una factura con pagos vigentes no se anula.  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/014-anular-factura/
├── 1-functional/anular_factura.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-014-anular-factura.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── facturas/
│   │       └── nota-credito.ts
│   ├── errors/
│   │   └── factura-con-pagos.error.ts
│   └── ports/
│       ├── in/
│       │   └── facturas/
│       │       └── anular-factura.use-case.ts
│       └── out/
│           └── facturas/
│               └── nota-credito.repository.port.ts
├── application/
│   └── services/
│       └── facturas/
│           └── anular-factura.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── facturas/
    │   │           └── anular-factura.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── facturas/
    │               └── prisma-nota-credito.repository.ts
    └── config/
        └── facturas.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_anular_factura/
        └── migration.sql

test/
├── unit/
│   └── facturas/
│       └── anular-factura.service.spec.ts
├── e2e/
│   └── anular-factura.e2e-spec.ts
└── integration/
    └── facturas/
        └── anular-factura.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── facturas/
            └── AnularFacturaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M3-014`.

## Modelo de datos

### `nota_credito` — Anulaciones de factura

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id, sede_id | uuid |  |
| numero | text | UNIQUE(clinica_id, numero) |
| resolucion_id, consecutivo |  |  |
| factura_id | uuid | UNIQUE: una anulación por factura |
| motivo | text | `ERROR_EN_DATOS` \| `ERROR_EN_COBRO` \| `DEVOLUCION_TOTAL` \| `OTRO` |
| observacion | text |  |
| total | numeric(12,2) | Igual al de la factura |
| cargos_liberados | bool |  |
| factura_reemplazo_id | uuid | Si se refacturó |
| emitida_en, emitida_por |  |  |
| cude, estado_dian | text | M3-013 |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `factura` (de M3-010), `factura_linea` (de M3-010), `cargo` (de M3-004), `pago` (de M3-012), `resolucion_numeracion` (de M3-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/facturas/{facturaId}/anulacion` | ADMIN_CLINICA | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/facturas/{facturaId}/anulacion` — Anula (y opcionalmente refactura)

**Roles**: `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| motivo | enum | Sí |  |
| observacion | string | Sí | 10 a 500 caracteres |
| liberarCargos | bool | No | Por defecto `true` |
| refacturar | objeto | No | `{ adquiriente }` con el mismo formato de M3-010 |
| version | int | Sí |  |

**Respuesta**: 201 `{ notaCreditoId, numero, facturaReemplazo?: { facturaId, numero } }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `FACTURA_NO_ENCONTRADA` | La factura no existe en la clínica. |
| 409 | `FACTURA_ANULADA` | La factura está anulada. |
| 409 | `FACTURA_CON_PAGOS` | La factura tiene pagos vigentes; regístrelos como devueltos antes de anularla. |
| 409 | `SIN_RESOLUCION_VIGENTE` | No hay una numeración vigente con números disponibles para este documento. |
| 409 | `DATOS_ADQUIRIENTE_INCOMPLETOS` | Faltan datos del adquiriente para la factura (documento, nombre o, con facturación electrónica, correo). |
| 404 | `TUTOR_NO_ENCONTRADO` | El tutor no existe en la clínica. |
| 424 | `PACIENTES_NO_DISPONIBLE` | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_ADQUIRIENTE_INCOMPLETOS` | 409 | Faltan datos del adquiriente para la factura (documento, nombre o, con facturación electrónica, correo). |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `FACTURA_ANULADA` | 409 | La factura está anulada. |
| `FACTURA_CON_PAGOS` | 409 | La factura tiene pagos vigentes; regístrelos como devueltos antes de anularla. |
| `FACTURA_NO_ENCONTRADA` | 404 | La factura no existe en la clínica. |
| `PACIENTES_NO_DISPONIBLE` | 424 | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |
| `SIN_RESOLUCION_VIGENTE` | 409 | No hay una numeración vigente con números disponibles para este documento. |
| `TUTOR_NO_ENCONTRADO` | 404 | El tutor no existe en la clínica. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-014-anular-factura` desde `develop` — Rama a cargo de Jorge.
- [x] T002 Migración Prisma `<fecha>_anular_factura` con `nota_credito` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) — Migración y esquema escritos. Aplicada en PostgreSQL (12 migraciones) y `prisma migrate diff` desde las migraciones contra el esquema vacío (orquestador, 16-dic).
- [x] T003 Registrar en `src/infrastructure/config/facturas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/facturas/`: `NotaCredito` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `FACTURA_CON_PAGOS` → 409. Reutiliza `FACTURA_NO_ENCONTRADA` (M3-010), `FACTURA_ANULADA` (M3-012), `SIN_RESOLUCION_VIGENTE` (M3-001), `DATOS_ADQUIRIENTE_INCOMPLETOS` (M3-010), `TUTOR_NO_ENCONTRADO` (M3-009)
- [x] T006 Puerto de entrada `AnularFacturaUseCase` y puertos de salida (acceso a datos de `nota_credito`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas — Adaptador escrito con `clinica_id` en cada sentencia; la prueba «Aislamiento» pasó con PostgreSQL (orquestador, 16-dic).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador anula una factura (Prioridad: P1)

**Goal**: Como administrador, quiero anular una factura con error, para corregirla con soporte contable.

**Independent Test**: Se puede anular una factura sin pagos y ver la nota crédito y los cargos de nuevo pendientes.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Anular»: dada una factura sin pagos, cuando se anula por error en el cobro liberando los cargos, entonces se emite la nota crédito NC-1, la factura queda `ANULADA` y sus cargos vuelven a `PENDIENTE` (`test/e2e/anular-factura.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Con pagos»: dada una factura con un pago vigente, cuando se intenta anular, entonces se rechaza con `FACTURA_CON_PAGOS` (`test/e2e/anular-factura.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Ya anulada»: dada una factura `ANULADA`, cuando se intenta anular, entonces se rechaza con `FACTURA_ANULADA` (`test/e2e/anular-factura.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Sin liberar»: dado un cobro que no debía hacerse, cuando se anula sin liberar los cargos, entonces los cargos quedan `DESCARTADO` (`test/e2e/anular-factura.e2e-spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/facturas/anular-factura.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/facturas/anular-factura.repository.spec.ts`) — «Devolución tras anular» ya usa un motivo válido. Con PostgreSQL pasan las 9 (orquestador, 16-dic; 142 de 142 en la integración del módulo).

### Implementation for User Story 1

- [x] T014 [US1] `POST /api/facturas/{facturaId}/anulacion` (Anula (y opcionalmente refactura)): controller con `@Roles(ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `FACTURA_NO_ENCONTRADA`, `FACTURA_ANULADA`, `FACTURA_CON_PAGOS`, `SIN_RESOLUCION_VIGENTE`, `DATOS_ADQUIRIENTE_INCOMPLETOS`, `TUTOR_NO_ENCONTRADO`, `PACIENTES_NO_DISPONIBLE`, `VERSION_EN_CONFLICTO`
- [x] T015 [US1] En la misma transacción: nota crédito con `ConsecutivoService` (`NOTA_CREDITO`), `factura.estado = ANULADA`, `factura_linea.anulada = true` (libera el índice único de cargos), cargos a `PENDIENTE` o `DESCARTADO` (siempre `DESCARTADO` si `factura.origen` es `VENTA_MOSTRADOR`, sin refacturar) y, si se pide, `EmisionFacturaService` para la factura de reemplazo — Lógica verificada con unitarias y e2e (orden de bloqueos, mismo `tx`, reversión). Con PostgreSQL (orquestador, 16-dic) pasan «Anular», NFR-001, SC-001, SC-002 y «Refacturar contra facturar» sin `40P01`. Sin el `FOR UPDATE` de la factura fallan SC-001 y «Pago contra anulación»; sin `anularLineas` falla SC-002.
- [x] T016 [US1] Pantalla «Anular factura» (`/caja/facturas/:id/anular`) en `frontend/src/pages/facturas/AnularFacturaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica. La pantalla original ya se verificó. Tras las correcciones, Vitest da 137 de 137 y `vite build` pasa; las cuatro rupturas de Vitest (indicador de la lista, hoja, número de la factura nueva y `ocupado`) fallan como se esperaba (orquestador, 16-dic).

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador anula y refactura (Prioridad: P2)

**Goal**: Como administrador, quiero anular y emitir la factura correcta en un paso, para corregir datos del adquiriente sin dejar cargos sueltos.

**Independent Test**: Se puede refacturar a otro adquiriente y ver la factura nueva enlazada a la nota crédito.

### Tests for User Story 2

- [x] T017 [P] [US2] Prueba «Refacturar»: dada una factura a consumidor final, cuando se anula y se refactura a una empresa con NIT, entonces se emiten la nota crédito y una factura nueva con los mismos cargos (`test/e2e/anular-factura.e2e-spec.ts`)
- [x] T018 [P] [US2] Prueba «Venta de mostrador»: dada una factura de venta de mostrador, cuando se anula, entonces sus cargos quedan `DESCARTADO` aunque se pida liberarlos, no se refactura y los productos no vuelven solos al inventario (`test/e2e/anular-factura.e2e-spec.ts`)

### Implementation for User Story 2


**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T019 Cubrir con prueba y código: La anulación es total; las notas crédito parciales quedan para la fase 2 del módulo.
- [x] T020 Cubrir con prueba y código: Refacturar recalcula los impuestos con la tarifa vigente el día de la nueva factura.
- [x] T021 Cubrir con prueba y código: Al anular una venta de mostrador sus cargos quedan descartados siempre y la anulación no devuelve existencias a farmacia; si el cliente devuelve producto, farmacia registra un ajuste (M4-005) con motivo `DEVOLUCION_CLIENTE`.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T022 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T023 Verificar NFR-001 — Atomicidad: nota crédito, cambio de cargos y refacturación ocurren juntos o no ocurren. — Verificado en memoria (e2e con reversión) y con PostgreSQL: «NFR-001» pasa (orquestador, 16-dic).
- [x] T024 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature — SC-001 y SC-002 pasaron con PostgreSQL (orquestador, 16-dic), y cada una falla con su ruptura (ver T015).
- [x] T025 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-014-anular-factura.md` con `docs/test-case-template.md`
- [x] T026 Revisar la marca `// Feature M3-014` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md) — aporta `factura`, `factura_linea`.
- [M3-012 Registrar pago](../../012-registrar-pago/1-functional/registrar_pago.md) — aporta `pago`.
- `cargo` la crea [M3-004 Registrar cargos de la atención](../../004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md) (dependencia indirecta).
- `resolucion_numeracion` la crea [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): al anular una factura de venta de mostrador sus cargos quedan descartados siempre; para corregir la venta se registra una venta nueva. La anulación no devuelve existencias a farmacia: si el cliente devuelve producto se registra un ajuste en M4-005 con motivo devolución de cliente.

### Decisión de diseño (por confirmar con el equipo)

- **Factura anulada en la lista y en la hoja.** Si `estado === 'ANULADA'`, el indicador de pago muestra «Anulada» y la hoja dice «Estado: Anulada». Se conserva la nota crédito. El filtro `estadoPago` sigue consultando el valor almacenado y el filtro `estado` distingue las emitidas de las anuladas.
- **Resultado de la refacturación.** La pantalla muestra el número de la factura nueva sin enlace porque no hay una ruta de detalle para una factura concreta. La relación se consulta en el detalle mediante `notaCredito` y `reemplazaA`.
- **Recarga por conflicto.** Ante `VERSION_EN_CONFLICTO` la pantalla conserva el aviso y vuelve a consultar la factura. Al reiniciarse el formulario se pierde la observación escrita.
- **Tabla `nota_credito`.** Migración `20261224000000_anular_factura`: claves foráneas a `factura` (`factura_id` y `factura_reemplazo_id`) y a `resolucion_numeracion`; `UNIQUE (clinica_id, numero)` y `UNIQUE (clinica_id, factura_id)` (SC-001); CHECK de `motivo`, de `estado_dian` (los mismos valores de `factura`), `total >= 0` y `consecutivo > 0`; `emitida_en` con `now()`; `nota_credito_cude_estado` (`cude` y `estado_dian` nacen juntos con la transmisión) y `nota_credito_reemplazo_distinto` (la factura de reemplazo no es la anulada).
- **Entrada.** `POST /api/facturas/{facturaId}/anulacion` (`ADMIN_CLINICA`, con sede). El cuerpo se valida en el caso de uso (el DTO solo declara los campos con `@Allow()`): `motivo` (uno de cuatro), `observacion` (se recorta y debe quedar de 10 a 500 caracteres contados por puntos de código), `liberarCargos` (booleano, `true` si no viene; `null` o cualquier otro valor da 400), `refacturar` (`{ adquiriente }` con el formato de M3-010; sin `adquiriente` se refactura al tutor, como en M3-010) y `version` (entero desde 1). `refacturar` con `liberarCargos: false` da 400 en `liberarCargos` («Para refacturar se liberan los cargos.»). Los datos del adquiriente que faltan dan 409 `DATOS_ADQUIRIENTE_INCOMPLETOS`, solo cuando lo demás es válido.
- **Orden de reglas y de bloqueos.** Una sola transacción. Antes: la consulta del tutor a M1 si se refactura a `TUTOR`. Dentro: factura `FOR UPDATE` (404, `FACTURA_ANULADA` sea cual sea la versión, `VERSION_EN_CONFLICTO`, `FACTURA_CON_PAGOS`, 400 si es venta de mostrador y se refactura), siembra advisory (solo al refacturar), cargos `ORDER BY id FOR UPDATE`, numeración de la nota crédito y, al emitir la factura nueva, numeración de facturas. No toca la sesión de caja. No actualiza filas existentes de `transmision_documento`: solo inserta la de la nota crédito. Si alguna vez tuviera que actualizarlas, debe bloquear antes la transmisión y después la factura, como el proceso de M3-013 (que actualiza la transmisión y luego el documento).
- **Sede.** La nota crédito guarda la sede activa del administrador; la factura de reemplazo se emite con la sede de la factura anulada, porque la emisión exige que los cargos sean de esa sede.
- **Cargos.** Los liberados quedan `PENDIENTE` con `factura_id = NULL`; los descartados quedan `DESCARTADO` con `factura_id = NULL`, `motivo_descarte = 'Anulación de la factura <número>: <observación>'` y `descartado_por` el administrador. Si los cargos cambiados no son todos los de la factura, la transacción se revierte con `VERSION_EN_CONFLICTO`.
- **Estado de pago.** Al anular se fija `saldo = 0` y `version + 1`; `estado_pago` no se ajusta porque ningún CHECK lo exige.
- **CUDE.** Es la fórmula del CUFE con el número, la fecha y la hora de la nota crédito, los valores y el documento del adquiriente de la factura anulada y, en lugar de la clave técnica, el PIN del software (`FE_PIN_SOFTWARE`, `12345` en local y en las pruebas; el proveedor real queda para la fase 2). Con la facturación electrónica activa crea la transmisión `PENDIENTE` y guarda `cude` y `estado_dian` en la nota; con la inactiva no hace nada. El contenido de una nota crédito lleva `facturaAnulada` (número de la factura que anula); el correo dice «Nota crédito NC-n», «Anula la factura FE-n» y «CUDE …». No exige clave técnica de la numeración.
- **Detalle de la factura.** `GET /api/facturas/{id}` agrega `origen`, `notaCredito` y `reemplazaA` (campos nuevos, sin tocar los anteriores).
- **Pantalla.** `/caja/facturas/:id/anular`, solo `ADMIN_CLINICA`. En una venta de mostrador, «Liberar los cargos» queda desmarcado y deshabilitado, no aparece «Refacturar» y se avisa que los productos no vuelven solos al inventario. Con pagos vigentes se avisa y se deshabilita el botón (el servidor sigue siendo la autoridad). Ante `VERSION_EN_CONFLICTO` se vuelve a leer la factura y se avisa. Las fechas se muestran en la zona de la clínica.
- **Existencias.** La anulación de una venta de mostrador no escribe en el outbox ni consulta a farmacia: el cliente que devuelve producto se corrige con un ajuste de M4-005 (motivo `DEVOLUCION_CLIENTE`).
