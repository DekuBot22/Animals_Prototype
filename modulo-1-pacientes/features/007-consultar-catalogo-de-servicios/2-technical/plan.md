# Implementation Plan: Consultar catálogo de servicios

**Date**: 2026-11-26  
**Spec**: [consultar_catalogo_de_servicios.md](../1-functional/consultar_catalogo_de_servicios.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `catalogos` · **Feature**: `M1-007` · **Tipo**: Servicio REST que este módulo expone a otros módulos · **Fase global**: 1  
**Depende de**: [M1-002 Gestionar servicios y precio base](../../002-gestionar-servicios-y-precio-base/1-functional/gestionar_servicios_y_precio_base.md)  

## Summary

Servicio de solo lectura con los servicios activos: M2 lo usa al agendar para conocer la duración de cada servicio; las pantallas de M1 lo usan al registrar servicios aplicados.

- Implementa el servicio `S-M1-02` exactamente como lo define el contrato de integración.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `pacientes`; no crea tablas; usa `servicio`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: Rendimiento: la consulta del catálogo se siente inmediata para la agenda y las pantallas de atención. — *técnico*: p95 < 150 ms.  
**Constraints**: M2 no guarda el precio del servicio; solo su código, nombre y duración en la cita.  
**Scale/Scope**: 0 endpoint(s) propios, 2 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/007-consultar-catalogo-de-servicios/
├── 1-functional/consultar_catalogo_de_servicios.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── S-M1-02-consultar-catalogo-de-servicios.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-007-consultar-catalogo-de-servicios.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── catalogos/
│   │       └── servicio-vista-consulta.ts
│   └── ports/
│       └── in/
│           └── catalogos/
│               └── consultar-catalogo-de-servicios.use-case.ts
├── application/
│   └── services/
│       └── catalogos/
│           └── consultar-catalogo-de-servicios.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── catalogos/
    │               └── consultar-catalogo-de-servicios.controller.ts
    └── config/
        └── catalogos.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── catalogos/
│       └── consultar-catalogo-de-servicios.service.spec.ts
└── contract/
    └── s-m1-02.contract-spec.ts
```

**Structure Decision**: Servicio entre módulos: controller de solo lectura que cumple el contrato al pie de la letra; los cambios de forma solo se hacen acordándolos (ver contrato). Todo archivo nuevo empieza con `// Feature M1-007`.

## Modelo de datos

**Tablas que usa sin crearlas**: `servicio` (de M1-002)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/servicios` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |
| `GET /api/servicios/{servicioId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/servicios` — S-M1-02: Consultar catálogo de servicios

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| Parámetros | query |  | `agendable` (opcional), `categoria` (opcional), `q` (opcional); solo servicios activos |

**Respuesta**: 200 con `items[].servicioId`, `items[].codigo`, `items[].nombre`, `items[].categoria`, `items[].duracionMin`, `items[].agendable`, `items[].requiereConsentimiento`, `items[].precioBase`, `items[].preciosPorTamano`, `items[].categoriaImpuesto`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

### `GET /api/servicios/{servicioId}` — S-M1-02: Consultar catálogo de servicios

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| Parámetros | query |  | — |

**Respuesta**: 200 con `(mismos campos de un item)`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `SERVICIO_NO_ENCONTRADO` | El servicio no existe o está archivado. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

## Servicio expuesto

`S-M1-02` Consultar catálogo de servicios — lo consumen `M2-004` y las pantallas de la app de M1. Contrato: [contracts/S-M1-02-consultar-catalogo-de-servicios.md](contracts/S-M1-02-consultar-catalogo-de-servicios.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `NO_AUTENTICADO` | 401 | Su sesión no es válida o venció; inicie sesión de nuevo. |
| `PROHIBIDO` | 403 | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| `SERVICIO_NO_ENCONTRADO` | 404 | El servicio no existe o está archivado. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-007-consultar-catalogo-de-servicios` desde `develop` (la ejecuta el usuario)
- [x] T002 Registrar en `src/infrastructure/config/catalogos.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/catalogos/`: `ServicioVistaConsulta` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Reutiliza los errores de dominio `SERVICIO_NO_ENCONTRADO` (M1-002); no crea errores nuevos
- [x] T005 Puerto de entrada `ConsultarCatalogoDeServiciosUseCase` y puertos de salida
- [ ] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas (código hecho: `PrismaServicioRepository.listarActivos` filtra siempre por `clinicaId` y la prueba `test/integration/catalogos/consultar-catalogo-de-servicios.repository.spec.ts` está escrita; falta ejecutarla contra PostgreSQL real, se omite sin `TEST_DATABASE_URL`)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La agenda conoce los servicios y su duración (Prioridad: P1)

**Goal**: Como módulo de agenda, quiero consultar los servicios agendables con su duración, para reservar el tiempo correcto.

**Independent Test**: Se puede consultar `agendable=true` desde M2 y ver la duración de cada servicio.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Agendables»: dado 10 servicios, 6 agendables y 1 archivado, cuando M2 consulta `agendable=true`, entonces recibe los 6 activos agendables (`test/contract/s-m1-02.contract-spec.ts`)
- [x] T008 [P] [US1] Prueba «Servicio archivado»: dado un servicio archivado, cuando se consulta por id, entonces responde `404 SERVICIO_NO_ENCONTRADO` (`test/contract/s-m1-02.contract-spec.ts`)
- [x] T009 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/catalogos/consultar-catalogo-de-servicios.service.spec.ts`)
- [x] T010 [P] [US1] Prueba de contrato de `S-M1-02`: cada endpoint responde los campos, tipos y errores del contrato (`test/contract/s-m1-02.contract-spec.ts`) (el archivo se llama `s-m1-02.contract.spec.ts`, no `.contract-spec.ts`: Jest solo recoge `*.spec.ts`; T007 y T008 viven en él con ese nombre)

### Implementation for User Story 1

- [x] T011 [US1] `GET /api/servicios` (S-M1-02: Consultar catálogo de servicios): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `NO_AUTENTICADO`, `PROHIBIDO`
- [x] T012 [US1] `GET /api/servicios/{servicioId}` (S-M1-02: Consultar catálogo de servicios): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `SERVICIO_NO_ENCONTRADO`, `NO_AUTENTICADO`, `PROHIBIDO`

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T013 Cubrir con prueba y código: El precio que viaja aquí es informativo; el precio que se cobra es el congelado al finalizar la atención.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T014 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [ ] T015 Verificar NFR-001 — Rendimiento: la consulta del catálogo se siente inmediata para la agenda y las pantallas de atención. — *técnico*: p95 < 150 ms (código hecho: consulta sin paginar, ordenada por nombre y con `clinica_id` al frente del índice existente; la prueba de p95 con 500 servicios está escrita en el archivo de integración pero no se midió: necesita PostgreSQL real)
- [x] T016 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T017 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-007-consultar-catalogo-de-servicios.md` con `docs/test-case-template.md`
- [x] T018 Revisar la marca `// Feature M1-007` en todos los archivos y que `npm test` y `npm run lint` pasen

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

### Dependencias con otras features

- [M1-002 Gestionar servicios y precio base](../../002-gestionar-servicios-y-precio-base/1-functional/gestionar_servicios_y_precio_base.md) — aporta `servicio`.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
