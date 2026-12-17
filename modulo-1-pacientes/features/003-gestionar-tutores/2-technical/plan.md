# Implementation Plan: Gestionar tutores

**Date**: 2026-11-26  
**Spec**: [gestionar_tutores.md](../1-functional/gestionar_tutores.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `registro` · **Feature**: `M1-003` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

La recepcionista registra y actualiza a los tutores: documento único en la clínica, contacto, datos de facturación y la autorización expresa para recibir recordatorios.

- Expone 3 endpoint(s) REST propios con guard de rol.
- Publica `TUTOR_ACTUALIZADO` por outbox en la misma transacción del cambio.
- Crea las tablas `tutor`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-004** — El sistema DEBE registrar la autorización de recordatorios solo por acción explícita; mientras nadie la marque, el tutor queda sin autorización. — *técnico*: `aceptaRecordatorios = false` por defecto

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `pacientes`; crea `tutor`; usa `outbox_evento`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: La búsqueda de tutores responde de forma ágil aunque la clínica tenga muchos tutores registrados. — *técnico*: p95 < 300 ms con 50.000 tutores.  
**Constraints**: El tutor es quien recibe la factura (M3) y los recordatorios (M2). Un tutor pertenece a una sola clínica; otra clínica puede registrar a la misma persona por separado. M1 es el dueño de la autorización de recordatorios; M2 solo la copia y la actualiza con `TUTOR_ACTUALIZADO`.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 1 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/003-gestionar-tutores/
├── 1-functional/gestionar_tutores.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-TUTOR_ACTUALIZADO.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-003-gestionar-tutores.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── registro/
│   │       └── tutor.ts
│   ├── errors/
│   │   ├── tutor-no-encontrado.error.ts
│   │   ├── documento-duplicado.error.ts
│   │   ├── documento-invalido.error.ts
│   │   └── busqueda-muy-corta.error.ts
│   └── ports/
│       ├── in/
│       │   └── registro/
│       │       └── gestionar-tutores.use-case.ts
│       └── out/
│           └── registro/
│               └── tutor.repository.port.ts
├── application/
│   └── services/
│       └── registro/
│           └── gestionar-tutores.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── registro/
    │   │           └── gestionar-tutores.controller.ts
    │   └── out/
    │       ├── persistence/
    │       │   └── registro/
    │       │       └── prisma-tutor.repository.ts
    │       └── messaging/   # usa el OutboxRepository y el relevo de la base
    └── config/
        └── registro.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_gestionar_tutores/
        └── migration.sql

test/
├── unit/
│   └── registro/
│       └── gestionar-tutores.service.spec.ts
├── e2e/
│   └── gestionar-tutores.e2e-spec.ts
├── integration/
│   └── registro/
│       └── gestionar-tutores.repository.spec.ts
└── contract/
    └── tutor-actualizado.publicacion.contract-spec.ts

frontend/
└── src/
    └── pages/
        └── registro/
            └── GestionarTutoresPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M1-003`.

## Modelo de datos

### `tutor` — Responsables de las mascotas

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| tipo_documento | text | `CC` \| `CE` \| `NIT` \| `PASAPORTE` \| `PPT` |
| numero_documento | text | UNIQUE(clinica_id, tipo_documento, numero_documento) |
| nombres | text | Razón social si es NIT |
| apellidos | text | Nulo si es NIT |
| email | text |  |
| telefono | text | 7 a 15 dígitos |
| direccion, ciudad | text |  |
| acepta_recordatorios | bool | default false (autorización expresa) |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `outbox_evento` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/tutores` | RECEPCIONISTA, ADMIN_CLINICA, VETERINARIO | No |
| `POST /api/tutores` | RECEPCIONISTA, ADMIN_CLINICA | No |
| `PUT /api/tutores/{tutorId}` | RECEPCIONISTA, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/tutores` — Busca tutores

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA`, `VETERINARIO` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q | query | Sí | Mín. 2 caracteres |
| pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página de `{ tutorId, nombre, tipoDocumento, numeroDocumento, telefono, mascotasActivas }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `BUSQUEDA_MUY_CORTA` | La búsqueda necesita al menos 2 caracteres. |

### `POST /api/tutores` — Registra tutor

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| tipoDocumento | enum | Sí |  |
| numeroDocumento | string | Sí |  |
| nombres | string | Sí | Razón social si NIT |
| apellidos | string | Si no es NIT |  |
| email, telefono, direccion, ciudad | string | No |  |
| aceptaRecordatorios | bool | No | default false |

**Respuesta**: 201 `{ tutorId, version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `DOCUMENTO_DUPLICADO` | Ya existe un tutor con ese tipo y número de documento. |
| 400 | `DOCUMENTO_INVALIDO` | El número no corresponde al tipo de documento. |

### `PUT /api/tutores/{tutorId}` — Edita tutor

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| (mismos campos) |  |  |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `TUTOR_NO_ENCONTRADO` | El tutor no existe en la clínica. |
| 409 | `DOCUMENTO_DUPLICADO` | Ya existe un tutor con ese tipo y número de documento. |
| 400 | `DOCUMENTO_INVALIDO` | El número no corresponde al tipo de documento. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Mensajería

- **Publica** `TUTOR_ACTUALIZADO` con routing key `pacientes.tutor.actualizado` en `veterinaria.events`, escrito en `outbox_evento` dentro de la transacción; lo consumen `M2-018` (`agenda.tutor-actualizado`). Esquema y ejemplo: [contracts/evento-TUTOR_ACTUALIZADO.md](contracts/evento-TUTOR_ACTUALIZADO.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `BUSQUEDA_MUY_CORTA` | 400 | La búsqueda necesita al menos 2 caracteres. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `DOCUMENTO_DUPLICADO` | 409 | Ya existe un tutor con ese tipo y número de documento. |
| `DOCUMENTO_INVALIDO` | 400 | El número no corresponde al tipo de documento. |
| `TUTOR_NO_ENCONTRADO` | 404 | El tutor no existe en la clínica. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-003-gestionar-tutores` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_gestionar_tutores` con `tutor` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/gestionar-tutores.repository.spec.ts` («Documento repetido: el índice único rechaza el segundo, también en una carrera; otra clínica sí puede», «los CHECK de la migración rechazan lo que el dominio ya rechaza (la base es la última defensa)», «T019: f_sin_tildes es inmutable y quita tildes; el índice GIN trigram existe»).
- [x] T003 Registrar en `src/infrastructure/config/registro.module.ts` los tokens de los puertos de esta feature y sus adaptadores (`registro.module.ts`; también importado en `app.module.ts`; el arranque completo se prueba en `app-completa.e2e-spec.ts`)
- [x] T004 Registrar `TUTOR_ACTUALIZADO` (routing `pacientes.tutor.actualizado`) en el catálogo de eventos del relevo del outbox (ya estaba declarado por la base en `modulo.config.ts`; verificado por la prueba de contrato y por el outbox, que rechaza un evento no declarado)

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/registro/`: `Tutor` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `TUTOR_NO_ENCONTRADO` → 404, `DOCUMENTO_DUPLICADO` → 409, `DOCUMENTO_INVALIDO` → 400, `BUSQUEDA_MUY_CORTA` → 400 (el filtro global traduce `ErrorDominio` por su código y HTTP; verificado en e2e con los cuatro códigos)
- [x] T007 Puerto de entrada `GestionarTutoresUseCase` y puertos de salida (acceso a datos de `tutor`)
- [x] T008 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/gestionar-tutores.repository.spec.ts` («Aislamiento: la búsqueda y la edición solo ven los tutores de la clínica del token»).
- [x] T009 Mapeador `SobreEvento<TutorActualizadoDatos>` con los campos del contrato (importes como texto, fechas con offset, `zonaHoraria` del token) y escritura en `outbox_evento` (`datosDeTutorActualizado` + `TutorEventosOutbox` sobre `FabricaSobres` y `OutboxPort`)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La recepcionista registra y busca tutores (Prioridad: P1)

**Goal**: Como recepcionista, quiero registrar y encontrar rápido a un tutor, para asociarle mascotas y agendar citas.

**Independent Test**: Se puede crear un tutor y encontrarlo por documento o nombre.

### Tests for User Story 1

- [x] T010 [P] [US1] Prueba «Registro»: dado un documento que no existe en la clínica, cuando registra al tutor con CC, nombres, teléfono y correo, entonces queda guardado con `aceptaRecordatorios = false` salvo que lo marque (`test/e2e/gestionar-tutores.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Documento repetido»: dado un tutor con CC 1082345678, cuando se registra otro con el mismo documento, entonces se rechaza con `DOCUMENTO_DUPLICADO` y se ofrece abrir el existente (`test/e2e/gestionar-tutores.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Empresa como tutor»: dado un tutor con NIT, cuando se registra, entonces se pide razón social en lugar de nombres y apellidos (`test/e2e/gestionar-tutores.e2e-spec.ts`)
- [x] T013 [P] [US1] Prueba «Documento con formato inválido»: dado un tutor con tipo de documento CC, cuando se registra con el número 12AB, entonces se rechaza con `DOCUMENTO_INVALIDO` (`test/e2e/gestionar-tutores.e2e-spec.ts`)
- [x] T014 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/registro/gestionar-tutores.service.spec.ts`)
- [x] T015 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/registro/gestionar-tutores.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («Aislamiento: la búsqueda y la edición solo ven los tutores de la clínica del token», «Atomicidad (T026): si el outbox falla, el cambio se revierte de verdad», «NFR-002: con 50.000 tutores la búsqueda tiene p95 < 300 ms y el planificador usa el índice trigram»).
- [x] T016 [P] [US1] Prueba de contrato: el sobre de `TUTOR_ACTUALIZADO` escrito en el outbox coincide con el esquema y el ejemplo del contrato (`test/contract/tutor-actualizado.publicacion.contract-spec.ts`) (`test/contract/tutor-actualizado.publicacion.spec.ts`: Jest solo recoge `*.spec.ts`, por eso no se llama `.contract-spec.ts`; lee `docs/contratos-integracion.md` y compara con el sobre real escrito en el outbox)

### Implementation for User Story 1

- [x] T017 [US1] `GET /api/tutores` (Busca tutores): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA, VETERINARIO)` → caso de uso → acceso a datos — errores: `BUSQUEDA_MUY_CORTA` (hecho: endpoint, roles, `BUSQUEDA_MUY_CORTA` y `mascotasActivas` real, que cuenta solo las mascotas `ACTIVA` del tutor; completado con M1-004 y probado en unitarias, e2e y de infraestructura)
- [x] T018 [US1] `POST /api/tutores` (Registra tutor): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `DOCUMENTO_DUPLICADO`, `DOCUMENTO_INVALIDO`
- [x] T019 [US1] VO `DocumentoIdentidad` con las reglas por tipo; búsqueda sin tildes con una función inmutable `f_sin_tildes(text)` que envuelve `unaccent` y un índice GIN trigram (`pg_trgm`) sobre `f_sin_tildes(nombres || ' ' || apellidos || ' ' || numero_documento)`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/gestionar-tutores.repository.spec.ts` («T019: f_sin_tildes es inmutable y quita tildes; el índice GIN trigram existe», «NFR-002: con 50.000 tutores la búsqueda tiene p95 < 300 ms y el planificador usa el índice trigram»).
- [x] T020 [US1] Pantalla «Tutores» (`/tutores`) en `frontend/src/pages/registro/GestionarTutoresPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica  (`/tutores`; 30 pruebas de la pantalla)

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — La recepcionista actualiza datos y autorizaciones (Prioridad: P2)

**Goal**: Como recepcionista, quiero actualizar el contacto y la autorización de recordatorios, para que los avisos lleguen a quien los aceptó y al correo vigente.

**Independent Test**: Se puede quitar la autorización de recordatorios de un tutor y comprobar que M2 recibe el aviso de tutor actualizado con el cambio. — *técnico*: verlo en la cola de M2 como `TUTOR_ACTUALIZADO`

### Tests for User Story 2

- [x] T021 [P] [US2] Prueba «Retirar autorización»: dado un tutor con dos mascotas y avisos pendientes que aceptaba recordatorios, cuando se desmarca la autorización, entonces se publica un `TUTOR_ACTUALIZADO` y M2 deja sin enviar los recordatorios y avisos pendientes de ese tutor (M2-018) (`test/e2e/gestionar-tutores.e2e-spec.ts`) (publicación verificada: el aviso con la autorización en falso queda en el outbox y cumple el contrato; «M2 deja sin enviar» es de M2-018, que aún no existe) Cerrada por el orquestador el 16-dic-2026: M2-018 deja sin enviar los avisos del tutor que retira la autorización (`actualizar-contacto-del-tutor.consumer.spec.ts`, PostgreSQL y RabbitMQ de agenda, 199 de 199).
- [x] T022 [P] [US2] Prueba «Cambio de correo»: dado un tutor con un aviso de vacuna programado, cuando se corrige su correo, entonces M2 envía el aviso al correo nuevo (`test/e2e/gestionar-tutores.e2e-spec.ts`) (publicación verificada con el correo nuevo; «M2 envía al correo nuevo» es de M2-018, que aún no existe) Cerrada por el orquestador el 16-dic-2026: M2-018 actualiza el correo del aviso pendiente y el envío usa el contacto vigente (`actualizar-contacto-del-tutor.consumer.spec.ts` y `enviar-recordatorios.service.spec.ts`, agenda 199 de 199).
- [x] T023 [P] [US2] Prueba «Cambio sin efecto en contacto»: dado un tutor, cuando se corrige solo su dirección, entonces no se publica ningún evento (`test/e2e/gestionar-tutores.e2e-spec.ts`)
- [x] T024 [P] [US2] Prueba «Edición concurrente»: dadas dos recepcionistas editando el mismo tutor, cuando guarda la segunda con versión vieja, entonces se rechaza con `VERSION_EN_CONFLICTO` (`test/e2e/gestionar-tutores.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T025 [US2] `PUT /api/tutores/{tutorId}` (Edita tutor): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `TUTOR_NO_ENCONTRADO`, `DOCUMENTO_DUPLICADO`, `DOCUMENTO_INVALIDO`, `VERSION_EN_CONFLICTO`
- [x] T026 [US2] Comparar el tutor antes y después de guardar; si cambió algún dato de contacto o la autorización, escribir el `TUTOR_ACTUALIZADO` en `outbox_evento` dentro de la misma transacción

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T027 Cubrir con prueba y código: La búsqueda ignora tildes y mayúsculas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/gestionar-tutores.repository.spec.ts` («La búsqueda ignora tildes y mayúsculas, busca por nombre, apellido y documento, y se pagina»).
- [x] T028 Cubrir con prueba y código: Un tutor no se borra; si ya no tiene mascotas activas simplemente deja de aparecer en las búsquedas por mascota. (no hay operación de borrado, probado; `mascotasActivas` real desde M1-004; la búsqueda por mascota es `GET /api/pacientes` de M1-006: tras transferir a Luna de Ana a Carlos, Ana ya no aparece y Carlos sí — e2e `consultar-paciente-y-tutor.e2e-spec.ts` «T028 (M1-003)»; la consulta SQL real se comprueba solo con PostgreSQL, prueba de integración escrita y omitida. Una mascota fallecida del tutor sí aparece, con su estado FALLECIDA, porque la spec de M1-006 lo manda)
- [x] T029 Cubrir con prueba y código: El veterinario puede buscar y ver tutores, pero no crearlos ni editarlos.
- [x] T030 Cubrir con prueba y código: Cambiar el documento de un tutor está permitido (error de digitación) y queda auditado; las facturas ya emitidas conservan el documento con el que se emitieron. (la auditoría es `actualizado_por`/`actualizado_en` más el aviso con el documento nuevo; no se guarda el documento anterior: ver decisión 9 en implementacion.md)

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T031 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T032 Verificar NFR-001 — Privacidad: los datos personales solo se muestran a roles de la clínica; los logs no guardan documentos completos. (prueba de arquitectura sin logs; los detalles de error no repiten el documento; el adaptador de Prisma oculta los datos de la consulta)
- [x] T033 Verificar NFR-002 — La búsqueda de tutores responde de forma ágil aunque la clínica tenga muchos tutores registrados. — *técnico*: p95 < 300 ms con 50.000 tutores. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/gestionar-tutores.repository.spec.ts` («NFR-002: con 50.000 tutores la búsqueda tiene p95 < 300 ms y el planificador usa el índice trigram»).
- [x] T034 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature (SC-001 y SC-002 con sus pruebas e2e; el índice único real queda para la prueba de integración)
- [x] T035 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-003-gestionar-tutores.md` con `docs/test-case-template.md`
- [x] T036 Revisar la marca `// Feature M1-003` en todos los archivos y que `npm test` y `npm run lint` pasen (marca verificada por la prueba de arquitectura; `npm test` y `npm run lint` en verde)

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


### Integración con otros módulos

- Para probar `TUTOR_ACTUALIZADO` de punta a punta hacen falta sus consumidores: `M2-018` Actualizar contacto del tutor (repo `modulo-2-agenda`).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
