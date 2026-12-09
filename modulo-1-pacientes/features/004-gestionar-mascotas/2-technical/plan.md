# Implementation Plan: Gestionar mascotas

**Date**: 2026-11-26  
**Spec**: [gestionar_mascotas.md](../1-functional/gestionar_mascotas.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `registro` · **Feature**: `M1-004` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md), [M1-003 Gestionar tutores](../../003-gestionar-tutores/1-functional/gestionar_tutores.md)  

## Summary

La recepcionista registra mascotas con número de historia consecutivo, especie, raza, tamaño, peso y alertas (alergias, condiciones, comportamiento). También permite cambiar el tutor responsable con auditoría.

- Expone 4 endpoint(s) REST propios con guard de rol.
- Publica `TUTOR_ACTUALIZADO` por outbox en la misma transacción del cambio.
- Crea las tablas `mascota`, `mascota_tutor_historial`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **SC-002** — El 100% de las alertas registradas aparece en la ficha de la mascota que consulta M2. — *técnico*: `GET /api/pacientes/{mascotaId}`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `amqplib` (solo en `infrastructure/`)  
**Storage**: PostgreSQL 16, base `pacientes`; crea `mascota`, `mascota_tutor_historial`; usa `tutor`, `especie`, `raza`, `contador_consecutivo`, `outbox_evento`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5171)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: La historia clínica sigue al animal, no al tutor. El tamaño de la mascota decide el precio de los servicios con precio por tamaño (M1-002).  
**Scale/Scope**: 4 endpoint(s) propios, 0 de servicio, 2 tabla(s) nuevas, 1 evento(s) publicados, 0 consumido(s), 3 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/004-gestionar-mascotas/
├── 1-functional/gestionar_mascotas.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── evento-TUTOR_ACTUALIZADO.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-004-gestionar-mascotas.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── registro/
│   │       ├── mascota.ts
│   │       └── historial-tutor.ts
│   ├── errors/
│   │   ├── mascota-no-encontrada.error.ts
│   │   ├── microchip-duplicado.error.ts
│   │   ├── mascota-fallecida.error.ts
│   │   └── raza-no-corresponde.error.ts
│   └── ports/
│       ├── in/
│       │   └── registro/
│       │       └── gestionar-mascotas.use-case.ts
│       └── out/
│           └── registro/
│               ├── mascota.repository.port.ts
│               └── mascota-tutor-historial.repository.port.ts
├── application/
│   └── services/
│       └── registro/
│           └── gestionar-mascotas.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── registro/
    │   │           └── gestionar-mascotas.controller.ts
    │   └── out/
    │       ├── persistence/
    │       │   └── registro/
    │       │       ├── prisma-mascota.repository.ts
    │       │       └── prisma-mascota-tutor-historial.repository.ts
    │       └── messaging/   # usa el OutboxRepository y el relevo de la base
    └── config/
        └── registro.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_gestionar_mascotas/
        └── migration.sql

test/
├── unit/
│   └── registro/
│       └── gestionar-mascotas.service.spec.ts
├── e2e/
│   └── gestionar-mascotas.e2e-spec.ts
├── integration/
│   └── registro/
│       └── gestionar-mascotas.repository.spec.ts
└── contract/
    └── tutor-actualizado.publicacion.contract-spec.ts

