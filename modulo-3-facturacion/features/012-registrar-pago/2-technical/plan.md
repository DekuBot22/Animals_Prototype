<!-- Feature M3-012 -->
# Implementation Plan: Registrar pago

**Date**: 2026-11-26  
**Spec**: [registrar_pago.md](../1-functional/registrar_pago.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `caja` · **Feature**: `M3-012` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md), [M3-011 Abrir y cerrar caja](../../011-abrir-y-cerrar-caja/1-functional/abrir_y_cerrar_caja.md)  

## Summary

El cajero registra uno o varios pagos de una factura (efectivo con cálculo del cambio, tarjeta o transferencia) en su caja abierta, hasta saldarla. También registra la devolución de un pago, que se descuenta de su caja.

- Expone 3 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `pago`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `facturacion`; crea `pago`; usa `factura`, `sesion_caja`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5173)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Sin caja abierta no se cobra. Los pagos son inmutables.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/012-registrar-pago/
├── 1-functional/registrar_pago.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-012-registrar-pago.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── caja/
│   │       ├── pago.ts
│   │       └── devolucion.ts
│   ├── errors/
│   │   ├── factura-anulada.error.ts
│   │   ├── pago-excede-saldo.error.ts
│   │   ├── efectivo-insuficiente.error.ts
│   │   ├── referencia-requerida.error.ts
│   │   ├── pago-no-encontrado.error.ts
│   │   └── pago-ya-devuelto.error.ts
│   └── ports/
│       ├── in/
│       │   └── caja/
│       │       └── registrar-pago.use-case.ts
│       └── out/
│           └── caja/
│               └── pago.repository.port.ts
├── application/
│   └── services/
│       └── caja/
│           └── registrar-pago.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── caja/
    │   │           └── registrar-pago.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── caja/
    │               └── prisma-pago.repository.ts
    └── config/
        └── caja.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_registrar_pago/
        └── migration.sql

test/
├── unit/
│   └── caja/
│       └── registrar-pago.service.spec.ts
├── e2e/
│   └── registrar-pago.e2e-spec.ts
└── integration/
    └── caja/
        └── registrar-pago.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── caja/
            └── RegistrarPagoPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M3-012`.

## Modelo de datos

### `pago` — Pagos y devoluciones

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id, sede_id | uuid |  |
| factura_id | uuid | FK |
| sesion_caja_id | uuid | FK |
| tipo | text | `PAGO` \| `DEVOLUCION` |
| medio | text | `EFECTIVO` \| `TARJETA_DEBITO` \| `TARJETA_CREDITO` \| `TRANSFERENCIA` |
| valor | numeric(12,2) | > 0 |
| referencia | text | Obligatoria salvo en efectivo |
| recibido, cambio | numeric(12,2) | Solo efectivo |
| pago_original_id | uuid | En una devolución; UNIQUE |
| motivo | text | En una devolución |
| registrado_por, registrado_en |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `factura` (de M3-010), `sesion_caja` (de M3-011)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/facturas/{facturaId}/pagos` | CAJERO | Sí |
| `GET /api/facturas/{facturaId}/pagos` | CAJERO, ADMIN_CLINICA | No |
| `POST /api/pagos/{pagoId}/devolucion` | CAJERO | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/facturas/{facturaId}/pagos` — Registra un pago

**Roles**: `CAJERO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| medio | enum | Sí |  |
| valor | decimal | Sí | > 0 |
| referencia | string | Si no es EFECTIVO |  |
| recibido | decimal | Si es EFECTIVO | >= valor |

