<!-- Feature M2-006 -->
# Implementation Plan: Consultar agenda

**Date**: 2026-11-26  
**Spec**: [consultar_agenda.md](../1-functional/consultar_agenda.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-006` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md)  

## Summary

Vista por día o por semana de las citas de la sede activa, por veterinario y estado, con las franjas y los bloqueos de fondo. El veterinario ve por defecto su propia agenda. Desde aquí se reprograma o cancela (M2-007).

- Expone 2 endpoint(s) REST propios con guard de rol y de sede.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `cita`, `horario_franja`, `bloqueo_agenda`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: Rendimiento: una semana con unas 300 citas se abre con fluidez. — *técnico*: p95 < 300 ms para una semana con 300 citas.  
**Constraints**: La agenda es de solo lectura; los cambios se hacen en M2-007, M2-008 y M2-009.  
**Scale/Scope**: 2 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/006-consultar-agenda/
├── 1-functional/consultar_agenda.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-006-consultar-agenda.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── citas/
│   │       └── agenda.ts
│   ├── errors/
│   │   └── cita-no-encontrada.error.ts
│   └── ports/
│       └── in/
│           └── citas/
│               └── consultar-agenda.use-case.ts
├── application/
│   └── services/
│       └── citas/
│           └── consultar-agenda.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── citas/
    │               └── consultar-agenda.controller.ts
    └── config/
        └── citas.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── citas/
│       └── consultar-agenda.service.spec.ts
└── e2e/
    └── consultar-agenda.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── citas/
            └── ConsultarAgendaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-006`.

## Modelo de datos

**Tablas que usa sin crearlas**: `cita` (de M2-005), `horario_franja` (de M2-001), `bloqueo_agenda` (de M2-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/citas` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | Sí |
| `GET /api/citas/{citaId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/citas` — Agenda de un rango

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| desde, hasta | query date | Sí | Máx. 31 días |
| veterinarioId | query | No |  |
| estado | query | No |  |

**Respuesta**: 200 `{ items: [ { citaId, tipo, estado, inicio, fin, mascota, tutorNombre, servicio, veterinario } ], franjas, bloqueos }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |

### `GET /api/citas/{citaId}` — Detalle

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 con `version`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CITA_NO_ENCONTRADA` | La cita no existe en la clínica. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CITA_NO_ENCONTRADA` | 404 | La cita no existe en la clínica. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-006-consultar-agenda` desde `develop`. Pendiente de Jorge.
- [x] T002 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: el módulo arranca con el contexto registrado y usa el esquema de M2-005.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/citas/`: `Agenda` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `CITA_NO_ENCONTRADA` → 404
- [x] T005 Puerto de entrada `ConsultarAgendaUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. El adaptador y los filtros pasaron pruebas locales. Verificado por el orquestador en PostgreSQL el 10-dic-2026 (integración 42 de 42). Ruptura controlada: sin `clinicaId` en la consulta de agenda fallan «Aísla la lista por clínica y sede…» y la de NFR-001; archivo restaurado con el mismo SHA-256.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Recepción y veterinarios consultan la agenda (Prioridad: P1)

**Goal**: Como recepcionista o veterinario, quiero ver la agenda del día o de la semana, para organizar la atención.

**Independent Test**: Se puede agendar dos citas y verlas en la agenda del día.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Agenda del día»: dados tres veterinarios con citas hoy en la sede, cuando la recepcionista abre la agenda, entonces ve una columna por veterinario con sus citas y estados (`test/e2e/consultar-agenda.e2e-spec.ts`)
- [x] T008 [P] [US1] Prueba «Agenda propia»: dado un veterinario, cuando abre la agenda, entonces ve por defecto solo sus citas; puede ver las de otros (`test/e2e/consultar-agenda.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Otra sede»: dada una sede que no está entre las sedes del usuario, cuando se pide su agenda, entonces se rechaza porque la sede no está entre las sedes del usuario — técnico: no está en el token; `SEDE_NO_PERMITIDA` (`test/e2e/consultar-agenda.e2e-spec.ts`)
- [x] T010 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/consultar-agenda.service.spec.ts`)

### Implementation for User Story 1

- [x] T011 [US1] `GET /api/citas` (Agenda de un rango): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`
- [x] T012 [US1] Pantalla «Agenda» (`/agenda`) en `frontend/src/pages/citas/ConsultarAgendaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica. La recarga por conflicto de versión no aplica a esta vista de solo lectura.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — Detalle de una cita (Prioridad: P2)

**Goal**: Como recepcionista, quiero ver el detalle de una cita, para responder al tutor.

**Independent Test**: Se puede abrir una cita y ver sus datos.

### Tests for User Story 2

- [x] T013 [P] [US2] Prueba «Detalle»: dada una cita programada, cuando se abre, entonces se ven mascota, alertas, tutor, servicio, veterinario, horario y estado (`test/e2e/consultar-agenda.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T014 [US2] `GET /api/citas/{citaId}` (Detalle): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `CITA_NO_ENCONTRADA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T015 Cubrir con prueba y código: Una consulta abarca como máximo 31 días.
- [x] T016 Cubrir con prueba y código: Las horas se muestran en la zona horaria de la clínica.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T017 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T018 Verificar NFR-001 — Rendimiento: una semana con unas 300 citas se abre con fluidez. — *técnico*: p95 < 300 ms para una semana con 300 citas. Prueba escrita con 30 mediciones y `ANALYZE cita`. Verificado por el orquestador en PostgreSQL el 10-dic-2026: «NFR-001: p95 menor de 300 ms para 300 citas de una semana» pasa (mide el caso de uso con Prisma, sin HTTP).
- [x] T019 Medir los criterios de éxito SC-001 con las pruebas de esta feature. Las pruebas de agenda del día y dos altas verificaron que los resultados contienen todas las citas esperadas del rango.
- [x] T020 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-006-consultar-agenda.md` con `docs/test-case-template.md`
- [x] T021 Revisar la marca `// Feature M2-006` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md) — aporta `cita`.
- `horario_franja` la crea [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md) (dependencia indirecta).
- `bloqueo_agenda` la crea [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo).** `desde` y `hasta` son fechas locales AAAA-MM-DD, ambas incluidas. El intervalo de instantes llega hasta la primera medianoche siguiente a `hasta`, excluida. Se incluye la cita por su inicio. Un rango invertido o de más de 31 días retorna `DATOS_INVALIDOS`.
- **Decisión de diseño (por confirmar con el equipo).** Se leen programadas y urgencias de la sede activa en cualquiera de los seis estados de `cita`, ordenadas por inicio e identificador, sin paginación. Los filtros opcionales son estado y UUID de veterinario. Un filtro inválido retorna `DATOS_INVALIDOS`.
- **Decisión de diseño (por confirmar con el equipo).** La urgencia es un instante con servicio nulo. Si carece de veterinario, el listado sin filtro la incluye en «Sin veterinario» y un filtro por veterinario la excluye.
- **Decisión de diseño (por confirmar con el equipo).** El nombre del veterinario viene de la copia de la cita y el indicador `activo` de `veterinario_agenda.activoEnM0`, incluso si las franjas de la cita ya se quitaron. Si falta la copia de horarios, la proyección lo marca inactivo.
- **Decisión de diseño (por confirmar con el equipo).** Las franjas semanales se limitan a la sede activa y al filtro de veterinario, si existe. Se incluyen bloqueos cruzados de los veterinarios de esas franjas. Las fechas-horas de citas y bloqueos llevan el offset del token.
- **Decisión de diseño (por confirmar con el equipo).** La sesión con rol `VETERINARIO` sin recepción ni administración aplica `usuarioId` como filtro inicial en la pantalla. Puede cambiarlo por «Todos» u otro veterinario. El backend usa únicamente el filtro recibido.
- **Decisión de diseño (por confirmar con el equipo).** El detalle devuelve la copia local de mascota, especie, alertas, tutor y contacto, servicio, veterinario, horario, estado, tipo, motivo, notas, llegada y versión. Busca dentro de la clínica y exige que la sede de la cita figure en el claim `sedes`, sin exigir `X-Sede-Id`. Devuelve `CITA_NO_ENCONTRADA` para un UUID mal formado, una cita inexistente, de otra clínica o de una sede fuera del token. M2-007 aplicará la misma regla al reprogramar, cancelar y ver el historial.
- **Decisión de diseño (por confirmar con el equipo).** `/agenda` muestra el día o la semana de lunes a domingo, con filtros, columnas por veterinario, fondo y detalle. La ven recepción, veterinaria y administración. Se conserva la ruta de alta y se ofrece el enlace «Agendar cita» a recepción y administración.
- **Decisión de diseño (por confirmar con el equipo).** La respuesta de agenda en `GET /api/citas` añade `veterinarios: [{ veterinarioId, nombre, activo }]`. Incluye un registro por veterinario con franja en la sede, en el orden de las agendas y respetando el filtro por veterinario. `activo` viene de `activoEnM0`. La pantalla usa estos datos para nombrar las columnas y mostrar «Inactivo», incluso si el veterinario no tiene citas en el rango. El nombre de la cita y la lista de la sede se usan como respaldo, con el prefijo del UUID para una franja sin nombre disponible.
- **Decisión de diseño (por confirmar con el equipo).** El filtro muestra la opción «Veterinario seleccionado» cuando el ID elegido todavía no figura en la lista de la sede. Así conserva la selección, incluido el filtro inicial por el veterinario de la sesión, mientras carga esa lista o si falta el nombre.
- **Decisión de diseño (por confirmar con el equipo).** El atributo `end` que ya se agregó a `NavLink` en `frontend/src/components/layout/AppLayout.tsx` evita que «Agenda» y «Agendar cita» queden resaltadas a la vez en `/agenda/nueva`. Su réplica en los otros módulos queda pendiente de Jorge porque allí cambia el resaltado de rutas hijas.
- **Decisión de diseño (por confirmar con el equipo).** La agenda hace tres lecturas en paralelo, de citas, horarios y bloqueos. Las lecturas pueden observar cambios concurrentes en momentos distintos porque no comparten una instantánea. Es aceptable para esta pantalla de solo lectura.
- **Decisión de diseño (por confirmar con el equipo).** NFR-001 mide el p95 de 30 lecturas de una semana con 300 citas de la sede, con 300 de otra sede y 300 de otra clínica, tras `ANALYZE cita`. Umbral de 300 ms y ejecución con PostgreSQL cuando se provea `TEST_DATABASE_URL`.
- **Decisión de diseño (por confirmar con el equipo).** `DATOS_INVALIDOS` y `CITA_NO_ENCONTRADA` conservan los mensajes de la tabla. La sede faltante o ajena al token usa `SEDE_NO_PERMITIDA` del guard común.
