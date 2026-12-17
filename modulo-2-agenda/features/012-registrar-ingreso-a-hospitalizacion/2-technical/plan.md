<!-- Feature M2-012 -->
# Implementation Plan: Registrar ingreso a hospitalización

**Date**: 2026-11-26  
**Spec**: [registrar_ingreso_a_hospitalizacion.md](../1-functional/registrar_ingreso_a_hospitalizacion.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `hospitalizacion` · **Feature**: `M2-012` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 3  
**Depende de**: [M2-002 Gestionar jaulas y tarifas de estancia](../../002-gestionar-jaulas-y-tarifas-de-estancia/1-functional/gestionar_jaulas_y_tarifas_de_estancia.md), [M2-003 Consultar paciente y tutor (M1)](../../003-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md)  

## Summary

El veterinario hospitaliza una mascota en una jaula disponible y compatible de su sede. Un caso infeccioso solo va a aislamiento. La tarifa de la jaula queda congelada en el primer tramo y los datos del tutor a quien se cobrará se copian de M1. «include» M2-003.

- Expone 1 endpoint(s) REST propios con guard de rol y de sede.
- Crea las tablas `hospitalizacion`, `tramo_hospitalizacion`.

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `agenda`; crea `hospitalizacion`, `tramo_hospitalizacion`; usa `jaula`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `agenda` (puerto 3002)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5172)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Un caso infeccioso solo va a jaulas de aislamiento. La tarifa se congela al abrir cada tramo.  
**Scale/Scope**: 1 endpoint(s) propios, 0 de servicio, 2 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/012-registrar-ingreso-a-hospitalizacion/
├── 1-functional/registrar_ingreso_a_hospitalizacion.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-012-registrar-ingreso-a-hospitalizacion.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── hospitalizacion/
│   │       ├── hospitalizacion.ts
│   │       └── tramo.ts
│   ├── errors/
│   │   ├── mascota-ya-hospitalizada.error.ts
│   │   ├── jaula-fuera-de-servicio.error.ts
│   │   ├── tamano-no-compatible.error.ts
│   │   └── requiere-aislamiento.error.ts
│   └── ports/
│       ├── in/
│       │   └── hospitalizacion/
│       │       └── registrar-ingreso-a-hospitalizacion.use-case.ts
│       └── out/
│           └── hospitalizacion/
│               ├── hospitalizacion.repository.port.ts
│               └── tramo-hospitalizacion.repository.port.ts
├── application/
│   └── services/
│       └── hospitalizacion/
│           └── registrar-ingreso-a-hospitalizacion.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── hospitalizacion/
    │   │           └── registrar-ingreso-a-hospitalizacion.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── hospitalizacion/
    │               ├── prisma-hospitalizacion.repository.ts
    │               └── prisma-tramo-hospitalizacion.repository.ts
    └── config/
        └── hospitalizacion.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_registrar_ingreso_a_hospitalizacion/
        └── migration.sql

test/
├── unit/
│   └── hospitalizacion/
│       └── registrar-ingreso-a-hospitalizacion.service.spec.ts
├── e2e/
│   └── registrar-ingreso-a-hospitalizacion.e2e-spec.ts
└── integration/
    └── hospitalizacion/
        └── registrar-ingreso-a-hospitalizacion.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── hospitalizacion/
            └── RegistrarIngresoAHospitalizacionPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M2-012`.

## Modelo de datos

### `hospitalizacion` — Estancias

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `hospitalizacionId` |
| clinica_id, sede_id | uuid |  |
| mascota_id, mascota_nombre, especie_nombre |  | Copia de M1 |
| alertas | jsonb | Copia de M1 |
| tutor_id, tutor_nombre, tutor_tipo_documento, tutor_numero_documento |  | Copia de M1 al ingresar: a quien se cobra |
| veterinario_id, veterinario_nombre |  | Del token |
| atencion_origen_id | uuid | Opcional |
| motivo, diagnostico_ingreso | text |  |
| infeccioso | bool |  |
| estado | text | `ACTIVA` \| `CERRADA`; UNIQUE parcial (clinica_id, mascota_id) si `ACTIVA` |
| ingreso_en, alta_en | timestamptz |  |
| motivo_alta | text | `MEJORIA` \| `REMISION` \| `VOLUNTARIA` \| `FALLECIMIENTO` |
| indicaciones_alta | text |  |
| requiere_alta, motivo_requiere_alta |  | Lo marca M2-011 |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `tramo_hospitalizacion` — Tramos de una estancia (una jaula y una tarifa)

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `tramoId` |
| hospitalizacion_id | uuid | FK |
| jaula_id, jaula_codigo, area |  | Copia de la jaula |
| tarifa_noche | numeric(12,2) | Congelada al abrir el tramo |
| categoria_impuesto | text | Congelada |
| desde | timestamptz |  |
| hasta | timestamptz | Nulo mientras está abierto; UNIQUE parcial (jaula_id) si es nulo |
| motivo_traslado | text |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `jaula` (de M2-002)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/hospitalizaciones` | VETERINARIO | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/hospitalizaciones` — Ingresa un paciente

**Roles**: `VETERINARIO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| mascotaId | uuid | Sí |  |
| jaulaId | uuid | Sí |  |
| motivo | string | Sí | Hasta 1000 |
| diagnosticoIngreso | string | No |  |
| infeccioso | bool | Sí |  |
| atencionId | uuid | No |  |

