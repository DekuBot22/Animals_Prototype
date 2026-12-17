# Implementation Plan: Emitir receta

**Date**: 2026-11-26  
**Spec**: [emitir_receta.md](../1-functional/emitir_receta.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `clinica` · **Feature**: `M1-011` · **Tipo**: Extensión «extend» de otro caso de uso, con pantalla · **Fase global**: 2  
**Depende de**: [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md), [M1-008 Consultar productos y existencias (M4)](../../008-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md)  

## Summary

Extiende la atención cuando hay tratamiento para la casa: el veterinario arma la receta (medicamentos del catálogo de M4 o texto libre). Al finalizar la atención la receta recibe su consecutivo, queda emitida e inmutable y se publica `RECETA_EMITIDA` para que M4 la dispense.

- Expone 3 endpoint(s) REST propios con guard de rol.
- Publica `RECETA_EMITIDA` por outbox en la misma transacción del cambio.
- Crea las tablas `receta`, `receta_item`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-003** — Al finalizar la atención, el sistema DEBE asignar a la receta su número consecutivo (por ejemplo RX-000045), marcarla `EMITIDA` y publicar `RECETA_EMITIDA` en la misma transacción. — *técnico*: formato `RX-NNNNNN`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `pacientes`; crea `receta`, `receta_item`; usa `atencion`, `contador_consecutivo`, `outbox_evento`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: La receta solo existe ligada a una atención. M4 dispensa solo ítems con `productoId` y antes del vencimiento.  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 2 tabla(s) nuevas, 1 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/011-emitir-receta/
├── 1-functional/emitir_receta.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-RECETA_EMITIDA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-011-emitir-receta.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── clinica/
│   │       ├── receta.ts
│   │       └── item-receta.ts
│   ├── errors/
│   │   ├── receta-sin-items.error.ts
│   │   ├── vencimiento-receta-invalido.error.ts
│   │   └── receta-no-encontrada.error.ts
│   └── ports/
│       ├── in/
│       │   └── clinica/
│       │       └── emitir-receta.use-case.ts
│       └── out/
│           └── clinica/
│               ├── receta.repository.port.ts
│               └── receta-item.repository.port.ts
├── application/
│   └── services/
│       └── clinica/
│           └── emitir-receta.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── clinica/
    │   │           └── emitir-receta.controller.ts
    │   └── out/
    │       ├── persistence/
    │       │   └── clinica/
    │       │       ├── prisma-receta.repository.ts
    │       │       └── prisma-receta-item.repository.ts
    │       └── messaging/   # usa el OutboxRepository y el relevo de la base
    └── config/
        └── clinica.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_emitir_receta/
        └── migration.sql

test/
├── unit/
│   └── clinica/
│       └── emitir-receta.service.spec.ts
├── e2e/
│   └── emitir-receta.e2e-spec.ts
├── integration/
│   └── clinica/
│       └── emitir-receta.repository.spec.ts
└── contract/
    └── receta-emitida.publicacion.spec.ts

frontend/
└── src/
    └── pages/
        └── clinica/
            └── components/
                └── EmitirReceta.tsx   # dentro de RegistrarAtencionClinicaPage
```

**Structure Decision**: Extensión de M1-009: agrega endpoints y un componente a la pantalla del caso base; no modifica el código de la feature base, se conecta por sus puertos de extensión si los hay. Todo archivo nuevo empieza con `// Feature M1-011`.

## Modelo de datos

### `receta` — Recetas

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `recetaId` |
| clinica_id, sede_id | uuid |  |
| atencion_id | uuid | UNIQUE: una receta por atención |
| codigo | text | UNIQUE(clinica_id, codigo); `RX-000001`; nulo en borrador |
| mascota_id, tutor_id | uuid |  |
| veterinario_id, veterinario_nombre, tarjeta_profesional |  |  |
| estado | text | `BORRADOR` \| `EMITIDA` |
| emitida_en | timestamptz |  |
| vence_en | date | Hasta 90 días después de emitir |
| observaciones | text |  |
| version | int |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `receta_item` — Ítems de receta

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `itemId` |
| receta_id | uuid | FK |
| producto_id | uuid | Nulo si no está en el catálogo de M4 |
| descripcion | text |  |
| cantidad | numeric(10,2) | > 0 |
| unidad | text |  |
| indicaciones | text |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `atencion` (de M1-009), `contador_consecutivo` (base del módulo), `outbox_evento` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `PUT /api/atenciones/{atencionId}/receta` | VETERINARIO | No |
| `DELETE /api/atenciones/{atencionId}/receta` | VETERINARIO | No |
| `GET /api/recetas/{recetaId}` | VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `PUT /api/atenciones/{atencionId}/receta` — Crea o reemplaza la receta en borrador

**Roles**: `VETERINARIO` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| venceEnDias | int | No | 1 a 90; default 30 |
| observaciones | string | No |  |
| items[] | array | Sí | `{ productoId?, descripcion, cantidad, unidad, indicaciones }` |
| version | int | Sí | Versión de la atención |

**Respuesta**: 200 `{ recetaId, estado: "BORRADOR", version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 409 | `ATENCION_NO_EDITABLE` | La atención ya está finalizada; use una adenda. |
| 403 | `NO_ES_AUTOR` | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| 400 | `RECETA_SIN_ITEMS` | La receta necesita al menos un medicamento. |
| 400 | `VENCIMIENTO_RECETA_INVALIDO` | La receta vence entre 1 y 90 días después de emitirse. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `DELETE /api/atenciones/{atencionId}/receta` — Quita la receta del borrador

**Roles**: `VETERINARIO` · **Historia**: US1

**Respuesta**: 204

| HTTP | codigoError | Cuándo |
|---|---|---|
| 409 | `ATENCION_NO_EDITABLE` | La atención ya está finalizada; use una adenda. |
| 403 | `NO_ES_AUTOR` | Solo el veterinario que inició la atención puede editarla o finalizarla. |

### `GET /api/recetas/{recetaId}` — Receta para imprimir

**Roles**: `VETERINARIO`, `RECEPCIONISTA`, `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `RECETA_NO_ENCONTRADA` | La receta no existe. |

## Mensajería

- **Publica** `RECETA_EMITIDA` con routing key `pacientes.receta.emitida` en `veterinaria.events`, escrito en `outbox_evento` dentro de la transacción; lo consumen `M4-008` (`farmacia.receta-emitida`). Esquema y ejemplo: [contracts/evento-RECETA_EMITIDA.md](contracts/evento-RECETA_EMITIDA.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `ATENCION_NO_EDITABLE` | 409 | La atención ya está finalizada; use una adenda. |
| `NO_ES_AUTOR` | 403 | Solo el veterinario que inició la atención puede editarla o finalizarla. |
| `RECETA_NO_ENCONTRADA` | 404 | La receta no existe. |
| `RECETA_SIN_ITEMS` | 400 | La receta necesita al menos un medicamento. |
| `VENCIMIENTO_RECETA_INVALIDO` | 400 | La receta vence entre 1 y 90 días después de emitirse. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-011-emitir-receta` desde `develop` — lo ejecuta el usuario (git no se usa en esta sesión)
- [x] T002 Migración Prisma `<fecha>_emitir_receta` con `receta`, `receta_item` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/clinica/emitir-receta.repository.spec.ts` («receta tiene sus índices únicos por clínica (atención y código) y los CHECK de la migración», «receta_item tiene su orden único por receta y la cantidad positiva, y se borra en cascada con la receta»).
- [x] T003 Registrar en `src/infrastructure/config/clinica.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 Registrar `RECETA_EMITIDA` (routing `pacientes.receta.emitida`) en el catálogo de eventos del relevo del outbox

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/clinica/`: `Receta`, `ItemReceta` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `RECETA_SIN_ITEMS` → 400, `VENCIMIENTO_RECETA_INVALIDO` → 400, `RECETA_NO_ENCONTRADA` → 404. Reutiliza `ATENCION_NO_EDITABLE` (M1-009), `NO_ES_AUTOR` (M1-009)
- [x] T007 Puerto de entrada `EmitirRecetaUseCase` y puertos de salida (acceso a datos de `receta`, `receta_item`)
- [x] T008 Adaptadores Prisma que filtran las consultas, actualizaciones y eliminaciones por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Los filtros Prisma están cubiertos por arquitectura. `test/integration/clinica/emitir-receta.repository.spec.ts` verificó índices, CHECK y cascada con PostgreSQL 16 real el 8-dic-2026. Cierre 2: el bloque de seis casos comprueba el aislamiento de las lecturas y los cambios con dos clínicas. `crear` guarda la clínica indicada en la receta y no aplica un filtro. El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).
- [x] T009 Mapeador `SobreEvento<RecetaEmitidaDatos>` con los campos del contrato (importes como texto, fechas con offset, `zonaHoraria` del token) y escritura en `outbox_evento`

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario emite una receta (Prioridad: P1)

**Goal**: Como veterinario, quiero dejar una receta con medicamentos e indicaciones, para que el tutor la reciba en farmacia o la compre afuera.

**Independent Test**: Se puede armar una receta en el borrador, finalizar y verla como pendiente en M4.

### Tests for User Story 1

- [x] T010 [P] [US1] Prueba «Receta emitida»: dado un borrador con receta de amoxicilina 14 tabletas, cuando se finaliza la atención, entonces la receta recibe `RX-000045`, queda `EMITIDA`, vence en 30 días y se publica `RECETA_EMITIDA` (`test/e2e/emitir-receta.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Medicamento externo»: dado un ítem sin `productoId`, cuando se emite, entonces M4 lo muestra como "no disponible en farmacia" y no lo dispensa (`test/e2e/emitir-receta.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Receta vacía»: dada una receta sin ítems, cuando se finaliza la atención, entonces se rechaza con `RECETA_SIN_ITEMS` (`test/e2e/emitir-receta.e2e-spec.ts`)
- [x] T013 [P] [US1] Prueba «Vencimiento fuera de rango»: dada una receta en borrador, cuando se pide que venza en 120 días, entonces se rechaza con `VENCIMIENTO_RECETA_INVALIDO` (`test/e2e/emitir-receta.e2e-spec.ts`)
- [x] T014 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/clinica/emitir-receta.service.spec.ts`)
- [x] T015 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/clinica/emitir-receta.repository.spec.ts`). `test/integration/clinica/emitir-receta.repository.spec.ts` verificó índices, CHECK y cascada con PostgreSQL 16 real el 8-dic-2026. Cierre 2: el bloque de seis casos comprueba el aislamiento de las lecturas y los cambios con dos clínicas. `crear` guarda la clínica indicada en la receta y no aplica un filtro. El bloque pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Marcada por el orquestador: la corrida de verificación del 17-dic-2026, con las correcciones del cierre 2, da 139 de 143 (4 omitidas).
- [x] T016 [P] [US1] Prueba de contrato: el sobre de `RECETA_EMITIDA` escrito en el outbox coincide con el esquema y el ejemplo del contrato (`test/contract/receta-emitida.publicacion.spec.ts`)

### Implementation for User Story 1

- [x] T017 [US1] `PUT /api/atenciones/{atencionId}/receta` (Crea o reemplaza la receta en borrador): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos — errores: `ATENCION_NO_EDITABLE`, `NO_ES_AUTOR`, `RECETA_SIN_ITEMS`, `VENCIMIENTO_RECETA_INVALIDO`, `VERSION_EN_CONFLICTO`
- [x] T018 [US1] `DELETE /api/atenciones/{atencionId}/receta` (Quita la receta del borrador): controller con `@Roles(VETERINARIO)` → caso de uso → acceso a datos — errores: `ATENCION_NO_EDITABLE`, `NO_ES_AUTOR`
- [x] T019 [US1] Registrar la regla de finalización "receta con al menos un ítem" y el efecto `EmitirReceta` (consecutivo `RECETA` con formato `RX-NNNNNN` + outbox `RECETA_EMITIDA`) en los puertos de M1-009
- [x] T020 [US1] Componente `EmitirReceta` dentro de la pantalla de M1-009 (`/atenciones/:id`), visible solo cuando aplica
- [x] T021 [US1] Buscador de medicamentos con M1-008 y vista de impresión `/recetas/:id/imprimir`

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — La receta se imprime y no cambia (Prioridad: P2)

**Goal**: Como veterinario, quiero imprimir la receta emitida, para entregarla al tutor con mis datos profesionales.

**Independent Test**: Se puede consultar la receta emitida e imprimirla.

### Tests for User Story 2

- [x] T022 [P] [US2] Prueba «Impresión»: dada una receta emitida, cuando se abre la vista de impresión, entonces muestra consecutivo, mascota, tutor, medicamentos, indicaciones, vencimiento y tarjeta profesional (`test/e2e/emitir-receta.e2e-spec.ts`)
- [x] T023 [P] [US2] Prueba «Inmutable»: dada una receta emitida, cuando se intenta modificar, entonces se rechaza con `ATENCION_NO_EDITABLE` (`test/e2e/emitir-receta.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T024 [US2] `GET /api/recetas/{recetaId}` (Receta para imprimir): controller con `@Roles(VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `RECETA_NO_ENCONTRADA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T025 Cubrir con prueba y código: Una atención tiene como máximo una receta.
- [x] T026 Cubrir con prueba y código: La receta en borrador desaparece si se descarta el borrador de la atención.
- [x] T027 Cubrir con prueba y código: El vencimiento se elige entre 1 y 90 días; por defecto 30.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T028 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T029 Verificar NFR-001 — El consecutivo de recetas no tiene huecos (contador transaccional).
- [x] T030 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T031 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-011-emitir-receta.md` con `docs/test-case-template.md`
- [x] T032 Revisar la marca `// Feature M1-011` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M1-009 Registrar atención clínica](../../009-registrar-atencion-clinica/1-functional/registrar_atencion_clinica.md) — aporta `atencion`.
- [M1-008 Consultar productos y existencias (M4)](../../008-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md).

### Integración con otros módulos

- Para probar `RECETA_EMITIDA` de punta a punta hacen falta sus consumidores: `M4-008` Registrar receta por dispensar (repo `modulo-4-farmacia`).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del monorrepo.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
