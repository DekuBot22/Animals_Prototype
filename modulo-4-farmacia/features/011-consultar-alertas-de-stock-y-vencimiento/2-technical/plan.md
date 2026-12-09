<!-- Feature M4-011 -->
# Implementation Plan: Consultar alertas de stock y vencimiento

**Date**: 2026-11-26  
**Spec**: [consultar_alertas_de_stock_y_vencimiento.md](../1-functional/consultar_alertas_de_stock_y_vencimiento.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `inventario` · **Feature**: `M4-011` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 3  
**Depende de**: [M4-004 Consultar existencias y kardex](../../004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md), [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md)  

## Summary

El auxiliar ve las alertas de su sede: productos bajo el mínimo, lotes con existencia negativa, lotes por vencer (según los días configurados) y lotes vencidos con existencia. Las alertas se calculan en el momento a partir de existencias y lotes; desde aquí se ajusta (M4-005) o se pide una orden (M4-012).

- Expone 4 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `configuracion_alertas`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `farmacia`; crea `configuracion_alertas`; usa `lote`, `producto`, `producto_sede`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5174)  
**Performance Goals**: Rendimiento: las alertas se calculan y se muestran de forma ágil aunque el catálogo sea grande. — *técnico*: p95 < 400 ms con 3.000 productos.  
**Constraints**: Las alertas usan la fecha local de la clínica.  
**Scale/Scope**: 4 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/011-consultar-alertas-de-stock-y-vencimiento/
├── 1-functional/consultar_alertas_de_stock_y_vencimiento.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-011-consultar-alertas-de-stock-y-vencimiento.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── inventario/
│   │       └── alerta.ts
│   └── ports/
│       ├── in/
│       │   └── inventario/
│       │       └── consultar-alertas-de-stock-y-vencimiento.use-case.ts
│       └── out/
│           └── inventario/
│               └── configuracion-alertas.repository.port.ts
├── application/
│   └── services/
│       └── inventario/
│           └── consultar-alertas-de-stock-y-vencimiento.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── inventario/
    │   │           └── consultar-alertas-de-stock-y-vencimiento.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── inventario/
    │               └── prisma-configuracion-alertas.repository.ts
    └── config/
        └── inventario.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_consultar_alertas_de_stock_y_vencimiento/
        └── migration.sql

test/
├── unit/
│   └── inventario/
│       └── consultar-alertas-de-stock-y-vencimiento.service.spec.ts
├── e2e/
│   └── consultar-alertas-de-stock-y-vencimiento.e2e-spec.ts
└── integration/
    └── inventario/
        └── consultar-alertas-de-stock-y-vencimiento.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── inventario/
            └── ConsultarAlertasDeStockYVencimientoPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M4-011`.

## Modelo de datos

### `configuracion_alertas` — Parámetros de las alertas

| Columna | Tipo | Regla |
|---|---|---|
| clinica_id | uuid | PK |
| dias_aviso_vencimiento | int | 1 a 365; por defecto 60 |
| version | int |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `lote` (de M4-003), `producto` (de M4-002), `producto_sede` (de M4-002)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/alertas` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `GET /api/alertas/resumen` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `GET /admin/configuracion-alertas` | ADMIN_CLINICA | No |
| `PUT /admin/configuracion-alertas` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/alertas` — Alertas de la sede

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| tipo | query | No | `STOCK_BAJO` \| `EXISTENCIA_NEGATIVA` \| `POR_VENCER` \| `VENCIDO` |

**Respuesta**: 200 `{ items: [ { tipo, producto, lote?, cantidad, stockMinimo?, fechaVencimiento?, diasParaVencer? } ] }`

### `GET /api/alertas/resumen` — Conteo por tipo

**Roles**: `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

**Respuesta**: 200 `{ STOCK_BAJO, EXISTENCIA_NEGATIVA, POR_VENCER, VENCIDO }`

### `GET /admin/configuracion-alertas` — Días de aviso

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 `{ diasAvisoVencimiento, version }`

