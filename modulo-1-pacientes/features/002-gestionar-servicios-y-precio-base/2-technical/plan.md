# Implementation Plan: Gestionar servicios y precio base

**Date**: 2026-11-26  
**Spec**: [gestionar_servicios_y_precio_base.md](../1-functional/gestionar_servicios_y_precio_base.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `catalogos` · **Feature**: `M1-002` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

El administrador mantiene el catálogo de servicios clínicos: duración (para la agenda de M2), si requiere consentimiento, categoría de impuesto y precio base, opcionalmente distinto por tamaño de la mascota (pequeño, mediano, grande o gigante). M1 es el dueño de este precio; M3 lo recibe congelado en `ATENCION_FINALIZADA`.

- Expone 5 endpoint(s) REST propios con guard de rol.
- Crea las tablas `servicio`, `servicio_precio_historial`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-002** — El sistema DEBE validar código único entre los servicios no archivados, duración de 5 a 480 minutos en múltiplos de 5, precios >= 0 con máximo 2 decimales y una categoría de impuesto válida. — *técnico*: el código es único con el índice parcial `(clinica_id, codigo) WHERE archivado_en IS NULL`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `pacientes`; crea `servicio`, `servicio_precio_historial`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: M1 es el único dueño del precio de los servicios clínicos. Archivar nunca borra; un servicio archivado no se agenda ni se aplica.  
**Scale/Scope**: 5 endpoint(s) propios, 0 de servicio, 2 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/002-gestionar-servicios-y-precio-base/
├── 1-functional/gestionar_servicios_y_precio_base.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-002-gestionar-servicios-y-precio-base.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── catalogos/
│   │       ├── servicio-clinico.ts
│   │       └── historial-precio.ts
│   ├── errors/
│   │   ├── servicio-no-encontrado.error.ts
│   │   ├── codigo-servicio-duplicado.error.ts
│   │   └── precio-invalido.error.ts
│   └── ports/
│       ├── in/
│       │   └── catalogos/
│       │       └── gestionar-servicios-y-precio-base.use-case.ts
│       └── out/
│           └── catalogos/
│               ├── servicio.repository.port.ts
│               └── servicio-precio-historial.repository.port.ts
├── application/
│   └── services/
│       └── catalogos/
│           └── gestionar-servicios-y-precio-base.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── catalogos/
    │   │           └── gestionar-servicios-y-precio-base.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── catalogos/
    │               ├── prisma-servicio.repository.ts
    │               └── prisma-servicio-precio-historial.repository.ts
    └── config/
        └── catalogos.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_gestionar_servicios_y_precio_base/
        └── migration.sql

test/
├── unit/
│   └── catalogos/
│       └── gestionar-servicios-y-precio-base.service.spec.ts
├── e2e/
│   └── gestionar-servicios-y-precio-base.e2e-spec.ts
└── integration/
    └── catalogos/
        └── gestionar-servicios-y-precio-base.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── catalogos/
            └── GestionarServiciosYPrecioBasePage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M1-002`.

## Modelo de datos

### `servicio` — Servicios clínicos con precio base

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| codigo | text | Índice único parcial (clinica_id, codigo) `WHERE archivado_en IS NULL`; `^[A-Z0-9-]{2,20}$` |
| nombre | text |  |
| categoria | text | `CONSULTA` \| `URGENCIA` \| `VACUNACION` \| `PROCEDIMIENTO` \| `CIRUGIA` \| `LABORATORIO` \| `IMAGENES` \| `PELUQUERIA` \| `OTRO` |
| duracion_min | int | 5 a 480, múltiplo de 5 |
| agendable | bool |  |
| requiere_consentimiento | bool |  |
| precio_base | numeric(12,2) | >= 0 |
| precios_por_tamano | jsonb | `{PEQUENO?, MEDIANO?, GRANDE?, GIGANTE?}` >= 0 |
| categoria_impuesto | text | `GENERAL` \| `REDUCIDA` \| `EXENTO` \| `EXCLUIDO` |
| activo | bool |  |
| archivado_en | timestamptz |  |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `servicio_precio_historial` — Cambios de precio

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| servicio_id | uuid | FK |
| precio_anterior, precio_nuevo | numeric(12,2) |  |
| precios_tamano_anterior, precios_tamano_nuevo | jsonb |  |
| cambiado_por | uuid |  |
| cambiado_en | timestamptz | now() |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /admin/servicios` | ADMIN_CLINICA | No |
| `POST /admin/servicios` | ADMIN_CLINICA | No |
| `PUT /admin/servicios/{servicioId}` | ADMIN_CLINICA | No |
| `PATCH /admin/servicios/{servicioId}/archivar` | ADMIN_CLINICA | No |
| `GET /admin/servicios/{servicioId}/historial-precios` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /admin/servicios` — Catálogo completo (incluye archivados con filtro)

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q, categoria, incluirArchivados, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página con `version`

### `POST /admin/servicios` — Crea servicio

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| codigo | string | Sí |  |
| nombre | string | Sí |  |
| categoria | enum | Sí |  |
| duracionMin | int | Sí |  |
| agendable | bool | Sí |  |
| requiereConsentimiento | bool | No | default según categoría |
| precioBase | decimal | Sí |  |
| preciosPorTamano | objeto | No |  |
| categoriaImpuesto | enum | Sí |  |

**Respuesta**: 201 con `servicioId` y `version`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `CODIGO_SERVICIO_DUPLICADO` | Ya existe un servicio con ese código. |
| 400 | `PRECIO_INVALIDO` | El precio debe ser un decimal >= 0 con máximo 2 decimales. |

### `PUT /admin/servicios/{servicioId}` — Edita servicio (código no editable)

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| (mismos campos salvo codigo) |  |  |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `SERVICIO_NO_ENCONTRADO` | El servicio no existe o está archivado. |
| 400 | `PRECIO_INVALIDO` | El precio debe ser un decimal >= 0 con máximo 2 decimales. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `PATCH /admin/servicios/{servicioId}/archivar` — Archiva

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `SERVICIO_NO_ENCONTRADO` | El servicio no existe o está archivado. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `GET /admin/servicios/{servicioId}/historial-precios` — Historial

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 `{ items }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `SERVICIO_NO_ENCONTRADO` | El servicio no existe o está archivado. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CODIGO_SERVICIO_DUPLICADO` | 409 | Ya existe un servicio con ese código. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `PRECIO_INVALIDO` | 400 | El precio debe ser un decimal >= 0 con máximo 2 decimales. |
| `SERVICIO_NO_ENCONTRADO` | 404 | El servicio no existe o está archivado. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-002-gestionar-servicios-y-precio-base` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_gestionar_servicios_y_precio_base` con `servicio`, `servicio_precio_historial` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/catalogos/gestionar-servicios-y-precio-base.repository.spec.ts` («Código repetido: el índice único parcial rechaza el segundo, también en una carrera entre dos altas», «los CHECK de la base rechazan lo que el dominio ya rechaza (duración, precio, categoría, impuesto, código)», «Cambio de precio: el servicio y su historial se guardan juntos, con quién y cuándo (hora de la base)»).
- [x] T003 Registrar en `src/infrastructure/config/catalogos.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 SQL manual en la migración de `servicio`: `CREATE UNIQUE INDEX servicio_codigo_activo_uq ON servicio (clinica_id, codigo) WHERE archivado_en IS NULL` (Prisma no genera índices parciales); `CODIGO_SERVICIO_DUPLICADO` se traduce desde este índice

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/catalogos/`: `ServicioClinico`, `HistorialPrecio` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `SERVICIO_NO_ENCONTRADO` → 404, `CODIGO_SERVICIO_DUPLICADO` → 409, `PRECIO_INVALIDO` → 400
- [x] T007 Puerto de entrada `GestionarServiciosYPrecioBaseUseCase` y puertos de salida (acceso a datos de `servicio`, `servicio_precio_historial`)
- [x] T008 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/catalogos/gestionar-servicios-y-precio-base.repository.spec.ts` («aislamiento: una clínica no ve, edita, archiva ni consulta el historial de los servicios de otra»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador crea y edita servicios (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero mantener los servicios con su precio base, duración y categoría de impuesto, para que la agenda, la atención y la facturación usen los mismos datos.

**Independent Test**: Se puede crear un servicio, agendarlo en M2 y verlo cobrado en M3 con su precio base.

### Tests for User Story 1

- [x] T009 [P] [US1] Prueba «Crear servicio»: dado un código que no existe, cuando crea "Consulta general" de 30 minutos, precio 60.000, `GENERAL`, agendable, entonces queda activo y aparece en el catálogo de servicios — técnico: aparece en `GET /api/servicios` (`test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts`) (cubierta en `GET /admin/servicios` y, desde M1-007, también en `GET /api/servicios`: prueba «Crear servicio (T009)» al final del mismo archivo e2e, con los campos exactos del contrato `S-M1-02`)
- [x] T010 [P] [US1] Prueba «Precio por tamaño»: dado un servicio de baño con precios por tamaño, cuando se registra una atención de un perro grande, entonces la línea se congela con el precio de `GRANDE`; si el tamaño no tiene precio propio, se usa el precio base (`test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts`) (M1-009 ya congela el precio al finalizar con `resolverPrecio(tamaño de la mascota)` y lo prueba en `test/e2e/registrar-atencion-clinica.e2e-spec.ts` «Precio por tamaño (T010 de M1-002)»; hecho con M1-010: la línea se agrega por la API `POST /api/atenciones/{id}/servicios` y se prueba en `test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts` (con dobles en memoria, no con PostgreSQL, como el resto de las pruebas e2e de M1))
- [x] T011 [P] [US1] Prueba «Código repetido»: dado un servicio con el código CONS-GEN, cuando se crea otro con ese código, entonces se rechaza con `CODIGO_SERVICIO_DUPLICADO` (`test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/catalogos/gestionar-servicios-y-precio-base.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/catalogos/gestionar-servicios-y-precio-base.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («NFR-001: si el historial falla, la transacción se revierte: el precio y la versión siguen como estaban», «aislamiento: una clínica no ve, edita, archiva ni consulta el historial de los servicios de otra»).

### Implementation for User Story 1

- [x] T014 [US1] `GET /admin/servicios` (Catálogo completo (incluye archivados con filtro)): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T015 [US1] `POST /admin/servicios` (Crea servicio): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `CODIGO_SERVICIO_DUPLICADO`, `PRECIO_INVALIDO`
- [x] T016 [US1] `PUT /admin/servicios/{servicioId}` (Edita servicio (código no editable)): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `SERVICIO_NO_ENCONTRADO`, `PRECIO_INVALIDO`, `VERSION_EN_CONFLICTO`
- [x] T017 [US1] VO `PrecioBase` (decimal.js, >= 0, 2 decimales) y `PreciosPorTamano` con la regla de resolución por tamaño (`resolverPrecio(tamano)`) usada por M1-009 al finalizar
- [x] T018 [US1] Pantalla «Servicios y tarifas» (`/configuracion/servicios`) en `frontend/src/pages/catalogos/GestionarServiciosYPrecioBasePage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — Los cambios de precio quedan en el historial y no tocan lo ya atendido (Prioridad: P1)

**Goal**: Como administrador, quiero cambiar precios sin alterar atenciones ya cerradas, para mantener la facturación correcta.

**Independent Test**: Se puede cambiar un precio y verificar que una atención finalizada antes conserva el suyo.

### Tests for User Story 2

- [x] T019 [P] [US2] Prueba «Cambio de precio»: dado un servicio con precio 60.000, cuando se cambia a 65.000, entonces queda una entrada de historial con ambos valores, quién y cuándo (`test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts`)
- [x] T020 [P] [US2] Prueba «Atención en borrador»: dada una atención en borrador con ese servicio, cuando se finaliza después del cambio, entonces la línea se congela con 65.000 (`test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts`) (M1-009 ya congela con el precio vigente al finalizar y lo prueba en `test/e2e/registrar-atencion-clinica.e2e-spec.ts` «Atención en borrador (T020 de M1-002)» (65.000 tras el cambio, y un cambio posterior no toca lo finalizado); hecho con M1-010: la línea se agrega por la API y se prueba en `test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts` (con dobles en memoria, no con PostgreSQL))
- [x] T021 [P] [US2] Prueba «Archivar»: dado un servicio usado en atenciones, cuando se archiva, entonces deja de ofrecerse en agenda y atención; el historial lo conserva (`test/e2e/gestionar-servicios-y-precio-base.e2e-spec.ts`) (hecho y verificado en M1: el archivado sale del catálogo de administración y de `GET /api/servicios` (lista y por id, 404 `SERVICIO_NO_ENCONTRADO`; prueba «Archivar (T021)» al final del archivo e2e) y se conserva con su historial; M1-010 ya no deja agregar a una atención un servicio archivado (prueba «Archivar (T021 de M1-002)» en `test/e2e/registrar-servicios-e-insumos-aplicados.e2e-spec.ts`) y la atención finalizada lo conserva; sigue `[ ]` solo por la agenda de M2-004, que aún no existe) Cerrada por el orquestador el 16-dic-2026: M2 rechaza en la agenda un servicio archivado (`agendar-cita.e2e-spec.ts`, `SERVICIO_NO_ENCONTRADO`, y el contrato `s-m1-02.client.contract.spec.ts`).

### Implementation for User Story 2

- [x] T022 [US2] `PATCH /admin/servicios/{servicioId}/archivar` (Archiva): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `SERVICIO_NO_ENCONTRADO`, `VERSION_EN_CONFLICTO`
- [x] T023 [US2] `GET /admin/servicios/{servicioId}/historial-precios` (Historial): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `SERVICIO_NO_ENCONTRADO`
- [x] T024 [US2] Escribir el historial en la misma transacción que el cambio de precio

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T025 Cubrir con prueba y código: Las estancias de hospitalización no son servicios de M1: su tarifa es de las jaulas de M2 (M2-002). (no existe categoría de hospitalización: se rechaza con `DATOS_INVALIDOS`)
- [x] T026 Cubrir con prueba y código: Un servicio de cirugía se crea marcado como «requiere consentimiento»; se puede cambiar. — *técnico*: `requiereConsentimiento = true` por defecto en `CIRUGIA`
- [x] T027 Cubrir con prueba y código: Un precio 0 es válido (por ejemplo, un control gratuito).
- [x] T028 Cubrir con prueba y código: Archivar un servicio es definitivo: no se vuelve a activar. Para volver a ofrecerlo se crea uno nuevo, igual que una jaula archivada en M2-002.
- [x] T029 Cubrir con prueba y código: El código de un servicio es único solo entre los servicios no archivados: se puede crear uno nuevo con el código de uno archivado. — *técnico*: índice único parcial `WHERE archivado_en IS NULL` sobre (`clinica_id`, `codigo`)

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T030 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T031 Verificar NFR-001 — Auditabilidad de precios. (misma transacción y prueba de atomicidad)
- [x] T032 Verificar NFR-002 — Los importes se manejan como decimales exactos, nunca como coma flotante. (decimales con `decimal.js` y `numeric(12,2)`; prueba de arquitectura contra coma flotante)
- [x] T033 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T034 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-002-gestionar-servicios-y-precio-base.md` con `docs/test-case-template.md`
- [x] T035 Revisar la marca `// Feature M1-002` en todos los archivos y que `npm test` y `npm run lint` pasen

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
- Decisión de diseño (por confirmar con el equipo): archivar un servicio es definitivo; para volver a ofrecerlo se crea uno nuevo (igual que una jaula archivada en M2-002). El código es único solo entre los servicios no archivados (índice único parcial), así se puede crear uno nuevo con el código de uno archivado.
