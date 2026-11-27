# Implementation Plan: Configurar impuestos y facturación

**Date**: 2026-11-26  
**Spec**: [configurar_impuestos_y_facturacion.md](../1-functional/configurar_impuestos_y_facturacion.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `configuracion` · **Feature**: `M3-001` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

El administrador registra los datos del emisor tal como figuran en el RUT, si es responsable de IVA, el porcentaje de cada categoría de impuesto con su fecha de vigencia y la numeración autorizada de facturas y notas crédito. M3 guarda estos datos porque no consulta a M0 (no está entre las llamadas permitidas) y porque son los que exige la factura.

- Expone 6 endpoint(s) REST propios con guard de rol.
- Crea las tablas `configuracion_fiscal`, `tarifa_impuesto`, `resolucion_numeracion`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `facturacion`; crea `configuracion_fiscal`, `tarifa_impuesto`, `resolucion_numeracion`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5173)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: El porcentaje de impuesto se fija al emitir la factura, con la tarifa vigente en la fecha local de emisión. M0 guarda los datos comerciales de la suscripción; los datos del emisor para facturar los guarda M3.  
**Scale/Scope**: 6 endpoint(s) propios, 0 de servicio, 3 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/001-configurar-impuestos-y-facturacion/
├── 1-functional/configurar_impuestos_y_facturacion.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-001-configurar-impuestos-y-facturacion.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── configuracion/
│   │       ├── configuracion-fiscal.ts
│   │       ├── tarifa-impuesto.ts
│   │       └── numeracion.ts
│   ├── errors/
│   │   ├── nit-invalido.error.ts
│   │   ├── porcentaje-invalido.error.ts
│   │   ├── vigencia-invalida.error.ts
│   │   ├── resolucion-invalida.error.ts
│   │   ├── configuracion-fiscal-incompleta.error.ts
│   │   └── sin-resolucion-vigente.error.ts
│   └── ports/
│       ├── in/
│       │   └── configuracion/
│       │       └── configurar-impuestos-y-facturacion.use-case.ts
│       └── out/
│           └── configuracion/
│               ├── configuracion-fiscal.repository.port.ts
│               ├── tarifa-impuesto.repository.port.ts
│               └── resolucion-numeracion.repository.port.ts
├── application/
│   └── services/
│       └── configuracion/
│           └── configurar-impuestos-y-facturacion.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── configuracion/
    │   │           └── configurar-impuestos-y-facturacion.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── configuracion/
    │               ├── prisma-configuracion-fiscal.repository.ts
    │               ├── prisma-tarifa-impuesto.repository.ts
    │               └── prisma-resolucion-numeracion.repository.ts
    └── config/
        └── configuracion.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_configurar_impuestos_y_facturacion/
        └── migration.sql

