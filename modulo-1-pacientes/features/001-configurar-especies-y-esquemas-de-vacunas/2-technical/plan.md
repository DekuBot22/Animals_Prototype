# Implementation Plan: Configurar especies y esquemas de vacunas

**Date**: 2026-11-26  
**Spec**: [configurar_especies_y_esquemas_de_vacunas.md](../1-functional/configurar_especies_y_esquemas_de_vacunas.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `catalogos` · **Feature**: `M1-001` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

El administrador mantiene las especies, sus razas y el esquema de vacunación de cada especie. El esquema define cada dosis y cada cuántos días se repite; con él M1 calcula la próxima dosis y el carnet.

- Expone 7 endpoint(s) REST propios con guard de rol.
- Crea las tablas `especie`, `raza`, `esquema_vacunacion`, `esquema_dosis`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `pacientes`; crea `especie`, `raza`, `esquema_vacunacion`, `esquema_dosis`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: El código de una dosis es estable: es el que viaja en `VACUNA_APLICADA` y el que usa el carnet. Nada de este catálogo se borra físicamente.  
**Scale/Scope**: 7 endpoint(s) propios, 0 de servicio, 4 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/001-configurar-especies-y-esquemas-de-vacunas/
├── 1-functional/configurar_especies_y_esquemas_de_vacunas.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-001-configurar-especies-y-esquemas-de-vacunas.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── catalogos/
│   │       ├── especie.ts
│   │       ├── raza.ts
│   │       └── esquema-vacunacion.ts
│   ├── errors/
│   │   ├── especie-no-encontrada.error.ts
│   │   ├── especie-duplicada.error.ts
│   │   ├── raza-duplicada.error.ts
│   │   └── dosis-duplicada.error.ts
│   └── ports/
│       ├── in/
│       │   └── catalogos/
│       │       └── configurar-especies-y-esquemas-de-vacunas.use-case.ts
│       └── out/
│           └── catalogos/
│               ├── especie.repository.port.ts
│               ├── raza.repository.port.ts
│               ├── esquema-vacunacion.repository.port.ts
│               └── esquema-dosis.repository.port.ts
├── application/
│   └── services/
│       └── catalogos/
│           └── configurar-especies-y-esquemas-de-vacunas.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── catalogos/
    │   │           └── configurar-especies-y-esquemas-de-vacunas.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── catalogos/
    │               ├── prisma-especie.repository.ts
    │               ├── prisma-raza.repository.ts
    │               ├── prisma-esquema-vacunacion.repository.ts
    │               └── prisma-esquema-dosis.repository.ts
    └── config/
        └── catalogos.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_configurar_especies_y_esquemas_de_vacunas/
        └── migration.sql

test/
├── unit/
│   └── catalogos/
│       └── configurar-especies-y-esquemas-de-vacunas.service.spec.ts
├── e2e/
│   └── configurar-especies-y-esquemas-de-vacunas.e2e-spec.ts
└── integration/
    └── catalogos/
        └── configurar-especies-y-esquemas-de-vacunas.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── catalogos/
            └── ConfigurarEspeciesYEsquemasDeVacunasPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M1-001`.

## Modelo de datos

### `especie` — Especies de la clínica

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| codigo | text | UNIQUE(clinica_id, codigo); `^[A-Z_]{3,20}$` |
| nombre | text |  |
| activa | bool |  |
| version | int |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `raza` — Razas por especie

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| especie_id | uuid | FK especie |
| nombre | text | UNIQUE(clinica_id, especie_id, lower(nombre)) |
| activa | bool |  |
| version | int |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `esquema_vacunacion` — Esquema vigente por especie

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| especie_id | uuid | UNIQUE(clinica_id, especie_id) |
| nombre | text |  |
| version | int |  |
| actualizado_en, actualizado_por |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `esquema_dosis` — Dosis del esquema

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| esquema_id | uuid | FK |
| codigo | text | UNIQUE(esquema_id, codigo), estable entre versiones |
| nombre | text |  |
| orden | int |  |
| edad_minima_semanas | int | >= 0 |
| intervalo_dias | int | Días hasta la próxima dosis; nulo = no hay siguiente |
| activa | bool |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/especies` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |
| `POST /admin/especies` | ADMIN_CLINICA | No |
| `PUT /admin/especies/{especieId}` | ADMIN_CLINICA | No |
| `POST /admin/especies/{especieId}/razas` | ADMIN_CLINICA | No |
| `PUT /admin/razas/{razaId}` | ADMIN_CLINICA | No |
| `GET /api/esquemas-vacunacion/{especieId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |
| `PUT /admin/esquemas-vacunacion/{especieId}` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/especies` — Especies con sus razas

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| incluirInactivas | query bool | No | Solo `ADMIN_CLINICA` |

**Respuesta**: 200 `{ items: [ { especieId, codigo, nombre, activa, razas: [ { razaId, nombre, activa } ] } ] }`

### `POST /admin/especies` — Crea especie

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| codigo | string | Sí | `^[A-Z_]{3,20}$` |
| nombre | string | Sí |  |

**Respuesta**: 201

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `ESPECIE_DUPLICADA` | Ya existe una especie con ese código. |

### `PUT /admin/especies/{especieId}` — Renombra, activa o desactiva

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| nombre | string | Sí |  |
| activa | bool | Sí |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `ESPECIE_NO_ENCONTRADA` | La especie no existe en la clínica. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `POST /admin/especies/{especieId}/razas` — Crea raza

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| nombre | string | Sí |  |

**Respuesta**: 201

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `ESPECIE_NO_ENCONTRADA` | La especie no existe en la clínica. |
| 409 | `RAZA_DUPLICADA` | Ya existe esa raza para la especie. |

### `PUT /admin/razas/{razaId}` — Renombra, activa o desactiva raza

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| nombre | string | Sí |  |
| activa | bool | Sí |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 409 | `RAZA_DUPLICADA` | Ya existe esa raza para la especie. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `GET /api/esquemas-vacunacion/{especieId}` — Esquema vigente

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 `{ especieId, nombre, version, dosis: [ { dosisCodigo, nombre, orden, edadMinimaSemanas, intervaloDias, activa } ] }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `ESPECIE_NO_ENCONTRADA` | La especie no existe en la clínica. |

### `PUT /admin/esquemas-vacunacion/{especieId}` — Reemplaza el esquema

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| nombre | string | Sí |  |
| dosis[] | array | Sí | `{ dosisCodigo, nombre, orden, edadMinimaSemanas, intervaloDias? }` |
| version | int | Si ya existe |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `ESPECIE_NO_ENCONTRADA` | La especie no existe en la clínica. |
| 409 | `DOSIS_DUPLICADA` | Dos dosis del esquema tienen el mismo código. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `DOSIS_DUPLICADA` | 409 | Dos dosis del esquema tienen el mismo código. |
| `ESPECIE_DUPLICADA` | 409 | Ya existe una especie con ese código. |
| `ESPECIE_NO_ENCONTRADA` | 404 | La especie no existe en la clínica. |
| `RAZA_DUPLICADA` | 409 | Ya existe esa raza para la especie. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-001-configurar-especies-y-esquemas-de-vacunas` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_configurar_especies_y_esquemas_de_vacunas` con `especie`, `raza`, `esquema_vacunacion`, `esquema_dosis` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/catalogos/configurar-especies-y-esquemas-de-vacunas.repository.spec.ts` («el código de especie es único por clínica: ESPECIE_DUPLICADA (también en una carrera) y otra clínica sí puede repetirlo», «Raza duplicada: el índice lower(nombre) rechaza Criollo/criollo aunque la raza esté inactiva; otra especie sí puede», «Guardar esquema: queda con sus dosis, el autor y la hora de la base; el código de dosis es único por esquema», «los CHECK de la migración rechazan datos fuera de regla»).
- [x] T003 Registrar en `src/infrastructure/config/catalogos.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/catalogos/`: `Especie`, `Raza`, `EsquemaVacunacion` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `ESPECIE_NO_ENCONTRADA` → 404, `ESPECIE_DUPLICADA` → 409, `RAZA_DUPLICADA` → 409, `DOSIS_DUPLICADA` → 409
- [x] T006 Puerto de entrada `ConfigurarEspeciesYEsquemasDeVacunasUseCase` y puertos de salida (acceso a datos de `especie`, `raza`, `esquema_vacunacion`, `esquema_dosis`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador mantiene especies y razas (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero mantener las especies y razas que atiende la clínica, para registrar mascotas con datos consistentes.

**Independent Test**: Se puede crear una especie con razas y usarla al registrar una mascota.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Siembra inicial»: dada una clínica que usa M1 por primera vez, cuando se consulta el catálogo, entonces existen las especies `CANINO`, `FELINO`, `AVE`, `ROEDOR`, `REPTIL` y `OTRO`, editables (`test/e2e/configurar-especies-y-esquemas-de-vacunas.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Raza duplicada»: dada la raza Criollo en Canino, cuando se crea otra Criollo en Canino, entonces se rechaza con `RAZA_DUPLICADA` (`test/e2e/configurar-especies-y-esquemas-de-vacunas.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Desactivar raza»: dada una raza con mascotas registradas, cuando se desactiva, entonces las mascotas la conservan, pero no se ofrece para nuevas (`test/e2e/configurar-especies-y-esquemas-de-vacunas.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Reactivar especie»: dada una especie desactivada, cuando el administrador la reactiva, entonces vuelve a ofrecerse para las mascotas nuevas; las mascotas que ya la tenían no cambian — técnico: `PUT /admin/especies/{especieId}` con `activa = true` (`test/e2e/configurar-especies-y-esquemas-de-vacunas.e2e-spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/catalogos/configurar-especies-y-esquemas-de-vacunas.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/catalogos/configurar-especies-y-esquemas-de-vacunas.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («NFR-001: si el guardado falla a mitad, la transacción deja la cabecera y las dosis anteriores», «aislamiento: una clínica no ve ni toca el catálogo de otra», «el verificador de aislamiento detecta una consulta sin clinicaId (la prueba no es vacía)»).

### Implementation for User Story 1

- [x] T014 [US1] `GET /api/especies` (Especies con sus razas): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T015 [US1] `POST /admin/especies` (Crea especie): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `ESPECIE_DUPLICADA`
- [x] T016 [US1] `PUT /admin/especies/{especieId}` (Renombra, activa o desactiva): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ESPECIE_NO_ENCONTRADA`, `VERSION_EN_CONFLICTO`
- [x] T017 [US1] `POST /admin/especies/{especieId}/razas` (Crea raza): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ESPECIE_NO_ENCONTRADA`, `RAZA_DUPLICADA`
- [x] T018 [US1] `PUT /admin/razas/{razaId}` (Renombra, activa o desactiva raza): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `RAZA_DUPLICADA`, `VERSION_EN_CONFLICTO`
- [x] T019 [US1] Sembrar especies por defecto de forma perezosa e idempotente (`INSERT … ON CONFLICT DO NOTHING`) al primer acceso de la clínica
- [x] T020 [US1] Pantalla «Especies y vacunas» (`/configuracion/especies`) en `frontend/src/pages/catalogos/ConfigurarEspeciesYEsquemasDeVacunasPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador configura el esquema de vacunación (Prioridad: P1)

**Goal**: Como administrador, quiero definir las dosis del esquema de cada especie con su edad mínima y su intervalo, para que el sistema proponga la próxima dosis.

**Independent Test**: Se puede guardar un esquema y comprobar que al aplicar una dosis se propone la fecha siguiente.

### Tests for User Story 2

- [x] T021 [P] [US2] Prueba «Guardar esquema»: dada la especie Canino, cuando guarda las dosis Múltiple (cada 21 días) y Rabia (cada 365 días), entonces el esquema queda vigente y las dosis conservan su código (`test/e2e/configurar-especies-y-esquemas-de-vacunas.e2e-spec.ts`)
- [x] T022 [P] [US2] Prueba «Código repetido»: dado un esquema con dos dosis `RABIA`, cuando se guarda, entonces se rechaza con `DOSIS_DUPLICADA` y el esquema anterior sigue igual (`test/e2e/configurar-especies-y-esquemas-de-vacunas.e2e-spec.ts`)
- [x] T023 [P] [US2] Prueba «Cambio de intervalo»: dado vacunas ya aplicadas con la regla anterior, cuando se cambia el intervalo, entonces las próximas dosis ya calculadas no cambian; solo las nuevas aplicaciones usan el intervalo nuevo (`test/e2e/configurar-especies-y-esquemas-de-vacunas.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T024 [US2] `GET /api/esquemas-vacunacion/{especieId}` (Esquema vigente): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `ESPECIE_NO_ENCONTRADA`
- [x] T025 [US2] `PUT /admin/esquemas-vacunacion/{especieId}` (Reemplaza el esquema): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `ESPECIE_NO_ENCONTRADA`, `DOSIS_DUPLICADA`, `VERSION_EN_CONFLICTO`
- [x] T026 [US2] Reemplazo del esquema en una transacción: conserva el `id` de las dosis por `dosisCodigo`, marca inactivas las que desaparecen

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T027 Cubrir con prueba y código: El esquema se reemplaza completo en una sola operación; quitar una dosis la marca inactiva (no se borra) para no romper el historial.
- [x] T028 Cubrir con prueba y código: Una especie inactiva no se ofrece para mascotas nuevas; las existentes la conservan.
- [x] T029 Cubrir con prueba y código: Una dosis sin intervalo es la última del esquema (no genera próxima dosis).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T030 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores (cubierto por la prueba e2e de `/docs-json`)
- [x] T031 Verificar NFR-001 — Consistencia: el reemplazo del esquema es atómico.
- [x] T032 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature. Los criterios están cubiertos en e2e y unitarias. `test/integration/catalogos/configurar-especies-y-esquemas-de-vacunas.repository.spec.ts` verificó con PostgreSQL 16 real el 8-dic-2026 la siembra inicial de las seis especies (SC-001). La medición de rendimiento mencionada en la nota previa sigue sin evidencia y la spec no fija un límite para estos criterios. Cierre 2: escrita la prueba de SC-002 con la fecha guardada en la base (`test/integration/catalogos/configurar-especies-y-esquemas-de-vacunas.repository.spec.ts`, «SC-002 (T032)»). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).
- [x] T033 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-001-configurar-especies-y-esquemas-de-vacunas.md` con `docs/test-case-template.md`
- [x] T034 Revisar la marca `// Feature M1-001` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P1)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del monorrepo.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
