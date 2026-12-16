<!-- Feature M3-011 -->
# Implementation Plan: Abrir y cerrar caja

**Date**: 2026-11-26  
**Spec**: [abrir_y_cerrar_caja.md](../1-functional/abrir_y_cerrar_caja.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `caja` · **Feature**: `M3-011` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

El cajero abre su caja con una base de efectivo al iniciar el turno y la cierra contando el efectivo: el sistema calcula lo esperado (base + pagos en efectivo − devoluciones en efectivo), la diferencia y los totales por medio de pago. Sin caja abierta no se cobra ni se vende.

- Expone 4 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `sesion_caja`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `facturacion`; crea `sesion_caja`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5173)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Todo pago o devolución pertenece a la sesión abierta del cajero que lo registra.  
**Scale/Scope**: 4 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/011-abrir-y-cerrar-caja/
├── 1-functional/abrir_y_cerrar_caja.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-011-abrir-y-cerrar-caja.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── caja/
│   │       └── sesion-caja.ts
│   ├── errors/
│   │   ├── caja-no-abierta.error.ts
│   │   ├── caja-ya-abierta.error.ts
│   │   ├── sesion-caja-no-encontrada.error.ts
│   │   ├── sesion-caja-cerrada.error.ts
│   │   └── valor-invalido.error.ts
│   └── ports/
│       ├── in/
│       │   └── caja/
│       │       └── abrir-y-cerrar-caja.use-case.ts
│       └── out/
│           └── caja/
│               └── sesion-caja.repository.port.ts
├── application/
│   └── services/
│       └── caja/
│           └── abrir-y-cerrar-caja.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── caja/
    │   │           └── abrir-y-cerrar-caja.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── caja/
    │               └── prisma-sesion-caja.repository.ts
    └── config/
        └── caja.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_abrir_y_cerrar_caja/
        └── migration.sql

test/
├── unit/
│   └── caja/
│       └── abrir-y-cerrar-caja.service.spec.ts
├── e2e/
│   └── abrir-y-cerrar-caja.e2e-spec.ts
└── integration/
    └── caja/
        └── abrir-y-cerrar-caja.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── caja/
            └── AbrirYCerrarCajaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M3-011`.

## Modelo de datos

### `sesion_caja` — Apertura y cierre de caja

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id, sede_id | uuid |  |
| cajero_id, cajero_nombre |  | Del token; UNIQUE parcial (cajero_id) si `ABIERTA` |
| estado | text | `ABIERTA` \| `CERRADA` |
| abierta_en, base_inicial |  | base >= 0 |
| cerrada_en, efectivo_contado, efectivo_esperado, diferencia, observaciones |  | Al cerrar |
| version | int |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/cajas/sesiones` | CAJERO | Sí |
| `GET /api/cajas/sesiones/actual` | CAJERO | No |
| `POST /api/cajas/sesiones/{sesionCajaId}/cierre` | CAJERO | No |
| `GET /api/cajas/sesiones` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/cajas/sesiones` — Abre la caja

**Roles**: `CAJERO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| baseInicial | decimal | Sí | >= 0 |

