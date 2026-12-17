# Implementation Plan: Registrar atención clínica

**Date**: 2026-11-26  
**Spec**: [registrar_atencion_clinica.md](../1-functional/registrar_atencion_clinica.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `clinica` · **Feature**: `M1-009` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: [M1-002 Gestionar servicios y precio base](../../002-gestionar-servicios-y-precio-base/1-functional/gestionar_servicios_y_precio_base.md), [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md)  

## Summary

El veterinario abre una atención (desde la sala de espera de M2, que incluye las urgencias registradas como cita inmediata, o desde la evolución de un hospitalizado), registra anamnesis, examen físico, diagnóstico y plan, y la finaliza. Al finalizar la atención queda inmutable, congela el precio de cada servicio y publica `ATENCION_FINALIZADA` (outbox) para que M2 cierre la cita, M3 cobre y M4 descuente insumos. «include» M1-010; la extienden M1-011 y M1-012.

- Expone 6 endpoint(s) REST propios con guard de rol y de sede.
- Publica `ATENCION_FINALIZADA` por outbox en la misma transacción del cambio.
- Crea las tablas `atencion`, `atencion_servicio`, `atencion_insumo`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-002** — El sistema DEBE exigir que una evolución indique la hospitalización a la que pertenece y rechazarla en los demás tipos de atención. — *técnico*: `hospitalizacionId` obligatorio en `EVOLUCION` y no admitido en los demás tipos
- **Línea de servicio / insumo** — Lo aplicado, con un identificador estable (M1-010). — *técnico*: `lineaId`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `pacientes`; crea `atencion`, `atencion_servicio`, `atencion_insumo`; usa `mascota`, `tutor`, `servicio`, `outbox_evento`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: Rendimiento: guardar un borrador y finalizar una atención se sienten inmediatos para el veterinario. — *técnico*: guardar borrador p95 < 300 ms; finalizar p95 < 500 ms.  
**Constraints**: Una atención finalizada es inmutable; las correcciones son adendas (M1-014). El precio de un servicio se congela al finalizar, no al agregarlo. La finalización ejecuta las reglas y los efectos que le aportan las funciones que la extienden (receta, consentimiento, vacunas), sin que la atención base las conozca. — *técnico*: puertos `ReglaFinalizacionAtencion` y `EfectoFinalizacionAtencion`. El aviso que se envía al finalizar la atención trae todo lo que M2, M3 y M4 necesitan; ninguno vuelve a consultar a M1. — *técnico*: `ATENCION_FINALIZADA`.  
**Scale/Scope**: 6 endpoint(s) propios, 0 de servicio, 3 tabla(s) nuevas, 1 evento(s) publicados, 0 consumido(s), 3 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/009-registrar-atencion-clinica/
├── 1-functional/registrar_atencion_clinica.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-ATENCION_FINALIZADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-009-registrar-atencion-clinica.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── clinica/
│   │       ├── atencion.ts
│   │       ├── examen-fisico.ts
│   │       └── linea-servicio-insumo.ts
│   ├── errors/
│   │   ├── tipo-atencion-invalido.error.ts
│   │   ├── cita-ya-tiene-atencion.error.ts
│   │   ├── atencion-no-encontrada.error.ts
│   │   ├── atencion-no-editable.error.ts
│   │   ├── no-es-autor.error.ts
│   │   └── atencion-sin-servicios.error.ts
│   └── ports/
│       ├── in/
│       │   └── clinica/
│       │       └── registrar-atencion-clinica.use-case.ts
│       └── out/
│           └── clinica/
│               ├── atencion.repository.port.ts
│               ├── atencion-servicio.repository.port.ts
│               └── atencion-insumo.repository.port.ts
├── application/
│   └── services/
│       └── clinica/
│           └── registrar-atencion-clinica.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── clinica/
    │   │           └── registrar-atencion-clinica.controller.ts
    │   └── out/
    │       ├── persistence/
    │       │   └── clinica/
    │       │       ├── prisma-atencion.repository.ts
    │       │       ├── prisma-atencion-servicio.repository.ts
    │       │       └── prisma-atencion-insumo.repository.ts
    │       └── messaging/   # usa el OutboxRepository y el relevo de la base
    └── config/
        └── clinica.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_registrar_atencion_clinica/
        └── migration.sql

test/
├── unit/
│   └── clinica/
│       └── registrar-atencion-clinica.service.spec.ts
├── e2e/
│   └── registrar-atencion-clinica.e2e-spec.ts
├── integration/
│   └── clinica/
│       └── registrar-atencion-clinica.repository.spec.ts
└── contract/
    └── atencion-finalizada.publicacion.contract-spec.ts

frontend/
└── src/
    └── pages/
        └── clinica/
            └── RegistrarAtencionClinicaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M1-009`.

## Modelo de datos

### `atencion` — Atenciones clínicas

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id, sede_id | uuid |  |
| mascota_id | uuid | FK |
| tutor_id | uuid | Tutor al iniciar |
| tipo | text | `CONSULTA` \| `CONTROL` \| `VACUNACION` \| `URGENCIA` \| `EVOLUCION` |
| estado | text | `BORRADOR` \| `FINALIZADA` |
| cita_id | uuid | Referencia a M2; UNIQUE parcial si no es nulo |
| hospitalizacion_id | uuid | Referencia a M2, obligatoria si `EVOLUCION` |
| veterinario_id, veterinario_nombre |  | Del token; autor |
| iniciada_en, finalizada_en | timestamptz |  |
| motivo, anamnesis, diagnostico_presuntivo, diagnostico_definitivo, plan_tratamiento, observaciones | text |  |
| examen_fisico | jsonb | peso_kg, temperatura_c, frecuencia_cardiaca, frecuencia_respiratoria, mucosas, tllc_seg, condicion_corporal, hidratacion_pct, estado_mental |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `atencion_servicio` — Servicios aplicados

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `lineaId` |
| atencion_id | uuid | FK |
| servicio_id, codigo, nombre, categoria_servicio |  | Copia del catálogo |
| cantidad | int | >= 1 |
| precio_base | numeric(12,2) | Nulo en borrador; se congela al finalizar |
| categoria_impuesto | text |  |
| requiere_consentimiento | bool |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `atencion_insumo` — Insumos aplicados

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `lineaId` |
| atencion_id | uuid | FK |
| producto_id, lote_id, codigo_lote, nombre, categoria_producto, unidad |  | Copia de M4 |
| cantidad | numeric(10,2) | > 0 |
| facturable | bool | De M4 |
| precio_base | numeric(12,2) | De M4 al registrar |
| categoria_impuesto | text |  |
| dosis_codigo | text | Solo vacunas |
| proxima_dosis_fecha | date | Solo vacunas |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `mascota` (de M1-004), `tutor` (de M1-003), `servicio` (de M1-002), `outbox_evento` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/atenciones` | VETERINARIO | Sí |
| `GET /api/atenciones/{atencionId}` | VETERINARIO, ADMIN_CLINICA | No |
| `PUT /api/atenciones/{atencionId}` | VETERINARIO | No |
| `POST /api/atenciones/{atencionId}/finalizar` | VETERINARIO | No |
| `DELETE /api/atenciones/{atencionId}` | VETERINARIO | No |
| `GET /api/atenciones` | VETERINARIO | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/atenciones` — Crea una atención en borrador

**Roles**: `VETERINARIO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| mascotaId | uuid | Sí |  |
| tipo | enum | Sí |  |
| citaId | uuid | No |  |
| hospitalizacionId | uuid | Si es EVOLUCION |  |
| motivo | string | No |  |

**Respuesta**: 201 `{ atencionId, estado: "BORRADOR", iniciadaEn, version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 409 | `MASCOTA_FALLECIDA` | La mascota está registrada como fallecida. |
| 400 | `TIPO_ATENCION_INVALIDO` | Una evolución debe indicar la hospitalización a la que pertenece, y las demás atenciones no pueden indicarla. |
| 409 | `CITA_YA_TIENE_ATENCION` | Ya existe una atención para esa cita. |

### `GET /api/atenciones/{atencionId}` — Detalle con líneas, receta, consentimientos y adendas

**Roles**: `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 con `version`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `ATENCION_NO_ENCONTRADA` | La atención no existe en la clínica. |

### `PUT /api/atenciones/{atencionId}` — Guarda el borrador

**Roles**: `VETERINARIO` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| motivo, anamnesis, diagnosticoPresuntivo, diagnosticoDefinitivo, planTratamiento, observaciones | string | No | Hasta 5000 c/u |
| examenFisico | objeto | No | Ver rangos |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `ATENCION_NO_ENCONTRADA` | La atención no existe en la clínica. |
| 409 | `ATENCION_NO_EDITABLE` | La atención ya está finalizada; use una adenda. |
| 403 | `NO_ES_AUTOR` | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `POST /api/atenciones/{atencionId}/finalizar` — Finaliza

**Roles**: `VETERINARIO` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| version | int | Sí |  |

**Respuesta**: 200 `{ estado: "FINALIZADA", finalizadaEn }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `ATENCION_NO_ENCONTRADA` | La atención no existe en la clínica. |
| 409 | `ATENCION_NO_EDITABLE` | La atención ya está finalizada; use una adenda. |
| 403 | `NO_ES_AUTOR` | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| 409 | `ATENCION_SIN_SERVICIOS` | La atención necesita al menos un servicio para finalizarse. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `DELETE /api/atenciones/{atencionId}` — Descarta un borrador

**Roles**: `VETERINARIO` · **Historia**: US2

**Respuesta**: 204

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `ATENCION_NO_ENCONTRADA` | La atención no existe en la clínica. |
| 409 | `ATENCION_NO_EDITABLE` | La atención ya está finalizada; use una adenda. |
| 403 | `NO_ES_AUTOR` | Solo el veterinario que inició la atención puede editarla o finalizarla. |

### `GET /api/atenciones` — Mis borradores

**Roles**: `VETERINARIO` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| estado | query | Sí | `BORRADOR` |

**Respuesta**: 200 `{ items }`

## Mensajería

- **Publica** `ATENCION_FINALIZADA` con routing key `pacientes.atencion.finalizada` en `veterinaria.events`, escrito en `outbox_evento` dentro de la transacción; lo consumen `M2-010` (`agenda.atencion-finalizada`), `M3-004` (`facturacion.atencion-finalizada`), `M4-007` (`farmacia.atencion-finalizada`). Esquema y ejemplo: [contracts/evento-ATENCION_FINALIZADA.md](contracts/evento-ATENCION_FINALIZADA.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `ATENCION_NO_EDITABLE` | 409 | La atención ya está finalizada; use una adenda. |
| `ATENCION_NO_ENCONTRADA` | 404 | La atención no existe en la clínica. |
| `ATENCION_SIN_SERVICIOS` | 409 | La atención necesita al menos un servicio para finalizarse. |
| `CITA_YA_TIENE_ATENCION` | 409 | Ya existe una atención para esa cita. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `MASCOTA_FALLECIDA` | 409 | La mascota está registrada como fallecida. |
| `MASCOTA_NO_ENCONTRADA` | 404 | La mascota no existe en la clínica. |
| `NO_ES_AUTOR` | 403 | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| `TIPO_ATENCION_INVALIDO` | 400 | Una evolución debe indicar la hospitalización a la que pertenece, y las demás atenciones no pueden indicarla. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-009-registrar-atencion-clinica` desde `develop` (la ejecuta el usuario: no se usa git en esta entrega)
- [x] T002 Migración Prisma `<fecha>_registrar_atencion_clinica` con `atencion`, `atencion_servicio`, `atencion_insumo` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/clinica/registrar-atencion-clinica.repository.spec.ts` («guarda y lee una atención con su examen físico y sus fechas», «descartar borra un borrador con sus líneas y no toca una finalizada», «los CHECK de la migración rechazan una evolución sin hospitalización y una finalizada sin hora»).
- [x] T003 Registrar en `src/infrastructure/config/clinica.module.ts` los tokens de los puertos de esta feature y sus adaptadores (`clinica.module.ts` importa `CatalogosModule` y `RegistroModule`, y registra los tokens `ATENCION_*`, `RELOJ_PORT`, `EXTENSIONES_FINALIZACION_ATENCION_PORT` y `REGISTRAR_ATENCION_CLINICA_USE_CASE`)
- [x] T004 Registrar `ATENCION_FINALIZADA` (routing `pacientes.atencion.finalizada`) en el catálogo de eventos del relevo del outbox (ya estaba declarado en `modulo.config.ts` (`eventosPublicados`); lo comprueban la prueba de contrato y la de arquitectura)

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/clinica/`: `Atencion`, `ExamenFisico`, `LineaServicioInsumo` con sus invariantes (sin NestJS ni Prisma) (`atencion.ts`, `examen-fisico.ts`, `linea-servicio-insumo.ts` en `src/domain/model/clinica/`, inmutables)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `TIPO_ATENCION_INVALIDO` → 400, `CITA_YA_TIENE_ATENCION` → 409, `ATENCION_NO_ENCONTRADA` → 404, `ATENCION_NO_EDITABLE` → 409, `NO_ES_AUTOR` → 403, `ATENCION_SIN_SERVICIOS` → 409. Reutiliza `MASCOTA_NO_ENCONTRADA` (M1-004), `MASCOTA_FALLECIDA` (M1-004) (seis errores en `src/domain/errors/` con su estado HTTP y el mensaje exacto del contrato; el filtro de excepciones global ya traduce `ErrorDominio`)
- [x] T007 Puerto de entrada `RegistrarAtencionClinicaUseCase` y puertos de salida (acceso a datos de `atencion`, `atencion_servicio`, `atencion_insumo`) (`ports/in/clinica/registrar-atencion-clinica.use-case.ts` y cinco puertos de salida en `ports/out/clinica/`, más `ports/out/reloj.port.ts` (reloj, para pruebas con hora fija))
- [x] T008 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/clinica/registrar-atencion-clinica.repository.spec.ts` («una clínica no ve ni lista ni borra las atenciones de otra»).
- [x] T009 Mapeador `SobreEvento<AtencionFinalizadaDatos>` con los campos del contrato (importes como texto, fechas con offset, `zonaHoraria` del token) y escritura en `outbox_evento` (`datosDeAtencionFinalizada` + `AtencionEventosOutbox` sobre `FabricaSobres` y `OutboxPort`; el `INSERT` real es el de `OutboxRepository` (su prueba con PostgreSQL está en la de integración, omitida sin `TEST_DATABASE_URL`))

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario registra y finaliza una atención (Prioridad: P1)

**Goal**: Como veterinario, quiero registrar la atención de una mascota y finalizarla, para que quede en su historia y los demás módulos reaccionen.

**Independent Test**: Se puede crear una atención, agregar un servicio (M1-010), finalizarla y comprobar que M3 recibe el aviso de atención finalizada. — *técnico*: verlo en la cola de M3 como `ATENCION_FINALIZADA`

### Tests for User Story 1

- [x] T010 [P] [US1] Prueba «Desde la sala de espera»: dada una cita `EN_ATENCION` en M2, cuando el veterinario abre una atención nueva desde la cita de la mascota, entonces se crea la atención en estado «Borrador» con la cita, la sede activa y el veterinario que la abrió — técnico: `/atenciones/nueva?mascotaId=…&citaId=…`; `citaId`, sede activa y veterinario tomados del token (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`) (e2e con la API real y dobles en memoria; la cita llega por el cuerpo (`citaId`), la sede por `X-Sede-Id` validada contra el token)
- [x] T011 [P] [US1] Prueba «Finalizar»: dada una atención en borrador con un servicio, cuando el autor la finaliza, entonces queda `FINALIZADA`, el precio de cada servicio se congela según el tamaño de la mascota y se publica `ATENCION_FINALIZADA` (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`) (incluye el escenario de M1-002 T010 (precio por tamaño); los servicios se siembran con el acceso a datos porque agregarlos es M1-010)
- [x] T012 [P] [US1] Prueba «Sin servicios»: dada una atención sin servicios, cuando se intenta finalizar, entonces se rechaza con `ATENCION_SIN_SERVICIOS` (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`)
- [x] T013 [P] [US1] Prueba «Peso actualizado»: dado un examen físico con 12,4 kg, cuando se finaliza, entonces la ficha de la mascota queda con 12,4 kg (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`)
- [x] T014 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/clinica/registrar-atencion-clinica.service.spec.ts`) (dominio y examen físico en `test/unit/clinica/registrar-atencion-clinica.dominio.spec.ts`; los casos de uso se prueban en el e2e con puertos en memoria (no hay un `.service.spec.ts` aparte))
- [x] T015 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/clinica/registrar-atencion-clinica.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («una cita solo tiene una atención, también si llegan dos a la vez (índice único parcial)», «una clínica no ve ni lista ni borra las atenciones de otra», «los CHECK de la migración rechazan una evolución sin hospitalización y una finalizada sin hora»).
- [x] T016 [P] [US1] Prueba de contrato: el sobre de `ATENCION_FINALIZADA` escrito en el outbox coincide con el esquema y el ejemplo del contrato (`test/contract/atencion-finalizada.publicacion.contract-spec.ts`) (archivo `test/contract/atencion-finalizada.publicacion.spec.ts` (Jest solo recoge `*.spec.ts`) con el lector `test/support/contrato-atencion-finalizada.ts`; lee `docs/contratos-integracion.md` de la raíz)

