# Implementation Plan: Facturar cuenta

**Date**: 2026-11-26  
**Spec**: [facturar_cuenta.md](../1-functional/facturar_cuenta.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `facturas` · **Feature**: `M3-010` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md), [M3-004 Registrar cargos de la atención](../../004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md), [M3-009 Consultar paciente y tutor (M1)](../../009-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md)  

## Summary

El cajero abre la cuenta de un tutor (cargos pendientes en la sede), elige qué facturar y emite la factura: se calcula el impuesto vigente de cada línea, se asigna el consecutivo autorizado y los cargos quedan facturados. La factura es inmutable. «include» M3-009; la extiende M3-013.

- Expone 6 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `factura`, `factura_linea`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-005** — El sistema DEBE marcar los cargos `FACTURADO` y dejar la factura `EMITIDA` con saldo igual al total, todo junto o nada. — *técnico*: en una transacción
- **FR-006** — El sistema DEBE ejecutar, al emitir una factura, los efectos adicionales que registren otras funciones del módulo, como la transmisión electrónica (M3-013). — *técnico*: puerto de salida `EfectoEmisionDocumento`; M3-013 registra su adaptador

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `facturacion`; crea `factura`, `factura_linea`; usa `cargo`, `configuracion_fiscal`, `tarifa_impuesto`, `resolucion_numeracion`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5173)  
**Performance Goals**: Rendimiento: emitir una factura se siente inmediato para el cajero, incluida la consulta de los datos del tutor. — *técnico*: p95 < 800 ms incluida la consulta a M1.  
**Constraints**: Una factura nunca se modifica ni se borra; se anula con nota crédito (M3-014). El impuesto se fija al emitir.  
**Scale/Scope**: 6 endpoint(s) propios, 0 de servicio, 2 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 3 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/010-facturar-cuenta/
├── 1-functional/facturar_cuenta.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-010-facturar-cuenta.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── facturas/
│   │       ├── factura.ts
│   │       └── cuenta.ts
│   ├── errors/
│   │   ├── cuenta-sin-cargos.error.ts
│   │   ├── cargo-no-pendiente.error.ts
│   │   ├── cargos-de-otro-tutor.error.ts
│   │   ├── hospitalizacion-en-curso.error.ts
│   │   ├── datos-adquiriente-incompletos.error.ts
│   │   ├── factura-no-encontrada.error.ts
│   │   └── cargo-no-encontrado.error.ts
│   └── ports/
│       ├── in/
│       │   └── facturas/
│       │       └── facturar-cuenta.use-case.ts
│       └── out/
│           └── facturas/
│               ├── factura.repository.port.ts
│               └── factura-linea.repository.port.ts
├── application/
│   └── services/
│       └── facturas/
│           └── facturar-cuenta.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── facturas/
    │   │           └── facturar-cuenta.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── facturas/
    │               ├── prisma-factura.repository.ts
    │               └── prisma-factura-linea.repository.ts
    └── config/
        └── facturas.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_facturar_cuenta/
        └── migration.sql

