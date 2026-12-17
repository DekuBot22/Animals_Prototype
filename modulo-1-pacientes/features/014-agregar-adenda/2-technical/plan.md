# Implementation Plan: Agregar adenda

**Date**: 2026-11-26  
**Spec**: [agregar_adenda.md](../1-functional/agregar_adenda.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `clinica` · **Feature**: `M1-014` · **Tipo**: Extensión «extend» de otro caso de uso, con pantalla · **Fase global**: 3  
**Depende de**: [M1-013 Consultar historia clínica](../../013-consultar-historia-clinica/1-functional/consultar_historia_clinica.md)  

## Summary

Extiende la historia clínica cuando hay que corregir o complementar una atención finalizada: se agrega una adenda con autor y hora; la atención original nunca cambia.

- Expone 1 endpoint(s) REST propios con guard de rol.
- Crea las tablas `adenda`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `pacientes`; crea `adenda`; usa `atencion`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: La atención original nunca se modifica.  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/014-agregar-adenda/
├── 1-functional/agregar_adenda.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-014-agregar-adenda.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── clinica/
│   │       └── adenda.ts
│   ├── errors/
│   │   └── adenda-solo-finalizada.error.ts
│   └── ports/
│       ├── in/
│       │   └── clinica/
│       │       └── agregar-adenda.use-case.ts
│       └── out/
│           └── clinica/
│               └── adenda.repository.port.ts
├── application/
│   └── services/
│       └── clinica/
│           └── agregar-adenda.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── clinica/
    │   │           └── agregar-adenda.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── clinica/
    │               └── prisma-adenda.repository.ts
    └── config/
        └── clinica.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_agregar_adenda/
        └── migration.sql

test/
├── unit/
│   └── clinica/
│       └── agregar-adenda.service.spec.ts
├── e2e/
│   └── agregar-adenda.e2e-spec.ts
└── integration/
    └── clinica/
        └── agregar-adenda.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── clinica/
            └── components/
                └── AgregarAdenda.tsx   # dentro de ConsultarHistoriaClinicaPage
```

**Structure Decision**: Extensión de M1-013: agrega endpoints y un componente a la pantalla del caso base; no modifica el código de la feature base, se conecta por sus puertos de extensión si los hay. Todo archivo nuevo empieza con `// Feature M1-014`.

## Modelo de datos

### `adenda` — Adendas a atenciones finalizadas

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| atencion_id | uuid | FK |
| autor_id, autor_nombre |  |  |
| texto | text | 10 a 2000 caracteres |
| creada_en | timestamptz | now() |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `atencion` (de M1-009)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/atenciones/{atencionId}/adendas` | VETERINARIO | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/atenciones/{atencionId}/adendas` — Agrega adenda

**Roles**: `VETERINARIO` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| texto | string | Sí | 10 a 2000 |

**Respuesta**: 201 `{ adendaId, creadaEn }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `ATENCION_NO_ENCONTRADA` | La atención no existe en la clínica. |
| 409 | `ADENDA_SOLO_FINALIZADA` | Solo se agregan adendas a atenciones finalizadas. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `ADENDA_SOLO_FINALIZADA` | 409 | Solo se agregan adendas a atenciones finalizadas. |
| `ATENCION_NO_ENCONTRADA` | 404 | La atención no existe en la clínica. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-014-agregar-adenda` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_agregar_adenda` con `adenda` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/clinica/agregar-adenda.repository.spec.ts` («tiene su índice por clínica y atención, los CHECK del texto y del autor y la hora now() por defecto», «la llave foránea con la atención es RESTRICT (una atención con adendas no se borra)», «el disparador rechaza UPDATE y DELETE de una adenda (FR-003)»).
- [x] T003 Registrar en `src/infrastructure/config/clinica.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/clinica/`: `Adenda` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `ADENDA_SOLO_FINALIZADA` → 409. Reutiliza `ATENCION_NO_ENCONTRADA` (M1-009)
- [x] T006 Puerto de entrada `AgregarAdendaUseCase` y puertos de salida (acceso a datos de `adenda`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. `test/integration/clinica/agregar-adenda.repository.spec.ts` verificó la respuesta vacía para una clínica o atención sin datos con PostgreSQL 16 real el 8-dic-2026. Cierre 2: escrita la prueba de aislamiento con dos clínicas (4 casos, con el UPDATE y el DELETE reales contra el disparador). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario corrige con una adenda (Prioridad: P1)

**Goal**: Como veterinario, quiero agregar una aclaración a una atención cerrada, para corregir sin borrar lo que se registró.

**Independent Test**: Se puede agregar una adenda y verla debajo de la atención en la historia.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Adenda»: dada una atención finalizada, cuando un veterinario agrega "El peso correcto es 12,8 kg", entonces la adenda queda con su autor y su hora debajo de la atención (`test/e2e/agregar-adenda.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Borrador»: dada una atención en borrador, cuando se intenta agregar una adenda, entonces se rechaza con `ADENDA_SOLO_FINALIZADA`: el borrador se edita directamente (`test/e2e/agregar-adenda.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Texto corto»: dado un texto de 5 caracteres, cuando se envía, entonces se rechaza con el aviso de que uno o más campos no cumplen las reglas — técnico: `DATOS_INVALIDOS` (`test/e2e/agregar-adenda.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Adenda inmutable»: dada una adenda ya guardada, cuando alguien intenta editarla o borrarla, entonces no se permite y la adenda queda tal como se guardó — técnico: no existen endpoints de edición ni de borrado (`test/e2e/agregar-adenda.e2e-spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/clinica/agregar-adenda.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/clinica/agregar-adenda.repository.spec.ts`). `test/integration/clinica/agregar-adenda.repository.spec.ts` verificó el índice, los CHECK, la FK, el disparador y la respuesta para una clínica sin datos con PostgreSQL 16 real el 8-dic-2026. Cierre 2: escrita la prueba de aislamiento con dos clínicas (4 casos, con el UPDATE y el DELETE reales contra el disparador). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).

### Implementation for User Story 1

- [x] T014 [US1] `POST /api/atenciones/{atencionId}/adendas` (Agrega adenda): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `ATENCION_NO_ENCONTRADA`, `ADENDA_SOLO_FINALIZADA`
- [x] T015 [US1] Componente `AgregarAdenda` dentro de la pantalla de M1-013 (`/mascotas/:id/historia`), visible solo cuando aplica (en `frontend/src/pages/clinica/AgregarAdenda.tsx`, junto a las demás pantallas de la carpeta, y dentro de `ConsultarHistoriaClinicaPage`)

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T016 Cubrir con prueba y código: Cualquier veterinario de la clínica puede agregar una adenda (no solo el autor original).
- [x] T017 Cubrir con prueba y código: Una adenda no cambia cargos ni insumos ya informados a M3 y M4; un error de cobro se corrige en M3 (M3-014).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T018 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T019 Verificar NFR-001 — Auditabilidad completa. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/clinica/agregar-adenda.repository.spec.ts` («el disparador rechaza UPDATE y DELETE de una adenda (FR-003)»).
- [x] T020 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T021 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-014-agregar-adenda.md` con `docs/test-case-template.md`
- [x] T022 Revisar la marca `// Feature M1-014` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M1-013 Consultar historia clínica](../../013-consultar-historia-clinica/1-functional/consultar_historia_clinica.md).
- `atencion` la crea [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del monorrepo.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
