# Implementation Plan: Consultar paciente y tutor

**Date**: 2026-11-26  
**Spec**: [consultar_paciente_y_tutor.md](../1-functional/consultar_paciente_y_tutor.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `registro` · **Feature**: `M1-006` · **Tipo**: Servicio REST que este módulo expone a otros módulos · **Fase global**: 1  
**Depende de**: [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md)  

## Summary

Servicio de solo lectura con el que M2 (agendar, llegada, hospitalizar) y M3 (facturar) obtienen los datos del paciente, sus alertas y los datos de contacto y facturación del tutor. También lo usan las pantallas de M1.

- Implementa el servicio `S-M1-01` exactamente como lo define el contrato de integración.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `pacientes`; no crea tablas; usa `mascota`, `tutor`, `especie`, `raza`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: Rendimiento: las consultas de paciente y tutor se sienten inmediatas para quien las usa. — *técnico*: p95 < 200 ms.  
**Constraints**: Los demás módulos guardan solo una copia mínima (nombre, documento) en el momento de usarla; la fuente de verdad sigue en M1.  
**Scale/Scope**: 0 endpoint(s) propios, 3 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/006-consultar-paciente-y-tutor/
├── 1-functional/consultar_paciente_y_tutor.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── S-M1-01-consultar-paciente-y-tutor.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-006-consultar-paciente-y-tutor.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── registro/
│   │       └── ficha-resumida-paciente.ts
│   └── ports/
│       └── in/
│           └── registro/
│               └── consultar-paciente-y-tutor.use-case.ts
├── application/
│   └── services/
│       └── registro/
│           └── consultar-paciente-y-tutor.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── registro/
    │               └── consultar-paciente-y-tutor.controller.ts
    └── config/
        └── registro.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── registro/
│       └── consultar-paciente-y-tutor.service.spec.ts
└── contract/
    └── s-m1-01.contract-spec.ts
```

**Structure Decision**: Servicio entre módulos: controller de solo lectura que cumple el contrato al pie de la letra; los cambios de forma solo se hacen acordándolos (ver contrato). Todo archivo nuevo empieza con `// Feature M1-006`.

## Modelo de datos

**Tablas que usa sin crearlas**: `mascota` (de M1-004), `tutor` (de M1-003), `especie` (de M1-001), `raza` (de M1-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/pacientes` | RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA | No |
| `GET /api/pacientes/{mascotaId}` | RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA | No |
| `GET /api/tutores/{tutorId}` | RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/pacientes` — S-M1-01: Consultar paciente y tutor

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `CAJERO`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| Parámetros | query |  | `q` (mín. 2 caracteres: nombre de mascota, nombre o documento del tutor, microchip o número de historia), `pagina`, `tamanoPagina` |

**Respuesta**: 200 con `items[].mascotaId`, `items[].numeroHistoria`, `items[].nombre`, `items[].especie.codigo`, `items[].especie.nombre`, `items[].raza`, `items[].tamano`, `items[].estado`, `items[].tutor.tutorId`, `items[].tutor.nombre`, `items[].tutor.tipoDocumento`, `items[].tutor.numeroDocumento`, `items[].tutor.telefono`, `pagina, tamanoPagina, total`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

### `GET /api/pacientes/{mascotaId}` — S-M1-01: Consultar paciente y tutor

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `CAJERO`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| Parámetros | query |  | — |

**Respuesta**: 200 con `mascota.mascotaId`, `mascota.numeroHistoria`, `mascota.nombre`, `mascota.especie`, `mascota.raza`, `mascota.sexo`, `mascota.fechaNacimiento`, `mascota.tamano`, `mascota.pesoKg`, `mascota.esterilizado`, `mascota.estado`, `mascota.alertas[]`, `tutor.tutorId`, `tutor.nombre`, `tutor.tipoDocumento`, `tutor.numeroDocumento`, `tutor.telefono`, `tutor.email`, `tutor.aceptaRecordatorios`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

### `GET /api/tutores/{tutorId}` — S-M1-01: Consultar paciente y tutor

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `CAJERO`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| Parámetros | query |  | — |

**Respuesta**: 200 con `tutorId`, `tipoDocumento`, `numeroDocumento`, `nombre`, `email`, `telefono`, `direccion`, `ciudad`, `aceptaRecordatorios`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `TUTOR_NO_ENCONTRADO` | El tutor no existe en la clínica. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |

## Servicio expuesto

`S-M1-01` Consultar paciente y tutor — lo consumen `M2-003`, `M3-009` y las pantallas de la app de M1. Contrato: [contracts/S-M1-01-consultar-paciente-y-tutor.md](contracts/S-M1-01-consultar-paciente-y-tutor.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `BUSQUEDA_MUY_CORTA` | 400 | La búsqueda necesita al menos 2 caracteres. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `MASCOTA_NO_ENCONTRADA` | 404 | La mascota no existe en la clínica. |
| `NO_AUTENTICADO` | 401 | Su sesión no es válida o venció; inicie sesión de nuevo. |
| `PROHIBIDO` | 403 | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| `TUTOR_NO_ENCONTRADO` | 404 | El tutor no existe en la clínica. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-006-consultar-paciente-y-tutor` desde `develop` (la ejecuta el usuario)
- [x] T002 Registrar en `src/infrastructure/config/registro.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/registro/`: `FichaResumidaPaciente` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Reutiliza los errores de dominio `MASCOTA_NO_ENCONTRADA` (M1-004), `TUTOR_NO_ENCONTRADO` (M1-003), `BUSQUEDA_MUY_CORTA` (M1-003); no crea errores nuevos
- [x] T005 Puerto de entrada `ConsultarPacienteYTutorUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/consultar-paciente-y-tutor.repository.spec.ts` («Aislamiento (T006, SC-002): nada de otra clínica aparece en la búsqueda, la ficha ni el tutor»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Otros módulos buscan y consultan pacientes (Prioridad: P1)

**Goal**: Como módulo de la plataforma, quiero buscar pacientes y consultar su ficha y su tutor, para no copiar datos clínicos ni personales.

**Independent Test**: Se puede buscar una mascota por documento del tutor desde M2 y obtener su ficha con alertas.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Búsqueda»: dado Luna (tutor Ana Pérez, CC 1082345678), cuando M2 busca «10823», entonces recibe Luna con su tutor — técnico: `q=10823` (`test/contract/s-m1-01.contract-spec.ts`)
- [x] T008 [P] [US1] Prueba «Ficha con alertas»: dado Luna tiene alergia a penicilina, cuando M2 consulta la ficha de la mascota, entonces la respuesta incluye la alerta — técnico: `GET /api/pacientes/{mascotaId}` (`test/contract/s-m1-01.contract-spec.ts`)
- [x] T009 [P] [US1] Prueba «Mascota de otra clínica»: dado un `mascotaId` de otra clínica, cuando se consulta, entonces responde `404 MASCOTA_NO_ENCONTRADA`, como si no existiera (`test/contract/s-m1-01.contract-spec.ts`)
- [x] T010 [P] [US1] Prueba «Datos de facturación»: dado M3 va a facturar, cuando consulta los datos del tutor, entonces recibe documento, dirección y correo vigentes — técnico: `GET /api/tutores/{tutorId}` (`test/contract/s-m1-01.contract-spec.ts`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/registro/consultar-paciente-y-tutor.service.spec.ts`)
- [x] T012 [P] [US1] Prueba de contrato de `S-M1-01`: cada endpoint responde los campos, tipos y errores del contrato (`test/contract/s-m1-01.contract-spec.ts`) (el archivo es `test/contract/s-m1-01.contract.spec.ts`: Jest solo recoge `*.spec.ts`)

### Implementation for User Story 1

- [x] T013 [US1] `GET /api/pacientes` (S-M1-01: Consultar paciente y tutor): controller con `@Roles(RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `NO_AUTENTICADO`, `PROHIBIDO`
- [x] T014 [US1] `GET /api/pacientes/{mascotaId}` (S-M1-01: Consultar paciente y tutor): controller con `@Roles(RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `MASCOTA_NO_ENCONTRADA`, `NO_AUTENTICADO`, `PROHIBIDO`
- [x] T015 [US1] `GET /api/tutores/{tutorId}` (S-M1-01: Consultar paciente y tutor): controller con `@Roles(RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `TUTOR_NO_ENCONTRADO`, `NO_AUTENTICADO`, `PROHIBIDO`

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T016 Cubrir con prueba y código: Las mascotas `FALLECIDA` aparecen en la búsqueda con su estado (M2 decide no agendarlas).
- [x] T017 Cubrir con prueba y código: La búsqueda devuelve como máximo 100 resultados por página.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T018 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T019 Verificar NFR-001 — Rendimiento: las consultas de paciente y tutor se sienten inmediatas para quien las usa. — *técnico*: p95 < 200 ms. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/consultar-paciente-y-tutor.repository.spec.ts` («NFR-001/T019: p95 < 200 ms con 20.000 mascotas y el índice trigram de la mascota»).
- [x] T020 Verificar NFR-002 — Compatibilidad: agregar información a la consulta no afecta a los módulos que ya la usan; quitarla exige una versión nueva del servicio. — *técnico*: agregar campos no rompe el contrato; quitarlos requiere `v2`
- [x] T021 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/consultar-paciente-y-tutor.repository.spec.ts` («Aislamiento (T006, SC-002): nada de otra clínica aparece en la búsqueda, la ficha ni el tutor»).
- [x] T022 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-006-consultar-paciente-y-tutor.md` con `docs/test-case-template.md`
- [x] T023 Revisar la marca `// Feature M1-006` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md) — aporta `mascota`.
- `tutor` la crea [M1-003 Gestionar tutores](../../003-gestionar-tutores/1-functional/gestionar_tutores.md) (dependencia indirecta).
- `especie` la crea [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md) (dependencia indirecta).
- `raza` la crea [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