**Respuesta**: 201 `{ hospitalizacionId, tramoId, ingresoEn, version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 409 | `MASCOTA_FALLECIDA` | La mascota está registrada como fallecida. |
| 409 | `MASCOTA_YA_HOSPITALIZADA` | La mascota ya tiene una hospitalización activa. |
| 404 | `JAULA_NO_ENCONTRADA` | La jaula no existe en la sede o está archivada. |
| 409 | `JAULA_OCUPADA` | La jaula tiene un paciente. |
| 409 | `JAULA_FUERA_DE_SERVICIO` | La jaula está fuera de servicio. |
| 409 | `TAMANO_NO_COMPATIBLE` | El tamaño de la mascota supera el máximo de la jaula. |
| 409 | `REQUIERE_AISLAMIENTO` | Un caso infeccioso solo va a jaulas de aislamiento. |
| 424 | `PACIENTES_NO_DISPONIBLE` | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `JAULA_FUERA_DE_SERVICIO` | 409 | La jaula está fuera de servicio. |
| `JAULA_NO_ENCONTRADA` | 404 | La jaula no existe en la sede o está archivada. |
| `JAULA_OCUPADA` | 409 | La jaula tiene un paciente. |
| `MASCOTA_FALLECIDA` | 409 | La mascota está registrada como fallecida. |
| `MASCOTA_NO_ENCONTRADA` | 404 | La mascota no existe en la clínica. |
| `MASCOTA_YA_HOSPITALIZADA` | 409 | La mascota ya tiene una hospitalización activa. |
| `PACIENTES_NO_DISPONIBLE` | 424 | Pacientes no respondió a tiempo. Intente de nuevo en unos segundos. |
| `REQUIERE_AISLAMIENTO` | 409 | Un caso infeccioso solo va a jaulas de aislamiento. |
| `TAMANO_NO_COMPATIBLE` | 409 | El tamaño de la mascota supera el máximo de la jaula. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M2-012-registrar-ingreso-a-hospitalizacion` desde `develop`. La rama la gestiona Jorge.
- [x] T002 Migración Prisma `<fecha>_registrar_ingreso_a_hospitalizacion` con `hospitalizacion`, `tramo_hospitalizacion` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración y esquema escritos. `prisma validate` pasó. Verificado por el orquestador el 12-dic-2026 con PostgreSQL 16: 86 de 86. La migración se aplica en limpio.
- [x] T003 Registrar en `src/infrastructure/config/hospitalizacion.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/hospitalizacion/`: `Hospitalizacion`, `Tramo` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `MASCOTA_YA_HOSPITALIZADA` → 409, `JAULA_FUERA_DE_SERVICIO` → 409, `TAMANO_NO_COMPATIBLE` → 409, `REQUIERE_AISLAMIENTO` → 409. Reutiliza `MASCOTA_NO_ENCONTRADA` (M2-003), `MASCOTA_FALLECIDA` (M2-003), `JAULA_NO_ENCONTRADA` (M2-002), `JAULA_OCUPADA` (M2-002)
- [x] T006 Puerto de entrada `RegistrarIngresoAHospitalizacionUseCase` y puertos de salida (acceso a datos de `hospitalizacion`, `tramo_hospitalizacion`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Adaptadores implementados. Verificado por el orquestador el 12-dic-2026 con PostgreSQL 16: 86 de 86. Pasa «Aislamiento y ocupación».

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El veterinario hospitaliza un paciente (Prioridad: P1)

**Goal**: Como veterinario, quiero ingresar un paciente a una jaula, para iniciar su estancia y su cobro.

**Independent Test**: Se puede ingresar un paciente y verlo en el tablero (M2-013).

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Ingreso»: dada la jaula G-03, libre y de área `GENERAL`, y Luna (mediana), cuando se ingresa a Luna, entonces queda una hospitalización `ACTIVA` con su primer tramo en G-03 a 80.000 por noche (`test/e2e/registrar-ingreso-a-hospitalizacion.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Infeccioso»: dado un caso de parvovirus marcado infeccioso, cuando se intenta ingresar en una jaula `GENERAL`, entonces se rechaza con `REQUIERE_AISLAMIENTO` (`test/e2e/registrar-ingreso-a-hospitalizacion.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Jaula ocupada»: dados dos veterinarios que eligen G-03 a la vez, cuando ambos confirman, entonces uno ingresa y el otro recibe `JAULA_OCUPADA` (`test/e2e/registrar-ingreso-a-hospitalizacion.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Tamaño»: dado un perro gigante, cuando se intenta ingresar en una jaula de tamaño máximo `MEDIANO`, entonces se rechaza con `TAMANO_NO_COMPATIBLE` (`test/e2e/registrar-ingreso-a-hospitalizacion.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Ya hospitalizada»: dado Luna con una estancia activa, cuando se intenta ingresarla otra vez, entonces se rechaza con `MASCOTA_YA_HOSPITALIZADA` (`test/e2e/registrar-ingreso-a-hospitalizacion.e2e-spec.ts`)
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/hospitalizacion/registrar-ingreso-a-hospitalizacion.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/hospitalizacion/registrar-ingreso-a-hospitalizacion.repository.spec.ts`). Suite escrita. Verificado por el orquestador el 12-dic-2026 con PostgreSQL 16: 86 de 86.

### Implementation for User Story 1

- [x] T015 [US1] `POST /api/hospitalizaciones` (Ingresa un paciente): controller con `@Roles(VETERINARIO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `MASCOTA_NO_ENCONTRADA`, `MASCOTA_FALLECIDA`, `MASCOTA_YA_HOSPITALIZADA`, `JAULA_NO_ENCONTRADA`, `JAULA_OCUPADA`, `JAULA_FUERA_DE_SERVICIO`, `TAMANO_NO_COMPATIBLE`, `REQUIERE_AISLAMIENTO`, `PACIENTES_NO_DISPONIBLE`
- [x] T016 [US1] Índices únicos parciales `tramo_hospitalizacion(clinica_id, jaula_id) WHERE hasta IS NULL` y `hospitalizacion(clinica_id, mascota_id) WHERE estado = 'ACTIVA'`. Traducir la violación a `JAULA_OCUPADA` o `MASCOTA_YA_HOSPITALIZADA`. Índices escritos. Verificado por el orquestador el 12-dic-2026 con PostgreSQL 16: 86 de 86. La traducción usa el mensaje real de PostgreSQL. Si se quita el índice del tramo abierto, falla «Dos ingresos simultáneos en la misma jaula (consulta de ocupación simulada obsoleta: true)» (ruptura del orquestador).
- [x] T017 [US1] Adaptador de `OcupacionJaulasPort` sobre tramos abiertos (reemplaza el de M2-002). La prueba de aislamiento y ocupación pasó en la corrida real del orquestador previa a la vuelta 1.
- [x] T018 [US1] Pantalla «Ingreso a hospitalización» (`/hospitalizacion/ingreso`) en `frontend/src/pages/hospitalizacion/RegistrarIngresoAHospitalizacionPage.tsx` con estados de carga y vacío, `ErrorApi.mensaje` legible, recarga de jaulas ante conflictos de disponibilidad y fechas en la zona horaria de la clínica.

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T019 Cubrir con prueba y código: La hora de ingreso la fija el servidor.
- [x] T020 Cubrir con prueba y código: Desde una atención de M1 se puede ir directo a la pantalla de ingreso, con la mascota y la atención ya elegidas. — *técnico*: enlace `/hospitalizacion/ingreso?mascotaId=…&atencionId=…`. La ruta y la atención precargada pasan en Vitest. El botón «Hospitalizar» de M1 (solo `VETERINARIO`, con `urlIngresoHospitalizacion` y `AGENDA_FRONT_URL`) pasa en la e2e de M1 y en Vitest de M1 (`IngresoYAlertasDeAtencion.test.tsx`, 232 de 232 en el PC del orquestador el 16-dic). Pendiente 12.
- [x] T021 Cubrir con prueba y código: El tutor copiado al ingresar es a quien se cobra la estancia, aunque la mascota cambie de tutor durante ella.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T022 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T023 Verificar NFR-001 — Concurrencia: aunque dos veterinarios actúen a la vez, una jaula nunca recibe dos pacientes ni una mascota queda con dos estancias. — *técnico*: índices únicos parciales en la base de datos. Carreras de jaula, mascota, cambio de estado y edición. Verificado por el orquestador el 12-dic-2026 con PostgreSQL 16: 86 de 86. Sin `FOR UPDATE` en `editar` y `cambiarEstado` fallan las tres carreras con el administrador (ruptura del orquestador).
- [x] T024 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature. SC-002 (aislamiento) en e2e. SC-001 con escrituras simultáneas en PostgreSQL: Verificado por el orquestador el 12-dic-2026 con PostgreSQL 16: 86 de 86.
- [x] T025 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-012-registrar-ingreso-a-hospitalizacion.md` con `docs/test-case-template.md`
- [x] T026 Revisar la marca `// Feature M2-012` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M2-002 Gestionar jaulas y tarifas de estancia](../../002-gestionar-jaulas-y-tarifas-de-estancia/1-functional/gestionar_jaulas_y_tarifas_de_estancia.md) — aporta `jaula`.
- [M2-003 Consultar paciente y tutor (M1)](../../003-consultar-paciente-y-tutor-m1/1-functional/consultar_paciente_y_tutor_m1.md).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.

- **Decisión de diseño (por confirmar con el equipo).** Modelo. Claves primarias y foráneas compuestas por `clinica_id`. Los campos de alta y de inactivación se inicializan a nulo. Las restricciones `CHECK` validan estado, motivo de alta, área, impuesto, tarifa, periodo y versión. Los índices únicos parciales por clínica protegen la jaula con tramo abierto y la mascota con estancia activa. La traducción de `23505` reconoce las columnas de cada clave en el mensaje de PostgreSQL y el nombre del índice correspondiente.
- **Decisión de diseño (por confirmar con el equipo).** Orden. Datos de entrada, ficha de M1 fuera de la transacción y mascota atendible. Dentro de la transacción se bloquea la jaula y se valida existencia, sede activa y archivo antes de estancia duplicada, servicio, ocupación, tamaño y aislamiento. Un caso no infeccioso puede usar cualquier área.
- **Decisión de diseño (por confirmar con el equipo).** Carrera con M2-002. Ingreso, edición y cambio de estado adquieren el mismo `FOR UPDATE` antes de consultar ocupación. Una jaula de otra sede se trata como ausente, aunque esa sede esté en el token.
- **Decisión de diseño (por confirmar con el equipo).** Ocupación. `OcupacionJaulasPort` consulta tramos abiertos con filtro de clínica y sede. Se elimina el adaptador provisional.
- **Decisión de diseño (por confirmar con el equipo).** Copia de M1. Se conservan nombre y especie, alertas de tipo y texto en `jsonb` y los cuatro campos del tutor. La prueba cambia el tutor del doble y verifica la copia.
- **Decisión de diseño (por confirmar con el equipo).** Entrada. Se recortan los textos. Motivo de 1 a 1000 caracteres, diagnóstico opcional de hasta 1000 y diagnóstico en blanco convertido a nulo. `infeccioso` es booleano obligatorio y `atencionId` es un UUID opcional. El servidor rechaza `ingresoEn` del cliente y responde con el offset de la clínica.
- **Decisión de diseño (por confirmar con el equipo).** Tarifa. El primer tramo guarda tarifa, categoría, código y área de la fila bloqueada. Una edición posterior de la jaula conserva esos valores en el tramo.
- **Decisión de diseño (por confirmar con el equipo).** Pantalla. Ruta y menú exclusivos para veterinarios, ficha con tutor y alertas, jaulas disponibles de la sede activa y filtro de aislamiento. El éxito muestra la hora local y actualiza las jaulas. El ingreso crea la estancia con su versión inicial. El formulario actualiza la disponibilidad ante conflictos de jaula.
- **Decisión de diseño (por confirmar con el equipo).** Enlace de M1. M2 recibe `mascotaId` y `atencionId` y vincula la atención a la mascota precargada. La spec de M1 que pediría el botón de origen queda pendiente.
