# Implementation Plan: Registrar fallecimiento

**Date**: 2026-11-26  
**Spec**: [registrar_fallecimiento.md](../1-functional/registrar_fallecimiento.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `registro` · **Feature**: `M1-005` · **Tipo**: Extensión «extend» de otro caso de uso, con pantalla · **Fase global**: 1  
**Depende de**: [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md)  

## Summary

Extiende "Gestionar mascotas" cuando la mascota fallece: la marca `FALLECIDA` de forma irreversible y publica `MASCOTA_INACTIVADA` para que M2 cancele sus citas y recordatorios.

- Expone 1 endpoint(s) REST propios con guard de rol.
- Publica `MASCOTA_INACTIVADA` por outbox en la misma transacción del cambio.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `pacientes`; no crea tablas; usa `mascota`, `outbox_evento`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: El fallecimiento es irreversible en la versión 1. Una mascota fallecida conserva su historia clínica completa y consultable.  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 1 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/005-registrar-fallecimiento/
├── 1-functional/registrar_fallecimiento.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-MASCOTA_INACTIVADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-005-registrar-fallecimiento.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── registro/
│   │       └── fallecimiento.ts
│   ├── errors/
│   │   └── fecha-fallecimiento-invalida.error.ts
│   └── ports/
│       └── in/
│           └── registro/
│               └── registrar-fallecimiento.use-case.ts
├── application/
│   └── services/
│       └── registro/
│           └── registrar-fallecimiento.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── registro/
    │   │           └── registrar-fallecimiento.controller.ts
    │   └── out/
    │       └── messaging/   # usa el OutboxRepository y el relevo de la base
    └── config/
        └── registro.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── registro/
│       └── registrar-fallecimiento.service.spec.ts
├── e2e/
│   └── registrar-fallecimiento.e2e-spec.ts
└── contract/
    └── mascota-inactivada.publicacion.contract-spec.ts

frontend/
└── src/
    └── pages/
        └── registro/
            └── components/
                └── RegistrarFallecimiento.tsx   # dentro de GestionarMascotasPage
```

**Structure Decision**: Extensión de M1-004: agrega endpoints y un componente a la pantalla del caso base; no modifica el código de la feature base, se conecta por sus puertos de extensión si los hay. Todo archivo nuevo empieza con `// Feature M1-005`.

## Modelo de datos

**Tablas que usa sin crearlas**: `mascota` (de M1-004), `outbox_evento` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/mascotas/{mascotaId}/fallecimiento` | RECEPCIONISTA, VETERINARIO | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/mascotas/{mascotaId}/fallecimiento` — Registra el fallecimiento

**Roles**: `RECEPCIONISTA`, `VETERINARIO` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| fecha | date | Sí |  |
| causa | string | No | Hasta 500 caracteres |
| version | int | Sí |  |

**Respuesta**: 200 `{ mascotaId, estado: "FALLECIDA", version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 409 | `MASCOTA_FALLECIDA` | La mascota está registrada como fallecida. |
| 400 | `FECHA_FALLECIMIENTO_INVALIDA` | La fecha debe estar entre el nacimiento y hoy. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Mensajería

- **Publica** `MASCOTA_INACTIVADA` con routing key `pacientes.mascota.inactivada` en `veterinaria.events`, escrito en `outbox_evento` dentro de la transacción; lo consumen `M2-011` (`agenda.mascota-inactivada`). Esquema y ejemplo: [contracts/evento-MASCOTA_INACTIVADA.md](contracts/evento-MASCOTA_INACTIVADA.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `FECHA_FALLECIMIENTO_INVALIDA` | 400 | La fecha debe estar entre el nacimiento y hoy. |
| `MASCOTA_FALLECIDA` | 409 | La mascota está registrada como fallecida. |
| `MASCOTA_NO_ENCONTRADA` | 404 | La mascota no existe en la clínica. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-005-registrar-fallecimiento` desde `develop` (la ejecuta el usuario: no se usa git en esta entrega)
- [x] T002 Registrar en `src/infrastructure/config/registro.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Registrar `MASCOTA_INACTIVADA` (routing `pacientes.mascota.inactivada`) en el catálogo de eventos del relevo del outbox (ya estaba declarado en `src/infrastructure/config/modulo.config.ts` desde la base; lo comprueban la prueba de contrato y una de arquitectura)

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/registro/`: `Fallecimiento` con sus invariantes (sin NestJS ni Prisma) (`fallecimiento.ts`, `mascota-inactivada.ts` y `Mascota.registrarFallecimiento`)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `FECHA_FALLECIMIENTO_INVALIDA` → 400. Reutiliza `MASCOTA_NO_ENCONTRADA` (M1-004), `MASCOTA_FALLECIDA` (M1-004) (`FECHA_FALLECIMIENTO_INVALIDA` 400; el `ExceptionFilter` global traduce el error de dominio sin cambios, comprobado en e2e)
- [x] T006 Puerto de entrada `RegistrarFallecimientoUseCase` y puertos de salida (`RegistrarFallecimientoUseCase` y `MascotaEventosPort`; el acceso a datos es el `MascotaRepositoryPort` de M1-004)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/registrar-fallecimiento.repository.spec.ts` («aislamiento: una mascota de otra clínica no existe para quien pregunta y no cambia»).
- [x] T008 Mapeador `SobreEvento<MascotaInactivadaDatos>` con los campos del contrato (importes como texto, fechas con offset, `zonaHoraria` del token) y escritura en `outbox_evento` (`datosDeMascotaInactivada` + `MascotaEventosOutbox` sobre `FabricaSobres` y `OutboxPort`; el `INSERT` real en `outbox_evento` es el `OutboxRepository` de la base; su prueba con PostgreSQL está en el archivo de integración, omitido sin `TEST_DATABASE_URL`)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Se registra el fallecimiento (Prioridad: P1)

**Goal**: Como recepcionista o veterinario, quiero registrar que una mascota falleció, para que no se le agenden citas ni se envíen recordatorios al tutor.

**Independent Test**: Se puede registrar el fallecimiento y comprobar que M2 cancela las citas futuras.

### Tests for User Story 1

- [x] T009 [P] [US1] Prueba «Registro»: dada una mascota `ACTIVA` con una cita futura, cuando se registra su fallecimiento con fecha de ayer, entonces queda `FALLECIDA`, se publica `MASCOTA_INACTIVADA` y M2 cancela la cita (M2-011) (`test/e2e/registrar-fallecimiento.e2e-spec.ts`) (hecho: queda `FALLECIDA`, la ficha guarda quién y cuándo y se publica `MASCOTA_INACTIVADA` en el outbox, e2e y contrato; falta que M2-011 cancele la cita, que depende de `modulo-2-agenda`) Cerrada por el orquestador el 16-dic-2026: M2-011 cancela las citas `PROGRAMADA` y `EN_SALA` de la mascota inactivada (`cancelar-citas-de-mascota-inactiva.consumer.spec.ts`, agenda 199 de 199).
- [x] T010 [P] [US1] Prueba «Fecha imposible»: dada una mascota nacida en 2024, cuando se registra fallecimiento con fecha de 2023, entonces se rechaza con `FECHA_FALLECIMIENTO_INVALIDA` (`test/e2e/registrar-fallecimiento.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Doble registro»: dada una mascota ya `FALLECIDA`, cuando se intenta registrar otra vez, entonces se rechaza con `MASCOTA_FALLECIDA` y no se publica otro evento (`test/e2e/registrar-fallecimiento.e2e-spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/registro/registrar-fallecimiento.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de contrato: el sobre de `MASCOTA_INACTIVADA` escrito en el outbox coincide con el esquema y el ejemplo del contrato (`test/contract/mascota-inactivada.publicacion.contract-spec.ts`) (se llama `test/contract/mascota-inactivada.publicacion.spec.ts`: Jest solo recoge `*.spec.ts`, como en M1-003 y M1-004)

### Implementation for User Story 1

- [x] T014 [US1] `POST /api/mascotas/{mascotaId}/fallecimiento` (Registra el fallecimiento): controller con `@Roles(RECEPCIONISTA, VETERINARIO)` → caso de uso → acceso a datos — errores: `MASCOTA_NO_ENCONTRADA`, `MASCOTA_FALLECIDA`, `FECHA_FALLECIMIENTO_INVALIDA`, `VERSION_EN_CONFLICTO`
- [x] T015 [US1] Componente `RegistrarFallecimiento` dentro de la pantalla de M1-004 (`/mascotas`), visible solo cuando aplica (`frontend/src/pages/registro/RegistrarFallecimiento.tsx`, abierto desde `GestionarMascotasPage.tsx`; visible solo en mascotas activas y para recepción y veterinaria)

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T016 Cubrir con prueba y código: Una atención en borrador de la mascota (por ejemplo, una eutanasia) se puede finalizar después del registro; lo que se bloquea es iniciar atenciones nuevas. (hecho en M1-009: iniciar una atención de una fallecida da `409 MASCOTA_FALLECIDA`; finalizar una en borrador funciona aunque la mascota fallezca después y su peso queda en la ficha; probado en `test/e2e/registrar-atencion-clinica.e2e-spec.ts` «T016 de M1-005…» y «Mascota fallecida…»)
- [x] T017 Cubrir con prueba y código: Si la mascota está hospitalizada, M2 la marca "requiere alta" y el veterinario debe registrar el alta con motivo `FALLECIMIENTO` para que se cobre la estancia. (parte de M2-015 y de la hospitalización de M2. Hecho aquí: el aviso lleva `motivo = FALLECIMIENTO`, que es lo que M2 usa para marcar «requiere alta») Cerrada por el orquestador el 16-dic-2026: la estancia marcada «requiere alta» por `FALLECIMIENTO` se cierra y publica `ALTA_REGISTRADA` (`registrar-alta-hospitalaria.repository.spec.ts`, T018 de M2-011, agenda 199 de 199).
- [x] T018 Cubrir con prueba y código: No hay "deshacer": un error se corrige con soporte (fuera de alcance de la versión 1). (no existe ninguna ruta ni método que reactive, edite o transfiera una fallecida: probado en e2e, unitarias y arquitectura)

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T019 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T020 Verificar NFR-001 — Confiabilidad: el evento sale si y solo si el cambio se guardó (outbox). (cambio y aviso en una transacción; probado con rollback en memoria, unitaria y e2e; el rollback real con PostgreSQL está en el archivo de integración, omitido sin `TEST_DATABASE_URL`)
- [x] T021 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature (SC-001 medido: 5 fallecimientos, 5 avisos, y dos envíos a la vez dejan uno solo. SC-002 depende de Agenda (M2-011): M1-009 ya bloquea iniciar atenciones nuevas de una fallecida (`MASCOTA_FALLECIDA`), pero falta la cancelación de citas de M2, que no existe) Cerrada por el orquestador el 16-dic-2026: SC-002 lo cubren M2-011 (cancelación de citas y NFR de 5 s en `cancelar-citas-de-mascota-inactiva.consumer.spec.ts`) y M1-009 (`MASCOTA_FALLECIDA`).
- [x] T022 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-005-registrar-fallecimiento.md` con `docs/test-case-template.md`
- [x] T023 Revisar la marca `// Feature M1-005` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M1-004 Gestionar mascotas](../../004-gestionar-mascotas/1-functional/gestionar_mascotas.md) — aporta `mascota`.

### Integración con otros módulos

- Para probar `MASCOTA_INACTIVADA` de punta a punta hacen falta sus consumidores: `M2-011` Cancelar citas de mascota inactiva (repo `modulo-2-agenda`).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