test/
├── unit/
│   └── facturas/
│       └── facturar-cuenta.service.spec.ts
├── e2e/
│   └── facturar-cuenta.e2e-spec.ts
└── integration/
    └── facturas/
        └── facturar-cuenta.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── facturas/
            └── FacturarCuentaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M3-010`.

## Modelo de datos

### `factura` — Facturas emitidas (inmutables)

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `facturaId` |
| clinica_id, sede_id | uuid |  |
| numero | text | Prefijo + consecutivo; UNIQUE(clinica_id, numero) |
| resolucion_id, consecutivo |  |  |
| origen | text | `CUENTA` \| `VENTA_MOSTRADOR` |
| tipo_adquiriente | text | `TUTOR` \| `CONSUMIDOR_FINAL` \| `OTRO` |
| tutor_id | uuid | Si es `TUTOR` |
| adquiriente_nombre, adquiriente_tipo_documento, adquiriente_numero_documento, adquiriente_email, adquiriente_direccion, adquiriente_ciudad | text | Copia al emitir |
| emitida_en, emitida_por |  |  |
| subtotal, total_recargos, total_impuestos, total | numeric(12,2) |  |
| estado | text | `EMITIDA` \| `ANULADA` |
| estado_pago | text | `PENDIENTE` \| `PARCIAL` \| `PAGADA` |
| saldo | numeric(12,2) |  |
| cufe | text | M3-013 |
| estado_dian | text | `PENDIENTE` \| `ACEPTADA` \| `RECHAZADA` \| `FALLIDA`; nulo si no hay transmisión (la respuesta calcula `NO_APLICA`, no se guarda) |
| version | int |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `factura_linea` — Líneas con el cálculo congelado

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| factura_id | uuid | FK |
| cargo_id | uuid | UNIQUE parcial (cargo_id) WHERE NOT anulada: un cargo en una sola factura vigente |
| anulada | bool | Copia del estado de la factura; la pone en `true` M3-014 |
| descripcion | text |  |
| cantidad, precio_unitario | numeric |  |
| recargo_porcentaje, recargo_valor | numeric |  |
| base_gravable | numeric(12,2) | precio × cantidad + recargo |
| categoria_impuesto, porcentaje_impuesto, valor_impuesto |  |  |
| total_linea | numeric(12,2) |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `cargo` (de M3-004), `configuracion_fiscal` (de M3-001), `tarifa_impuesto` (de M3-001), `resolucion_numeracion` (de M3-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/cuentas` | CAJERO, ADMIN_CLINICA | Sí |
| `GET /api/cuentas/{tutorId}` | CAJERO, ADMIN_CLINICA | Sí |
| `POST /api/facturas` | CAJERO, ADMIN_CLINICA | Sí |
| `GET /api/facturas` | CAJERO, ADMIN_CLINICA | No |
| `GET /api/facturas/{facturaId}` | CAJERO, ADMIN_CLINICA | No |
| `POST /api/cargos/{cargoId}/descarte` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/cuentas` — Cuentas con cargos pendientes

**Roles**: `CAJERO`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q | query | No | Nombre o documento del tutor |
| pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página de `{ tutorId, tutorNombre, tutorDocumento, cargosPendientes, totalEstimado, hospitalizacionEnCurso }`

### `GET /api/cuentas/{tutorId}` — Cargos pendientes del tutor con impuestos estimados

**Roles**: `CAJERO`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

**Respuesta**: 200 `{ tutor, grupos: [ { mascota, origen, hospitalizacionId?, liquidada, cargos: [ ... ] } ], totales }`

### `POST /api/facturas` — Emite la factura

**Roles**: `CAJERO`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| tutorId | uuid | Sí |  |
| cargoIds | uuid[] | Sí | Al menos uno |
| adquiriente | objeto | No | `{ tipo: TUTOR \| CONSUMIDOR_FINAL \| OTRO, tipoDocumento?, numeroDocumento?, nombre?, email?, direccion?, ciudad? }` |

**Respuesta**: 201 `{ facturaId, numero, subtotal, totalRecargos, totalImpuestos, total, saldo, estadoDian }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `CUENTA_SIN_CARGOS` | No hay cargos pendientes seleccionados para facturar. |
| 409 | `CARGO_NO_PENDIENTE` | El cargo ya se facturó o se descartó. |
| 409 | `CARGOS_DE_OTRO_TUTOR` | Todos los cargos de una factura deben ser del mismo tutor y de la sede activa. |
| 409 | `HOSPITALIZACION_EN_CURSO` | Hay cargos de una hospitalización sin alta; se facturan cuando llegue el alta. |
| 404 | `TUTOR_NO_ENCONTRADO` | El tutor no existe en la clínica. |
| 409 | `DATOS_ADQUIRIENTE_INCOMPLETOS` | Faltan datos del adquiriente para la factura (documento, nombre o, con facturación electrónica, correo). |
| 409 | `CONFIGURACION_FISCAL_INCOMPLETA` | Faltan los datos del emisor, la numeración vigente o las tarifas de impuesto. |
| 409 | `SIN_RESOLUCION_VIGENTE` | No hay una numeración vigente con números disponibles para este documento. |
| 424 | `PACIENTES_NO_DISPONIBLE` | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |

### `GET /api/facturas` — Busca facturas

**Roles**: `CAJERO`, `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q, desde, hasta, estado, estadoPago, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página

### `GET /api/facturas/{facturaId}` — Factura para ver e imprimir

**Roles**: `CAJERO`, `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 con líneas, totales, pagos y estado DIAN

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `FACTURA_NO_ENCONTRADA` | La factura no existe en la clínica. |

### `POST /api/cargos/{cargoId}/descarte` — Descarta un cargo

