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

- [ ] T001 Crear la rama `feature/M3-014-anular-factura` desde `develop`
- [ ] T002 Migración Prisma `<fecha>_anular_factura` con `nota_credito` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera)
- [ ] T003 Registrar en `src/infrastructure/config/facturas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T004 [P] Modelo de dominio en `src/domain/model/facturas/`: `NotaCredito` con sus invariantes (sin NestJS ni Prisma)
- [ ] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `FACTURA_CON_PAGOS` → 409. Reutiliza `FACTURA_NO_ENCONTRADA` (M3-010), `FACTURA_ANULADA` (M3-012), `SIN_RESOLUCION_VIGENTE` (M3-001), `DATOS_ADQUIRIENTE_INCOMPLETOS` (M3-010), `TUTOR_NO_ENCONTRADO` (M3-009)
- [ ] T006 Puerto de entrada `AnularFacturaUseCase` y puertos de salida (acceso a datos de `nota_credito`)
- [ ] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador anula una factura (Prioridad: P1)

**Goal**: Como administrador, quiero anular una factura con error, para corregirla con soporte contable.

**Independent Test**: Se puede anular una factura sin pagos y ver la nota crédito y los cargos de nuevo pendientes.

### Tests for User Story 1

- [ ] T008 [P] [US1] Prueba «Anular»: dada una factura sin pagos, cuando se anula por error en el cobro liberando los cargos, entonces se emite la nota crédito NC-1, la factura queda `ANULADA` y sus cargos vuelven a `PENDIENTE` (`test/e2e/anular-factura.e2e-spec.ts`)
- [ ] T009 [P] [US1] Prueba «Con pagos»: dada una factura con un pago vigente, cuando se intenta anular, entonces se rechaza con `FACTURA_CON_PAGOS` (`test/e2e/anular-factura.e2e-spec.ts`)
- [ ] T010 [P] [US1] Prueba «Ya anulada»: dada una factura `ANULADA`, cuando se intenta anular, entonces se rechaza con `FACTURA_ANULADA` (`test/e2e/anular-factura.e2e-spec.ts`)
- [ ] T011 [P] [US1] Prueba «Sin liberar»: dado un cobro que no debía hacerse, cuando se anula sin liberar los cargos, entonces los cargos quedan `DESCARTADO` (`test/e2e/anular-factura.e2e-spec.ts`)
- [ ] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/facturas/anular-factura.service.spec.ts`)
- [ ] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/facturas/anular-factura.repository.spec.ts`)

### Implementation for User Story 1

- [ ] T014 [US1] `POST /api/facturas/{facturaId}/anulacion` (Anula (y opcionalmente refactura)): controller con `@Roles(ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `FACTURA_NO_ENCONTRADA`, `FACTURA_ANULADA`, `FACTURA_CON_PAGOS`, `SIN_RESOLUCION_VIGENTE`, `DATOS_ADQUIRIENTE_INCOMPLETOS`, `TUTOR_NO_ENCONTRADO`, `PACIENTES_NO_DISPONIBLE`, `VERSION_EN_CONFLICTO`
- [ ] T015 [US1] En la misma transacción: nota crédito con `ConsecutivoService` (`NOTA_CREDITO`), `factura.estado = ANULADA`, `factura_linea.anulada = true` (libera el índice único de cargos), cargos a `PENDIENTE` o `DESCARTADO` (siempre `DESCARTADO` si `factura.origen` es `VENTA_MOSTRADOR`, sin refacturar) y, si se pide, `EmisionFacturaService` para la factura de reemplazo
- [ ] T016 [US1] Pantalla «Anular factura» (`/caja/facturas/:id/anular`) en `frontend/src/pages/facturas/AnularFacturaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador anula y refactura (Prioridad: P2)

**Goal**: Como administrador, quiero anular y emitir la factura correcta en un paso, para corregir datos del adquiriente sin dejar cargos sueltos.

**Independent Test**: Se puede refacturar a otro adquiriente y ver la factura nueva enlazada a la nota crédito.

### Tests for User Story 2

- [ ] T017 [P] [US2] Prueba «Refacturar»: dada una factura a consumidor final, cuando se anula y se refactura a una empresa con NIT, entonces se emiten la nota crédito y una factura nueva con los mismos cargos (`test/e2e/anular-factura.e2e-spec.ts`)
- [ ] T018 [P] [US2] Prueba «Venta de mostrador»: dada una factura de venta de mostrador, cuando se anula, entonces sus cargos quedan `DESCARTADO` aunque se pida liberarlos, no se refactura y los productos no vuelven solos al inventario (`test/e2e/anular-factura.e2e-spec.ts`)

### Implementation for User Story 2


**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T019 Cubrir con prueba y código: La anulación es total; las notas crédito parciales quedan para la fase 2 del módulo.
- [ ] T020 Cubrir con prueba y código: Refacturar recalcula los impuestos con la tarifa vigente el día de la nueva factura.
- [ ] T021 Cubrir con prueba y código: Al anular una venta de mostrador sus cargos quedan descartados siempre y la anulación no devuelve existencias a farmacia; si el cliente devuelve producto, farmacia registra un ajuste (M4-005) con motivo `DEVOLUCION_CLIENTE`.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T022 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [ ] T023 Verificar NFR-001 — Atomicidad: nota crédito, cambio de cargos y refacturación ocurren juntos o no ocurren.
- [ ] T024 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [ ] T025 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-014-anular-factura.md` con `docs/test-case-template.md`
- [ ] T026 Revisar la marca `// Feature M3-014` en todos los archivos y que `npm test` y `npm run lint` pasen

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