**Respuesta**: 201 `{ pagoId, saldo, estadoPago, cambio }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `FACTURA_NO_ENCONTRADA` | La factura no existe en la clínica. |
| 409 | `FACTURA_ANULADA` | La factura está anulada. |
| 409 | `CAJA_NO_ABIERTA` | El usuario no tiene una caja abierta en la sede. |
| 400 | `VALOR_INVALIDO` | El valor debe ser un decimal >= 0 (o > 0 en un pago) con máximo 2 decimales. |
| 409 | `PAGO_EXCEDE_SALDO` | El pago supera el saldo de la factura. |
| 400 | `EFECTIVO_INSUFICIENTE` | El efectivo recibido es menor que el valor del pago. |
| 400 | `REFERENCIA_REQUERIDA` | Los pagos con tarjeta o transferencia necesitan referencia. |

### `GET /api/facturas/{facturaId}/pagos` — Pagos de una factura

**Roles**: `CAJERO`, `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 `{ items }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `FACTURA_NO_ENCONTRADA` | La factura no existe en la clínica. |

### `POST /api/pagos/{pagoId}/devolucion` — Devuelve un pago

**Roles**: `CAJERO` · requiere `X-Sede-Id` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| motivo | string | Sí | 10 a 500 caracteres |

**Respuesta**: 201 `{ devolucionId, saldo, estadoPago }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `PAGO_NO_ENCONTRADO` | El pago no existe. |
| 409 | `PAGO_YA_DEVUELTO` | El pago ya fue devuelto. |
| 409 | `CAJA_NO_ABIERTA` | El usuario no tiene una caja abierta en la sede. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CAJA_NO_ABIERTA` | 409 | El usuario no tiene una caja abierta en la sede. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `EFECTIVO_INSUFICIENTE` | 400 | El efectivo recibido es menor que el valor del pago. |
| `FACTURA_ANULADA` | 409 | La factura está anulada. |
| `FACTURA_NO_ENCONTRADA` | 404 | La factura no existe en la clínica. |
| `PAGO_EXCEDE_SALDO` | 409 | El pago supera el saldo de la factura. |
| `PAGO_NO_ENCONTRADO` | 404 | El pago no existe. |
| `PAGO_YA_DEVUELTO` | 409 | El pago ya fue devuelto. |
| `REFERENCIA_REQUERIDA` | 400 | Los pagos con tarjeta o transferencia necesitan referencia. |
| `VALOR_INVALIDO` | 400 | El valor debe ser un decimal >= 0 (o > 0 en un pago) con máximo 2 decimales. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-012-registrar-pago` desde `develop` — Rama a cargo de Jorge.
- [x] T002 Migración Prisma `<fecha>_registrar_pago` con `pago` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) — Verificado por el orquestador el 15-dic-2026: la migración se aplica desde cero con las otras 8 y `prisma migrate diff` contra el esquema sale vacío. Sin `UNIQUE (clinica_id, pago_original_id)` fallan 7 pruebas de integración, entre ellas «el índice único protege incluso si se omite la lectura de la devolución»; restaurada con el mismo SHA-256.
- [x] T003 Registrar en `src/infrastructure/config/caja.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/caja/`: `Pago`, `Devolucion` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `FACTURA_ANULADA` → 409, `PAGO_EXCEDE_SALDO` → 409, `EFECTIVO_INSUFICIENTE` → 400, `REFERENCIA_REQUERIDA` → 400, `PAGO_NO_ENCONTRADO` → 404, `PAGO_YA_DEVUELTO` → 409. Reutiliza `FACTURA_NO_ENCONTRADA` (M3-010), `CAJA_NO_ABIERTA` (M3-011), `VALOR_INVALIDO` (M3-011)
- [x] T006 Puerto de entrada `RegistrarPagoUseCase` y puertos de salida (acceso a datos de `pago`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «aislamiento entre clínicas en lectura, pago y devolución» pasa.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El cajero cobra una factura (Prioridad: P1)

**Goal**: Como cajero, quiero registrar el pago de una factura, para dejarla saldada y cuadrar mi caja.

**Independent Test**: Se puede pagar la factura del ejemplo con dos medios y verla `PAGADA`.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Pago total»: dada una factura de 89.400, cuando se paga en efectivo recibiendo 100.000, entonces queda `PAGADA` y se informa un cambio de 10.600 (`test/e2e/registrar-pago.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Pago mixto»: dada una factura de 89.400, cuando se pagan 50.000 con tarjeta y 39.400 en efectivo, entonces queda `PARCIAL` tras el primero y `PAGADA` tras el segundo (`test/e2e/registrar-pago.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Excede saldo»: dado un saldo de 39.400, cuando se intenta pagar 50.000 con tarjeta, entonces se rechaza con `PAGO_EXCEDE_SALDO` (`test/e2e/registrar-pago.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Sin referencia»: dado un pago con tarjeta, cuando se envía sin referencia, entonces se rechaza con `REFERENCIA_REQUERIDA` (`test/e2e/registrar-pago.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Anulada»: dada una factura `ANULADA`, cuando se intenta pagar, entonces se rechaza con `FACTURA_ANULADA` (`test/e2e/registrar-pago.e2e-spec.ts`)
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/caja/registrar-pago.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/caja/registrar-pago.repository.spec.ts`) — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: las 8 pruebas de `registrar-pago.repository.spec.ts` pasan (108 de 108 en el módulo).

### Implementation for User Story 1

- [x] T015 [US1] `POST /api/facturas/{facturaId}/pagos` (Registra un pago): controller con `@Roles(CAJERO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `FACTURA_NO_ENCONTRADA`, `FACTURA_ANULADA`, `CAJA_NO_ABIERTA`, `VALOR_INVALIDO`, `PAGO_EXCEDE_SALDO`, `EFECTIVO_INSUFICIENTE`, `REFERENCIA_REQUERIDA`
- [x] T016 [US1] `GET /api/facturas/{facturaId}/pagos` (Pagos de una factura): controller con `@Roles(CAJERO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `FACTURA_NO_ENCONTRADA`
- [x] T017 [US1] Adaptador de `PagosDeSesionPort` sobre `pago` (reemplaza el de M3-011) para el arqueo — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «Cerrar» con pagos reales y «la devolución afecta solo al arqueo de quien la hizo» pasan.
- [x] T018 [US1] Pantalla «Cobrar factura» (`/caja/facturas/:id/pago`) en `frontend/src/pages/caja/RegistrarPagoPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica — Verificado por el orquestador el 15-dic-2026: `vite build` y Vitest pasan (16 archivos, 108 pruebas), con las pruebas de la pantalla.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El cajero devuelve un pago (Prioridad: P2)

**Goal**: Como cajero, quiero registrar la devolución de un pago, para poder anular una factura cobrada o corregir un error.

**Independent Test**: Se puede devolver un pago y ver el saldo de nuevo pendiente.

### Tests for User Story 2

- [x] T019 [P] [US2] Prueba «Devolución»: dado un pago en efectivo de 89.400, cuando se devuelve con motivo, entonces se registra una devolución en mi caja y la factura vuelve a `PENDIENTE` (`test/e2e/registrar-pago.e2e-spec.ts`)
- [x] T020 [P] [US2] Prueba «Doble devolución»: dado un pago ya devuelto, cuando se intenta devolver otra vez, entonces se rechaza con `PAGO_YA_DEVUELTO` (`test/e2e/registrar-pago.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T021 [US2] `POST /api/pagos/{pagoId}/devolucion` (Devuelve un pago): controller con `@Roles(CAJERO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `PAGO_NO_ENCONTRADO`, `PAGO_YA_DEVUELTO`, `CAJA_NO_ABIERTA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T022 Cubrir con prueba y código: El cambio solo existe en efectivo.
- [x] T023 Cubrir con prueba y código: Un pago no se edita ni se borra: se devuelve.
- [x] T024 Cubrir con prueba y código: La devolución se registra en la caja abierta de quien la hace, con el mismo medio del pago original.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T025 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T026 Verificar NFR-001 — Concurrencia: dos cobros simultáneos de la misma factura no pueden dejarla con pagos mayores que su total. — *técnico*: la factura se bloquea con `FOR UPDATE` al registrar un pago — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «NFR-001 y SC-001 dos cobros del saldo completo» pasa; sin el `FOR UPDATE` de la factura falla, y se restauró con el mismo SHA-256.
- [x] T027 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: SC-001 en «NFR-001 y SC-001 dos cobros del saldo completo» y SC-002 en «dos devoluciones simultáneas y SC-002 cada movimiento tiene sesión».
- [x] T028 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-012-registrar-pago.md` con `docs/test-case-template.md`
- [x] T029 Revisar la marca `// Feature M3-012` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md) — aporta `factura`.
- [M3-011 Abrir y cerrar caja](../../011-abrir-y-cerrar-caja/1-functional/abrir_y_cerrar_caja.md) — aporta `sesion_caja`.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.

### Decisión de diseño (por confirmar con el equipo)

1. **Persistencia.** La migración `20261221000000_registrar_pago` crea `pago` con fecha de PostgreSQL, claves a factura, sesión obligatoria y pago original, acciones NoAction y nombres explícitos en Prisma. El par clínica y original es único. Hay índices por clínica con factura y sesión. Se comprueban tipo, medio, valor positivo, referencia para pagos no efectivos, recibido y cambio solo para pagos en efectivo, cambio igual a recibido menos valor, y original y motivo solo para devoluciones.
2. **Cobro.** Se valida medio y valor textual antes de la caja. Un decimal inválido, cero o superior a 9999999999.99 produce VALOR_INVALIDO. La referencia se recorta y admite 100 caracteres, con REFERENCIA_REQUERIDA si falta fuera de efectivo. En efectivo se exige recibido, con EFECTIVO_INSUFICIENTE si no alcanza. Se ignora el campo ajeno al medio. En la transacción se bloquea la caja abierta de la sede con FOR SHARE y la factura de la clínica con FOR UPDATE, incluso si procede de otra sede. Se rechazan la factura ausente o inválida, la anulada y el exceso de saldo, en ese orden. Se inserta en la sesión activa, se resta el valor, se incrementa la versión y se recalcula el estado. El 201 incluye cambio textual solo en efectivo y null en los demás medios.
3. **Devolución.** Se recorta el motivo de 10 a 500 caracteres. Se bloquea la caja actual, se busca un PAGO de la clínica, se bloquea su factura y se comprueba la devolución previa. Un identificador inválido, ausente o de devolución da PAGO_NO_ENCONTRADO. La lectura y el conflicto único dan PAGO_YA_DEVUELTO. Se inserta el reverso en la sesión de quien devuelve con medio y valor originales, sin referencia, recibido ni cambio. Se repone el saldo, se incrementa la versión y se responde 201. El original permanece inmutable. Saldo cero significa PAGADA, saldo igual al total PENDIENTE y el resto PARCIAL.
4. **Historial.** CAJERO y ADMIN_CLINICA pueden consultar sin sede. Se valida la factura en la clínica y se ordena por registrado_en e id. Cada elemento contiene pagoId, tipo, medio, valor, referencia, recibido, cambio, pagoOriginalId, motivo, devuelto, sedeId, sesionCajaId, registradoPor y registradoEn. El detalle de M3-010 incluye la misma lista.
5. **Arqueo.** El adaptador de pagos de sesión usa la transacción del cierre y calcula pagos, devoluciones y neto por medio. Si el esperado o la diferencia exceden numeric(12,2), responde 400 DATOS_INVALIDOS en efectivoContado con «El arqueo excede el importe máximo permitido.» antes de escribir.
6. **Interfaz.** Solo CAJERO accede a `/caja/facturas/:id/pago`, sin opción de menú. Se llega desde venta o desde «Cobrar» en una factura EMITIDA con saldo positivo. Se muestran número, total, saldo, estado e historial. El formulario propone el saldo y pide referencia o recibido según el medio. Se calcula el cambio con decimal.js. Se informa el saldo resultante y si quedó pagada. La devolución pide motivo en una ventana. Sin apertura se enlaza a «Mi caja». Ante exceso, devolución duplicada o conflicto de versión se conserva el aviso y se recarga la factura.