**Roles**: `ADMIN_CLINICA` · **Historia**: US3

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| motivo | string | Sí | 10 a 500 caracteres |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `CARGO_NO_ENCONTRADO` | El cargo no existe en la clínica. |
| 409 | `CARGO_NO_PENDIENTE` | El cargo ya se facturó o se descartó. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CARGOS_DE_OTRO_TUTOR` | 409 | Todos los cargos de una factura deben ser del mismo tutor y de la sede activa. |
| `CARGO_NO_ENCONTRADO` | 404 | El cargo no existe en la clínica. |
| `CARGO_NO_PENDIENTE` | 409 | El cargo ya se facturó o se descartó. |
| `CONFIGURACION_FISCAL_INCOMPLETA` | 409 | Faltan los datos del emisor, la numeración vigente o las tarifas de impuesto. |
| `CUENTA_SIN_CARGOS` | 409 | No hay cargos pendientes seleccionados para facturar. |
| `DATOS_ADQUIRIENTE_INCOMPLETOS` | 409 | Faltan datos del adquiriente para la factura (documento, nombre o, con facturación electrónica, correo). |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `FACTURA_NO_ENCONTRADA` | 404 | La factura no existe en la clínica. |
| `HOSPITALIZACION_EN_CURSO` | 409 | Hay cargos de una hospitalización sin alta; se facturan cuando llegue el alta. |
| `PACIENTES_NO_DISPONIBLE` | 424 | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |
| `SIN_RESOLUCION_VIGENTE` | 409 | No hay una numeración vigente con números disponibles para este documento. |
| `TUTOR_NO_ENCONTRADO` | 404 | El tutor no existe en la clínica. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-010-facturar-cuenta` desde `develop`
- [x] T002 Migración Prisma `<fecha>_facturar_cuenta` con `factura`, `factura_linea` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) — Verificado por el orquestador el 15-dic-2026: se aplica desde cero con `prisma migrate deploy` (7 migraciones) y `prisma migrate diff` queda vacío.
- [x] T003 Registrar en `src/infrastructure/config/facturas.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 Puerto de salida `EfectoEmisionDocumento` en `domain/ports/out` (se ejecuta dentro de la emisión) con adaptador neutro que no hace nada (regla 9 de la plataforma); M3-013 registra el adaptador real

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/facturas/`: `Factura`, `Cuenta` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `CUENTA_SIN_CARGOS` → 409, `CARGO_NO_PENDIENTE` → 409, `CARGOS_DE_OTRO_TUTOR` → 409, `HOSPITALIZACION_EN_CURSO` → 409, `DATOS_ADQUIRIENTE_INCOMPLETOS` → 409, `FACTURA_NO_ENCONTRADA` → 404, `CARGO_NO_ENCONTRADO` → 404. Reutiliza `TUTOR_NO_ENCONTRADO` (M3-009), `CONFIGURACION_FISCAL_INCOMPLETA` (M3-001), `SIN_RESOLUCION_VIGENTE` (M3-001)
- [x] T007 Puerto de entrada `FacturarCuentaUseCase` y puertos de salida (acceso a datos de `factura`, `factura_linea`)
- [x] T008 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: «Aislamiento» pasa; sin el filtro por clínica de la búsqueda falla (ruptura restaurada con el mismo SHA-256).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El cajero factura la cuenta de un tutor (Prioridad: P1)

**Goal**: Como cajero, quiero facturar los cargos pendientes de un tutor, para cobrarle lo que se le atendió.

**Independent Test**: Se puede facturar la cuenta del ejemplo y ver la factura con su número, impuestos y totales.

### Tests for User Story 1