**Respuesta**: 201 `{ sesionCajaId, abiertaEn }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 400 | `VALOR_INVALIDO` | El valor debe ser un decimal >= 0 (o > 0 en un pago) con máximo 2 decimales. |
| 409 | `CAJA_YA_ABIERTA` | El usuario ya tiene una caja abierta. |

### `GET /api/cajas/sesiones/actual` — Mi caja abierta

**Roles**: `CAJERO` · **Historia**: US1

**Respuesta**: 200 con pagos y totales por medio; sin caja abierta, 409 `CAJA_NO_ABIERTA` (decisión 5 de las Notes)

| HTTP | codigoError | Cuándo |
|---|---|---|
| 409 | `CAJA_NO_ABIERTA` | El usuario no tiene una caja abierta en la sede. |

### `POST /api/cajas/sesiones/{sesionCajaId}/cierre` — Cierra la caja

**Roles**: `CAJERO` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| efectivoContado | decimal | Sí | >= 0 |
| observaciones | string | No |  |
| version | int | Sí |  |

**Respuesta**: 200 `{ efectivoEsperado, efectivoContado, diferencia, totalesPorMedio }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `SESION_CAJA_NO_ENCONTRADA` | La sesión de caja no existe. |
| 409 | `SESION_CAJA_CERRADA` | La sesión de caja ya está cerrada. |
| 400 | `VALOR_INVALIDO` | El valor debe ser un decimal >= 0 (o > 0 en un pago) con máximo 2 decimales. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `GET /api/cajas/sesiones` — Arqueos

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| desde, hasta, sedeId, cajeroId, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CAJA_NO_ABIERTA` | 409 | El usuario no tiene una caja abierta en la sede. |
| `CAJA_YA_ABIERTA` | 409 | El usuario ya tiene una caja abierta. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `PROHIBIDO` | 403 | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| `SESION_CAJA_CERRADA` | 409 | La sesión de caja ya está cerrada. |
| `SESION_CAJA_NO_ENCONTRADA` | 404 | La sesión de caja no existe. |
| `VALOR_INVALIDO` | 400 | El valor debe ser un decimal >= 0 (o > 0 en un pago) con máximo 2 decimales. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-011-abrir-y-cerrar-caja` desde `develop` — Rama a cargo de Jorge.
- [x] T002 Migración Prisma `<fecha>_abrir_y_cerrar_caja` con `sesion_caja` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) — Verificado por el orquestador el 15-dic-2026: se aplica desde cero con `prisma migrate deploy` (7 migraciones) y `prisma migrate diff` queda vacío.
- [x] T003 Registrar en `src/infrastructure/config/caja.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/caja/`: `SesionCaja` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `CAJA_NO_ABIERTA` → 409, `CAJA_YA_ABIERTA` → 409, `SESION_CAJA_NO_ENCONTRADA` → 404, `SESION_CAJA_CERRADA` → 409, `VALOR_INVALIDO` → 400
- [x] T006 Puerto de entrada `AbrirYCerrarCajaUseCase` y puertos de salida (acceso a datos de `sesion_caja`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: el aislamiento entre clínicas pasa en apertura, caja actual, cierre y arqueos.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El cajero abre y cierra su caja (Prioridad: P1)

**Goal**: Como cajero, quiero abrir mi caja con una base y cerrarla con el conteo, para responder por el dinero de mi turno.

**Independent Test**: Se puede abrir caja, registrar un pago en efectivo y cerrar viendo la diferencia.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Abrir»: dado un cajero sin caja abierta, cuando abre con base 100.000, entonces queda una sesión `ABIERTA` a su nombre en la sede (`test/e2e/abrir-y-cerrar-caja.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Doble apertura»: dada una caja abierta, cuando intenta abrir otra, entonces se rechaza con `CAJA_YA_ABIERTA` (`test/e2e/abrir-y-cerrar-caja.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Cerrar»: dado base 100.000 y pagos en efectivo por 250.000, cuando cuenta 345.000, entonces esperado 350.000, diferencia −5.000, y la sesión queda `CERRADA` (`test/e2e/abrir-y-cerrar-caja.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Cerrada»: dada una sesión cerrada, cuando se intenta cerrar otra vez, entonces se rechaza con `SESION_CAJA_CERRADA` (`test/e2e/abrir-y-cerrar-caja.e2e-spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/caja/abrir-y-cerrar-caja.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/caja/abrir-y-cerrar-caja.repository.spec.ts`) — Verificado por el orquestador el 15-dic-2026: integración de caja con PostgreSQL, en verde dentro de 95 de 95.

### Implementation for User Story 1

- [x] T014 [US1] `POST /api/cajas/sesiones` (Abre la caja): controller con `@Roles(CAJERO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `VALOR_INVALIDO`, `CAJA_YA_ABIERTA`
- [x] T015 [US1] `GET /api/cajas/sesiones/actual` (Mi caja abierta): controller con `@Roles(CAJERO)` → caso de uso → acceso a datos — errores: `CAJA_NO_ABIERTA`
- [x] T016 [US1] `POST /api/cajas/sesiones/{sesionCajaId}/cierre` (Cierra la caja): controller con `@Roles(CAJERO)` → caso de uso → acceso a datos — errores: `SESION_CAJA_NO_ENCONTRADA`, `SESION_CAJA_CERRADA`, `VALOR_INVALIDO`, `PROHIBIDO`, `VERSION_EN_CONFLICTO`
- [x] T017 [US1] Puerto `PagosDeSesionPort` con adaptador que responde "sin pagos"; M3-012 lo reemplaza por el adaptador sobre `pago`
- [x] T018 [US1] Pantalla «Mi caja» (`/caja`) en `frontend/src/pages/caja/AbrirYCerrarCajaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica — Verificado por el orquestador el 15-dic-2026: Vitest 85 de 85 y `vite build` correctos.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador revisa los arqueos (Prioridad: P2)

**Goal**: Como administrador, quiero ver los cierres de caja con sus diferencias, para controlar el efectivo.

**Independent Test**: Se puede consultar los cierres de una semana.

### Tests for User Story 2

- [x] T019 [P] [US2] Prueba «Arqueos»: dado cierres de la semana, cuando se consultan, entonces se listan cajero, sede, base, esperado, contado, diferencia y totales por medio (`test/e2e/abrir-y-cerrar-caja.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T020 [US2] `GET /api/cajas/sesiones` (Arqueos): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T021 Cubrir con prueba y código: Un cajero tiene como máximo una caja abierta; una sede puede tener varias cajas abiertas (varios cajeros).
- [x] T022 Cubrir con prueba y código: Una caja abierta de días anteriores se puede cerrar normalmente; la pantalla la resalta. — Verificado por el orquestador el 15-dic-2026: el aviso de caja de días anteriores pasa en Vitest.
- [x] T023 Cubrir con prueba y código: Si las devoluciones en efectivo superan lo cobrado, el efectivo esperado puede quedar en negativo: se permite y el arqueo lo muestra tal cual.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T024 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T025 Verificar NFR-001 — Concurrencia: un cajero no puede tener dos cajas abiertas aunque las abra desde dos pantallas a la vez. — *técnico*: índice único parcial por cajero en sesiones abiertas — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: dos aperturas simultáneas dejan una sola caja abierta; sin el índice parcial la prueba falla (ruptura restaurada).
- [x] T026 Medir los criterios de éxito SC-001 con las pruebas de esta feature — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: el CHECK de SC-001 rechaza una sesión cerrada sin arqueo.
- [x] T027 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-011-abrir-y-cerrar-caja.md` con `docs/test-case-template.md`
- [x] T028 Revisar la marca `// Feature M3-011` en todos los archivos y que `npm test` y `npm run lint` pasen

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

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.

### Decisiones de Orquestación para M3-011

1. **Decisión de diseño (por confirmar con el equipo)**. La migración `20261219000000_abrir_y_cerrar_caja` guarda clínica, sede, usuario y nombre del token. La sesión empieza ABIERTA con hora de PostgreSQL y versión 1. Base y contado son no negativos. Esperado y diferencia admiten negativos. Los cuatro importes son numeric(12,2). El cierre exige hora, contado, esperado, diferencia y totales JSONB en conjunto. Se indexan clínica y apertura. El índice único parcial cubre clínica y cajero con estado ABIERTA en cualquier sede.
2. **Decisión de diseño (por confirmar con el equipo)**. EFECTIVO, TARJETA_DEBITO, TARJETA_CREDITO y TRANSFERENCIA siempre incluyen pagos, devoluciones y neto con dos decimales como texto.
3. **Decisión de diseño (por confirmar con el equipo)**. `PagosDeSesionPort.resumen(clinicaId, sesionCajaId, tx?)` devuelve pagos y totalesPorMedio. Hasta M3-012 el adaptador entrega la lista vacía y ceros. El esperado suma a la base los pagos en efectivo y resta las devoluciones en efectivo con decimal.js.
4. **Decisión de diseño (por confirmar con el equipo)**. Para abrir se exige CAJERO y sede. La falta de texto da DATOS_INVALIDOS y un decimal fuera de 0 a 9999999999.99 o de más de dos decimales da VALOR_INVALIDO. INSERT con ON CONFLICT parcial y DO NOTHING RETURNING devuelve 201 con sesionCajaId y abiertaEn o 409 CAJA_YA_ABIERTA.
5. **Decisión de diseño (por confirmar con el equipo)**. La sesión actual del CAJERO se busca en toda la clínica. Sin sesión prevalece 409 CAJA_NO_ABIERTA sobre el 404 del resumen. Se devuelven identificador de sesión, sedeId, cajeroNombre, estado, abiertaEn, baseInicial, version, pagos, totalesPorMedio, efectivoEsperado y deDiasAnteriores según reloj y día local de la clínica.
6. **Decisión de diseño (por confirmar con el equipo)**. Cierra el CAJERO sin sede. El contado sigue las reglas de la base, la versión es un entero positivo obligatorio y las observaciones opcionales admiten 500 caracteres tras recortar. La validación de entrada (400) precede al 404, al 403 de titularidad y a los 409. En la transacción se valida el UUID, se bloquea por clínica e id con FOR UPDATE y se comprueban existencia, titularidad, estado y versión en ese orden. Se admite un turno anterior. Con el mismo tx se resumen pagos y se congela el arqueo con hora de PostgreSQL y versión incrementada. El 200 devuelve esperado, contado, diferencia de contado menos esperado y totales.
7. **Decisión de diseño (por confirmar con el equipo)**. ADMIN_CLINICA consulta todas las sesiones sin sede activa. Desde y hasta incluyen los días locales de apertura. Sede y cajero se filtran por UUID. Se pagina por apertura descendente, con identidad del cajero y sede, estado, horas, base, esperado, contado, diferencia, totales y observaciones. Los campos del arqueo abierto son nulos.
8. **Decisión de diseño (por confirmar con el equipo)**. «Mi caja» en `/caja` usa la sede activa para abrir, avisa si falta, muestra movimientos, totales, esperado y turnos anteriores, pide contado y observaciones, presenta el arqueo y vuelve a consultar ante conflicto de versión. «Arqueos de caja» en `/caja/arqueos` permite al administrador filtrar por días, sede y cajero y usa las sedes de M0. Ambas rutas tienen entrada en el menú según el rol y pruebas Vitest.