frontend/
└── src/
    └── pages/
        └── registro/
            └── GestionarMascotasPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M1-004`.

## Modelo de datos

### `mascota` — Pacientes

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| tutor_id | uuid | FK tutor |
| numero_historia | text | UNIQUE(clinica_id, numero_historia); `HC-000001` |
| nombre | text |  |
| especie_id | uuid | FK |
| raza_id | uuid | FK, nulo |
| sexo | text | `MACHO` \| `HEMBRA` \| `DESCONOCIDO` |
| fecha_nacimiento | date | <= hoy |
| fecha_nacimiento_estimada | bool |  |
| color | text |  |
| microchip | text | 15 dígitos; UNIQUE(clinica_id, microchip) si no es nulo |
| esterilizado | bool |  |
| tamano | text | `PEQUENO` \| `MEDIANO` \| `GRANDE` \| `GIGANTE` \| `NO_APLICA` |
| peso_kg | numeric(6,2) | > 0 |
| alergias, condiciones_cronicas, alerta_comportamiento | text | Alertas visibles en todo el sistema |
| estado | text | `ACTIVA` \| `FALLECIDA` |
| fecha_fallecimiento, causa_fallecimiento, fallecimiento_registrado_por |  | Solo si falleció |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `mascota_tutor_historial` — Cambios de tutor

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| mascota_id | uuid |  |
| tutor_anterior_id, tutor_nuevo_id | uuid |  |
| cambiado_por | uuid |  |
| cambiado_en | timestamptz |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `tutor` (de M1-003), `especie` (de M1-001), `raza` (de M1-001), `contador_consecutivo` (base del módulo), `outbox_evento` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /api/mascotas` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |
| `PUT /api/mascotas/{mascotaId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |
| `GET /api/tutores/{tutorId}/mascotas` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | No |
| `PATCH /api/mascotas/{mascotaId}/tutor` | RECEPCIONISTA, ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /api/mascotas` — Registra mascota

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| tutorId | uuid | Sí |  |
| nombre | string | Sí |  |
| especieId | uuid | Sí |  |
| razaId | uuid | No |  |
| sexo | enum | Sí |  |
| fechaNacimiento | date | No |  |
| fechaNacimientoEstimada | bool | No |  |
| color, microchip | string | No |  |
| esterilizado | bool | Sí |  |
| tamano | enum | Sí |  |
| pesoKg | decimal | No |  |
| alergias, condicionesCronicas, alertaComportamiento | string | No |  |