test/
├── unit/
│   └── configuracion/
│       └── configurar-impuestos-y-facturacion.service.spec.ts
├── e2e/
│   └── configurar-impuestos-y-facturacion.e2e-spec.ts
└── integration/
    └── configuracion/
        └── configurar-impuestos-y-facturacion.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── configuracion/
            └── ConfigurarImpuestosYFacturacionPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M3-001`.

## Modelo de datos

### `configuracion_fiscal` — Datos del emisor tal como están en el RUT

| Columna | Tipo | Regla |
|---|---|---|
| clinica_id | uuid | PK |
| razon_social | text |  |
| nit | text | Solo dígitos |
| digito_verificacion | text | Módulo 11 de la DIAN |
| responsable_iva | bool | Si es `false`, todo se liquida al 0 % |
| direccion, ciudad, telefono, email | text |  |
| facturacion_electronica_activa | bool | Activa M3-013 |
| ambiente | text | `PRUEBAS` \| `PRODUCCION` |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `tarifa_impuesto` — Porcentaje de IVA por categoría y fecha de vigencia

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| categoria | text | `GENERAL` \| `REDUCIDA` (las otras dos son siempre 0) |
| porcentaje | numeric(5,2) | 0 a 100 |
| vigente_desde | date | UNIQUE(clinica_id, categoria, vigente_desde) |
| creado_por, creado_en |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `resolucion_numeracion` — Numeración autorizada y su consecutivo

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| tipo_documento | text | `FACTURA` \| `NOTA_CREDITO` |
| prefijo | text | `^[A-Z]{1,4}$` |
| numero_resolucion, fecha_resolucion |  | Obligatorios para `FACTURA` |
| rango_desde, rango_hasta | bigint | desde <= hasta |
| vigente_desde, vigente_hasta | date |  |
| clave_tecnica | text | Para el CUFE (M3-013) |
| ultimo_numero | bigint | Se bloquea con FOR UPDATE al emitir |
| activa | bool | Una activa por tipo (UNIQUE parcial) |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /admin/configuracion-fiscal` | ADMIN_CLINICA | No |
| `PUT /admin/configuracion-fiscal` | ADMIN_CLINICA | No |
| `GET /admin/impuestos` | ADMIN_CLINICA, CAJERO | No |
| `POST /admin/impuestos` | ADMIN_CLINICA | No |
| `GET /admin/numeraciones` | ADMIN_CLINICA | No |
| `POST /admin/numeraciones` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /admin/configuracion-fiscal` — Datos del emisor

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 con `version`; 404 si no existe aún

### `PUT /admin/configuracion-fiscal` — Crea o actualiza el emisor

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| razonSocial, nit, digitoVerificacion, direccion, ciudad, telefono, email | string | Sí |  |
| responsableIva | bool | Sí |  |
| facturacionElectronicaActiva | bool | Sí |  |
| ambiente | enum | Sí | `PRUEBAS` \| `PRODUCCION` |
| version | int | Si ya existe |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 400 | `NIT_INVALIDO` | El NIT o su dígito de verificación no son válidos. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `GET /admin/impuestos` — Tarifas vigentes y programadas

**Roles**: `ADMIN_CLINICA`, `CAJERO` · **Historia**: US2

**Respuesta**: 200 `{ items: [ { categoria, porcentaje, vigenteDesde } ] }`

### `POST /admin/impuestos` — Programa una tarifa

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| categoria | enum | Sí | `GENERAL` \| `REDUCIDA` |
| porcentaje | decimal | Sí |  |
| vigenteDesde | date | Sí | Hoy o futura |

**Respuesta**: 201

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 400 | `PORCENTAJE_INVALIDO` | El porcentaje debe estar entre 0 y 100 con máximo 2 decimales. |
| 400 | `VIGENCIA_INVALIDA` | La vigencia de una tarifa no puede empezar en el pasado. |

### `GET /admin/numeraciones` — Numeraciones con su último número

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 `{ items }`

### `POST /admin/numeraciones` — Registra y activa una numeración

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| tipoDocumento | enum | Sí | `FACTURA` \| `NOTA_CREDITO` |
| prefijo | string | Sí |  |
| numeroResolucion, fechaResolucion |  | Si es FACTURA |  |
| rangoDesde, rangoHasta | int | Sí |  |
| vigenteDesde, vigenteHasta | date | Sí |  |
| claveTecnica | string | Si hay facturación electrónica |  |

**Respuesta**: 201 `{ resolucionId }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 400 | `RESOLUCION_INVALIDA` | El rango, las fechas o el prefijo de la numeración no son válidos. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CONFIGURACION_FISCAL_INCOMPLETA` | 409 | Faltan los datos del emisor, la numeración vigente o las tarifas de impuesto. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `NIT_INVALIDO` | 400 | El NIT o su dígito de verificación no son válidos. |
| `PORCENTAJE_INVALIDO` | 400 | El porcentaje debe estar entre 0 y 100 con máximo 2 decimales. |
| `RESOLUCION_INVALIDA` | 400 | El rango, las fechas o el prefijo de la numeración no son válidos. |
| `SIN_RESOLUCION_VIGENTE` | 409 | No hay una numeración vigente con números disponibles para este documento. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |
| `VIGENCIA_INVALIDA` | 400 | La vigencia de una tarifa no puede empezar en el pasado. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-001-configurar-impuestos-y-facturacion` desde `develop`
- [ ] T002 Migración Prisma `<fecha>_configurar_impuestos_y_facturacion` con `configuracion_fiscal`, `tarifa_impuesto`, `resolucion_numeracion` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera)
- [ ] T003 Registrar en `src/infrastructure/config/configuracion.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T004 [P] Modelo de dominio en `src/domain/model/configuracion/`: `ConfiguracionFiscal`, `TarifaImpuesto`, `Numeracion` con sus invariantes (sin NestJS ni Prisma)
- [ ] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `NIT_INVALIDO` → 400, `PORCENTAJE_INVALIDO` → 400, `VIGENCIA_INVALIDA` → 400, `RESOLUCION_INVALIDA` → 400, `CONFIGURACION_FISCAL_INCOMPLETA` → 409, `SIN_RESOLUCION_VIGENTE` → 409
- [ ] T006 Puerto de entrada `ConfigurarImpuestosYFacturacionUseCase` y puertos de salida (acceso a datos de `configuracion_fiscal`, `tarifa_impuesto`, `resolucion_numeracion`)
- [ ] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador configura el emisor y la numeración (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero registrar los datos del emisor y la numeración autorizada, para poder facturar.

**Independent Test**: Se puede configurar el emisor y una numeración y luego emitir la primera factura con el primer número del rango.

### Tests for User Story 1

- [ ] T008 [P] [US1] Prueba «Emisor»: dada una clínica sin configuración, cuando registra razón social, NIT con dígito de verificación, dirección y correo, entonces queda guardado y listo para facturar (`test/e2e/configurar-impuestos-y-facturacion.e2e-spec.ts`)
- [ ] T009 [P] [US1] Prueba «NIT inválido»: dado un NIT con dígito de verificación incorrecto, cuando se guarda, entonces se rechaza con `NIT_INVALIDO` (`test/e2e/configurar-impuestos-y-facturacion.e2e-spec.ts`)
- [ ] T010 [P] [US1] Prueba «Numeración»: dada la resolución 18764000001 con prefijo FE del 1 al 5000, cuando se registra, entonces queda activa y la primera factura será FE-1 (`test/e2e/configurar-impuestos-y-facturacion.e2e-spec.ts`)
- [ ] T011 [P] [US1] Prueba «Nueva numeración»: dada una numeración FE activa, cuando se registra otra para facturas, entonces la nueva queda activa y la anterior inactiva (`test/e2e/configurar-impuestos-y-facturacion.e2e-spec.ts`)
- [ ] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/configuracion/configurar-impuestos-y-facturacion.service.spec.ts`)
- [ ] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/configuracion/configurar-impuestos-y-facturacion.repository.spec.ts`)

### Implementation for User Story 1

- [ ] T014 [US1] `GET /admin/configuracion-fiscal` (Datos del emisor): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [ ] T015 [US1] `PUT /admin/configuracion-fiscal` (Crea o actualiza el emisor): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `NIT_INVALIDO`, `VERSION_EN_CONFLICTO`
- [ ] T016 [US1] `GET /admin/numeraciones` (Numeraciones con su último número): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [ ] T017 [US1] `POST /admin/numeraciones` (Registra y activa una numeración): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `RESOLUCION_INVALIDA`
- [ ] T018 [US1] VO `Nit` con el cálculo del dígito de verificación (pesos 3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71; módulo 11) y pruebas con NIT reales de ejemplo
- [ ] T019 [US1] Servicio `ConsecutivoService.siguiente(tipoDocumento)` con `FOR UPDATE`, validando vigencia y rango (`SIN_RESOLUCION_VIGENTE`)
- [ ] T020 [US1] Pantalla «Impuestos y facturación» (`/configuracion/facturacion`) en `frontend/src/pages/configuracion/ConfigurarImpuestosYFacturacionPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador define el IVA de cada categoría (Prioridad: P1)