- [x] T009 [P] [US1] Prueba «Factura»: dada una consulta de 60.000 `GENERAL` con 19 % y un producto de 18.000 `EXCLUIDO`, cuando se factura a nombre del tutor, entonces se emite FE-1 con impuesto 11.400 y total 89.400; los cargos quedan `FACTURADO` (`test/e2e/facturar-cuenta.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Selección»: dados tres cargos pendientes, cuando se eligen dos, entonces el tercero sigue pendiente (`test/e2e/facturar-cuenta.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Hospitalización en curso»: dado un cargo de una evolución sin alta, cuando se intenta facturar, entonces se rechaza con `HOSPITALIZACION_EN_CURSO` (`test/e2e/facturar-cuenta.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Sin configuración»: dada una clínica sin numeración, cuando se intenta facturar, entonces se rechaza con `CONFIGURACION_FISCAL_INCOMPLETA` (`test/e2e/facturar-cuenta.e2e-spec.ts`)
- [x] T013 [P] [US1] Prueba «Facturación simultánea»: dados dos cajeros facturan el mismo cargo a la vez, cuando ambos confirman, entonces uno emite y el otro recibe `CARGO_NO_PENDIENTE` (`test/e2e/facturar-cuenta.e2e-spec.ts`) — Verificado por el orquestador el 15-dic-2026 con PostgreSQL en `test/integration/facturas/facturar-cuenta.repository.spec.ts` (cambió de archivo, ver Notes).
- [x] T014 [P] [US1] Prueba «Agrupación»: dado un tutor con cargos de dos mascotas, de dos atenciones distintas, cuando el cajero abre su cuenta, entonces los cargos se muestran agrupados por mascota y por atención (`test/e2e/facturar-cuenta.e2e-spec.ts`)
- [x] T015 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/facturas/facturar-cuenta.service.spec.ts`)
- [x] T016 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/facturas/facturar-cuenta.repository.spec.ts`) — Verificado por el orquestador el 15-dic-2026: integración de facturación con PostgreSQL y RabbitMQ, 95 de 95.

### Implementation for User Story 1

- [x] T017 [US1] `GET /api/cuentas` (Cuentas con cargos pendientes): controller con `@Roles(CAJERO, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos
- [x] T018 [US1] `GET /api/cuentas/{tutorId}` (Cargos pendientes del tutor con impuestos estimados): controller con `@Roles(CAJERO, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos
- [x] T019 [US1] `POST /api/facturas` (Emite la factura): controller con `@Roles(CAJERO, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `CUENTA_SIN_CARGOS`, `CARGO_NO_PENDIENTE`, `CARGOS_DE_OTRO_TUTOR`, `HOSPITALIZACION_EN_CURSO`, `TUTOR_NO_ENCONTRADO`, `DATOS_ADQUIRIENTE_INCOMPLETOS`, `CONFIGURACION_FISCAL_INCOMPLETA`, `SIN_RESOLUCION_VIGENTE`, `PACIENTES_NO_DISPONIBLE`
- [x] T020 [US1] Servicio de dominio `CalculadoraFactura` (decimal.js, half-up por línea) con pruebas de los ejemplos de la spec
- [x] T021 [US1] `EmisionFacturaService` de aplicación reutilizable (M3-008 y M3-014): bloquea los cargos con `FOR UPDATE`, toma el consecutivo, guarda factura y líneas, marca los cargos `FACTURADO` y ejecuta `EfectoEmisionDocumento[]`, todo en una transacción — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: la emisión completa corre en una transacción; sin `FOR UPDATE` el cruce A,B y B,A termina en 422 (ruptura restaurada).
- [x] T022 [US1] Consultar a M1 (M3-009) antes de abrir la transacción cuando el adquiriente es el tutor
- [x] T023 [US1] Puerto `EstanciasLiquidadasPort.liquidada(hospitalizacionId)` con adaptador neutro que responde `false` (ningún cargo de hospitalización se factura); M3-005 registra el adaptador real sobre `estancia`
- [x] T024 [US1] Pantalla «Cuentas por facturar» (`/caja/cuentas`) en `frontend/src/pages/facturas/FacturarCuentaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica — Vitest 12 de 12 en la página y 73 de 73 en el frontend; `tsc` y Prettier pasan. No se corrió `vite build`. El menú del cajero deja de estar vacío, así que 4 pruebas que usaban `CAJERO` como «rol sin pantallas» pasaron a `RECEPCIONISTA`.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El cajero consulta e imprime facturas (Prioridad: P1)

**Goal**: Como cajero, quiero buscar e imprimir facturas, para entregarlas y responder preguntas.

**Independent Test**: Se puede buscar una factura por número y abrir su vista de impresión.

### Tests for User Story 2

- [x] T025 [P] [US2] Prueba «Impresión»: dada una factura emitida, cuando se abre, entonces muestra emisor, adquiriente, líneas con recargo e impuesto, totales, estado de pago y, si aplica, CUFE (`test/e2e/facturar-cuenta.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T026 [US2] `GET /api/facturas` (Busca facturas): controller con `@Roles(CAJERO, ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T027 [US2] `GET /api/facturas/{facturaId}` (Factura para ver e imprimir): controller con `@Roles(CAJERO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `FACTURA_NO_ENCONTRADA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: User Story 3 — El administrador descarta un cargo (Prioridad: P3)

**Goal**: Como administrador, quiero descartar un cargo que no se debe cobrar, para que no quede pendiente para siempre.

**Independent Test**: Se puede descartar un cargo con motivo y ver que desaparece de la cuenta.

### Tests for User Story 3

- [x] T028 [P] [US3] Prueba «Descartar»: dado un cargo pendiente, cuando el administrador lo descarta por cortesía, entonces queda `DESCARTADO` con motivo y responsable (`test/e2e/facturar-cuenta.e2e-spec.ts`)
- [x] T029 [P] [US3] Prueba «Ya facturado»: dado un cargo facturado, cuando se intenta descartar, entonces se rechaza con `CARGO_NO_PENDIENTE` (`test/e2e/facturar-cuenta.e2e-spec.ts`)

### Implementation for User Story 3

- [x] T030 [US3] `POST /api/cargos/{cargoId}/descarte` (Descarta un cargo): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `CARGO_NO_ENCONTRADO`, `CARGO_NO_PENDIENTE`

**Checkpoint**: la historia 3 funciona y se puede demostrar sola.

---

## Phase 6: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T031 Cubrir con prueba y código: Una factura tiene cargos de un solo tutor y de la sede activa.
- [x] T032 Cubrir con prueba y código: Los cargos de una hospitalización se facturan después de su alta (M3-005). — Probado con el puerto simulado; el adaptador real de `EstanciasLiquidadasPort` llega con M3-005.
- [x] T033 Cubrir con prueba y código: El adquiriente puede ser el tutor (datos de M1), consumidor final u otra persona o empresa con sus datos.
- [x] T034 Cubrir con prueba y código: El redondeo es *half-up* a 2 decimales por línea; los totales son la suma de las líneas.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T035 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T036 Verificar NFR-001 — Consistencia: dos facturas nunca comparten consecutivo y un cargo nunca queda en dos facturas vigentes. — *técnico*: consecutivo con `FOR UPDATE` y `factura_linea.cargo_id` único — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: consecutivos simultáneos sin huecos ni repetidos e índice parcial de `factura_linea`.
- [x] T037 Verificar NFR-002 — Rendimiento: emitir una factura se siente inmediato para el cajero, incluida la consulta de los datos del tutor. — *técnico*: p95 < 800 ms incluida la consulta a M1 — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: p95 de 20 emisiones seguidas por debajo de 800 ms, con M1 simulado.
- [x] T038 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature — Verificado por el orquestador el 15-dic-2026 con PostgreSQL: SC-001 con el índice parcial y SC-002 con la suma de las líneas en SQL.
- [x] T039 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-010-facturar-cuenta.md` con `docs/test-case-template.md`
- [x] T040 Revisar la marca `// Feature M3-010` en todos los archivos y que `npm test` y `npm run lint` pasen — Marcas revisadas por la prueba de arquitectura; Jest, e2e, lint, Prettier y build pasan.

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
- **User Story 3 (P3)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md) — aporta `configuracion_fiscal`, `tarifa_impuesto`, `resolucion_numeracion`.
- [M3-004 Registrar cargos de la atención](../../004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md) — aporta `cargo`.
- [M3-009 Consultar paciente y tutor (M1)](../../009-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo):** el acceso a datos de cargos de esta feature es un puerto propio (`CargoFacturacionRepositoryPort`) y no amplía `CargoRepositoryPort`, para no romper a los consumidores de eventos de M3-004 y M3-006.
- **Decisión de diseño (por confirmar con el equipo):** `FacturasModule` registra su propio proveedor de `PrismaConfiguracionFiscalRepository`, porque `ConfiguracionModule` (BASE) no exporta el acceso a datos del emisor. No tiene estado.
- **Decisión de diseño (por confirmar con el equipo):** los errores nuevos se agregan como clases propias bajo `domain/errors/` con los códigos, el HTTP y los mensajes de este plan; el filtro global no cambia.
- **Decisión de diseño (por confirmar con el equipo):** la factura guarda una copia del emisor (columnas `emisor_*`) y de los datos del adquiriente. `estado_dian` queda nulo en la base y la API lo responde `NO_APLICA` hasta M3-013.
- **Decisión de diseño (por confirmar con el equipo):** el filtro `desde`/`hasta` de `GET /api/facturas` son días locales de la clínica, inclusivos en ambos extremos. La búsqueda `q` compara el número completo sin distinguir mayúsculas, o parte del nombre o del documento del adquiriente.
- **Decisión de diseño (por confirmar con el equipo):** la pantalla espera hasta 5 s a que la barra lateral guarde la sede activa antes de pedir cuentas, para no recibir `SEDE_NO_PERMITIDA` justo después de iniciar sesión.
- T002, T008, T013, T016, T021, T036, T037 y T038 dependen de PostgreSQL o de medidas que este entorno no tiene; las marcará Orquestación cuando pase su integración.
