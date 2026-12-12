# Implementation Plan: Registrar llegada del paciente
<!-- Feature M2-009 -->
<!-- Feature M2-008 -->
<!-- Feature M2-010 -->

**Date**: 2026-11-26  
**Spec**: [registrar_llegada_del_paciente.md](../1-functional/registrar_llegada_del_paciente.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `citas` · **Feature**: `M2-008` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 2  
**Depende de**: [M2-007 Reprogramar o cancelar cita](../../007-reprogramar-o-cancelar-cita/1-functional/reprogramar_o_cancelar_cita.md)  

## Summary

La recepcionista marca la llegada del paciente a una cita de hoy y la cita pasa a la sala de espera. También marca la inasistencia de quien no llegó.

- Expone 2 endpoint(s) REST propios con guard de rol y de sede.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `cita`, `cita_cambio`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: Rendimiento: marcar la llegada o la inasistencia responde de inmediato para la recepción. — *técnico*: p95 < 200 ms.  
**Constraints**: Una cita `NO_ASISTIO` no vuelve a `PROGRAMADA` por un cambio manual; se agenda una nueva. La única forma de cerrarla después es que la atención ya haya ocurrido (M2-010).  
**Scale/Scope**: 2 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/008-registrar-llegada-del-paciente/
├── 1-functional/registrar_llegada_del_paciente.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-008-registrar-llegada-del-paciente.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── citas/
│   │       └── llegada.ts
│   ├── errors/
│   │   └── cita-no-es-de-hoy.error.ts
│   └── ports/
│       └── in/
│           └── citas/
│               └── registrar-llegada-del-paciente.use-case.ts
├── application/
│   └── services/
│       └── citas/
│           └── registrar-llegada-del-paciente.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── citas/
    │               └── registrar-llegada-del-paciente.controller.ts
    └── config/
        └── citas.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── citas/
│       └── registrar-llegada-del-paciente.service.spec.ts
└── e2e/
    └── registrar-llegada-del-paciente.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── citas/
            └── RegistrarLlegadaDelPacientePage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-008`.

## Modelo de datos

**Tablas que usa sin crearlas**: `cita` (de M2-005), `cita_cambio` (de M2-007)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `PATCH /api/citas/{citaId}/llegada` | RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `PATCH /api/citas/{citaId}/inasistencia` | RECEPCIONISTA, ADMIN_CLINICA | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `PATCH /api/citas/{citaId}/llegada` — Registra la llegada

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| version | int | Sí |  |

**Respuesta**: 200 `{ estado: "EN_SALA", llegadaEn, version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CITA_NO_ENCONTRADA` | La cita no existe en la clínica. |
| 409 | `CITA_NO_ES_DE_HOY` | Solo se registra la llegada de citas de hoy. |
| 409 | `TRANSICION_NO_PERMITIDA` | El estado actual de la cita no permite esta acción. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `PATCH /api/citas/{citaId}/inasistencia` — Marca la inasistencia

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| version | int | Sí |  |

**Respuesta**: 200 `{ estado: "NO_ASISTIO", version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CITA_NO_ENCONTRADA` | La cita no existe en la clínica. |
| 409 | `TRANSICION_NO_PERMITIDA` | El estado actual de la cita no permite esta acción. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CITA_NO_ENCONTRADA` | 404 | La cita no existe en la clínica. |
| `CITA_NO_ES_DE_HOY` | 409 | Solo se registra la llegada de citas de hoy. |
| `TRANSICION_NO_PERMITIDA` | 409 | El estado actual de la cita no permite esta acción. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-008-registrar-llegada-del-paciente` desde `develop`. La rama la gestiona Jorge.
- [x] T002 Registrar en `src/infrastructure/config/citas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: el módulo arranca con el contexto registrado y reutiliza las tablas existentes.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/citas/`: `Llegada` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `CITA_NO_ES_DE_HOY` → 409. Reutiliza `CITA_NO_ENCONTRADA` (M2-006), `TRANSICION_NO_PERMITIDA` (M2-007)
- [x] T005 Puerto de entrada `RegistrarLlegadaDelPacienteUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Adaptador y pruebas unitarias verificadas. Verificado por el orquestador el 10-dic-2026 con `_orquestacion/pruebas-reales.ps1` (integración 59 de 59: aislamiento con UUID compartido, carreras de versión y de llegada contra inasistencia, y reversión de la inasistencia si falla el historial; sin `llegada_en` en el `UPDATE` fallan dos pruebas de PostgreSQL, ruptura restaurada con el mismo SHA-256).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La recepcionista registra la llegada (Prioridad: P1)

**Goal**: Como recepcionista, quiero marcar que el paciente llegó, para que el veterinario lo vea en la sala de espera.

**Independent Test**: Se puede marcar la llegada y ver al paciente en la sala de espera.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Llegada»: dada una cita de hoy a las 10:00 `PROGRAMADA`, cuando el tutor llega a las 09:50 y se registra, entonces queda `EN_SALA` con la hora de llegada (`test/e2e/registrar-llegada-del-paciente.e2e-spec.ts`)
- [x] T008 [P] [US1] Prueba «Otro día»: dada una cita de mañana, cuando se intenta registrar la llegada, entonces se rechaza con `CITA_NO_ES_DE_HOY` (`test/e2e/registrar-llegada-del-paciente.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Cancelada»: dada una cita `CANCELADA`, cuando se intenta registrar la llegada, entonces se rechaza con `TRANSICION_NO_PERMITIDA` (`test/e2e/registrar-llegada-del-paciente.e2e-spec.ts`)
- [x] T010 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/citas/registrar-llegada-del-paciente.service.spec.ts`)

### Implementation for User Story 1

- [x] T011 [US1] `PATCH /api/citas/{citaId}/llegada` (Registra la llegada): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `CITA_NO_ENCONTRADA`, `CITA_NO_ES_DE_HOY`, `TRANSICION_NO_PERMITIDA`, `VERSION_EN_CONFLICTO`
- [x] T012 [US1] Transición manual `PROGRAMADA` → `EN_SALA` en la máquina de estados de M2-007: solo si `inicio` cae hoy en la zona horaria de la clínica (`CITA_NO_ES_DE_HOY`) y la cita es de la sede activa; guarda `llegada_en`
- [x] T013 [US1] Pantalla «Llegadas del día» (`/recepcion`) en `frontend/src/pages/citas/RegistrarLlegadaDelPacientePage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — La recepcionista marca la inasistencia (Prioridad: P2)

**Goal**: Como recepcionista, quiero marcar que el paciente no vino, para medir inasistencias y liberar la agenda.

**Independent Test**: Se puede marcar la inasistencia y verla en el historial.

### Tests for User Story 2

- [x] T014 [P] [US2] Prueba «Inasistencia»: dada una cita de las 10:00 sin llegada a las 10:20, cuando se marca la inasistencia, entonces queda `NO_ASISTIO` y el historial lo registra (`test/e2e/registrar-llegada-del-paciente.e2e-spec.ts`)
- [x] T015 [P] [US2] Prueba «Demasiado pronto»: dada una cita de las 10:00 y ahora son las 10:05, cuando se intenta marcar la inasistencia, entonces se rechaza con `TRANSICION_NO_PERMITIDA` (hay 15 minutos de tolerancia) (`test/e2e/registrar-llegada-del-paciente.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T016 [US2] `PATCH /api/citas/{citaId}/inasistencia` (Marca la inasistencia): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `CITA_NO_ENCONTRADA`, `TRANSICION_NO_PERMITIDA`, `VERSION_EN_CONFLICTO`
- [x] T017 [US2] Transición manual `PROGRAMADA` → `NO_ASISTIO` solo con `ahora >= inicio + 15 min`; escribe `cita_cambio` con `tipo = INASISTENCIA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T018 Cubrir con prueba y código: La lista del día es la agenda de M2-006 filtrada a hoy; esta feature agrega las acciones.
- [x] T019 Cubrir con prueba y código: "Hoy" es la fecha local de la clínica.
- [x] T020 Cualquier otra transición manual responde `TRANSICION_NO_PERMITIDA`; el cierre por atención (M2-010) no usa estos métodos sino `registrarAtencion()`, que sí puede cerrar `CANCELADA` o `NO_ASISTIO`. Llegada, reprogramación y cancelación verificadas desde `NO_ASISTIO`. M2-010 verificó ambos cierres con pruebas de dominio y caso de uso, incluidas rupturas controladas. La integración de M2-010 lo verificó en PostgreSQL y RabbitMQ el 12-dic (76 de 76).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T021 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T022 Verificar NFR-001 — Rendimiento: marcar la llegada o la inasistencia responde de inmediato para la recepción. — *técnico*: p95 < 200 ms. Las dos mediciones de p95 están escritas. Verificado por el orquestador el 10-dic-2026 con `_orquestacion/pruebas-reales.ps1` (integración 59 de 59: p95 de llegada e inasistencia por debajo de 200 ms en 30 citas distintas cada uno).
- [x] T023 Medir los criterios de éxito SC-001 con las pruebas de esta feature. La e2e confirma `EN_SALA` y `llegadaEn` en M2-006. La prueba de Vitest de M2-009 registra la llegada inmediatamente después de cargar la sala. En ese caso, el siguiente refresco y la aparición de la llegada en la sala simulada se comprueban a los 25 segundos del registro, antes del límite de 30 segundos (PENDIENTES 10). Verificado por el orquestador el 12-dic-2026: Vitest de M2, 132 de 132.
- [x] T024 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-008-registrar-llegada-del-paciente.md` con `docs/test-case-template.md`
- [x] T025 Revisar la marca `// Feature M2-008` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-007 Reprogramar o cancelar cita](../../007-reprogramar-o-cancelar-cita/1-functional/reprogramar_o_cancelar_cita.md) — aporta `cita_cambio`.
- `cita` la crea [M2-005 Agendar cita](../../005-agendar-cita/1-functional/agendar_cita.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- **Decisión de diseño (por confirmar con el equipo).** Ambos endpoints requieren `X-Sede-Id`. El guard devuelve `SEDE_NO_PERMITIDA` para una sede ausente o ajena al token. Si la cita pertenece a otra sede de la clínica, la operación devuelve 404 `CITA_NO_ENCONTRADA`, aunque esa sede figure en el token.
- **Decisión de diseño (por confirmar con el equipo).** La transacción bloquea la fila con `FOR UPDATE`. Comprueba clínica y sede activa, versión, transición y reglas restantes en ese orden. Una cita cancelada de mañana devuelve `TRANSICION_NO_PERMITIDA`.
- **Decisión de diseño (por confirmar con el equipo).** Llegada solo desde `PROGRAMADA` en el día local del token. `rangoDelDia` incluye la medianoche inicial y excluye la siguiente. Permite registrar antes o después de la hora de la cita, dentro de ese intervalo. Guarda `EN_SALA`, hora de llegada, auditoría y versión. Devuelve `{ estado, llegadaEn, version }` con el offset de la clínica. La tabla `cita_cambio` registra las inasistencias de este flujo.
- **Decisión de diseño (por confirmar con el equipo).** Inasistencia solo desde `PROGRAMADA`, a partir de los 15 minutos exactos tras el inicio. También aplica a citas anteriores al día actual. Devuelve `TRANSICION_NO_PERMITIDA` durante la tolerancia. Guarda estado, auditoría y versión. En la misma transacción registra `INASISTENCIA` con inicio y veterinario anteriores, autor y fecha, con motivo nulo. Devuelve `{ estado, version }`. El historial de M2-007 muestra «Inasistencia» y rotula el inicio como «Hora de la cita».
- **Decisión de diseño (por confirmar con el equipo).** BR-001 impide volver de `NO_ASISTIO` a `PROGRAMADA` o `EN_SALA` por llegada, reprogramación o cancelación. La atención ocurrida se registra con `registrarAtencion()` en M2-010.
- **Decisión de diseño (por confirmar con el equipo).** Recepción y administración ven «Llegadas del día» en `/recepcion`. La pantalla consulta la agenda de la sede activa para la fecha local, conserva su orden por inicio y muestra las acciones de citas programadas. Tras una acción exitosa o un conflicto de versión, refresca la lista en segundo plano y conserva la tabla y el aviso de la acción.
- **Decisión de diseño (por confirmar con el equipo).** El reloj de la pantalla se actualiza cada segundo para mostrar «No asistió» al cumplirse la tolerancia. El backend decide si admite la acción con su propio reloj.
- **Decisión de diseño (por confirmar con el equipo).** El resumen de `GET /api/citas` incluye `version` para enviar cambios con concurrencia optimista y `llegadaEn` para consultar el instante registrado.
- **Decisión de diseño (por confirmar con el equipo).** La prueba de SC-001 consulta M2-006 para comprobar `EN_SALA` y `llegadaEn` después del cambio. El límite de 30 segundos se mide con M2-009.
- **Decisión de diseño (por confirmar con el equipo).** NFR-001 mide por separado el p95 de 30 operaciones de cada caso de uso sobre citas distintas, con umbral de 200 ms. La suite se omite cuando falta `TEST_DATABASE_URL`.
