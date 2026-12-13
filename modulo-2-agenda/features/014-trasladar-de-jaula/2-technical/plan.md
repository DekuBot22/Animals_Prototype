<!-- Feature M2-014 -->
# Implementation Plan: Trasladar de jaula

**Date**: 2026-11-26  
**Spec**: [trasladar_de_jaula.md](../1-functional/trasladar_de_jaula.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `hospitalizacion` · **Feature**: `M2-014` · **Tipo**: Extensión «extend» de otro caso de uso, con pantalla · **Fase global**: 3  
**Depende de**: [M2-013 Consultar tablero de hospitalización](../../013-consultar-tablero-de-hospitalizacion/1-functional/consultar_tablero_de_hospitalizacion.md)  

## Summary

Extiende el tablero cuando el paciente debe cambiar de jaula (por ejemplo, a UCI o a aislamiento): cierra el tramo actual y abre uno nuevo con la tarifa vigente de la nueva jaula.

- Expone 1 endpoint(s) REST propios con guard de rol y de sede.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE cerrar el tramo abierto con la hora actual y abrir uno nuevo con la tarifa y la categoría de impuesto vigentes de la jaula destino, las dos cosas a la vez, de modo que la estancia nunca quede sin tramo ni con dos. — *técnico*: en una transacción

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `agenda`; no crea tablas; usa `hospitalizacion`, `tramo_hospitalizacion`, `jaula`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Cada noche se cobra con la tarifa de la jaula donde durmió el paciente (M2-015).  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/014-trasladar-de-jaula/
├── 1-functional/trasladar_de_jaula.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-014-trasladar-de-jaula.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── hospitalizacion/
│   │       └── traslado.ts
│   ├── errors/
│   │   ├── hospitalizacion-cerrada.error.ts
│   │   └── misma-jaula.error.ts
│   └── ports/
│       └── in/
│           └── hospitalizacion/
│               └── trasladar-de-jaula.use-case.ts
├── application/
│   └── services/
│       └── hospitalizacion/
│           └── trasladar-de-jaula.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── hospitalizacion/
    │               └── trasladar-de-jaula.controller.ts
    └── config/
        └── hospitalizacion.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── hospitalizacion/
│       └── trasladar-de-jaula.service.spec.ts
└── e2e/
    └── trasladar-de-jaula.e2e-spec.ts

frontend/
└── src/
    └── pages/
        └── hospitalizacion/
            └── components/
                └── TrasladarDeJaula.tsx   # dentro de ConsultarTableroDeHospitalizacionPage
```

**Structure Decision**: Extensión de M2-013: agrega endpoints y un componente a la pantalla del caso base; no modifica el código de la feature base, se conecta por sus puertos de extensión si los hay. Todo archivo nuevo empieza con `// Feature M2-014`.

## Modelo de datos

**Tablas que usa sin crearlas**: `hospitalizacion` (de M2-012), `tramo_hospitalizacion` (de M2-012), `jaula` (de M2-002)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/hospitalizaciones/{hospitalizacionId}/traslados` | VETERINARIO | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/hospitalizaciones/{hospitalizacionId}/traslados` — Traslada

**Roles**: `VETERINARIO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| jaulaId | uuid | Sí |  |
| motivo | string | Sí | De 1 a 500 caracteres tras recortar los extremos, sin carácter nulo. |
| infeccioso | bool | No | Puede marcar el caso como infeccioso. Un caso infeccioso rechaza `false`. |
| version | int | Sí | Entero positivo de la versión consultada en el detalle. |

**Respuesta**: 201 `{ tramoId, desde, version }`, con `desde` en ISO 8601 y offset de la clínica.

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Falta el token o es inválido. |
| 403 | `PROHIBIDO` | El token no tiene el rol VETERINARIO. |
| 403 | `SEDE_NO_PERMITIDA` | Falta la sede activa o no está en el token. |
| 404 | `HOSPITALIZACION_NO_ENCONTRADA` | La hospitalización no existe en la clínica o no pertenece a la sede activa. |
| 404 | `MASCOTA_NO_ENCONTRADA` | M1 informa que la mascota de la hospitalización no existe en la clínica. |
| 409 | `HOSPITALIZACION_CERRADA` | La hospitalización ya tiene alta. |
| 404 | `JAULA_NO_ENCONTRADA` | La jaula no existe en la sede o está archivada. |
| 409 | `JAULA_OCUPADA` | La jaula tiene un paciente. |
| 409 | `JAULA_FUERA_DE_SERVICIO` | La jaula está fuera de servicio. |
| 409 | `TAMANO_NO_COMPATIBLE` | El tamaño de la mascota supera el máximo de la jaula. |
| 409 | `REQUIERE_AISLAMIENTO` | Un caso infeccioso solo va a jaulas de aislamiento. |
| 409 | `MISMA_JAULA` | El paciente ya está en esa jaula. |
| 409 | `VERSION_EN_CONFLICTO` | La versión es obsoleta o el reloj no está después del inicio del tramo abierto. |
| 424 | `PACIENTES_NO_DISPONIBLE` | M1 no pudo devolver la ficha. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `HOSPITALIZACION_CERRADA` | 409 | La hospitalización ya tiene alta. |
| `HOSPITALIZACION_NO_ENCONTRADA` | 404 | La hospitalización no existe en la clínica. |
| `JAULA_FUERA_DE_SERVICIO` | 409 | La jaula está fuera de servicio. |
| `JAULA_NO_ENCONTRADA` | 404 | La jaula no existe en la sede o está archivada. |
| `JAULA_OCUPADA` | 409 | La jaula tiene un paciente. |
| `MASCOTA_NO_ENCONTRADA` | 404 | La mascota no existe en la clínica. |
| `MISMA_JAULA` | 409 | El paciente ya está en esa jaula. |
| `PACIENTES_NO_DISPONIBLE` | 424 | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |
| `REQUIERE_AISLAMIENTO` | 409 | Un caso infeccioso solo va a jaulas de aislamiento. |
| `TAMANO_NO_COMPATIBLE` | 409 | El tamaño de la mascota supera el máximo de la jaula. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-014-trasladar-de-jaula` desde `develop`. Jorge gestiona la rama.
- [x] T002 Registrar en `src/infrastructure/config/hospitalizacion.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/hospitalizacion/`: `Traslado` con sus invariantes (sin NestJS ni Prisma)
- [x] T004 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `HOSPITALIZACION_CERRADA` → 409, `MISMA_JAULA` → 409. Reutiliza `HOSPITALIZACION_NO_ENCONTRADA` (M2-013), `JAULA_NO_ENCONTRADA` (M2-002), `JAULA_OCUPADA` (M2-002), `JAULA_FUERA_DE_SERVICIO` (M2-012), `TAMANO_NO_COMPATIBLE` (M2-012), `REQUIERE_AISLAMIENTO` (M2-012)
- [x] T005 Puerto de entrada `TrasladarDeJaulaUseCase` y puertos de salida
- [x] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Verificado en PostgreSQL 16 con UUID compartidos.

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario traslada a un paciente (Prioridad: P1)

**Goal**: Como veterinario, quiero mover a un paciente a otra jaula, para darle el cuidado que necesita y cobrar la tarifa correcta.

**Independent Test**: Se puede trasladar y ver dos tramos en el detalle de la estancia.

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Traslado»: dado Luna en G-03 desde ayer, cuando se traslada a UCI-01 a 150.000, entonces el tramo de G-03 se cierra ahora y se abre uno en UCI-01 a 150.000 (`test/e2e/trasladar-de-jaula.e2e-spec.ts`)
- [x] T008 [P] [US1] Prueba «Pasa a infeccioso»: dado un paciente en una jaula de área `GENERAL`, cuando se marca infeccioso y se elige otra jaula de área `GENERAL`, entonces se rechaza con `REQUIERE_AISLAMIENTO` (`test/e2e/trasladar-de-jaula.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Misma jaula»: dado Luna en G-03, cuando se elige G-03, entonces se rechaza con `MISMA_JAULA` (`test/e2e/trasladar-de-jaula.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Con alta»: dada una estancia cerrada, cuando se intenta trasladar, entonces se rechaza con `HOSPITALIZACION_CERRADA` (`test/e2e/trasladar-de-jaula.e2e-spec.ts`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/hospitalizacion/trasladar-de-jaula.service.spec.ts`)

### Implementation for User Story 1

- [x] T012 [US1] `POST /api/hospitalizaciones/{hospitalizacionId}/traslados` (Traslada): controller con `@Roles(VETERINARIO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `MASCOTA_NO_ENCONTRADA`, `PACIENTES_NO_DISPONIBLE`, `DATOS_INVALIDOS`, `HOSPITALIZACION_NO_ENCONTRADA`, `HOSPITALIZACION_CERRADA`, `JAULA_NO_ENCONTRADA`, `JAULA_OCUPADA`, `JAULA_FUERA_DE_SERVICIO`, `TAMANO_NO_COMPATIBLE`, `REQUIERE_AISLAMIENTO`, `MISMA_JAULA`, `VERSION_EN_CONFLICTO`
- [x] T013 [US1] Componente `TrasladarDeJaula` dentro de la pantalla de M2-013 (`/hospitalizacion`), visible solo cuando aplica. El orquestador verificó fuera del sandbox el build de Vite y Vitest: 165 de 165 en 18 archivos.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T014 Cubrir con prueba y código: Las mismas reglas de jaula del ingreso: activa, libre, de la sede, tamaño compatible y aislamiento si es infeccioso.
- [x] T015 Cubrir con prueba y código: Un caso marcado infeccioso no vuelve a no infeccioso en un traslado (se corrige en una versión futura).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T016 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T017 Verificar NFR-001 — Atomicidad: nunca quedan dos tramos abiertos ni ninguno. Verificado en PostgreSQL 16 con traslados sucesivos y con la reversión del cierre al chocar el índice de jaula abierta.
- [x] T018 Medir los criterios de éxito SC-001 con las pruebas de esta feature. Pasó en e2e y PostgreSQL 16 con exactamente un tramo abierto por estancia activa.
- [x] T019 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-014-trasladar-de-jaula.md` con `docs/test-case-template.md`
- [x] T020 Revisar la marca `// Feature M2-014` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-013 Consultar tablero de hospitalización](../../013-consultar-tablero-de-hospitalizacion/1-functional/consultar_tablero_de_hospitalizacion.md).
- `hospitalizacion` la crea [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md) (dependencia indirecta).
- `tramo_hospitalizacion` la crea [M2-012 Registrar ingreso a hospitalización](../../012-registrar-ingreso-a-hospitalizacion/1-functional/registrar_ingreso_a_hospitalizacion.md) (dependencia indirecta).
- `jaula` la crea [M2-002 Gestionar jaulas y tarifas de estancia](../../002-gestionar-jaulas-y-tarifas-de-estancia/1-functional/gestionar_jaulas_y_tarifas_de_estancia.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.

- **Decisión de diseño (por confirmar con el equipo).** `PacientesPort.obtenerFicha` se llama fuera de la transacción y aporta el tamaño. Conserva el 404 de mascota y el 424 de dependencia del ingreso. El estado de la mascota de M1 no condiciona el traslado.
- **Decisión de diseño (por confirmar con el equipo).** Se lee la estancia sin bloqueo por clínica y sede activas, incluido el identificador de la mascota. Se validan existencia, alta y versión en ese orden antes de consultar M1. Después se abre la transacción, se bloquea la estancia con `FOR UPDATE` por clínica y sede y se repiten esas tres validaciones. Se lee el tramo abierto y se valida la transición del estado infeccioso antes de comprobar la jaula destino. Se rechaza elegir la misma jaula y luego se bloquea la jaula destino. Se valida la sede y el archivo de la jaula y se aplican servicio, ocupación, tamaño y aislamiento del ingreso. El mismo instante cierra el tramo y abre el nuevo con la tarifa y categoría actuales. Se persiste el estado infeccioso y se incrementa la versión. El ingreso bloquea la jaula y crea una estancia nueva. Edición y cambio de estado bloquean la jaula. M2-011 bloquea primero las citas, después la mascota y actualiza la hospitalización. Esos órdenes no forman un ciclo con el traslado.
- **Decisión de diseño (por confirmar con el equipo).** `infeccioso` es opcional. `true` marca la estancia. `false` conserva una estancia no infecciosa. Si ya es infecciosa, `false` devuelve 400 `DATOS_INVALIDOS` con el detalle «Un caso infeccioso no vuelve a no infeccioso.» en ese campo.
- **Decisión de diseño (por confirmar con el equipo).** El motivo recortado debe tener de 1 a 500 caracteres. El pipe común rechaza el carácter nulo. El texto se persiste en la columna existente `motivo_traslado`.
- **Decisión de diseño (por confirmar con el equipo).** Si el reloj coincide con el inicio del tramo abierto o es anterior, el traslado devuelve 409 `VERSION_EN_CONFLICTO` antes de escribir. Se respeta la restricción `tramo_hospitalizacion_periodo_chk`.
- **Decisión de diseño (por confirmar con el equipo).** Las operaciones concurrentes sobre la misma jaula destino comparten el bloqueo de M2-002. Si la ocupación leída quedó obsoleta, `traducirDuplicadoHospitalizacion` convierte el `23505` del índice del tramo abierto en `JAULA_OCUPADA`. La transacción revierte las escrituras previas.
- **Decisión de diseño (por confirmar con el equipo).** La respuesta 201 entrega `tramoId`, `desde` con el offset de la clínica y la nueva `version`. El filtro común conserva el formato `ErrorApi`.
- **Decisión de diseño (por confirmar con el equipo).** El botón «Trasladar» aparece junto al ocupante para veterinarios. El formulario lee la versión del detalle y consulta la disponibilidad con el filtro del ingreso, `listarJaulasDisponibles(sede, infeccioso ? 'AISLAMIENTO' : undefined)`. El servidor valida el tamaño al enviar el traslado. Una estancia infecciosa mantiene la casilla marcada y deshabilitada. El POST envía `infeccioso: false` si la estancia es no infecciosa y la casilla queda sin marcar. Al confirmar se cierra el formulario y se recarga el tablero. Ante versión en conflicto o jaula ocupada se muestra el mensaje del backend y se recargan detalle, jaulas y tablero.
- **Decisión de implementación (por confirmar).** Una estancia activa sin tramo abierto se trata como un conflicto de versión. La operación queda sin escrituras.