### Implementation for User Story 1

- [x] T017 [US1] `POST /api/atenciones` (Crea una atención en borrador): controller con `@Roles(VETERINARIO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `MASCOTA_NO_ENCONTRADA`, `MASCOTA_FALLECIDA`, `TIPO_ATENCION_INVALIDO`, `CITA_YA_TIENE_ATENCION` (`RegistrarAtencionClinicaController`; la sede activa sale de `X-Sede-Id` con `@SedeActiva()`)
- [x] T018 [US1] `GET /api/atenciones/{atencionId}` (Detalle con líneas, receta, consentimientos y adendas): controller con `@Roles(VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ATENCION_NO_ENCONTRADA` (también lo ve `ADMIN_CLINICA`; las líneas, la receta, los consentimientos y las adendas de M1-010 a M1-014 aún no existen (se devuelven las líneas de servicio e insumo))
- [x] T019 [US1] `PUT /api/atenciones/{atencionId}` (Guarda el borrador): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `ATENCION_NO_ENCONTRADA`, `ATENCION_NO_EDITABLE`, `NO_ES_AUTOR`, `VERSION_EN_CONFLICTO`
- [x] T020 [US1] `POST /api/atenciones/{atencionId}/finalizar` (Finaliza): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos — errores: `ATENCION_NO_ENCONTRADA`, `ATENCION_NO_EDITABLE`, `NO_ES_AUTOR`, `ATENCION_SIN_SERVICIOS`, `VERSION_EN_CONFLICTO` (guarda con control de versión y publica el aviso en la misma transacción)
- [x] T021 [US1] Agregado `Atencion` con transición `BORRADOR → FINALIZADA` y VO `ExamenFisico` con sus rangos
- [x] T022 [US1] Puertos `ReglaFinalizacionAtencion[]` y `EfectoFinalizacionAtencion[]` (multi-provider por token) que `FinalizarAtencionService` ejecuta dentro de la transacción; 009 registra su regla "al menos un servicio" y su efecto "publicar ATENCION_FINALIZADA" (Nest no soporta multi-provider por token: `ExtensionesFinalizacionAtencionRegistro` (adaptador neutro, vacío al arrancar) que M1-010, M1-011 y M1-012 llenan en `onModuleInit`; las reglas corren antes de congelar precios y los efectos después, dentro de la misma transacción)
- [x] T023 [US1] Pantalla «Atención clínica» (`/atenciones/:id`) en `frontend/src/pages/clinica/RegistrarAtencionClinicaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica (`frontend/src/pages/clinica/RegistrarAtencionClinicaPage.tsx` (lista `/atenciones` y editor `/atenciones/:atencionId`); la mascota se indica con su identificador (`?mascotaId=&citaId=&hospitalizacionId=`), sin buscador (decisión de implementación por confirmar))

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — Solo el autor edita un borrador y nada cambia después de finalizar (Prioridad: P1)

**Goal**: Como veterinario, quiero que mi borrador solo lo edite yo y que lo finalizado no cambie, para que la historia sea confiable.

**Independent Test**: Se puede intentar editar con otro veterinario y después de finalizar, comprobando los rechazos.

### Tests for User Story 2

- [x] T024 [P] [US2] Prueba «Otro veterinario»: dado un borrador de la Dra. Gómez, cuando otro veterinario intenta editarlo, entonces se rechaza con `NO_ES_AUTOR` (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`)
- [x] T025 [P] [US2] Prueba «Finalizada»: dada una atención `FINALIZADA`, cuando se intenta editar, entonces se rechaza con `ATENCION_NO_EDITABLE` y se sugiere una adenda (M1-014) (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`)
- [x] T026 [P] [US2] Prueba «Descartar borrador»: dado un borrador abierto por error, cuando el autor lo descarta, entonces se elimina sin publicar ningún evento (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`)
- [x] T027 [P] [US2] Prueba «Listar mis borradores»: dado un veterinario con dos borradores abiertos y un borrador de otro colega, cuando abre «Mis borradores», entonces ve solo sus dos borradores, no el de su colega — técnico: `GET /api/atenciones?estado=BORRADOR` (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T028 [US2] `DELETE /api/atenciones/{atencionId}` (Descarta un borrador): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos — errores: `ATENCION_NO_ENCONTRADA`, `ATENCION_NO_EDITABLE`, `NO_ES_AUTOR`
- [x] T029 [US2] `GET /api/atenciones` (Mis borradores): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: User Story 3 — Urgencias y evolución de hospitalizados (Prioridad: P2)

**Goal**: Como veterinario, quiero registrar urgencias sin cita y evoluciones de pacientes hospitalizados, para que también se cobren y descuenten.

**Independent Test**: Se puede registrar una evolución con `hospitalizacionId` y ver el cargo en M3 agrupado por hospitalización.

### Tests for User Story 3

- [x] T030 [P] [US3] Prueba «Urgencia»: dada una urgencia registrada por recepción como cita inmediata en M2 (M2-005), cuando el veterinario la atiende desde la sala de espera, entonces la atención de urgencia lleva la cita y Facturación aplica el recargo nocturno o de festivo con sus propias reglas (M3-002) (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`)
- [x] T031 [P] [US3] Prueba «Evolución sin hospitalización»: dada una atención de tipo evolución, cuando se crea sin indicar la hospitalización, entonces se rechaza con `TIPO_ATENCION_INVALIDO` — técnico: tipo `EVOLUCION`; sin `hospitalizacionId` (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`)
- [x] T032 [P] [US3] Prueba «Mascota fallecida»: dada una mascota `FALLECIDA`, cuando se intenta crear una atención, entonces se rechaza con `MASCOTA_FALLECIDA` (`test/e2e/registrar-atencion-clinica.e2e-spec.ts`)

### Implementation for User Story 3

- [x] T033 [US3] Índice único parcial `atencion(cita_id) WHERE cita_id IS NOT NULL`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/clinica/registrar-atencion-clinica.repository.spec.ts` («una cita solo tiene una atención, también si llegan dos a la vez (índice único parcial)»).
- [x] T034 [US3] Validar `hospitalizacionId`: obligatorio si `tipo = EVOLUCION` y rechazado con `TIPO_ATENCION_INVALIDO` en los demás tipos (`Atencion.validarInicio`)

**Checkpoint**: la historia 3 funciona y se puede demostrar sola.

---

## Phase 6: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T035 Cubrir con prueba y código: Una cita solo puede tener una atención (`CITA_YA_TIENE_ATENCION`). (prueba también la carrera de dos aperturas a la vez (con el doble en memoria; el índice real, en la integración sin ejecutar))
- [x] T036 Cubrir con prueba y código: Los borradores no vencen; la pantalla "Mis borradores" los lista para no olvidarlos.
- [x] T037 Cubrir con prueba y código: El examen físico valida rangos: temperatura 30–45 °C, FC 20–300, FR 5–150, condición corporal 1–9, peso 0,01–999,99 kg.
- [x] T038 Cubrir con prueba y código: M1 no valida `citaId` ni `hospitalizacionId` contra M2 (no hay llamada en ese sentido): los recibe de la navegación y los informa en el evento.
- [x] T039 Cubrir con prueba y código: Una atención sin cita (por ejemplo, un control que el veterinario hace directamente) es válida; en ese caso M2 no tiene nada que cerrar.
- [x] T040 Cubrir con prueba y código: Las extensiones agregan sus reglas de finalización con sus propios errores: `RECETA_SIN_ITEMS` (M1-011) y `CONSENTIMIENTO_REQUERIDO` (M1-012); la atención base solo los propaga.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T041 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores (`/docs-json` verificado en el e2e)
- [x] T042 Verificar NFR-001 — Confiabilidad: el evento sale si y solo si la atención quedó finalizada (outbox). (e2e: si el outbox falla, la atención sigue en borrador, sin precio congelado y sin cambio de peso)
- [x] T043 Verificar NFR-002 — Rendimiento: guardar un borrador y finalizar una atención se sienten inmediatos para el veterinario. — *técnico*: guardar borrador p95 < 300 ms; finalizar p95 < 500 ms. `test/integration/clinica/registrar-atencion-clinica.repository.spec.ts` verificó el guardado y lectura de una atención con PostgreSQL 16 real el 8-dic-2026. Cierre 2: escrita la medición con la transacción y el outbox reales (`test/integration/clinica/registrar-atencion-clinica.rendimiento.spec.ts`): guardar un borrador p95 de 18,3 ms contra 300 ms y finalizar una atención (con servicio, vacuna y las extensiones de M1-010, M1-011 y M1-012) p95 de 40,1 ms contra 500 ms. El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).
- [x] T044 Verificar NFR-003 — Integridad: cada línea de servicio o insumo lleva un identificador propio y estable, para que M3 y M4 no procesen dos veces la misma línea. — *técnico*: `lineaId` único; idempotencia en M3 y M4 (e2e: cada línea con su `lineaId` en el aviso (dos servicios iguales son dos líneas))
- [x] T045 Medir los criterios de éxito SC-001, SC-002, SC-003 con las pruebas de esta feature (SC-001 (un solo aviso aunque dos peticiones lleguen a la vez), SC-002 (lo finalizado no cambia) y SC-003 (un cambio posterior de precio no toca lo finalizado) medidos en el e2e)
- [x] T046 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-009-registrar-atencion-clinica.md` con `docs/test-case-template.md`
- [x] T047 Revisar la marca `// Feature M1-009` en todos los archivos y que `npm test` y `npm run lint` pasen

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
- **User Story 3 (P2)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M1-002 Gestionar servicios y precio base](../../002-gestionar-servicios-y-precio-base/1-functional/gestionar_servicios_y_precio_base.md) — aporta `servicio`.
- [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md) — aporta `mascota`.
- `tutor` la crea [M1-003 Gestionar tutores](../../003-gestionar-tutores/1-functional/gestionar_tutores.md) (dependencia indirecta).

### Integración con otros módulos

- Para probar `ATENCION_FINALIZADA` de punta a punta hacen falta sus consumidores: `M2-010` Marcar cita como atendida (repo `modulo-2-agenda`), `M3-004` Registrar cargos de la atención (repo `modulo-3-facturacion`), `M4-007` Descontar insumos aplicados (repo `modulo-4-farmacia`).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del monorrepo.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- La navegación desde M2 llega con `?mascotaId=…&citaId=…` o `?mascotaId=…&hospitalizacionId=…` (ver plataforma, Frontend).
