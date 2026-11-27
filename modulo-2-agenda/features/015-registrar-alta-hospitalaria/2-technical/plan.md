# Implementation Plan: Registrar alta hospitalaria

**Date**: 2026-11-26  
**Spec**: [registrar_alta_hospitalaria.md](../1-functional/registrar_alta_hospitalaria.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `hospitalizacion` · **Feature**: `M2-015` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 3  
**Depende de**: [M2-014 Trasladar de jaula](../../014-trasladar-de-jaula/1-functional/trasladar_de_jaula.md)  

## Summary

El veterinario registra el alta: se calculan las noches por fecha local de la clínica, cada una con la tarifa congelada del tramo donde durmió el paciente, se libera la jaula y se publica `ALTA_REGISTRADA` para que M3 liquide la estancia.

- Expone 2 endpoint(s) REST propios con guard de rol y de sede.
- Publica `ALTA_REGISTRADA` por outbox en la misma transacción del cambio.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-004** — El sistema DEBE avisar a M3 del alta, con las noches y el tutor copiado al ingresar, solo si el alta quedó guardada. — *técnico*: publicar `ALTA_REGISTRADA` en la misma transacción (outbox)

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `hospitalizacion`, `tramo_hospitalizacion`, `outbox_evento`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: M2 entrega el precio base de la estancia; M3 suma impuestos y factura.  
**Scale/Scope**: 2 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 1 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/015-registrar-alta-hospitalaria/
├── 1-functional/registrar_alta_hospitalaria.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-ALTA_REGISTRADA.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-015-registrar-alta-hospitalaria.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── hospitalizacion/
│   │       ├── alta.ts
│   │       └── noche-cobrable.ts
│   └── ports/
│       └── in/
│           └── hospitalizacion/
│               └── registrar-alta-hospitalaria.use-case.ts
├── application/
│   └── services/
│       └── hospitalizacion/
│           └── registrar-alta-hospitalaria.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── hospitalizacion/
    │   │           └── registrar-alta-hospitalaria.controller.ts
    │   └── out/
    │       └── messaging/   # usa el OutboxRepository y el relevo de la base
    └── config/
        └── hospitalizacion.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── hospitalizacion/
│       └── registrar-alta-hospitalaria.service.spec.ts
├── e2e/
│   └── registrar-alta-hospitalaria.e2e-spec.ts
└── contract/
    └── alta-registrada.publicacion.contract-spec.ts

frontend/
└── src/
    └── pages/
        └── hospitalizacion/
            └── RegistrarAltaHospitalariaPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-015`.

## Modelo de datos

**Tablas que usa sin crearlas**: `hospitalizacion` (de M2-012), `tramo_hospitalizacion` (de M2-012), `outbox_evento` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/hospitalizaciones/{hospitalizacionId}/liquidacion-previa` | VETERINARIO, ADMIN_CLINICA | No |
| `POST /api/hospitalizaciones/{hospitalizacionId}/alta` | VETERINARIO | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/hospitalizaciones/{hospitalizacionId}/liquidacion-previa` — Noches y tarifas si el alta fuera ahora

**Roles**: `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 `{ noches: [ { fecha, jaulaCodigo, area, tarifaNoche } ], totalBase }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `HOSPITALIZACION_NO_ENCONTRADA` | La hospitalización no existe en la clínica. |
| 409 | `HOSPITALIZACION_CERRADA` | La hospitalización ya tiene alta. |

### `POST /api/hospitalizaciones/{hospitalizacionId}/alta` — Registra el alta

**Roles**: `VETERINARIO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| motivoAlta | enum | Sí |  |
| indicaciones | string | No | Hasta 2000 |
| version | int | Sí |  |

**Respuesta**: 200 `{ altaEn, noches }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `HOSPITALIZACION_NO_ENCONTRADA` | La hospitalización no existe en la clínica. |
| 409 | `HOSPITALIZACION_CERRADA` | La hospitalización ya tiene alta. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Mensajería

- **Publica** `ALTA_REGISTRADA` con routing key `agenda.alta.registrada` en `veterinaria.events`, escrito en `outbox_evento` dentro de la transacción; lo consumen `M3-005` (`facturacion.alta-registrada`). Esquema y ejemplo: [contracts/evento-ALTA_REGISTRADA.md](contracts/evento-ALTA_REGISTRADA.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `HOSPITALIZACION_CERRADA` | 409 | La hospitalización ya tiene alta. |
| `HOSPITALIZACION_NO_ENCONTRADA` | 404 | La hospitalización no existe en la clínica. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-015-registrar-alta-hospitalaria` desde `develop`
- [ ] T002 Registrar en `src/infrastructure/config/hospitalizacion.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [ ] T003 Registrar `ALTA_REGISTRADA` (routing `agenda.alta.registrada`) en el catálogo de eventos del relevo del outbox

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [ ] T004 [P] Modelo de dominio en `src/domain/model/hospitalizacion/`: `Alta`, `NocheCobrable` con sus invariantes (sin NestJS ni Prisma)
- [ ] T005 [P] Reutiliza los errores de dominio `HOSPITALIZACION_NO_ENCONTRADA` (M2-013), `HOSPITALIZACION_CERRADA` (M2-014); no crea errores nuevos
- [ ] T006 Puerto de entrada `RegistrarAltaHospitalariaUseCase` y puertos de salida
- [ ] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas
- [ ] T008 Mapeador `SobreEvento<AltaRegistradaDatos>` con los campos del contrato (importes como texto, fechas con offset, `zonaHoraria` del token) y escritura en `outbox_evento`

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario da de alta y la estancia se cobra (Prioridad: P1)

**Goal**: Como veterinario, quiero registrar el alta, para liberar la jaula y que caja cobre la estancia.

**Independent Test**: Se puede dar de alta y comprobar que M3 recibe `ALTA_REGISTRADA` con sus noches. — *técnico*: verlo en la cola de M3

### Tests for User Story 1

- [ ] T009 [P] [US1] Prueba «Alta»: dado ingreso el 2 de diciembre a las 00:20, cuando se da de alta el 4 a las 11:00, entonces se cobran las noches del 2 y del 3, la jaula queda libre y se publica `ALTA_REGISTRADA` (`test/e2e/registrar-alta-hospitalaria.e2e-spec.ts`)
- [ ] T010 [P] [US1] Prueba «Con traslado»: dado noche del 2 en G-03 (80.000) y traslado a UCI-01 (150.000) el 3 a las 10:00, cuando se da de alta el 4, entonces la noche del 2 vale 80.000 y la del 3 vale 150.000 (`test/e2e/registrar-alta-hospitalaria.e2e-spec.ts`)
- [ ] T011 [P] [US1] Prueba «Mismo día»: dado ingreso y alta el mismo día, cuando se da de alta, entonces se cobra una noche (`test/e2e/registrar-alta-hospitalaria.e2e-spec.ts`)
- [ ] T012 [P] [US1] Prueba «Cerrada»: dada una estancia con alta, cuando se intenta dar de alta otra vez, entonces se rechaza con `HOSPITALIZACION_CERRADA` (`test/e2e/registrar-alta-hospitalaria.e2e-spec.ts`)
- [ ] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/hospitalizacion/registrar-alta-hospitalaria.service.spec.ts`)
- [ ] T014 [P] [US1] Prueba de contrato: el sobre de `ALTA_REGISTRADA` escrito en el outbox coincide con el esquema y el ejemplo del contrato (`test/contract/alta-registrada.publicacion.contract-spec.ts`)

