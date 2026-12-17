<!-- Feature M2-009 -->
# Implementation Plan: Consultar sala de espera

**Date**: 2026-11-26  
**Spec**: [consultar_sala_de_espera.md](../1-functional/consultar_sala_de_espera.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-009` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: [M2-008 Registrar llegada del paciente](../../008-registrar-llegada-del-paciente/1-functional/registrar_llegada_del_paciente.md)  

## Summary

El veterinario ve los pacientes que esperan en su sede (urgencias primero) con sus alertas, toma uno y la app lo lleva a la atención en M1 con la mascota y la cita. Si no lo atiende, lo devuelve a la sala.

- Expone 3 endpoint(s) REST propios con guard de rol y de sede.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-003** — El sistema DEBE pasar una cita `EN_SALA` a `EN_ATENCION` con el veterinario que la toma y llevarlo a la atención en M1. — *técnico*: veterinario del token; devolver `urlAtencion` armada con `PACIENTES_FRONT_URL`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `cita`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: Rendimiento: la sala de espera y la toma de una cita responden de inmediato. — *técnico*: p95 < 200 ms.  
**Constraints**: Las urgencias se atienden antes que las citas programadas.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/009-consultar-sala-de-espera/
├── 1-functional/consultar_sala_de_espera.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-009-consultar-sala-de-espera.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── citas/
│   │       └── sala-espera.ts
│   ├── errors/
│   │   └── no-es-quien-atiende.error.ts
│   └── ports/
│       └── in/
│           └── citas/
│               └── consultar-sala-de-espera.use-case.ts
├── application/
│   └── services/
│       └── citas/
│           └── consultar-sala-de-espera.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── citas/
    │               └── consultar-sala-de-espera.controller.ts
    └── config/
        ├── citas.module.ts   # registra el caso de uso y sus adaptadores
        ├── entorno.ts        # valida la URL del frontend de M1
        └── modulo.config.ts  # valor local de la URL

test/
├── unit/
│   └── citas/
│       └── consultar-sala-de-espera.service.spec.ts
└── e2e/
    └── consultar-sala-de-espera.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── citas/
            └── ConsultarSalaDeEsperaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-009`.

## Modelo de datos

**Tablas que usa sin crearlas**: `cita` (de M2-005)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/sala-espera` | VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `PATCH /api/citas/{citaId}/atender` | VETERINARIO | Sí |
| `PATCH /api/citas/{citaId}/devolver-a-sala` | VETERINARIO | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/sala-espera` — Pacientes en espera y en atención

**Roles**: `VETERINARIO`, `RECEPCIONISTA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

**Respuesta**: 200 `{ items: [ { citaId, tipo, estado, mascota, alertas, tutorNombre, servicio, veterinarioAsignado, atiende, llegadaEn, minutosEspera, version } ] }`

### `PATCH /api/citas/{citaId}/atender` — Toma la cita

**Roles**: `VETERINARIO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| version | int | Sí |  |

**Respuesta**: 200 `{ estado: "EN_ATENCION", urlAtencion, version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CITA_NO_ENCONTRADA` | La cita no existe en la clínica. |
| 409 | `TRANSICION_NO_PERMITIDA` | El estado actual de la cita no permite esta acción. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `PATCH /api/citas/{citaId}/devolver-a-sala` — Devuelve la cita a la sala

**Roles**: `VETERINARIO` · requiere `X-Sede-Id` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CITA_NO_ENCONTRADA` | La cita no existe en la clínica. |
| 409 | `TRANSICION_NO_PERMITIDA` | El estado actual de la cita no permite esta acción. |
| 403 | `NO_ES_QUIEN_ATIENDE` | Solo el veterinario que tomó la cita puede devolverla a la sala. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CITA_NO_ENCONTRADA` | 404 | La cita no existe en la clínica. |
| `NO_ES_QUIEN_ATIENDE` | 403 | Solo el veterinario que tomó la cita puede devolverla a la sala. |
| `TRANSICION_NO_PERMITIDA` | 409 | El estado actual de la cita no permite esta acción. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-009-consultar-sala-de-espera` desde `develop`
- [x] T002 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/citas/`: `SalaEspera` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `NO_ES_QUIEN_ATIENDE` → 403. Reutiliza `CITA_NO_ENCONTRADA` (M2-006), `TRANSICION_NO_PERMITIDA` (M2-007)
- [x] T005 Puerto de entrada `ConsultarSalaDeEsperaUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Pasan las pruebas unitarias de los filtros. Verificado en PostgreSQL el 12-dic (64 de 64): aislamiento con UUID compartido, dos tomas simultáneas, devolver contra tomar y tomar contra cancelar.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario toma al siguiente paciente (Prioridad: P1)

**Goal**: Como veterinario, quiero ver quién espera y en qué orden, y abrir la atención con un clic, para atender sin perder tiempo.

**Independent Test**: Se puede tomar una cita de la sala y llegar a la pantalla de atención de M1 con `mascotaId` y `citaId`.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Orden»: dada una urgencia que llegó a las 10:05 y una cita de las 10:00 que llegó a las 09:50, cuando se abre la sala de espera, entonces la urgencia aparece primero (`test/e2e/consultar-sala-de-espera.e2e-spec.ts`)
- [x] T008 [P] [US1] Prueba «Atender»: dada una cita `EN_SALA`, cuando el veterinario la toma, entonces queda `EN_ATENCION` con su nombre y devuelve `/atenciones?mascotaId=…&citaId=…` del frontend de M1. E2e verifica el enlace y Vitest verifica la navegación. Ver T023 para la apertura real de M1.
- [x] T009 [P] [US1] Prueba «Ya tomada»: dado que otro veterinario la tomó un segundo antes, cuando se intenta tomar, entonces se rechaza con `TRANSICION_NO_PERMITIDA` (`test/e2e/consultar-sala-de-espera.e2e-spec.ts`)
- [x] T010 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/consultar-sala-de-espera.service.spec.ts`)