**Respuesta**: 201 `{ mascotaId, numeroHistoria, version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `TUTOR_NO_ENCONTRADO` | El tutor no existe en la clínica. |
| 404 | `ESPECIE_NO_ENCONTRADA` | La especie no existe en la clínica. |
| 400 | `RAZA_NO_CORRESPONDE` | La raza no pertenece a la especie. |
| 409 | `MICROCHIP_DUPLICADO` | Ya existe una mascota con ese microchip. |

### `PUT /api/mascotas/{mascotaId}` — Edita datos y alertas

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| (mismos campos salvo tutorId) |  |  |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 409 | `MASCOTA_FALLECIDA` | La mascota está registrada como fallecida. |
| 400 | `RAZA_NO_CORRESPONDE` | La raza no pertenece a la especie. |
| 409 | `MICROCHIP_DUPLICADO` | Ya existe una mascota con ese microchip. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `GET /api/tutores/{tutorId}/mascotas` — Mascotas de un tutor

**Roles**: `RECEPCIONISTA`, `VETERINARIO`, `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 200 `{ items }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `TUTOR_NO_ENCONTRADO` | El tutor no existe en la clínica. |

### `PATCH /api/mascotas/{mascotaId}/tutor` — Cambia el tutor

**Roles**: `RECEPCIONISTA`, `ADMIN_CLINICA` · **Historia**: US3

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| tutorId | uuid | Sí |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `MASCOTA_NO_ENCONTRADA` | La mascota no existe en la clínica. |
| 404 | `TUTOR_NO_ENCONTRADO` | El tutor no existe en la clínica. |
| 409 | `MASCOTA_FALLECIDA` | La mascota está registrada como fallecida. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Mensajería

- **Publica** `TUTOR_ACTUALIZADO` con routing key `pacientes.tutor.actualizado` en `veterinaria.events`, escrito en `outbox_evento` dentro de la transacción; lo consumen `M2-018` (`agenda.tutor-actualizado`). Esquema y ejemplo: [contracts/evento-TUTOR_ACTUALIZADO.md](contracts/evento-TUTOR_ACTUALIZADO.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `ESPECIE_NO_ENCONTRADA` | 404 | La especie no existe en la clínica. |
| `MASCOTA_FALLECIDA` | 409 | La mascota está registrada como fallecida. |
| `MASCOTA_NO_ENCONTRADA` | 404 | La mascota no existe en la clínica. |
| `MICROCHIP_DUPLICADO` | 409 | Ya existe una mascota con ese microchip. |
| `RAZA_NO_CORRESPONDE` | 400 | La raza no pertenece a la especie. |
| `TUTOR_NO_ENCONTRADO` | 404 | El tutor no existe en la clínica. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-004-gestionar-mascotas` desde `develop` (la crea el usuario: no se usa git en esta entrega)
- [x] T002 Migración Prisma `<fecha>_gestionar_mascotas` con `mascota`, `mascota_tutor_historial` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/gestionar-mascotas.repository.spec.ts` («los CHECK de la migración rechazan lo que el dominio ya rechaza (la base es la última defensa)», «el número de historia y el microchip son únicos por clínica en la base (índices únicos con clinica_id)», «Transferencia: cambia el tutor, guarda el historial y escribe TUTOR_ACTUALIZADO (CAMBIO_DE_TUTOR) en la misma transacción», «el historial de tutor no admite un cambio de un tutor a sí mismo (CHECK) ni filas de una mascota inexistente (FK)»).
- [x] T003 Registrar en `src/infrastructure/config/registro.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 Registrar `TUTOR_ACTUALIZADO` (routing `pacientes.tutor.actualizado`) en el catálogo de eventos del relevo del outbox (`TUTOR_ACTUALIZADO` ya estaba declarado en `modulo.config.ts`; ahora se publica también con motivo `CAMBIO_DE_TUTOR`, verificado por la prueba de contrato)

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T005 [P] Modelo de dominio en `src/domain/model/registro/`: `Mascota`, `HistorialTutor` con sus invariantes (sin NestJS ni Prisma)
- [x] T006 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `MASCOTA_NO_ENCONTRADA` → 404, `MICROCHIP_DUPLICADO` → 409, `MASCOTA_FALLECIDA` → 409, `RAZA_NO_CORRESPONDE` → 400. Reutiliza `TUTOR_NO_ENCONTRADO` (M1-003), `ESPECIE_NO_ENCONTRADA` (M1-001)
- [x] T007 Puerto de entrada `GestionarMascotasUseCase` y puertos de salida (acceso a datos de `mascota`, `mascota_tutor_historial`)
- [x] T008 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/registro/gestionar-mascotas.repository.spec.ts` («Aislamiento: buscar, listar y contar solo ven las mascotas de la propia clínica»).
- [x] T009 Mapeador `SobreEvento<TutorActualizadoDatos>` con los campos del contrato (importes como texto, fechas con offset, `zonaHoraria` del token) y escritura en `outbox_evento`

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La recepcionista registra una mascota (Prioridad: P1)

**Goal**: Como recepcionista, quiero registrar una mascota asociada a su tutor, para poder agendarla y atenderla.

**Independent Test**: Se puede registrar una mascota y verla con su número de historia en la búsqueda de pacientes.

### Tests for User Story 1

- [x] T010 [P] [US1] Prueba «Registro»: dado un tutor existente y la especie Canino, cuando registra a Luna, hembra, mediana, 12 kg, entonces queda `ACTIVA` con el siguiente número de historia (`HC-000124`) (`test/e2e/gestionar-mascotas.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Raza de otra especie»: dada la raza Persa (Felino), cuando se registra un Canino con esa raza, entonces se rechaza con `RAZA_NO_CORRESPONDE` (`test/e2e/gestionar-mascotas.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Microchip repetido»: dada una mascota con microchip 985112003456789, cuando se registra otra con el mismo, entonces se rechaza con `MICROCHIP_DUPLICADO` (`test/e2e/gestionar-mascotas.e2e-spec.ts`)
- [x] T013 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/registro/gestionar-mascotas.service.spec.ts`)
- [x] T014 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/registro/gestionar-mascotas.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («NFR-001 / SC-001: 20 registros simultáneos reciben 20 números distintos y seguidos (FOR UPDATE real)», «Aislamiento: buscar, listar y contar solo ven las mascotas de la propia clínica», «Atomicidad: si el outbox falla al escribir el aviso, el rollback real deja la mascota con su tutor y sin historial»).
- [x] T015 [P] [US1] Prueba de contrato: el sobre de `TUTOR_ACTUALIZADO` escrito en el outbox coincide con el esquema y el ejemplo del contrato (`test/contract/tutor-actualizado.publicacion.contract-spec.ts`)

### Implementation for User Story 1

