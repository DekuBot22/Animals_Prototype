# Implementation Plan: Consultar carnet de vacunación

**Date**: 2026-11-26  
**Spec**: [consultar_carnet_de_vacunacion.md](../1-functional/consultar_carnet_de_vacunacion.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `clinica` · **Feature**: `M1-015` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 3  
**Depende de**: [M1-010 Registrar servicios e insumos aplicados](../../010-registrar-servicios-e-insumos-aplicados/1-functional/registrar_servicios_e_insumos_aplicados.md), [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md)  

## Summary

Muestra las vacunas aplicadas de una mascota con lote y próxima dosis, y las dosis pendientes según el esquema de su especie. Se puede imprimir para el tutor.

- Expone 1 endpoint(s) REST propios con guard de rol.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-002** — El sistema DEBE calcular las dosis pendientes del esquema de la especie con su fecha sugerida y su estado: «Vencida» si la fecha sugerida ya pasó, «Próxima» si cae dentro de los próximos 30 días y «Al día» si aún falta más de 30 días. El carnet está al día cuando no tiene dosis próximas ni vencidas. — *técnico*: estados `AL_DIA`, `PROXIMA` (<= 30 días) y `VENCIDA` (fecha sugerida < hoy)
- **FR-004** — El sistema DEBE sugerir la fecha de cada dosis pendiente así: la primera dosis, en la fecha de nacimiento de la mascota más la edad mínima que fija el esquema; cada dosis siguiente, en la fecha de la dosis anterior más su intervalo. — *técnico*: `fechaSugerida = fecha_nacimiento + edad_minima_semanas × 7 días` para la primera; `aplicada_en` de la anterior `+ intervalo_dias` para las demás

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `pacientes`; no crea tablas; usa `vacuna_aplicada`, `esquema_dosis`, `mascota`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: Rendimiento: el carnet se abre de forma inmediata para la recepción. — *técnico*: p95 < 300 ms.  
**Constraints**: El carnet no muestra diagnósticos ni datos clínicos fuera de las vacunas.  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/015-consultar-carnet-de-vacunacion/
├── 1-functional/consultar_carnet_de_vacunacion.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-015-consultar-carnet-de-vacunacion.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── clinica/
│   │       └── carnet.ts
│   └── ports/
│       └── in/
│           └── clinica/
│               └── consultar-carnet-de-vacunacion.use-case.ts
├── application/
│   └── services/
│       └── clinica/
│           └── consultar-carnet-de-vacunacion.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── clinica/
    │               └── consultar-carnet-de-vacunacion.controller.ts
    └── config/
        └── clinica.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── clinica/
│       └── consultar-carnet-de-vacunacion.service.spec.ts
└── e2e/
    └── consultar-carnet-de-vacunacion.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── clinica/
            └── ConsultarCarnetDeVacunacionPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M1-015`.

## Modelo de datos

**Tablas que usa sin crearlas**: `vacuna_aplicada` (de M1-010), `esquema_dosis` (de M1-001), `mascota` (de M1-004)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/mascotas/{mascotaId}/carnet` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/mascotas/{mascotaId}/carnet` — Carnet

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 `{ mascota, tutor, aplicadas: [ { fecha, vacuna, dosisCodigo, dosisNombre, codigoLote, veterinario, proximaDosisFecha } ], pendientes: [ { dosisCodigo, dosisNombre, fechaSugerida (nula sin fecha de nacimiento), estado } ] }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `MASCOTA_NO_ENCONTRADA` | 404 | La mascota no existe en la clínica. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-015-consultar-carnet-de-vacunacion` desde `develop` (la ejecuta el usuario)
- [x] T002 Registrar en `src/infrastructure/config/clinica.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/clinica/`: `Carnet` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Reutiliza los errores de dominio `MASCOTA_NO_ENCONTRADA` (M1-004); no crea errores nuevos
- [x] T005 Puerto de entrada `ConsultarCarnetDeVacunacionUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. `test/integration/clinica/consultar-carnet-de-vacunacion.repository.spec.ts` verificó la respuesta vacía para una clínica o mascota sin datos con PostgreSQL 16 real el 8-dic-2026. Cierre 2: escritas la prueba de aislamiento con dos clínicas (2 casos) y la medición de p95 (carnet de una mascota con 40 vacunas y un esquema de 5 dosis, 30 consultas, p95 de 12,6 ms contra el límite de 300 ms). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La recepción entrega el carnet al día (Prioridad: P1)

**Goal**: Como recepcionista, quiero ver e imprimir el carnet de vacunación, para entregárselo al tutor y saber qué le toca.

**Independent Test**: Se puede aplicar una vacuna y ver el carnet con la próxima dosis y los pendientes.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Carnet»: dada una mascota con Múltiple y Rabia aplicadas, cuando se abre el carnet, entonces se ven fecha, vacuna, dosis, lote, veterinario y próxima dosis de cada una (`test/e2e/consultar-carnet-de-vacunacion.e2e-spec.ts`)
- [x] T008 [P] [US1] Prueba «Pendientes»: dado un esquema de tres dosis del que se aplicaron dos, cuando se abre el carnet, entonces la tercera aparece como pendiente con su fecha sugerida y estado `PROXIMA` o `VENCIDA` (`test/e2e/consultar-carnet-de-vacunacion.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Al día»: dada una mascota cuya única dosis pendiente tiene una fecha sugerida a más de 30 días, cuando se abre el carnet, entonces esa dosis aparece como `AL_DIA` y el carnet no muestra dosis próximas ni vencidas (`test/e2e/consultar-carnet-de-vacunacion.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Impresión»: dado un carnet, cuando se imprime, entonces sale con los datos de la clínica, la mascota y el tutor (`test/e2e/consultar-carnet-de-vacunacion.e2e-spec.ts`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/clinica/consultar-carnet-de-vacunacion.service.spec.ts`)

### Implementation for User Story 1

- [x] T012 [US1] `GET /api/mascotas/{mascotaId}/carnet` (Carnet): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `MASCOTA_NO_ENCONTRADA`
- [x] T013 [US1] Calcular `fechaSugerida` de cada dosis pendiente: la primera = `fecha_nacimiento + edad_minima_semanas × 7 días`; las siguientes = `aplicada_en` de la dosis anterior + su `intervalo_dias`. Estado con la fecha local de la clínica: `VENCIDA` si `fechaSugerida < hoy`, `PROXIMA` si está entre hoy y hoy + 30 días, `AL_DIA` si es posterior; el carnet está al día cuando no hay `PROXIMA` ni `VENCIDA`. Sin `fecha_nacimiento` la primera dosis sale con `fechaSugerida` nula y estado `PROXIMA`
- [x] T014 [US1] Pantalla «Carnet de vacunación» (`/mascotas/:id/carnet`) en `frontend/src/pages/clinica/ConsultarCarnetDeVacunacionPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T015 Cubrir con prueba y código: Una mascota sin esquema para su especie muestra solo lo aplicado.
- [x] T016 Cubrir con prueba y código: El estado de cada dosis se calcula con la fecha local de la clínica.
- [x] T017 Cubrir con prueba y código: Si la mascota no tiene fecha de nacimiento, la primera dosis aparece pendiente sin fecha sugerida y con estado «Próxima», para que el veterinario la revise. — *técnico*: `fechaSugerida` nula y `estado = PROXIMA`; el carnet no queda al día

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T018 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T019 Verificar NFR-001 — Rendimiento: el carnet se abre de forma inmediata para la recepción. — *técnico*: p95 < 300 ms. `test/integration/clinica/consultar-carnet-de-vacunacion.repository.spec.ts` verificó la existencia del índice con PostgreSQL 16 real el 8-dic-2026. La e2e cumple el límite con datos en memoria. Cierre 2: escritas la prueba de aislamiento con dos clínicas (2 casos) y la medición de p95 (carnet de una mascota con 40 vacunas y un esquema de 5 dosis, 30 consultas, p95 de 12,6 ms contra el límite de 300 ms). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).
- [x] T020 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T021 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-015-consultar-carnet-de-vacunacion.md` con `docs/test-case-template.md`
- [x] T022 Revisar la marca `// Feature M1-015` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M1-010 Registrar servicios e insumos aplicados](../../010-registrar-servicios-e-insumos-aplicados/1-functional/registrar_servicios_e_insumos_aplicados.md) — aporta `vacuna_aplicada`.
- [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md) — aporta `esquema_dosis`.
- `mascota` la crea [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del monorrepo.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): la fecha sugerida de la primera dosis es la fecha de nacimiento más la edad mínima del esquema y la de cada dosis siguiente es la fecha de la anterior más su intervalo. Una dosis pendiente está «Vencida» si su fecha sugerida ya pasó, «Próxima» si cae dentro de los próximos 30 días y «Al día» si falta más; el carnet está al día cuando no tiene dosis próximas ni vencidas. Si la mascota no tiene fecha de nacimiento, la primera dosis queda pendiente sin fecha sugerida y como «Próxima», para que el veterinario la revise.