### Implementation for User Story 1

- [ ] T015 [US1] `POST /api/hospitalizaciones/{hospitalizacionId}/alta` (Registra el alta): controller con `@Roles(VETERINARIO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `HOSPITALIZACION_NO_ENCONTRADA`, `HOSPITALIZACION_CERRADA`, `VERSION_EN_CONFLICTO`
- [ ] T016 [US1] Servicio de dominio puro `CalculadoraNoches` (fechas locales, tramos, mismo día) con pruebas de borde: medianoche, traslado el mismo día, zona horaria distinta a la del servidor
- [ ] T017 [US1] Pantalla «Alta hospitalaria» (`/hospitalizacion/:id/alta`) en `frontend/src/pages/hospitalizacion/RegistrarAltaHospitalariaPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El veterinario revisa la liquidación antes del alta (Prioridad: P2)

**Goal**: Como veterinario, quiero ver las noches y tarifas antes de confirmar, para avisar al tutor.

**Independent Test**: Se puede consultar la vista previa y compararla con el evento al dar de alta.

### Tests for User Story 2

- [ ] T018 [P] [US2] Prueba «Vista previa»: dada una estancia de 3 noches, cuando se pide la liquidación previa, entonces se ven las 3 noches con su jaula y tarifa, sin impuestos (los calcula M3) (`test/e2e/registrar-alta-hospitalaria.e2e-spec.ts`)

### Implementation for User Story 2

- [ ] T019 [US2] `GET /api/hospitalizaciones/{hospitalizacionId}/liquidacion-previa` (Noches y tarifas si el alta fuera ahora): controller con `@Roles(VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `HOSPITALIZACION_NO_ENCONTRADA`, `HOSPITALIZACION_CERRADA`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [ ] T020 Cubrir con prueba y código: Las noches son cada fecha local desde la del ingreso hasta la anterior a la del alta; si ingreso y alta son el mismo día se cobra una noche.
- [ ] T021 Cubrir con prueba y código: La tarifa de cada noche es la del tramo vigente al final de esa fecha (23:59:59, hora local de la clínica); en el caso del mismo día, la del tramo vigente al alta.
- [ ] T022 Cubrir con prueba y código: Los medicamentos y procedimientos se cobran por las evoluciones (`ATENCION_FINALIZADA` con `hospitalizacionId`), no por el alta.
- [ ] T023 Cubrir con prueba y código: El alta no se deshace.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T024 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [ ] T025 Verificar NFR-001 — Confiabilidad: el aviso a M3 sale si y solo si el alta quedó guardada. — *técnico*: outbox
- [ ] T026 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [ ] T027 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-015-registrar-alta-hospitalaria.md` con `docs/test-case-template.md`
- [ ] T028 Revisar la marca `// Feature M2-015` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-014 Trasladar de jaula](../../014-trasladar-de-jaula/1-functional/trasladar_de_jaula.md).
- `hospitalizacion` la crea [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md) (dependencia indirecta).
- `tramo_hospitalizacion` la crea [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md) (dependencia indirecta).

### Integración con otros módulos

- Para probar `ALTA_REGISTRADA` de punta a punta hacen falta sus consumidores: `M3-005` Liquidar estancia hospitalaria (repo `modulo-3-facturacion`).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