### `PUT /admin/configuracion-alertas` — Cambia los días de aviso

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| diasAvisoVencimiento | int | Sí | 1 a 365 |
| version | int | Si ya existe |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-011-consultar-alertas-de-stock-y-vencimiento` desde `develop` (gestión de Jorge).
- [x] T002 Migración Prisma `<fecha>_consultar_alertas_de_stock_y_vencimiento` con `configuracion_alertas` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/consultar-alertas-de-stock-y-vencimiento.repository.spec.ts` («configuración: crea con versión 1, rechaza la creación repetida (carrera), actualiza solo con la versión actual y respeta el CHECK de 1 a 365»).
- [x] T003 Registrar en `src/infrastructure/config/inventario.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/inventario/`: `Alerta` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 Puerto de entrada `ConsultarAlertasDeStockYVencimientoUseCase` y puertos de salida (acceso a datos de `configuracion_alertas`)
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/consultar-alertas-de-stock-y-vencimiento.repository.spec.ts` («T006 aislamiento: lotes, mínimos y productos de otra clínica o de otra sede no generan alertas»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El auxiliar atiende las alertas (Prioridad: P1)

**Goal**: Como auxiliar de farmacia, quiero ver qué falta, qué está negativo y qué se vence, para actuar antes de que sea un problema.

**Independent Test**: Se puede bajar una existencia del mínimo y ver la alerta.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Bajo mínimo»: dado amoxicilina con mínimo 50 y existencia disponible 30, cuando se consultan las alertas, entonces aparece `STOCK_BAJO` con 30 de 50 (`test/e2e/consultar-alertas-de-stock-y-vencimiento.e2e-spec.ts`)
- [x] T008 [P] [US1] Prueba «Negativo»: dado el lote técnico en −2, cuando se consultan, entonces aparece `EXISTENCIA_NEGATIVA` (`test/e2e/consultar-alertas-de-stock-y-vencimiento.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Por vencer»: dado un lote que vence en 40 días y aviso a 60 días, cuando se consultan, entonces aparece `POR_VENCER` con 40 días (`test/e2e/consultar-alertas-de-stock-y-vencimiento.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Vencido»: dado un lote vencido con 5 unidades, cuando se consultan, entonces aparece `VENCIDO` con la acción de dar de baja (`test/e2e/consultar-alertas-de-stock-y-vencimiento.e2e-spec.ts`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/inventario/consultar-alertas-de-stock-y-vencimiento.service.spec.ts`)
- [x] T012 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/inventario/consultar-alertas-de-stock-y-vencimiento.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («T006 aislamiento: lotes, mínimos y productos de otra clínica o de otra sede no generan alertas», «configuración: crea con versión 1, rechaza la creación repetida (carrera), actualiza solo con la versión actual y respeta el CHECK de 1 a 365», «escenario «Días» de punta a punta: 60 → 90 con la configuración en la base»).

### Implementation for User Story 1

- [x] T013 [US1] `GET /api/alertas` (Alertas de la sede): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos
- [x] T014 [US1] `GET /api/alertas/resumen` (Conteo por tipo): controller con `@Roles(AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos
- [x] T015 [US1] Pantalla «Alertas» (`/inventario/alertas`) en `frontend/src/pages/inventario/ConsultarAlertasDeStockYVencimientoPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador ajusta los días de aviso (Prioridad: P3)

**Goal**: Como administrador, quiero definir con cuántos días de anticipación se avisa un vencimiento, para ajustarlo a la rotación de la clínica.

**Independent Test**: Se puede cambiar a 90 días y ver más lotes por vencer.

### Tests for User Story 2

- [x] T016 [P] [US2] Prueba «Días»: dado aviso a 60 días, cuando se cambia a 90, entonces los lotes que vencen en 61 a 90 días aparecen como `POR_VENCER` (`test/e2e/consultar-alertas-de-stock-y-vencimiento.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T017 [US2] `GET /admin/configuracion-alertas` (Días de aviso): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T018 [US2] `PUT /admin/configuracion-alertas` (Cambia los días de aviso): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `VERSION_EN_CONFLICTO`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T019 Cubrir con prueba y código: Las alertas no se guardan: desaparecen solas cuando se corrige su causa.
- [x] T020 Cubrir con prueba y código: El indicador del menú muestra el total de alertas de la sede.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T021 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T022 Verificar NFR-001 — Rendimiento: las alertas se calculan y se muestran de forma ágil aunque el catálogo sea grande. — *técnico*: p95 < 400 ms con 3.000 productos. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/inventario/consultar-alertas-de-stock-y-vencimiento.repository.spec.ts` («NFR-001: con 3.000 productos (la mitad con mínimo) y 6.000 lotes, las alertas y el resumen responden con p95 < 400 ms»).
- [x] T023 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T024 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-011-consultar-alertas-de-stock-y-vencimiento.md` con `docs/test-case-template.md`
- [x] T025 Revisar la marca `// Feature M4-011` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P3)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M4-004 Consultar existencias y kardex](../../004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md).
- [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md) — aporta `producto`, `producto_sede`.
- `lote` la crea [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo)**. «Por vencer» exige lote no técnico y saldo positivo e incluye el día de hoy y el último día de aviso. Muestra 0 días si vence hoy. «Vencido» exige saldo positivo y fecha anterior a hoy. El dominio usa el mismo criterio que M4-006, M4-009 y M4-010 y la fecha local calculada con el reloj inyectado.
- **Decisión de diseño (por confirmar con el equipo)**. La existencia negativa abarca todo lote con saldo menor que cero, también `SIN-LOTE`. El stock bajo se limita a productos activos con mínimo positivo y reutiliza el cálculo de existencia disponible compartido por M4-004 y M4-006.
- **Decisión de diseño (por confirmar con el equipo)**. Los candidatos se filtran en PostgreSQL por clínica y sede, saldo, fecha o mínimo según el caso. La configuración es por clínica, admite de 1 a 365 días y queda a cargo de `ADMIN_CLINICA`. Mientras rigen los 60 días por defecto se muestra versión 0. El primer guardado acepta omitirla o enviar 0.
- **Decisión de diseño (por confirmar con el equipo)**. Alertas y su indicador se actualizan con `useSedeActiva`. «Dar de baja» abre el formulario existente de ajuste de M4-005 con motivo `VENCIMIENTO`.
- **Decisión de implementación (por confirmar)**. Para que el orden sea estable, la lista ordena por tipo, fecha, producto y lote. El filtro vacío equivale a omitirlo.
- SC-001 se comprueba con los consumidores reales de M4-007 y M4-010 y acceso a datos y canal en memoria. Las comprobaciones que dependen de PostgreSQL o RabbitMQ reales siguen pendientes en sus planes.
