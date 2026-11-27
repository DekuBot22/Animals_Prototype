# Implementation Plan: Consultar tablero de hospitalización

**Date**: 2026-11-26  
**Spec**: [consultar_tablero_de_hospitalizacion.md](../1-functional/consultar_tablero_de_hospitalizacion.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `hospitalizacion` · **Feature**: `M2-013` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 3  
**Depende de**: [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md)  

## Summary

Mapa de jaulas de la sede por área con el paciente de cada una, sus noches, alertas, si es infeccioso y si requiere alta. Desde cada paciente se registra una evolución en M1, se traslada (M2-014) o se da de alta (M2-015).

- Expone 3 endpoint(s) REST propios con guard de rol y de sede.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `hospitalizacion`, `tramo_hospitalizacion`, `jaula`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: Rendimiento: el tablero se abre con fluidez aun con 60 jaulas. — *técnico*: p95 < 300 ms con 60 jaulas.  
**Constraints**: Los medicamentos y procedimientos de un hospitalizado se registran como evoluciones en M1, no en M2.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/013-consultar-tablero-de-hospitalizacion/
├── 1-functional/consultar_tablero_de_hospitalizacion.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-013-consultar-tablero-de-hospitalizacion.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── hospitalizacion/
│   │       └── tablero.ts
│   ├── errors/
│   │   └── hospitalizacion-no-encontrada.error.ts
│   └── ports/
│       └── in/
│           └── hospitalizacion/
│               └── consultar-tablero-de-hospitalizacion.use-case.ts
├── application/
│   └── services/
│       └── hospitalizacion/
│           └── consultar-tablero-de-hospitalizacion.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── hospitalizacion/
    │               └── consultar-tablero-de-hospitalizacion.controller.ts
    └── config/
        └── hospitalizacion.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── hospitalizacion/
│       └── consultar-tablero-de-hospitalizacion.service.spec.ts
└── e2e/
    └── consultar-tablero-de-hospitalizacion.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── hospitalizacion/
            └── ConsultarTableroDeHospitalizacionPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-013`.

## Modelo de datos

**Tablas que usa sin crearlas**: `hospitalizacion` (de M2-012), `tramo_hospitalizacion` (de M2-012), `jaula` (de M2-002)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/hospitalizacion/tablero` | VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `GET /api/hospitalizaciones/{hospitalizacionId}` | VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA | No |
| `GET /api/hospitalizaciones` | VETERINARIO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/hospitalizacion/tablero` — Tablero de la sede

**Roles**: `VETERINARIO`, `RECEPCIONISTA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

**Respuesta**: 200 `{ areas: [ { area, jaulas: [ { jaulaId, codigo, estado, ocupante: { hospitalizacionId, mascota, alertas, tutorNombre, ingresoEn, noches, infeccioso, veterinario, requiereAlta } | null } ] } ] }`

### `GET /api/hospitalizaciones/{hospitalizacionId}` — Detalle con tramos

**Roles**: `VETERINARIO`, `RECEPCIONISTA`, `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 con `version`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `HOSPITALIZACION_NO_ENCONTRADA` | La hospitalización no existe en la clínica. |

### `GET /api/hospitalizaciones` — Estancias por estado y fechas

**Roles**: `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| estado | query | No | `ACTIVA` \| `CERRADA` |
| desde, hasta | query date | No |  |
| pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `HOSPITALIZACION_NO_ENCONTRADA` | 404 | La hospitalización no existe en la clínica. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-013-consultar-tablero-de-hospitalizacion` desde `develop`
- [ ] T002 Registrar en `src/infrastructure/config/hospitalizacion.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T003 [P] Modelo de dominio en `src/domain/model/hospitalizacion/`: `Tablero` con sus invariantes (sin NestJS ni Prisma)
- [ ] T004 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `HOSPITALIZACION_NO_ENCONTRADA` → 404
- [ ] T005 Puerto de entrada `ConsultarTableroDeHospitalizacionUseCase` y puertos de salida
- [ ] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario ve a sus hospitalizados (Prioridad: P1)

**Goal**: Como veterinario, quiero ver de un vistazo quién está en cada jaula, para organizar las rondas.

**Independent Test**: Se puede ingresar un paciente y verlo en su jaula con sus datos.

### Tests for User Story 1

- [ ] T007 [P] [US1] Prueba «Ocupación»: dado 8 jaulas con 3 pacientes, cuando se abre el tablero, entonces se ven las 8 por área, 3 ocupadas con mascota, noches, infeccioso y alertas (`test/e2e/consultar-tablero-de-hospitalizacion.e2e-spec.ts`)
- [ ] T008 [P] [US1] Prueba «Requiere alta»: dado un paciente cuya mascota fue registrada como fallecida, cuando se abre el tablero, entonces aparece destacado "requiere alta" (`test/e2e/consultar-tablero-de-hospitalizacion.e2e-spec.ts`)
- [ ] T009 [P] [US1] Prueba «Evolución»: dado un paciente hospitalizado, cuando el veterinario elige registrar evolución, entonces la app abre en M1 la pantalla de nueva atención, de tipo evolución, para esa mascota y esa hospitalización — técnico: URL `/atenciones/nueva?mascotaId=…&hospitalizacionId=…` (tipo `EVOLUCION`) (`test/e2e/consultar-tablero-de-hospitalizacion.e2e-spec.ts`)
- [ ] T010 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/hospitalizacion/consultar-tablero-de-hospitalizacion.service.spec.ts`)

### Implementation for User Story 1

- [ ] T011 [US1] `GET /api/hospitalizacion/tablero` (Tablero de la sede): controller con `@Roles(VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos
- [ ] T012 [US1] `GET /api/hospitalizaciones/{hospitalizacionId}` (Detalle con tramos): controller con `@Roles(VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `HOSPITALIZACION_NO_ENCONTRADA`
- [ ] T013 [US1] Pantalla «Tablero de hospitalización» (`/hospitalizacion`) en `frontend/src/pages/hospitalizacion/ConsultarTableroDeHospitalizacionPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — Historial de estancias (Prioridad: P3)

**Goal**: Como administrador, quiero consultar las estancias cerradas, para revisar ocupación.

**Independent Test**: Se puede consultar estancias cerradas por rango de fechas.

### Tests for User Story 2

- [ ] T014 [P] [US2] Prueba «Historial»: dado estancias cerradas en noviembre, cuando se consulta noviembre, entonces se listan con ingreso, alta, motivo y noches (`test/e2e/consultar-tablero-de-hospitalizacion.e2e-spec.ts`)

### Implementation for User Story 2

- [ ] T015 [US2] `GET /api/hospitalizaciones` (Estancias por estado y fechas): controller con `@Roles(VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T016 Cubrir con prueba y código: El tablero se actualiza cada 60 segundos.
- [ ] T017 Cubrir con prueba y código: Las noches mostradas son las transcurridas hasta ahora (la liquidación final se calcula al alta).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T018 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [ ] T019 Verificar NFR-001 — Rendimiento: el tablero se abre con fluidez aun con 60 jaulas. — *técnico*: p95 < 300 ms con 60 jaulas
- [ ] T020 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [ ] T021 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-013-consultar-tablero-de-hospitalizacion.md` con `docs/test-case-template.md`
- [ ] T022 Revisar la marca `// Feature M2-013` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P3)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md) — aporta `hospitalizacion`, `tramo_hospitalizacion`.
- `jaula` la crea [M2-002 Gestionar jaulas y tarifas de estancia](../../002-gestionar-jaulas-y-tarifas-de-estancia/1-functional/gestionar_jaulas_y_tarifas_de_estancia.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
