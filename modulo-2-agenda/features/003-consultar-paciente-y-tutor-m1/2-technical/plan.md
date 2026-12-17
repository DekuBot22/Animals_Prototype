<!-- Feature M2-003 -->
# Implementation Plan: Consultar paciente y tutor (M1)

**Date**: 2026-11-26  
**Spec**: [consultar_paciente_y_tutor_m1.md](../1-functional/consultar_paciente_y_tutor_m1.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-003` · **Tipo**: Cliente REST: consulta que este módulo hace a otro módulo · **Fase global**: 1  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

La agenda consulta a M1 para buscar pacientes y traer su ficha con alertas y los datos de contacto y documento del tutor, al agendar (M2-005) y al hospitalizar (M2-012), siempre en nombre del usuario que está usando la pantalla. — *técnico*: Cliente HTTP hacia M1 (S-M1-01); reenvía el token del usuario.

- Expone 2 endpoint(s) REST propios con guard de rol.
- Consulta `S-M1-01` con un cliente HTTP con timeout de 500 ms y circuit breaker (`opossum`).

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE consultar a M1 en nombre del usuario, identificando que la consulta viene de la agenda y dejando un número de seguimiento. — *técnico*: S-M1-01 reenviando el token, `X-Modulo-Cliente: AGENDA` y `X-Correlacion-Id`
- **FR-002** — El sistema DEBE dejar de esperar a M1 si tarda demasiado y, si M1 falla varias veces seguidas, dejar de consultarlo por un momento. — *técnico*: timeout (`PACIENTES_TIMEOUT_MS`, 500 ms) y circuit breaker
- **FR-003** — El sistema DEBE ofrecer a sus pantallas la búsqueda y la ficha con los mismos datos que entrega M1. — *técnico*: mismo formato del contrato S-M1-01
- **SC-001** — El 100% de las respuestas de M1 se interpreta según lo acordado (prueba con una simulación de M1). — *técnico*: traducción según el contrato, con stub

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `@nestjs/axios`, `opossum`  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: M2 decide no agendar ni hospitalizar mascotas fallecidas.  
**Scale/Scope**: 2 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/003-consultar-paciente-y-tutor-m1/
├── 1-functional/consultar_paciente_y_tutor_m1.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── S-M1-01-consultar-paciente-y-tutor.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-003-consultar-paciente-y-tutor-m1.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── citas/
│   │       └── ficha-paciente.ts
│   ├── errors/
│   │   ├── mascota-no-encontrada.error.ts
│   │   └── mascota-fallecida.error.ts
│   └── ports/
│       ├── in/
│       │   └── citas/
│       │       └── consultar-paciente-y-tutor-m1.use-case.ts
│       └── out/
│           └── pacientes.port.ts
├── application/
│   └── services/
│       └── citas/
│           └── consultar-paciente-y-tutor-m1.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── citas/
    │   │           └── consultar-paciente-y-tutor-m1.controller.ts
    │   └── out/
    │       └── http/
    │           └── pacientes-http.client.ts
    └── config/
        └── citas.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── citas/
│       └── consultar-paciente-y-tutor-m1.service.spec.ts
└── contract/
    └── s-m1-01.client.contract.spec.ts
```

**Structure Decision**: Cliente de otro módulo: puerto de salida en `domain/ports/out` y adaptador HTTP en `infrastructure/adapters/out/http`; el resto del módulo usa solo el puerto. Todo archivo nuevo empieza con `// Feature M2-003`.

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/pacientes/mascotas` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |
| `GET /api/pacientes/mascotas/{mascotaId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/pacientes/mascotas` — Busca pacientes en M1

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q | query | Sí | Mín. 2 caracteres |
| pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 con los campos de S-M1-01

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 424 | `PACIENTES_NO_DISPONIBLE` | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |

### `GET /api/pacientes/mascotas/{mascotaId}` — Ficha con alertas y tutor

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 con los campos de S-M1-01

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 424 | `PACIENTES_NO_DISPONIBLE` | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |

## Integración REST saliente

### `S-M1-01` Consultar paciente y tutor (`M1-006`)

- Base: `PACIENTES_BASE_URL`; timeout `PACIENTES_TIMEOUT_MS` (500 ms); circuit breaker de 5 fallos y 30 s.
- Cabeceras: `Authorization` (token del usuario), `X-Modulo-Cliente: AGENDA`, `X-Correlacion-Id`.
- Endpoints: `GET /api/pacientes`, `GET /api/pacientes/{mascotaId}`, `GET /api/tutores/{tutorId}`.

| Respuesta del proveedor | Qué hace este módulo |
|---|---|
| 200 con cuerpo válido (importes como texto) | Usa los datos |
| 404 con `ErrorApi` estructurado | Error de negocio con el mismo código (no cuenta para el circuito) |
| Timeout, 5xx, error de red, cuerpo malformado u otro 4xx | `424 PACIENTES_NO_DISPONIBLE`; nunca un valor supuesto |
| Circuito abierto | `424 PACIENTES_NO_DISPONIBLE` sin llamar |

Contrato: [contracts/S-M1-01-consultar-paciente-y-tutor.md](contracts/S-M1-01-consultar-paciente-y-tutor.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `MASCOTA_FALLECIDA` | 409 | La mascota está registrada como fallecida. |
| `MASCOTA_NO_ENCONTRADA` | 404 | La mascota no existe en la clínica. |
| `PACIENTES_NO_DISPONIBLE` | 424 | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-003-consultar-paciente-y-tutor-m1` desde `develop`. Jorge gestiona la rama.
- [x] T002 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Agregar `PACIENTES_BASE_URL` y `PACIENTES_TIMEOUT_MS` a `.env.example` y a la validación de configuración

**Checkpoint**: Citas arranca con la configuración de Pacientes.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/citas/`: `FichaPaciente` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `MASCOTA_NO_ENCONTRADA` → 404, `MASCOTA_FALLECIDA` → 409
- [x] T006 Puerto de entrada `ConsultarPacienteYTutorM1UseCase` y puertos de salida
- [x] T007 Puerto y adaptador HTTP para `S-M1-01` con la tabla de traducción de [Integración REST saliente](#integración-rest-saliente)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — M2 consulta pacientes a M1 (Prioridad: P1)

**Goal**: Como módulo de agenda, quiero buscar pacientes y traer su ficha desde M1, para agendar y hospitalizar sin duplicar datos.

**Independent Test**: Se puede buscar con una simulación de M1 y verificar cómo se interpreta cada respuesta. — *técnico*: stub de M1

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Búsqueda»: dado M1 responde dos mascotas para la búsqueda «lun», cuando la recepción busca, entonces recibe las dos con su tutor y su estado — técnico: `q=lun` (`test/contract/s-m1-01.client.contract.spec.ts`)
- [x] T009 [P] [US1] Prueba «Ficha»: dado Luna con alergia a penicilina, cuando se trae la ficha, entonces llegan la alerta, el tutor, su contacto y `aceptaRecordatorios` (`test/contract/s-m1-01.client.contract.spec.ts`)
- [x] T010 [P] [US1] Prueba «No existe»: dado M1 responde `404 MASCOTA_NO_ENCONTRADA`, cuando se trae la ficha, entonces se informa `MASCOTA_NO_ENCONTRADA` sin reintentar (`test/contract/s-m1-01.client.contract.spec.ts`)
- [x] T011 [P] [US1] Prueba «M1 caído»: dado M1 no responde a tiempo, cuando se busca, entonces se informa `PACIENTES_NO_DISPONIBLE` — técnico: 500 ms; responde `424 PACIENTES_NO_DISPONIBLE` (`test/contract/s-m1-01.client.contract.spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/consultar-paciente-y-tutor-m1.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de contrato del cliente de `S-M1-01` contra un stub con 200, 404, 5xx, timeout y cuerpo malformado (`test/contract/s-m1-01.client.contract.spec.ts`)

### Implementation for User Story 1

- [x] T014 [US1] `GET /api/pacientes/mascotas` (Busca pacientes en M1): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `PACIENTES_NO_DISPONIBLE`
- [x] T015 [US1] `GET /api/pacientes/mascotas/{mascotaId}` (Ficha con alertas y tutor): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `MASCOTA_NO_ENCONTRADA`, `PACIENTES_NO_DISPONIBLE`
- [x] T016 [US1] Puerto `PacientesPort` y adaptador `PacientesHttpClient`; prueba de contrato contra un stub con los ejemplos de S-M1-01
- [x] T017 [US1] Regla de dominio `MascotaAtendible` (lanza `MASCOTA_FALLECIDA`) que reutilizan M2-005 y M2-012

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T018 Cubrir con prueba y código: Una respuesta de M1 con datos mal formados se trata como `PACIENTES_NO_DISPONIBLE`. — *técnico*: respuesta `200` con estructura inválida
- [x] T019 Cubrir con prueba y código: M2 no guarda la ficha: solo copia en la cita o la hospitalización lo que muestra. Las consultas sucesivas al puerto están verificadas. Falta comprobar la copia al implementar M2-005 y M2-012. Cerrada por el orquestador el 16-dic-2026: `schema.prisma` no tiene tablas de mascota, tutor ni servicio; la copia en la cita y en la hospitalización la verifican las e2e de `agendar-cita` y `registrar-ingreso-a-hospitalizacion` («Tutor congelado»).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T020 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T021 Verificar NFR-001 — Resiliencia: si M1 falla varias veces seguidas, la agenda deja de consultarlo un momento y vuelve a intentarlo después. — *técnico*: el circuito se abre tras 5 fallos seguidos y prueba a los 30 s
- [x] T022 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T023 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-003-consultar-paciente-y-tutor-m1.md` con `docs/test-case-template.md`
- [x] T024 Revisar la marca `// Feature M2-003` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- `S-M1-01` lo expone `M1-006` Consultar paciente y tutor (repo `modulo-1-pacientes`); mientras no exista, se prueba con un stub del contrato.

## Notes

- El puerto expone `obtenerTutor` y propaga el 404 `TUTOR_NO_ENCONTRADO` definido en S-M1-01 para M2-005 y M2-012. Ningún endpoint de M2-003 llama a esta operación.
- **Decisión de diseño (por confirmar con el equipo).** Un identificador de mascota que no es UUID se informa localmente con el mismo 404 de M1.
- La configuración existente de Pacientes cubre T003. La prueba del entorno comprueba el timeout predeterminado de 500 ms y la validación de URL y timeout.
- T017 se verifica en el dominio. La regla se aplicará al agendar en M2-005 y al hospitalizar en M2-012.

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
