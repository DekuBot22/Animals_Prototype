<!-- Feature M2-004 -->
# Implementation Plan: Consultar catálogo de servicios (M1)

**Date**: 2026-11-26  
**Spec**: [consultar_catalogo_de_servicios_m1.md](../1-functional/consultar_catalogo_de_servicios_m1.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-004` · **Tipo**: Cliente REST: consulta que este módulo hace a otro módulo · **Fase global**: 1  
**Depende de**: la base del módulo y el puerto de M2-003.

## Summary

La agenda consulta a M1 el catálogo de servicios para conocer los servicios agendables y su duración al consultar disponibilidad y al agendar. — *técnico*: Cliente HTTP hacia M1 (S-M1-02)

- Expone 1 endpoint(s) REST propios con guard de rol.
- Consulta `S-M1-02` con un cliente HTTP con timeout de 500 ms y circuit breaker (`opossum`).

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE consultar a M1 el catálogo de servicios en nombre del usuario, con las mismas protecciones ante fallas que la consulta de pacientes (M2-003). — *técnico*: S-M1-02 con las mismas cabeceras, timeout y circuit breaker que M2-003
- **FR-002** — La lista para Agenda contiene `servicioId`, `codigo`, `nombre` y `duracionMin` por servicio. Si M1 entrega una página, se conservan sus datos de paginación.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `@nestjs/axios`, `opossum`  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: Rendimiento: la consulta del catálogo a M1 responde con rapidez. — *técnico*: p95 < 150 ms en M1.  
**Constraints**: La duración de la cita es la del servicio en el momento de agendar.  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/004-consultar-catalogo-de-servicios-m1/
├── 1-functional/consultar_catalogo_de_servicios_m1.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── S-M1-02-consultar-catalogo-de-servicios.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-004-consultar-catalogo-de-servicios-m1.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── citas/
│   │       └── servicio-agendable.ts
│   ├── errors/
│   │   └── servicio-no-encontrado.error.ts
│   └── ports/
│       ├── in/
│       │   └── citas/
│       │       └── consultar-catalogo-de-servicios-m1.use-case.ts
│       └── out/
│           └── pacientes.port.ts
├── application/
│   └── services/
│       └── citas/
│           └── consultar-catalogo-de-servicios-m1.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── citas/
    │   │           └── consultar-catalogo-de-servicios-m1.controller.ts
    │   └── out/
    │       └── http/
    │           └── pacientes-http.client.ts
    └── config/
        └── citas.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── citas/
│       └── consultar-catalogo-de-servicios-m1.service.spec.ts
└── contract/
    └── s-m1-02.client.contract.spec.ts
```

**Structure Decision**: Cliente de otro módulo: puerto de salida en `domain/ports/out` y adaptador HTTP en `infrastructure/adapters/out/http`; el resto del módulo usa solo el puerto. Todo archivo nuevo empieza con `// Feature M2-004`.

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/pacientes/servicios` | RECEPCIONISTA, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/pacientes/servicios` — Servicios agendables de M1

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| agendable | query bool | No | Por defecto `true` |
| q | query | No | Máx. 100 caracteres |

**Respuesta**: 200 con `items` de tipo `{ servicioId, codigo, nombre, duracionMin }` y `pagina`, `tamanoPagina` y `total` si M1 entrega paginación.

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 424 | `PACIENTES_NO_DISPONIBLE` | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |

## Integración REST saliente

### `S-M1-02` Consultar catálogo de servicios (`M1-007`)

- Base: `PACIENTES_BASE_URL`; timeout `PACIENTES_TIMEOUT_MS` (500 ms); circuit breaker de 5 fallos y 30 s.
- Cabeceras: `Authorization` (token del usuario), `X-Modulo-Cliente: AGENDA`, `X-Correlacion-Id`.
- Endpoints: `GET /api/servicios`, `GET /api/servicios/{servicioId}`.

| Respuesta del proveedor | Qué hace este módulo |
|---|---|
| 200 con estructura y campos de Agenda válidos | Extrae los datos del servicio agendable |
| 404 con `ErrorApi` estructurado | Error de negocio con el mismo código (no cuenta para el circuito) |
| Timeout, 5xx, error de red, cuerpo malformado u otro 4xx | `424 PACIENTES_NO_DISPONIBLE`; nunca un valor supuesto |
| Circuito abierto | `424 PACIENTES_NO_DISPONIBLE` sin llamar |

Contrato: [contracts/S-M1-02-consultar-catalogo-de-servicios.md](contracts/S-M1-02-consultar-catalogo-de-servicios.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `PACIENTES_NO_DISPONIBLE` | 424 | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |
| `SERVICIO_NO_ENCONTRADO` | 404 | El servicio no existe o está archivado. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-004-consultar-catalogo-de-servicios-m1` desde `develop`. Jorge gestiona la rama.
- [x] T002 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Agregar `PACIENTES_BASE_URL` y `PACIENTES_TIMEOUT_MS` a `.env.example` y a la validación de configuración

**Checkpoint**: Citas arranca con la configuración de Pacientes.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/citas/`: `ServicioAgendable` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `SERVICIO_NO_ENCONTRADO` → 404
- [x] T006 Puerto de entrada `ConsultarCatalogoDeServiciosM1UseCase` y puertos de salida
- [x] T007 Puerto y adaptador HTTP para `S-M1-02` con la tabla de traducción de [Integración REST saliente](#integración-rest-saliente)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — M2 conoce los servicios y su duración (Prioridad: P1)

**Goal**: Como módulo de agenda, quiero consultar los servicios agendables con su duración, para reservar el tiempo correcto.

**Independent Test**: Se puede consultar con una simulación de M1 y ver la duración en la disponibilidad. — *técnico*: stub de M1

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Agendables»: dado M1 responde 6 servicios agendables, cuando la recepción abre la pantalla de agendar, entonces ve los 6 con su duración (`test/contract/s-m1-02.client.contract.spec.ts`)
- [x] T009 [P] [US1] Prueba «Archivado»: dado M1 responde `404 SERVICIO_NO_ENCONTRADO`, cuando se agenda con ese servicio, entonces se rechaza con `SERVICIO_NO_ENCONTRADO` (`test/contract/s-m1-02.client.contract.spec.ts`)
- [x] T010 [P] [US1] Prueba «M1 caído»: dado M1 no responde, cuando se consulta disponibilidad, entonces responde `424 PACIENTES_NO_DISPONIBLE` (`test/contract/s-m1-02.client.contract.spec.ts`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/consultar-catalogo-de-servicios-m1.service.spec.ts`)
- [x] T012 [P] [US1] Prueba de contrato del cliente de `S-M1-02` contra un stub con 200, 404, 5xx, timeout y cuerpo malformado (`test/contract/s-m1-02.client.contract.spec.ts`)

### Implementation for User Story 1

- [x] T013 [US1] `GET /api/pacientes/servicios` (Servicios agendables de M1): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `PACIENTES_NO_DISPONIBLE`
- [x] T014 [US1] Agregar `obtenerServicio(servicioId)` y `listarServicios()` al puerto `PacientesPort` de M2-003; prueba de contrato con los ejemplos de S-M1-02

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T015 Cubrir con prueba y código: M2 no guarda precios de servicios: solo código, nombre y duración en la cita. La consulta sin precios está verificada. Falta comprobar la copia al implementar M2-005. Cerrada por el orquestador el 16-dic-2026: `Cita` no tiene columna de precio y la e2e de `agendar-cita` compara la copia con código, nombre y duración.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T016 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T017 Verificar NFR-001 — Rendimiento: la consulta del catálogo a M1 responde con rapidez. — *técnico*: p95 < 150 ms en M1. Pendiente de medición en el servicio M1. Cerrada por el orquestador el 16-dic-2026: lo mide M1-007 T015 con PostgreSQL (`consultar-catalogo-de-servicios.repository.spec.ts`, p95 < 150 ms con 500 servicios y 5.000 en otras clínicas: pasó, pacientes 109 de 109).
- [x] T018 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T019 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-004-consultar-catalogo-de-servicios-m1.md` con `docs/test-case-template.md`
- [x] T020 Revisar la marca `// Feature M2-004` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Integración con otros módulos

- `S-M1-02` lo expone `M1-007` Consultar catálogo de servicios (repo `modulo-1-pacientes`); mientras no exista, se prueba con un stub del contrato.

## Notes

- El adaptador valida los campos que consume Agenda. El detalle agendable entrega código, nombre y duración.
- El filtro `q` aplica el máximo de 100 caracteres publicado por el DTO de M1. Ese límite está pendiente de documentar en el contrato común.
- T009 y T010 se verificaron en el cliente y el caso de uso. El uso al agendar y al consultar disponibilidad corresponde a M2-005.
- La configuración de T003 y el circuito se comparten con M2-003.
- M1 hoy responde el catálogo sin paginar (`{ items }`); la rama de paginación del validador y del caso de uso queda por si M1 llega a paginar.

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
