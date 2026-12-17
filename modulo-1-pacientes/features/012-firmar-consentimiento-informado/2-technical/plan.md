# Implementation Plan: Firmar consentimiento informado

**Date**: 2026-11-26  
**Spec**: [firmar_consentimiento_informado.md](../1-functional/firmar_consentimiento_informado.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `clinica` · **Feature**: `M1-012` · **Tipo**: Extensión «extend» de otro caso de uso, con pantalla · **Fase global**: 2  
**Depende de**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md), [M1-010 Registrar servicios e insumos aplicados](../../010-registrar-servicios-e-insumos-aplicados/1-functional/registrar_servicios_e_insumos_aplicados.md)  

## Summary

Extiende la atención cuando la atención incluye un servicio que requiere consentimiento (por ejemplo cirugía, anestesia o eutanasia): firma en pantalla el tutor o la persona que él autorice en ese momento, con nombre y documento y, si no es el tutor, su parentesco o relación con él. Si algún servicio de la atención lo requiere, la atención no se puede finalizar sin el consentimiento.

- Expone 2 endpoint(s) REST propios con guard de rol.
- Crea las tablas `consentimiento`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE permitir registrar consentimientos de tipo `CIRUGIA`, `ANESTESIA`, `EUTANASIA` u `OTRO` en una atención en borrador, con texto, firmante (nombre, documento, si es el tutor o una persona autorizada y, de ser autorizada, su relación con el tutor) y firma PNG <= 200 KB. — *técnico*: firmante con `firmante_tipo` (`TUTOR` | `AUTORIZADO`) y `relacion_con_tutor` (texto libre, opcional); firma PNG <= 200 KB

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `pacientes`; crea `consentimiento`; usa `atencion`, `atencion_servicio`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: El consentimiento se exige por servicio (`requiereConsentimiento` en M1-002), no por tipo de atención.  
**Scale/Scope**: 2 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/012-firmar-consentimiento-informado/
├── 1-functional/firmar_consentimiento_informado.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-012-firmar-consentimiento-informado.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── clinica/
│   │       └── consentimiento-informado.ts
│   ├── errors/
│   │   ├── firma-invalida.error.ts
│   │   ├── consentimiento-no-encontrado.error.ts
│   │   └── consentimiento-requerido.error.ts
│   └── ports/
│       ├── in/
│       │   └── clinica/
│       │       └── firmar-consentimiento-informado.use-case.ts
│       └── out/
│           └── clinica/
│               └── consentimiento.repository.port.ts
├── application/
│   └── services/
│       └── clinica/
│           └── firmar-consentimiento-informado.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── clinica/
    │   │           └── firmar-consentimiento-informado.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── clinica/
    │               └── prisma-consentimiento.repository.ts
    └── config/
        └── clinica.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_firmar_consentimiento_informado/
        └── migration.sql

test/
├── unit/
│   └── clinica/
│       └── firmar-consentimiento-informado.service.spec.ts
├── e2e/
│   └── firmar-consentimiento-informado.e2e-spec.ts
└── integration/
    └── clinica/
        └── firmar-consentimiento-informado.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── clinica/
            └── components/
                └── FirmarConsentimientoInformado.tsx   # dentro de RegistrarAtencionClinicaPage
```

**Structure Decision**: Extensión de M1-009: agrega endpoints y un componente a la pantalla del caso base; no modifica el código de la feature base, se conecta por sus puertos de extensión si los hay. Todo archivo nuevo empieza con `// Feature M1-012`.

## Modelo de datos