### Implementation for User Story 1

- [x] T011 [US1] `GET /api/sala-espera` (Pacientes en espera y en atención): controller con `@Roles(VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos
- [x] T012 [US1] `PATCH /api/citas/{citaId}/atender` (Toma la cita): controller con `@Roles(VETERINARIO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `CITA_NO_ENCONTRADA`, `TRANSICION_NO_PERMITIDA`, `VERSION_EN_CONFLICTO`
- [x] T013 [US1] Pantalla «Sala de espera» (`/sala-espera`) en `frontend/src/pages/citas/ConsultarSalaDeEsperaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El veterinario devuelve un paciente a la sala (Prioridad: P2)

**Goal**: Como veterinario, quiero devolver a la sala un paciente que tomé por error, para que otro lo atienda.

**Independent Test**: Se puede devolver una cita y verla otra vez en espera.

### Tests for User Story 2

- [x] T014 [P] [US2] Prueba «Devolver»: dada una cita `EN_ATENCION` tomada por mí, cuando la devuelvo, entonces vuelve a `EN_SALA` conservando su hora de llegada (`test/e2e/consultar-sala-de-espera.e2e-spec.ts`)
- [x] T015 [P] [US2] Prueba «De otro»: dada una cita tomada por otro veterinario, cuando intento devolverla, entonces se rechaza con `NO_ES_QUIEN_ATIENDE` (`test/e2e/consultar-sala-de-espera.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T016 [US2] `PATCH /api/citas/{citaId}/devolver-a-sala` (Devuelve la cita a la sala): controller con `@Roles(VETERINARIO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `CITA_NO_ENCONTRADA`, `TRANSICION_NO_PERMITIDA`, `NO_ES_QUIEN_ATIENDE`, `VERSION_EN_CONFLICTO`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T017 Cubrir con prueba y código: La lista se actualiza cada 25 segundos.
- [x] T018 Cubrir con prueba y código: Cualquier veterinario de la sede puede tomar una cita asignada a otro; queda registrado quién la atiende.
- [x] T019 Cubrir con prueba y código: Una cita `EN_ATENCION` sigue así hasta que llega `ATENCION_FINALIZADA` (M2-010) o se devuelve a la sala. Verificadas la permanencia en la lista, la devolución y las restricciones a otras acciones manuales. El cierre por evento lo verificó la integración «Cierre» de M2-010 en PostgreSQL y RabbitMQ el 12-dic.
- [x] T020 Cubrir con prueba y código: Las alertas que se muestran son las copiadas al agendar; la atención en M1 muestra las vigentes. La copia en M2 está verificada en la API y en pantalla. La atención de M1 muestra las alertas vigentes de la ficha (`GET /api/pacientes/{mascotaId}`); Vitest de M1 (`IngresoYAlertasDeAtencion.test.tsx`: con alertas, sin alertas y con error de ficha) pasó en el PC del orquestador el 16-dic (232 de 232).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T021 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T022 Verificar NFR-001 — Rendimiento: la sala de espera y la toma de una cita responden de inmediato. — *técnico*: p95 < 200 ms. Verificado en PostgreSQL el 12-dic para 30 listas de 50 citas y 30 tomas sobre citas distintas.
- [x] T023 Medir los criterios de éxito SC-001 con las pruebas de esta feature. La e2e verifica `mascotaId` y `citaId` de la cita y Vitest verifica la navegación a `urlAtencion`. Queda pendiente abrir M1 en un entorno con ambas aplicaciones. Cerrada por el orquestador el 16-dic-2026: M2 arma `urlAtencion` con `mascotaId` y `citaId` (e2e de la sala) y M1 abre `/atenciones?mascotaId=…&citaId=…` con esos mismos parámetros (`RegistrarAtencionClinicaPage.test.tsx` de M1, Vitest 232 de 232). Las dos mitades del enlace están probadas contra el mismo formato.
- [x] T024 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-009-consultar-sala-de-espera.md` con `docs/test-case-template.md`
- [x] T025 Revisar la marca `// Feature M2-009` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-008 Registrar llegada del paciente](../../008-registrar-llegada-del-paciente/1-functional/registrar_llegada_del_paciente.md).
- `cita` la crea [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo).** Con la fila bloqueada, ambas escrituras comprueban clínica y sede activa, transición, autor si se devuelve y versión, en ese orden. M2-007 y M2-008 validan la versión antes de la transición. En la sala el segundo veterinario recibe `TRANSICION_NO_PERMITIDA` aunque también lleve una versión anterior.
- **Decisión de diseño (por confirmar con el equipo).** La lista incluye `EN_SALA` y `EN_ATENCION` cuyo inicio cae en el día local, con medianoche inicial inclusiva y siguiente medianoche exclusiva. Filtra por clínica y sede. Ordena urgencias por llegada y programadas por inicio, con desempate por `citaId`, en una sola lista.
- **Decisión de diseño (por confirmar con el equipo).** Una cita cuyo `inicio` es de ayer deja de verse a medianoche local aunque siga `EN_ATENCION`. El aviso de atención finalizada de M2-010 cierra la cita.
- **Decisión de diseño (por confirmar con el equipo).** La proyección usa las copias de mascota, tutor, servicio, alertas y veterinario asignado. Devuelve también quién atiende, la llegada con el offset de la clínica, la versión y los minutos enteros redondeados hacia abajo, con mínimo de cero. El tiempo en espera se congela al iniciar la atención. Si una fila previa carece de uno de los instantes, la espera se devuelve como cero y una llegada ausente queda como nula.
- **Decisión de diseño (por confirmar con el equipo).** Cualquier veterinario autorizado en la sede puede tomar una cita programada o urgente en sala, aunque esté asignada a otro. Se guardan su identificador y nombre del token, hora de inicio de atención, auditoría y versión.
- **Decisión de diseño (por confirmar con el equipo).** El enlace usa `PACIENTES_FRONT_URL`, con valor local por defecto, y `/atenciones?mascotaId=…&citaId=…`. Se quitan las barras finales de la base. La ruta `/atenciones/:atencionId` de M1 interpretaría «nueva» como el identificador de una atención.
- **Decisión de diseño (por confirmar con el equipo).** La fábrica de la sala lee `PACIENTES_FRONT_URL` con una función aparte en `entorno.ts`, como M4-012. `parsearEntorno` conserva la parte común de los cinco módulos. Si la variable falta o está en blanco se usa `PACIENTES_FRONT_URL_LOCAL` de `modulo.config.ts` (`http://localhost:5171`). En producción se debe definir `PACIENTES_FRONT_URL`.
- **Decisión de diseño (por confirmar con el equipo).** Solo el veterinario que tomó una cita puede devolverla. La actualización conserva la llegada y limpia los tres campos de atención. Tomar y devolver escriben en `cita`. Los tipos de historial de `cita_cambio` siguen siendo los ya definidos.
- **Decisión de diseño (por confirmar con el equipo).** Las e2e y unitarias verifican que `EN_ATENCION` permanece visible y rechaza llegada, inasistencia, reprogramación, cancelación y nueva toma. El consumidor de `ATENCION_FINALIZADA` corresponde a M2-010.
- **Decisión de diseño (por confirmar con el equipo).** La pantalla está disponible para veterinaria, recepción y administración. Refresca cada 25 segundos y al cambiar de sede. Muestra mensajes de transición, versión y autor, y recarga ante esos conflictos. Solo el veterinario puede tomar y solo el responsable puede devolver. Al tomar, navega en la misma pestaña.
- **Decisión de diseño (por confirmar con el equipo).** Para SC-001 de M2-008, la prueba de Vitest registra una llegada inmediatamente después de cargar la sala y comprueba que aparece a los 25 segundos del registro simulado, antes del límite de 30 segundos. Para SC-001 de M2-009 la e2e comprueba el enlace, Vitest comprueba la navegación y la apertura real de M1 queda pendiente.
- **Decisión de diseño (por confirmar con el equipo).** Para la cláusula de T020, la atención de M1 lee las alertas vigentes con `fichaResumida` (`GET /api/pacientes/{mascotaId}`, campos `tipo` y `texto`). La lectura de `api/mascotas.ts` es por tutor. Si la ficha no carga, la atención sigue editable y muestra un aviso. Aceptada por el orquestador el 16-dic, por delegación de Jorge.
- **Decisión de diseño (por confirmar con el equipo).** NFR-001 mide listas y tomas por separado con las tablas e índices existentes. La suite de PostgreSQL siembra 50 citas del día en la sede activa y añade citas de otra sede y otra clínica. Mide 30 listas y 30 tomas distintas.