**Goal**: Como administrador, quiero definir el porcentaje de IVA de las categorías `GENERAL` y `REDUCIDA` con su fecha de vigencia, para que las facturas liquiden el impuesto vigente.

**Independent Test**: Se puede programar un cambio de tarifa y comprobar que las facturas de ese día en adelante lo usan.

### Tests for User Story 2

- [ ] T021 [P] [US2] Prueba «Siembra»: dada una clínica que usa M3 por primera vez, cuando abre la pantalla, entonces encuentra `GENERAL` 19 % y `REDUCIDA` 5 %, editables (`test/e2e/configurar-impuestos-y-facturacion.e2e-spec.ts`)
- [ ] T022 [P] [US2] Prueba «Cambio programado»: dado `GENERAL` 19 %, cuando registra 20 % desde el 1 de enero del año siguiente, entonces las facturas emitidas desde esa fecha usan 20 % y las anteriores conservan 19 % (`test/e2e/configurar-impuestos-y-facturacion.e2e-spec.ts`)
- [ ] T023 [P] [US2] Prueba «No responsable»: dada una clínica no responsable de IVA, cuando factura, entonces todas las líneas se liquidan al 0 % (`test/e2e/configurar-impuestos-y-facturacion.e2e-spec.ts`)

### Implementation for User Story 2

- [ ] T024 [US2] `GET /admin/impuestos` (Tarifas vigentes y programadas): controller con `@Roles(ADMIN_CLINICA, CAJERO)` → caso de uso → acceso a datos
- [ ] T025 [US2] `POST /admin/impuestos` (Programa una tarifa): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `PORCENTAJE_INVALIDO`, `VIGENCIA_INVALIDA`
- [ ] T026 [US2] Servicio `TarifasImpuestoService.porcentaje(categoria, fechaLocal)` con la regla de `responsable_iva`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T027 Cubrir con prueba y código: `EXENTO` y `EXCLUIDO` son siempre 0 % y no se configuran.
- [ ] T028 Cubrir con prueba y código: Una tarifa nueva no puede empezar antes de hoy.
- [ ] T029 Cubrir con prueba y código: Cambiar la configuración no altera facturas ya emitidas.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T030 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [ ] T031 Verificar NFR-001 — Consistencia: el consecutivo no se repite ni se salta aunque dos cajeros emitan al mismo tiempo. — *técnico*: el consecutivo se toma con `SELECT … FOR UPDATE` sobre la numeración activa
- [ ] T032 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [ ] T033 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-001-configurar-impuestos-y-facturacion.md` con `docs/test-case-template.md`
- [ ] T034 Revisar la marca `// Feature M3-001` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P1)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