### `consentimiento` — Consentimientos firmados

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| atencion_id | uuid | FK |
| servicio_linea_id | uuid | Línea que lo exige, opcional |
| tipo | text | `CIRUGIA` \| `ANESTESIA` \| `EUTANASIA` \| `OTRO` |
| texto | text | Copia del texto aceptado |
| firmante_nombre, firmante_tipo_documento, firmante_numero_documento | text |  |
| firmante_tipo | text | `TUTOR` \| `AUTORIZADO` |
| relacion_con_tutor | text | Opcional; parentesco o relación con el tutor (texto libre) cuando el firmante es `AUTORIZADO` |
| firma_png | bytea | <= 200 KB |
| firmado_en | timestamptz |  |
| registrado_por | uuid |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `atencion` (de M1-009), `atencion_servicio` (de M1-009)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/atenciones/{atencionId}/consentimientos` | VETERINARIO | No |
| `GET /api/consentimientos/{consentimientoId}` | VETERINARIO, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/atenciones/{atencionId}/consentimientos` — Registra un consentimiento

**Roles**: `VETERINARIO` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| tipo | enum | Sí |  |
| servicioLineaId | uuid | No |  |
| texto | string | Sí |  |
| firmante | objeto | Sí | `{ tipo: TUTOR \| AUTORIZADO, nombre, tipoDocumento, numeroDocumento, relacionConTutor? }`; `relacionConTutor` es texto libre y opcional |
| firmaPng | base64 | Sí | <= 200 KB |