- [x] T016 [US1] `POST /api/mascotas` (Registra mascota): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `TUTOR_NO_ENCONTRADO`, `ESPECIE_NO_ENCONTRADA`, `RAZA_NO_CORRESPONDE`, `MICROCHIP_DUPLICADO`
- [x] T017 [US1] Asignar `numero_historia` con `contador_consecutivo` (tipo `HISTORIA`) dentro de la misma transacción del insert
- [x] T018 [US1] Pantalla «Ficha de la mascota» (`/mascotas`) en `frontend/src/pages/registro/GestionarMascotasPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica (hecho: `/mascotas` con carga, vacío, error, edad «aprox.», alertas, edición y cambio de tutor; 18 pruebas Vitest)

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — La ficha se mantiene al día y muestra alertas (Prioridad: P1)

**Goal**: Como recepcionista o veterinario, quiero actualizar los datos y alertas de la mascota, para que todos vean lo importante antes de atenderla.

**Independent Test**: Se puede agregar una alergia y verla en la ficha de la mascota que consulta M2. — *técnico*: respuesta de `GET /api/pacientes/{mascotaId}`

### Tests for User Story 2

- [x] T019 [P] [US2] Prueba «Alerta visible»: dada una mascota sin alertas, cuando se registra la alergia a penicilina, entonces aparece como alerta en todas las pantallas que muestran la mascota (`test/e2e/gestionar-mascotas.e2e-spec.ts`)
- [x] T020 [P] [US2] Prueba «Mascota fallecida»: dada una mascota `FALLECIDA`, cuando se intenta editar, entonces se rechaza con `MASCOTA_FALLECIDA` (`test/e2e/gestionar-mascotas.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T021 [US2] `PUT /api/mascotas/{mascotaId}` (Edita datos y alertas): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `MASCOTA_NO_ENCONTRADA`, `MASCOTA_FALLECIDA`, `RAZA_NO_CORRESPONDE`, `MICROCHIP_DUPLICADO`, `VERSION_EN_CONFLICTO`
- [x] T022 [US2] `GET /api/tutores/{tutorId}/mascotas` (Mascotas de un tutor): controller con `@Roles(RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `TUTOR_NO_ENCONTRADO`
- [x] T023 [US2] Proyección `alertas[]` (ALERGIA, CONDICION_CRONICA, COMPORTAMIENTO) reutilizada por M1-006

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: User Story 3 — Se cambia el tutor responsable (Prioridad: P3)

**Goal**: Como recepcionista, quiero transferir una mascota a otro tutor, para reflejar un cambio de dueño.

**Independent Test**: Se puede cambiar el tutor y ver el cambio en el historial.

### Tests for User Story 3

- [x] T024 [P] [US3] Prueba «Transferencia»: dado Luna con tutor Ana, cuando se transfiere a Carlos, entonces el tutor queda Carlos, el historial guarda el cambio, las atenciones pasadas conservan el tutor de su momento y se publica `TUTOR_ACTUALIZADO` (motivo `CAMBIO_DE_TUTOR`) para que M2 avise a Carlos y no a Ana (`test/e2e/gestionar-mascotas.e2e-spec.ts`)

### Implementation for User Story 3

- [x] T025 [US3] `PATCH /api/mascotas/{mascotaId}/tutor` (Cambia el tutor): controller con `@Roles(RECEPCIONISTA, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `MASCOTA_NO_ENCONTRADA`, `TUTOR_NO_ENCONTRADO`, `MASCOTA_FALLECIDA`, `VERSION_EN_CONFLICTO`

**Checkpoint**: la historia 3 funciona y se puede demostrar sola.

---

## Phase 6: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T026 Cubrir con prueba y código: La edad se calcula desde la fecha de nacimiento; si es estimada se muestra "aprox.".
- [x] T027 Cubrir con prueba y código: El peso de la ficha se actualiza también al finalizar una atención con peso (M1-009). (hecho en M1-009: `FinalizarAtencionService` llama `Mascota.conPeso` dentro de la transacción de la finalización; probado en `test/e2e/registrar-atencion-clinica.e2e-spec.ts` «Peso actualizado…» (12,4 kg en la ficha, versión +1) y «sin peso en el examen la ficha no se toca»)
- [x] T028 Cubrir con prueba y código: El número de historia nunca se reutiliza, ni siquiera si la mascota fallece.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T029 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T030 Verificar NFR-001 — El consecutivo se asigna con un contador transaccional (`contador_consecutivo`), nunca con una secuencia nativa.
- [x] T031 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature
- [x] T032 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-004-gestionar-mascotas.md` con `docs/test-case-template.md`
- [x] T033 Revisar la marca `// Feature M1-004` en todos los archivos y que `npm test` y `npm run lint` pasen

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
- **User Story 3 (P3)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M1-001 Configurar especies y esquemas de vacunas](../../001-configurar-especies-y-esquemas-de-vacunas/1-functional/configurar_especies_y_esquemas_de_vacunas.md) — aporta `especie`, `raza`.
- [M1-003 Gestionar tutores](../../003-gestionar-tutores/1-functional/gestionar_tutores.md) — aporta `tutor`.

### Integración con otros módulos

- Para probar `TUTOR_ACTUALIZADO` de punta a punta hacen falta sus consumidores: `M2-018` Actualizar contacto del tutor (repo `modulo-2-agenda`).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
