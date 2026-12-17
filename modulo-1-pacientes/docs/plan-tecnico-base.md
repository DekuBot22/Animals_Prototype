# Implementation Plan: Base del M1 · Pacientes e Historia Clínica

**Date**: 2026-11-26  
**Plataforma**: [plan-plataforma.md](../../docs/plan-plataforma.md) · [contratos-integracion.md](../../docs/contratos-integracion.md) · [mapa-de-features.md](../../docs/mapa-de-features.md)  
**Alcance**: base técnica del servicio `pacientes` y orden de implementación de sus 15 features. Cada feature tiene su spec y su plan en `features/`.

## Summary

M1 · Pacientes e Historia Clínica es dueño de: Tutores, mascotas, catálogo de servicios con precio base, atenciones, vacunas, recetas e historia clínica.

- Features: 15 (7 pantalla, 4 extension, 2 servicio, 1 cliente, 1 inclusion).
- Contextos: `catalogos`, `registro`, `clinica`.
- Servicio en el puerto 3001, base `pacientes`, frontend en el puerto 5171.

## Technical Context

Igual al plan de plataforma (TypeScript 5 + Node 20, NestJS 10, Prisma 5, PostgreSQL 16, RabbitMQ 3.13 con `amqplib`, Jest + Supertest, React 18 + Vite).

### Variables de entorno

| Variable | Valor local | Uso |
|---|---|---|
| PORT | 3001 | Puerto HTTP |
| DATABASE_URL | postgresql://vet:vet@localhost:5432/pacientes |  |
| RABBITMQ_URL | amqp://vet:vet@localhost:5672 |  |
| CORS_ORIGIN | http://localhost:5171 |  |
| PLATAFORMA_JWKS_URL | http://localhost:3000/.well-known/jwks.json | O `PLATAFORMA_PUBLIC_KEY_PEM` en local |
| FARMACIA_BASE_URL, FARMACIA_TIMEOUT_MS | http://localhost:3004, 500 | Cliente de S-M4-01 |

## Comunicación entre módulos

### Matriz de integración

| Dirección | Contrato | Con | Feature de este módulo |
|---|---|---|---|
| Publica | `ATENCION_FINALIZADA` | M2-010, M3-004, M4-007 | M1-009 |
| Publica | `MASCOTA_INACTIVADA` | M2-011 | M1-005 |
| Publica | `RECETA_EMITIDA` | M4-008 | M1-011 |
| Publica | `TUTOR_ACTUALIZADO` | M2-018 | M1-003, M1-004 |
| Publica | `VACUNA_APLICADA` | M2-016 | M1-010 |
| Expone REST | `S-M1-01` Consultar paciente y tutor | M2-003, M3-009 | M1-006 |
| Expone REST | `S-M1-02` Consultar catálogo de servicios | M2-004 | M1-007 |
| Consulta REST | `S-M4-01` Consultar productos y existencias | M4-006 | M1-008 |

### Mensajería de este servicio

- Declara al arrancar el exchange común `veterinaria.events` (topic, durable).
- Publica `ATENCION_FINALIZADA` con routing `pacientes.atencion.finalizada` desde el relevo del outbox.
- Publica `MASCOTA_INACTIVADA` con routing `pacientes.mascota.inactivada` desde el relevo del outbox.
- Publica `RECETA_EMITIDA` con routing `pacientes.receta.emitida` desde el relevo del outbox.
- Publica `TUTOR_ACTUALIZADO` con routing `pacientes.tutor.actualizado` desde el relevo del outbox.
- Publica `VACUNA_APLICADA` con routing `pacientes.vacuna.aplicada` desde el relevo del outbox.

## Contratos REST

Los esquemas están en [contratos-integracion.md](../../docs/contratos-integracion.md). Resumen de endpoints por feature:

| Feature | Endpoint | Roles | X-Sede-Id |
|---|---|---|---|
| `M1-001` | `GET /api/especies` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M1-001` | `POST /admin/especies` | ADMIN_CLINICA |  |
| `M1-001` | `PUT /admin/especies/{especieId}` | ADMIN_CLINICA |  |
| `M1-001` | `POST /admin/especies/{especieId}/razas` | ADMIN_CLINICA |  |
| `M1-001` | `PUT /admin/razas/{razaId}` | ADMIN_CLINICA |  |
| `M1-001` | `GET /api/esquemas-vacunacion/{especieId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M1-001` | `PUT /admin/esquemas-vacunacion/{especieId}` | ADMIN_CLINICA |  |
| `M1-002` | `GET /admin/servicios` | ADMIN_CLINICA |  |
| `M1-002` | `POST /admin/servicios` | ADMIN_CLINICA |  |
| `M1-002` | `PUT /admin/servicios/{servicioId}` | ADMIN_CLINICA |  |
| `M1-002` | `PATCH /admin/servicios/{servicioId}/archivar` | ADMIN_CLINICA |  |
| `M1-002` | `GET /admin/servicios/{servicioId}/historial-precios` | ADMIN_CLINICA |  |
| `M1-003` | `GET /api/tutores` | RECEPCIONISTA, ADMIN_CLINICA, VETERINARIO |  |
| `M1-003` | `POST /api/tutores` | RECEPCIONISTA, ADMIN_CLINICA |  |
| `M1-003` | `PUT /api/tutores/{tutorId}` | RECEPCIONISTA, ADMIN_CLINICA |  |
| `M1-004` | `POST /api/mascotas` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M1-004` | `PUT /api/mascotas/{mascotaId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M1-004` | `GET /api/tutores/{tutorId}/mascotas` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M1-004` | `PATCH /api/mascotas/{mascotaId}/tutor` | RECEPCIONISTA, ADMIN_CLINICA |  |
| `M1-005` | `POST /api/mascotas/{mascotaId}/fallecimiento` | RECEPCIONISTA, VETERINARIO |  |
| `M1-006` | `GET /api/pacientes` | RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA |  |
| `M1-006` | `GET /api/pacientes/{mascotaId}` | RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA |  |
| `M1-006` | `GET /api/tutores/{tutorId}` | RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA |  |
| `M1-007` | `GET /api/servicios` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M1-007` | `GET /api/servicios/{servicioId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M1-008` | `GET /api/farmacia/productos` | VETERINARIO | Sí |
| `M1-008` | `GET /api/farmacia/productos/{productoId}` | VETERINARIO | Sí |
| `M1-009` | `POST /api/atenciones` | VETERINARIO | Sí |
| `M1-009` | `GET /api/atenciones/{atencionId}` | VETERINARIO, ADMIN_CLINICA |  |
| `M1-009` | `PUT /api/atenciones/{atencionId}` | VETERINARIO |  |
| `M1-009` | `POST /api/atenciones/{atencionId}/finalizar` | VETERINARIO |  |
| `M1-009` | `DELETE /api/atenciones/{atencionId}` | VETERINARIO |  |
| `M1-009` | `GET /api/atenciones` | VETERINARIO |  |
| `M1-010` | `POST /api/atenciones/{atencionId}/servicios` | VETERINARIO |  |
| `M1-010` | `DELETE /api/atenciones/{atencionId}/servicios/{lineaId}` | VETERINARIO |  |
| `M1-010` | `POST /api/atenciones/{atencionId}/insumos` | VETERINARIO | Sí |
| `M1-010` | `DELETE /api/atenciones/{atencionId}/insumos/{lineaId}` | VETERINARIO |  |
| `M1-011` | `PUT /api/atenciones/{atencionId}/receta` | VETERINARIO |  |
| `M1-011` | `DELETE /api/atenciones/{atencionId}/receta` | VETERINARIO |  |
| `M1-011` | `GET /api/recetas/{recetaId}` | VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA |  |
| `M1-012` | `POST /api/atenciones/{atencionId}/consentimientos` | VETERINARIO |  |
| `M1-012` | `GET /api/consentimientos/{consentimientoId}` | VETERINARIO, ADMIN_CLINICA |  |
| `M1-013` | `GET /api/mascotas/{mascotaId}/historia` | VETERINARIO, ADMIN_CLINICA |  |
| `M1-014` | `POST /api/atenciones/{atencionId}/adendas` | VETERINARIO |  |
| `M1-015` | `GET /api/mascotas/{mascotaId}/carnet` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |

### Autorización por rol

| Rol | Features donde actúa |
|---|---|
| `ADMIN_CLINICA` | M1-001, M1-002, M1-003, M1-004, M1-006, M1-007, M1-009, M1-011, M1-012, M1-013, M1-015 |
| `CAJERO` | M1-006 |
| `RECEPCIONISTA` | M1-001, M1-003, M1-004, M1-005, M1-006, M1-007, M1-011, M1-015 |
| `VETERINARIO` | M1-001, M1-003, M1-004, M1-005, M1-006, M1-007, M1-008, M1-009, M1-010, M1-011, M1-012, M1-013, M1-014, M1-015 |

## Project Structure

### Documentation

```text
docs/                           # raíz del repositorio: común a los cinco módulos
├── plan-plataforma.md, contratos-integracion.md, mapa-de-features.md, diccionario.md, verificacion-coherencia.md
├── spec-template.md, plan-template.md, test-case-template.md, sdd-guide.MD
└── entorno-local/init-dbs.sql   # lo usa el docker-compose.yml de la raíz
modulo-1-pacientes/docs/
└── plan-tecnico-base.md          # este archivo
modulo-1-pacientes/features/
├── 001-configurar-especies-y-esquemas-de-vacunas/
├── 002-gestionar-servicios-y-precio-base/
├── 003-gestionar-tutores/
├── 004-gestionar-mascotas/
├── 005-registrar-fallecimiento/
├── 006-consultar-paciente-y-tutor/
├── 007-consultar-catalogo-de-servicios/
├── 008-consultar-productos-y-existencias-m4/
├── 009-registrar-atencion-clinica/
├── 010-registrar-servicios-e-insumos-aplicados/
├── 011-emitir-receta/
├── 012-firmar-consentimiento-informado/
├── 013-consultar-historia-clinica/
├── 014-agregar-adenda/
├── 015-consultar-carnet-de-vacunacion/
```

### Source Code (Arquitectura Hexagonal — Puertos y Adaptadores)

```text
src/
├── main.ts
├── app.module.ts
├── domain/
│   ├── model/{catalogos,registro,clinica,shared}/
│   ├── errors/
│   └── ports/{in,out}/<contexto>/
├── application/services/<contexto>/
└── infrastructure/
    ├── adapters/in/http/<contexto>/        # controllers
    ├── adapters/in/messaging/<contexto>/   # consumidores (inbox)
    ├── adapters/in/scheduler/<contexto>/   # procesos con reloj
    ├── adapters/out/persistence/<contexto>/ # adaptadores de acceso a datos (Prisma)
    ├── adapters/out/http/                  # clientes de otros módulos
    ├── adapters/out/messaging/             # outbox y relevo
    ├── auth/                               # JwtGuard (JWKS), RolesGuard, SedeGuard
    └── config/<contexto>.module.ts
prisma/
test/{unit,contract,architecture,integration,e2e}/
frontend/
```

## Diseño Técnico Base

### Bounded contexts internos

| Contexto | Responsabilidad | Features |
|---|---|---|
| `catalogos` | Especies, razas, esquemas de vacunación y servicios clínicos con su precio base | M1-001, M1-002, M1-007 |
| `registro` | Tutores y mascotas (pacientes); consulta que usan M2 y M3 | M1-003, M1-004, M1-005, M1-006 |
| `clinica` | Atenciones, servicios e insumos aplicados, vacunas, recetas, consentimientos, adendas, historia y carnet | M1-008, M1-009, M1-010, M1-011, M1-012, M1-013, M1-014, M1-015 |

### Modelo de datos

| Tabla | Contexto | La crea | Descripción |
|---|---|---|---|
| `contador_consecutivo` | registro | BASE | Consecutivos legibles por clínica (historia, receta) |
| `outbox_evento` | clinica | BASE | Eventos pendientes de publicar (plataforma) |
| `especie` | catalogos | M1-001 | Especies de la clínica |
| `raza` | catalogos | M1-001 | Razas por especie |
| `esquema_vacunacion` | catalogos | M1-001 | Esquema vigente por especie |
| `esquema_dosis` | catalogos | M1-001 | Dosis del esquema |
| `servicio` | catalogos | M1-002 | Servicios clínicos con precio base |
| `servicio_precio_historial` | catalogos | M1-002 | Cambios de precio |
| `tutor` | registro | M1-003 | Responsables de las mascotas |
| `mascota` | registro | M1-004 | Pacientes |
| `mascota_tutor_historial` | registro | M1-004 | Cambios de tutor |
| `atencion` | clinica | M1-009 | Atenciones clínicas |
| `atencion_servicio` | clinica | M1-009 | Servicios aplicados |
| `atencion_insumo` | clinica | M1-009 | Insumos aplicados |
| `vacuna_aplicada` | clinica | M1-010 | Vacunas aplicadas (se crean al finalizar) |
| `receta` | clinica | M1-011 | Recetas |
| `receta_item` | clinica | M1-011 | Ítems de receta |
| `consentimiento` | clinica | M1-012 | Consentimientos firmados |
| `adenda` | clinica | M1-014 | Adendas a atenciones finalizadas |

Las columnas de cada tabla están en el plan de la feature que la crea. Las tablas `BASE` las crea la Phase 2 de este plan.

#### `contador_consecutivo` (base)

| Columna | Tipo | Regla |
|---|---|---|
| clinica_id | uuid | PK compuesta |
| tipo | text | PK compuesta: `HISTORIA` \| `RECETA` |
| ultimo_valor | integer | Se bloquea con FOR UPDATE |
| actualizado_en | timestamptz | Momento del último consecutivo |

#### `outbox_evento` (base)

| Columna | Tipo | Regla |
|---|---|---|
| id, evento_id, tipo_evento, routing_key, sobre, creado_en, publicado_en, intentos, ultimo_error |  | Ver plan de plataforma |

### Reglas transversales

Las reglas 1 a 9 de arquitectura, la comunicación entre módulos, los errores y los datos están en el plan de plataforma; aquí no se repiten.

## Estrategia de Testing Base

- `test/unit`: dominio y casos de uso con puertos simulados.
- `test/contract`: servicios expuestos, clientes y eventos contra el contrato.
- `test/integration`: acceso a datos, outbox, inbox y consumidores con PostgreSQL y RabbitMQ de `docker compose`.
- `test/architecture`: reglas de capas y aislamiento por clínica.
- `test/e2e`: endpoints con Supertest.

## Phase 1: Setup (Infraestructura Compartida)

- [x] T001 Crear la carpeta `modulo-1-pacientes` dentro del repositorio (ramas `main` y `develop` del repositorio) con su `package.json`; los documentos comunes y las plantillas están en `docs/` de la raíz (la ejecuta el usuario) Comprobado por el orquestador el 16-dic-2026: la carpeta y su `package.json` existen, y el repositorio tiene `main` y `develop` (locales y en `origin`).
- [x] T002 [P] Scaffolding NestJS 10 con la estructura de [Project Structure](#project-structure) y el frontend React + Vite en `frontend/` (puerto 5171)
- [x] T003 [P] ESLint + Prettier, `tsconfig` estricto y scripts `start:dev`, `test`, `test:e2e`, `lint`
- [x] T004 [P] Levantar el `docker-compose.yml` de la raíz con `docker compose up -d --wait` (PostgreSQL con las cinco bases, RabbitMQ y Mailpit) y crear `.env.example` con las variables de arriba (la ejecuta el usuario) Cerrada por el orquestador el 16-dic-2026: `pruebas-reales.ps1` levanta `docker compose up -d --wait` (PostgreSQL, RabbitMQ y Mailpit) y crea las bases; `.env.example` existe en los cinco módulos.

---

## Phase 2: Foundational (Prerrequisitos Bloqueantes)

**CRÍTICO**: ninguna feature empieza antes de completar esta fase.

- [x] T005 Autenticación: `JwtGuard` con Passport-JWT que valida RS256 con `PLATAFORMA_JWKS_URL` (o la clave PEM local), `@Roles()`, `RolesGuard` y `SedeGuard` (`X-Sede-Id` ∈ claim `sedes`); en desarrollo, tokens de `scripts/token-dev.ts` de M0
- [x] T006 Contexto de petición con `clinicaId`, `usuarioId`, `roles`, `sedes`, `zonaHoraria` y `correlacionId` (generado si no llega `X-Correlacion-Id`)
- [x] T007 [P] `ErrorApi` y `ExceptionFilter` global: errores de dominio tipados → 400 (datos inválidos o faltantes), 401 (sin token, token inválido o credenciales/usuario no válidos), 403 (rol o sede no permitidos), 404 (recurso inexistente en la clínica), 409 (conflicto con el estado actual, incluida `VERSION_EN_CONFLICTO`); fallas de dependencia → 424 (el módulo consultado no respondió a tiempo, respondió 5xx o su circuito está abierto); el resto → 422 `ERROR_INESPERADO`; nunca 5xx
- [x] T008 [P] Prisma: `PrismaService`, `prisma/schema.prisma`, Prisma Migrate y helper de transacciones; middleware de prueba que verifica el filtro por `clinica_id`
- [x] T009 Migración base con `contador_consecutivo`, `outbox_evento`. Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/persistencia/outbox-inbox-consecutivo.integracion.spec.ts` («evento_id es único: el mismo sobre no entra dos veces», «numera desde 1 por clínica y tipo, sin mezclar»).
- [x] T010 Outbox: adaptador de acceso a datos `OutboxRepository.agregar(sobre)` dentro de la transacción y relevo `@nestjs/schedule` cada segundo con *publisher confirms*, reintentos y registro de `ultimo_error`. Verificado con PostgreSQL 16 real el 8-dic-2026 el relevo, reintento y `ultimo_error` en `test/integration/persistencia/outbox-inbox-consecutivo.integracion.spec.ts` con un publicador simulado. `test/integration/mensajeria/rabbit.integracion.spec.ts` verificó por separado la publicación con confirmación con RabbitMQ 3.13 real el 8-dic-2026. Falta probar el relevo conectado al broker real, incluida su recuperación tras una falla. Cierre 3: `test/integration/mensajeria/reconexion-rabbit.integracion.spec.ts` (BASE) prueba el relevo real con PostgreSQL y RabbitMQ después de una caída del broker: una sola entrega y `publicado_en`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (139 de 143, 4 omitidas).
- [x] T011 Conexión RabbitMQ con `amqplib` (reconexión, `assertExchange` de `veterinaria.events`). `test/integration/mensajeria/rabbit.integracion.spec.ts` verificó la conexión inicial y la declaración de `veterinaria.events` con RabbitMQ 3.13 real el 8-dic-2026. Falta verificar la reconexión tras una caída. Cierre 3: la reconexión tras un cierre forzado desde la API de gestión se verifica en `test/integration/mensajeria/reconexion-rabbit.integracion.spec.ts` (BASE). Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026, y sin `programarReconexion()` falla con «No hubo reconexión».
- [x] T012 Cliente HTTP base (`@nestjs/axios` + `opossum`) que reenvía `Authorization`, `X-Modulo-Cliente: PACIENTES`, `X-Correlacion-Id` y `X-Sede-Id`, y traduce fallas a `424 <MODULO>_NO_DISPONIBLE`
- [x] T013 [P] Health checks (`@nestjs/terminus`) de base de datos y RabbitMQ; OpenAPI en `/docs`
- [x] T014 [P] Pruebas de arquitectura en `test/architecture/` (reglas 1 a 5 y marca `Feature MN-NNN`)
- [x] T015 [P] Frontend base: SSO con M0 (`sso.ts`), barra superior con sede activa (`GET /api/sedes` de M0), cliente HTTP con `X-Sede-Id` y manejo de `ErrorApi`

**Checkpoint Base**: el servicio arranca, valida tokens de M0 (o de `token-dev`), responde `ErrorApi` y, si aplica, publica y consume eventos de prueba.

---

## Phase 3: Fase global 1 — Catálogos, datos maestros y servicios REST

- [x] T016 [M1-001 Configurar especies y esquemas de vacunas](../features/001-configurar-especies-y-esquemas-de-vacunas/2-technical/plan.md)
- [x] T017 [M1-002 Gestionar servicios y precio base](../features/002-gestionar-servicios-y-precio-base/2-technical/plan.md) M1-002 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T018 [M1-003 Gestionar tutores](../features/003-gestionar-tutores/2-technical/plan.md) M1-003 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T019 [M1-004 Gestionar mascotas](../features/004-gestionar-mascotas/2-technical/plan.md) (depende de M1-001, M1-003) M1-004 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T020 [M1-005 Registrar fallecimiento](../features/005-registrar-fallecimiento/2-technical/plan.md) (depende de M1-004) M1-005 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T021 [M1-006 Consultar paciente y tutor](../features/006-consultar-paciente-y-tutor/2-technical/plan.md) (depende de M1-004) M1-006 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T022 [M1-007 Consultar catálogo de servicios](../features/007-consultar-catalogo-de-servicios/2-technical/plan.md) (depende de M1-002) M1-007 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T023 [M1-008 Consultar productos y existencias (M4)](../features/008-consultar-productos-y-existencias-m4/2-technical/plan.md) M1-008 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.

**Checkpoint**: Cada módulo administra sus catálogos y expone sus servicios REST.

---

## Phase 4: Fase global 2 — Flujo de consulta, receta y venta de mostrador

- [x] T024 [M1-009 Registrar atención clínica](../features/009-registrar-atencion-clinica/2-technical/plan.md) (depende de M1-002, M1-004)
- [x] T025 [M1-010 Registrar servicios e insumos aplicados](../features/010-registrar-servicios-e-insumos-aplicados/2-technical/plan.md) (depende de M1-009, M1-008, M1-001, M1-007)
- [x] T026 [M1-011 Emitir receta](../features/011-emitir-receta/2-technical/plan.md) (depende de M1-009, M1-008)
- [x] T027 [M1-012 Firmar consentimiento informado](../features/012-firmar-consentimiento-informado/2-technical/plan.md) (depende de M1-009, M1-010)

**Checkpoint**: Flujos 1, 3 y 4 de punta a punta.

---

## Phase 5: Fase global 3 — Hospitalización, recordatorios, contacto del tutor y cierre

- [x] T028 [M1-013 Consultar historia clínica](../features/013-consultar-historia-clinica/2-technical/plan.md) (depende de M1-009, M1-010, M1-011, M1-012)
- [x] T029 [M1-014 Agregar adenda](../features/014-agregar-adenda/2-technical/plan.md) (depende de M1-013)
- [x] T030 [M1-015 Consultar carnet de vacunación](../features/015-consultar-carnet-de-vacunacion/2-technical/plan.md) (depende de M1-010, M1-001)

**Checkpoint**: Flujos 2 y 5 de punta a punta.

---

## Dependencies & Execution Order

```mermaid
flowchart TD
  M1_001["M1-001 Configurar especies y esquemas de vacunas"]
  M1_002["M1-002 Gestionar servicios y precio base"]
  M1_003["M1-003 Gestionar tutores"]
  M1_004["M1-004 Gestionar mascotas"]
  M1_001 --> M1_004
  M1_003 --> M1_004
  M1_005["M1-005 Registrar fallecimiento"]
  M1_004 --> M1_005
  M1_006["M1-006 Consultar paciente y tutor"]
  M1_004 --> M1_006
  M1_007["M1-007 Consultar catálogo de servicios"]
  M1_002 --> M1_007
  M1_008["M1-008 Consultar productos y existencias (M4)"]
  M1_009["M1-009 Registrar atención clínica"]
  M1_002 --> M1_009
  M1_004 --> M1_009
  M1_010["M1-010 Registrar servicios e insumos aplicados"]
  M1_009 --> M1_010
  M1_008 --> M1_010
  M1_001 --> M1_010
  M1_007 --> M1_010
  M1_011["M1-011 Emitir receta"]
  M1_009 --> M1_011
  M1_008 --> M1_011
  M1_012["M1-012 Firmar consentimiento informado"]
  M1_009 --> M1_012
  M1_010 --> M1_012
  M1_013["M1-013 Consultar historia clínica"]
  M1_009 --> M1_013
  M1_010 --> M1_013
  M1_011 --> M1_013
  M1_012 --> M1_013
  M1_014["M1-014 Agregar adenda"]
  M1_013 --> M1_014
  M1_015["M1-015 Consultar carnet de vacunación"]
  M1_010 --> M1_015
  M1_001 --> M1_015
```

- La Phase 1 y la Phase 2 bloquean todo.
- Dentro de cada fase global, el orden de la lista respeta las dependencias; las features sin dependencia entre sí se pueden hacer en paralelo.
- Una feature que consume un evento o un servicio de otro módulo se prueba con el ejemplo del contrato mientras ese módulo no lo tenga.

## Notes

### Tramo de cierre 3

- T011. `test/integration/mensajeria/reconexion-rabbit.integracion.spec.ts` identifica su conexión por UUID, elimina solo la cola principal de prueba y fuerza el cierre desde la API de gestión. Exige un canal nuevo, la cola redeclarada y una entrega confirmada por su enlace. Requiere `TEST_RABBITMQ_URL`. Marcada por el orquestador el 17-dic-2026.
- T010. Con `TEST_DATABASE_URL` adicional, el segundo caso agrega el evento después de la caída, ejecuta dos ciclos del relevo con PostgreSQL y RabbitMQ y exige una sola entrega, un intento y `publicado_en`. Marcada por el orquestador el 17-dic-2026.
- Ruptura: sin la llamada a `programarReconexion()` en `alPerderConexion()`, la espera del canal nuevo falla con «No hubo reconexión». El orquestador la corrió el 17-dic-2026 en M4 (el archivo BASE es idéntico en los 5 módulos): fallan las 2 pruebas de reconexión; restaurado con el SHA-256 igual.

- Ante un conflicto entre este plan y una spec, gana la spec; entre módulos, gana `contratos-integracion.md`.
- Tablero de casos de uso: https://claude.ai/artifact/5F8TTpvt1nu8qs822bqPQ2