**Respuesta**: 201 `{ consentimientoId, firmadoEn }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 409 | `ATENCION_NO_EDITABLE` | La atención ya está finalizada; use una adenda. |
| 403 | `NO_ES_AUTOR` | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| 400 | `FIRMA_INVALIDA` | La firma debe ser un PNG de hasta 200 KB. |
| 404 | `LINEA_NO_ENCONTRADA` | La línea no existe en la atención. |

### `GET /api/consentimientos/{consentimientoId}` — Consentimiento para imprimir

**Roles**: `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `CONSENTIMIENTO_NO_ENCONTRADO` | El consentimiento no existe. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `ATENCION_NO_EDITABLE` | 409 | La atención ya está finalizada; use una adenda. |
| `CONSENTIMIENTO_NO_ENCONTRADO` | 404 | El consentimiento no existe. |
| `CONSENTIMIENTO_REQUERIDO` | 409 | Un servicio de la atención requiere consentimiento firmado. |
| `FIRMA_INVALIDA` | 400 | La firma debe ser un PNG de hasta 200 KB. |
| `LINEA_NO_ENCONTRADA` | 404 | La línea no existe en la atención. |
| `NO_ES_AUTOR` | 403 | Solo el veterinario que inició la atención puede editarla o finalizarla. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-012-firmar-consentimiento-informado` desde `develop` — lo ejecuta el usuario (git no se usa en esta sesión)
- [x] T002 Migración Prisma `<fecha>_firmar_consentimiento_informado` con `consentimiento` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/clinica/firmar-consentimiento-informado.repository.spec.ts` («tiene su índice por clínica y atención y los CHECK de la migración», «se borra en cascada con la atención y la línea de servicio no es llave foránea»).
- [x] T003 Registrar en `src/infrastructure/config/clinica.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/clinica/`: `ConsentimientoInformado` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `FIRMA_INVALIDA` → 400, `CONSENTIMIENTO_NO_ENCONTRADO` → 404, `CONSENTIMIENTO_REQUERIDO` → 409. Reutiliza `ATENCION_NO_EDITABLE` (M1-009), `NO_ES_AUTOR` (M1-009), `LINEA_NO_ENCONTRADA` (M1-010)
- [x] T006 Puerto de entrada `FirmarConsentimientoInformadoUseCase` y puertos de salida (acceso a datos de `consentimiento`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Los filtros Prisma están cubiertos por arquitectura y dobles. `test/integration/clinica/firmar-consentimiento-informado.repository.spec.ts` verificó el índice, los CHECK y la cascada con PostgreSQL 16 real el 8-dic-2026. Cierre 2: escrita la prueba de aislamiento con dos clínicas (3 casos). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El tutor firma el consentimiento (Prioridad: P1)

**Goal**: Como veterinario, quiero registrar el consentimiento firmado por el tutor antes de un procedimiento riesgoso, para respaldar la decisión.

**Independent Test**: Se puede agregar una cirugía, intentar finalizar sin firma (rechazo), firmar y finalizar.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Bloqueo sin firma»: dada una atención con un servicio que requiere consentimiento, cuando se intenta finalizar, entonces se rechaza con `CONSENTIMIENTO_REQUERIDO` (`test/e2e/firmar-consentimiento-informado.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Firma»: dado el tutor presente, cuando firma en la tableta el texto de cirugía, entonces se guarda el texto aceptado, la firma, el firmante y la hora; ya se puede finalizar (`test/e2e/firmar-consentimiento-informado.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Firma inválida»: dada una imagen de 500 KB, cuando se envía, entonces se rechaza con `FIRMA_INVALIDA` (`test/e2e/firmar-consentimiento-informado.e2e-spec.ts`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/clinica/firmar-consentimiento-informado.service.spec.ts`)
- [x] T012 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/clinica/firmar-consentimiento-informado.repository.spec.ts`). `test/integration/clinica/firmar-consentimiento-informado.repository.spec.ts` verificó el índice, los CHECK y la cascada con PostgreSQL 16 real el 8-dic-2026. Cierre 2: escrita la prueba de aislamiento con dos clínicas (3 casos). El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).

### Implementation for User Story 1

- [x] T013 [US1] `POST /api/atenciones/{atencionId}/consentimientos` (Registra un consentimiento): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos — errores: `ATENCION_NO_EDITABLE`, `NO_ES_AUTOR`, `FIRMA_INVALIDA`, `LINEA_NO_ENCONTRADA`
- [x] T014 [US1] `GET /api/consentimientos/{consentimientoId}` (Consentimiento para imprimir): controller con `@Roles(VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `CONSENTIMIENTO_NO_ENCONTRADO`
- [x] T015 [US1] Registrar la regla de finalización `ReglaConsentimientoRequerido` (lanza `CONSENTIMIENTO_REQUERIDO`) en el puerto de M1-009
- [x] T016 [US1] Componente `FirmarConsentimientoInformado` dentro de la pantalla de M1-009 (`/atenciones/:id`), visible solo cuando aplica
- [x] T017 [US1] Componente de firma en canvas que exporta PNG y plantillas de texto por tipo

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T018 Cubrir con prueba y código: Un consentimiento firmado no se edita ni se borra; si hubo un error se registra otro.
- [x] T019 Cubrir con prueba y código: Puede firmar el tutor o la persona que él autorice en el momento; se guardan su nombre y su documento, si firma el tutor o una persona autorizada y, en este último caso, su parentesco o relación con el tutor, escrito libremente. — *técnico*: `firmante_tipo` (`TUTOR` | `AUTORIZADO`) y `relacion_con_tutor` opcional, texto libre
- [x] T020 Cubrir con prueba y código: El texto de cada tipo de consentimiento es fijo en esta versión (la clínica no lo configura) y el veterinario puede completarlo antes de la firma; queda copiado tal como se aceptó.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T021 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T022 Verificar NFR-001 — Integridad: el texto y la firma se guardan tal cual se aceptaron.
- [x] T023 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T024 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-012-firmar-consentimiento-informado.md` con `docs/test-case-template.md`
- [x] T025 Revisar la marca `// Feature M1-012` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md) — aporta `atencion`, `atencion_servicio`.
- [M1-010 Registrar servicios e insumos aplicados](../../010-registrar-servicios-e-insumos-aplicados/1-functional/registrar_servicios_e_insumos_aplicados.md).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del monorrepo.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): la columna `firmante_parentesco` se renombró a `firmante_tipo` (`TUTOR` | `AUTORIZADO`) y se agregó `relacion_con_tutor`, opcional, para el parentesco o la relación del firmante autorizado con el tutor.
- Decisión de diseño (por confirmar con el equipo): firma el tutor o la persona que él autorice en el momento; se guarda el tipo de firmante (tutor o autorizado) y, si es autorizado, su parentesco o relación con el tutor como texto libre (opcional); el texto de cada tipo es fijo en esta versión (no se configura por clínica) y el veterinario puede completarlo antes de firmar.
