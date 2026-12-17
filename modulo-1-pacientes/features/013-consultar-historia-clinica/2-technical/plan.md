# Implementation Plan: Consultar historia clínica

**Date**: 2026-11-26  
**Spec**: [consultar_historia_clinica.md](../1-functional/consultar_historia_clinica.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `clinica` · **Feature**: `M1-013` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 3  
**Depende de**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md), [M1-010 Registrar servicios e insumos aplicados](../../010-registrar-servicios-e-insumos-aplicados/1-functional/registrar_servicios_e_insumos_aplicados.md), [M1-011 Emitir receta](../../011-emitir-receta/1-functional/emitir_receta.md), [M1-012 Firmar consentimiento informado](../../012-firmar-consentimiento-informado/1-functional/firmar_consentimiento_informado.md)  

## Summary

Vista cronológica de todo lo clínico de una mascota: atenciones finalizadas con sus adendas, vacunas, recetas, consentimientos y la curva de peso. Es de solo lectura y no la ve la recepción.

- Expone 1 endpoint(s) REST propios con guard de rol.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `pacientes`; no crea tablas; usa `atencion`, `vacuna_aplicada`, `receta`, `consentimiento`, `mascota`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: Rendimiento: la primera página de la historia se abre de forma inmediata aunque la mascota tenga muchas atenciones. — *técnico*: primera página p95 < 400 ms con 200 atenciones.  
**Constraints**: La historia sigue al animal aunque cambie de tutor.  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/013-consultar-historia-clinica/
├── 1-functional/consultar_historia_clinica.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-013-consultar-historia-clinica.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── clinica/
│   │       └── historia-clinica.ts
│   └── ports/
│       └── in/
│           └── clinica/
│               └── consultar-historia-clinica.use-case.ts
├── application/
│   └── services/
│       └── clinica/
│           └── consultar-historia-clinica.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── clinica/
    │               └── consultar-historia-clinica.controller.ts
    └── config/
        └── clinica.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── clinica/
│       └── consultar-historia-clinica.service.spec.ts
└── e2e/
    └── consultar-historia-clinica.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── clinica/
            └── ConsultarHistoriaClinicaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M1-013`.

## Modelo de datos

**Tablas que usa sin crearlas**: `atencion` (de M1-009), `vacuna_aplicada` (de M1-010), `receta` (de M1-011), `consentimiento` (de M1-012), `mascota` (de M1-004)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/mascotas/{mascotaId}/historia` | VETERINARIO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/mascotas/{mascotaId}/historia` — Línea de tiempo

**Roles**: `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| tipo | query | No | `ATENCION` \| `VACUNA` \| `RECETA` \| `CONSENTIMIENTO` |
| desde, hasta | query date | No |  |
| pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página de `{ tipo, fecha, resumen, referenciaId }` + `curvaPeso[]`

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

- [ ] T001 Crear la rama `feature/M1-013-consultar-historia-clinica` desde `develop` (la ejecuta el usuario)
- [x] T002 Registrar en `src/infrastructure/config/clinica.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/clinica/`: `HistoriaClinica` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Reutiliza los errores de dominio `MASCOTA_NO_ENCONTRADA` (M1-004); no crea errores nuevos
- [x] T005 Puerto de entrada `ConsultarHistoriaClinicaUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. `test/integration/clinica/consultar-historia-clinica.repository.spec.ts` verificó la respuesta vacía para una clínica o mascota sin datos con PostgreSQL 16 real el 8-dic-2026. Cierre 2: escritas la prueba de aislamiento con dos clínicas (2 casos) y la medición de p95 (primera página con 220 registros, 30 consultas, p95 de 16,5 ms contra el límite de 400 ms). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas). La ampliación que vincula un consentimiento de B a una atención de A pasa en esa corrida.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario revisa la historia antes de atender (Prioridad: P1)

**Goal**: Como veterinario, quiero ver la historia clínica completa y ordenada, para decidir con todos los antecedentes.

**Independent Test**: Se puede finalizar dos atenciones y verlas en la historia en orden inverso con sus detalles.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Línea de tiempo»: dada una mascota con 5 atenciones, 3 vacunas y 1 receta, cuando se abre la historia, entonces se ven en orden de más reciente a más antigua, filtrables por tipo y fechas (`test/e2e/consultar-historia-clinica.e2e-spec.ts`)
- [x] T008 [P] [US1] Prueba «Borradores»: dado un borrador de otro veterinario, cuando se abre la historia, entonces no aparece: solo se muestran atenciones finalizadas (`test/e2e/consultar-historia-clinica.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Recepción»: dada una recepcionista, cuando intenta abrir la historia, entonces se rechaza con `PROHIBIDO`; ella usa el carnet (M1-015) (`test/e2e/consultar-historia-clinica.e2e-spec.ts`)
- [x] T010 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/clinica/consultar-historia-clinica.service.spec.ts`)

### Implementation for User Story 1

- [x] T011 [US1] `GET /api/mascotas/{mascotaId}/historia` (Línea de tiempo): controller con `@Roles(VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `MASCOTA_NO_ENCONTRADA`
- [x] T012 [US1] Pantalla «Historia clínica» (`/mascotas/:id/historia`) en `frontend/src/pages/clinica/ConsultarHistoriaClinicaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica — NOTA: la recarga ante `VERSION_EN_CONFLICTO` no aplica (la pantalla es de solo lectura); los errores de carga se resuelven con «Reintentar»

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T013 Cubrir con prueba y código: La historia de una mascota fallecida sigue disponible.
- [x] T014 Cubrir con prueba y código: La curva de peso usa el peso de cada atención finalizada.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T015 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T016 Verificar NFR-001 — Rendimiento: la primera página de la historia se abre de forma inmediata aunque la mascota tenga muchas atenciones. — *técnico*: primera página p95 < 400 ms con 200 atenciones. `test/integration/clinica/consultar-historia-clinica.repository.spec.ts` verificó los índices con PostgreSQL 16 real el 8-dic-2026. Los dobles cubren la primera página con 200 atenciones. Cierre 2: escritas la prueba de aislamiento con dos clínicas (2 casos) y la medición de p95 (primera página con 220 registros, 30 consultas, p95 de 16,5 ms contra el límite de 400 ms). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).
- [x] T017 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T018 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-013-consultar-historia-clinica.md` con `docs/test-case-template.md`
- [x] T019 Revisar la marca `// Feature M1-013` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md) — aporta `atencion`.
- [M1-010 Registrar servicios e insumos aplicados](../../010-registrar-servicios-e-insumos-aplicados/1-functional/registrar_servicios_e_insumos_aplicados.md) — aporta `vacuna_aplicada`.
- [M1-011 Emitir receta](../../011-emitir-receta/1-functional/emitir_receta.md) — aporta `receta`.
- [M1-012 Firmar consentimiento informado](../../012-firmar-consentimiento-informado/1-functional/firmar_consentimiento_informado.md) — aporta `consentimiento`.
- `mascota` la crea [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del monorrepo.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
