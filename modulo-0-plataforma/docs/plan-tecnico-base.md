# Implementation Plan: Base del M0 · Plataforma (núcleo SaaS)

**Date**: 2026-11-26  
**Plataforma**: [plan-plataforma.md](../../docs/plan-plataforma.md) · [contratos-integracion.md](../../docs/contratos-integracion.md) · [mapa-de-features.md](../../docs/mapa-de-features.md)  
**Alcance**: base técnica del servicio `plataforma` y orden de implementación de sus 5 features. Cada feature tiene su spec y su plan en `features/`.

## Summary

M0 · Plataforma (núcleo SaaS) es dueño de: Clínicas, sedes, usuarios, roles y el inicio de sesión (token único).

- Features: 5 (4 pantalla, 1 servicio).
- Contextos: `identidad`, `clinicas`, `usuarios`.
- Servicio en el puerto 3000, base `plataforma`, frontend en el puerto 5170.

## Technical Context

Igual al plan de plataforma (TypeScript 5 + Node 20, NestJS 10, Prisma 5, PostgreSQL 16, RabbitMQ 3.13 con `amqplib`, Jest + Supertest, React 18 + Vite).

### Variables de entorno

| Variable | Valor local | Uso |
|---|---|---|
| PORT | 3000 | Puerto HTTP |
| DATABASE_URL | postgresql://vet:vet@localhost:5432/plataforma |  |
| RABBITMQ_URL | amqp://vet:vet@localhost:5672 |  |
| CORS_ORIGIN | http://localhost:5170 |  |
| JWT_PRIVATE_KEY_PEM | (scripts/generar-claves.ts) | Solo M0 |
| JWT_KID | vet-dev-1 |  |
| JWT_PREVIOUS_PUBLIC_KEY_PEM |  | Rotación |
| APPS_PERMITIDAS | http://localhost:5171,…,5174 | Retornos del SSO |
| SEED_SUPERADMIN_EMAIL, SEED_SUPERADMIN_PASSWORD |  | Semilla |

## Comunicación entre módulos

### Matriz de integración

| Dirección | Contrato | Con | Feature de este módulo |
|---|---|---|---|
| Expone REST | `S-M0-01` Consultar datos de plataforma | M2-001 | M0-005 |

## Contratos REST

Los esquemas están en [contratos-integracion.md](../../docs/contratos-integracion.md). Resumen de endpoints por feature:

| Feature | Endpoint | Roles | X-Sede-Id |
|---|---|---|---|
| `M0-001` | `POST /auth/login` | PUBLICO |  |
| `M0-001` | `GET /auth/yo` | CUALQUIER_ROL |  |
| `M0-001` | `GET /.well-known/jwks.json` | PUBLICO |  |
| `M0-001` | `GET /auth/autorizar` | PUBLICO |  |
| `M0-001` | `POST /auth/token` | PUBLICO |  |
| `M0-001` | `POST /auth/cerrar-sesion` | CUALQUIER_ROL |  |
| `M0-001` | `POST /auth/cambiar-contrasena` | CUALQUIER_ROL |  |
| `M0-002` | `POST /admin/clinicas` | SUPERADMIN |  |
| `M0-002` | `GET /admin/clinicas` | SUPERADMIN |  |
| `M0-002` | `GET /admin/clinicas/{clinicaId}` | SUPERADMIN |  |
| `M0-002` | `PATCH /admin/clinicas/{clinicaId}/estado` | SUPERADMIN |  |
| `M0-002` | `PATCH /admin/clinicas/{clinicaId}/plan` | SUPERADMIN |  |
| `M0-003` | `GET /admin/clinica` | ADMIN_CLINICA |  |
| `M0-003` | `PUT /admin/clinica` | ADMIN_CLINICA |  |
| `M0-003` | `GET /admin/sedes` | ADMIN_CLINICA |  |
| `M0-003` | `POST /admin/sedes` | ADMIN_CLINICA |  |
| `M0-003` | `PUT /admin/sedes/{sedeId}` | ADMIN_CLINICA |  |
| `M0-003` | `PATCH /admin/sedes/{sedeId}/estado` | ADMIN_CLINICA |  |
| `M0-004` | `GET /admin/usuarios` | ADMIN_CLINICA |  |
| `M0-004` | `POST /admin/usuarios` | ADMIN_CLINICA |  |
| `M0-004` | `PUT /admin/usuarios/{usuarioId}` | ADMIN_CLINICA |  |
| `M0-004` | `PATCH /admin/usuarios/{usuarioId}/estado` | ADMIN_CLINICA |  |
| `M0-004` | `POST /admin/usuarios/{usuarioId}/restablecer-contrasena` | ADMIN_CLINICA |  |
| `M0-005` | `GET /api/usuarios` | ADMIN_CLINICA |  |
| `M0-005` | `GET /api/sedes` | CUALQUIER_ROL |  |
| `M0-005` | `GET /api/clinica` | CUALQUIER_ROL |  |

### Autorización por rol

| Rol | Features donde actúa |
|---|---|
| `ADMIN_CLINICA` | M0-003, M0-004, M0-005 |
| `CUALQUIER_ROL` | M0-001, M0-005 |
| `PUBLICO` | M0-001 |
| `SUPERADMIN` | M0-002 |

## Project Structure

### Documentation

```text
docs/                           # raíz del repositorio: común a los cinco módulos
├── plan-plataforma.md, contratos-integracion.md, mapa-de-features.md, diccionario.md, verificacion-coherencia.md
├── spec-template.md, plan-template.md, test-case-template.md, sdd-guide.MD
└── entorno-local/init-dbs.sql   # lo usa el docker-compose.yml de la raíz
modulo-0-plataforma/docs/
└── plan-tecnico-base.md          # este archivo
modulo-0-plataforma/features/
├── 001-iniciar-sesion/
├── 002-registrar-clinica-y-suscripcion/
├── 003-gestionar-sedes-y-datos-de-la-clinica/
├── 004-gestionar-usuarios-y-roles/
├── 005-consultar-datos-de-plataforma/
```

### Source Code (Arquitectura Hexagonal — Puertos y Adaptadores)

```text
src/
├── main.ts
├── app.module.ts
├── domain/
│   ├── model/{identidad,clinicas,usuarios,shared}/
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
| `identidad` | Inicio de sesión, emisión y validación de tokens, inicio de sesión único entre apps | M0-001 |
| `clinicas` | Clínicas (tenants), plan de suscripción, datos de la clínica y sedes | M0-002, M0-003 |
| `usuarios` | Usuarios, roles y sedes asignadas; consultas que usan los demás módulos | M0-004, M0-005 |

### Modelo de datos

| Tabla | Contexto | La crea | Descripción |
|---|---|---|---|
| `clinica` | clinicas | BASE | Cliente del SaaS (tenant) |
| `sede` | clinicas | BASE | Lugar físico de una clínica |
| `usuario` | usuarios | BASE | Persona que inicia sesión |
| `usuario_sede` | usuarios | BASE | Sedes en las que trabaja un usuario |
| `sesion_sso` | identidad | M0-001 | Sesión de navegador para el inicio de sesión único |
| `codigo_autorizacion` | identidad | M0-001 | Código de un solo uso para entregar el token a otra app |

Las columnas de cada tabla están en el plan de la feature que la crea. Las tablas `BASE` las crea la Phase 2 de este plan.

#### `clinica` (base)

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| nombre_comercial | text | NOT NULL |
| razon_social | text | NOT NULL |
| nit | text | NOT NULL, UNIQUE (sin puntos ni dígito de verificación separado) |
| zona_horaria | text | NOT NULL, default `America/Bogota`, zona IANA válida |
| plan | text | `BASICO` \| `PRO` |
| estado | text | `ACTIVA` \| `SUSPENDIDA` |
| motivo_suspension | text | Nulo si está activa |
| telefono, direccion, ciudad | text | Opcionales |
| version | int | Control optimista |
| creado_en, creado_por, actualizado_en, actualizado_por |  | Auditoría |

#### `sede` (base)

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid | FK clinica |
| nombre | text | UNIQUE(clinica_id, lower(nombre)) |
| direccion, ciudad, telefono | text | Opcionales; M2 usa el teléfono de la sede en los correos de aviso de vacuna (`S-M0-01` lo devuelve como `telefono`, nulo si no hay) |
| activa | bool | default true |
| version | int |  |
| creado_en, creado_por, actualizado_en, actualizado_por |  | Auditoría |

#### `usuario` (base)

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid | FK clinica; nulo solo para `SUPERADMIN` |
| email | text | UNIQUE(lower(email)) en toda la plataforma |
| nombre | text | NOT NULL |
| contrasena_hash | text | bcrypt, costo 10 |
| roles | text[] | Al menos uno; CHECK contra la lista de roles |
| tarjeta_profesional | text | Obligatoria si tiene rol `VETERINARIO` |
| activo | bool |  |
| debe_cambiar_contrasena | bool | true al crear o restablecer |
| intentos_fallidos | int |  |
| bloqueado_hasta | timestamptz | Nulo si no está bloqueado |
| version | int |  |
| creado_en, creado_por, actualizado_en, actualizado_por |  | Auditoría |

#### `usuario_sede` (base)

| Columna | Tipo | Regla |
|---|---|---|
| usuario_id | uuid | PK compuesta, FK usuario |
| sede_id | uuid | PK compuesta, FK sede |

### Reglas transversales

Las reglas 1 a 9 de arquitectura, la comunicación entre módulos, los errores y los datos están en el plan de plataforma; aquí no se repiten.

## Estrategia de Testing Base

- `test/unit`: dominio y casos de uso con puertos simulados.
- `test/contract`: servicios expuestos, clientes y eventos contra el contrato.
- `test/integration`: acceso a datos, outbox, inbox y consumidores con PostgreSQL y RabbitMQ de `docker compose`.
- `test/architecture`: reglas de capas y aislamiento por clínica.
- `test/e2e`: endpoints con Supertest.

## Phase 1: Setup (Infraestructura Compartida)

- [x] T001 Crear la carpeta `modulo-0-plataforma` dentro del repositorio (ramas `main` y `develop` del repositorio) con su `package.json`; los documentos comunes y las plantillas están en `docs/` de la raíz (la ejecuta el usuario) Comprobado por el orquestador el 16-dic-2026: la carpeta y su `package.json` existen, y el repositorio tiene `main` y `develop` (locales y en `origin`).
- [x] T002 [P] Scaffolding NestJS 10 con la estructura de [Project Structure](#project-structure) y el frontend React + Vite en `frontend/` (puerto 5170)
- [x] T003 [P] ESLint + Prettier, `tsconfig` estricto y scripts `start:dev`, `test`, `test:e2e`, `lint`
- [x] T004 [P] Levantar el `docker-compose.yml` de la raíz con `docker compose up -d --wait` (PostgreSQL con las cinco bases, RabbitMQ y Mailpit) y crear `.env.example` con las variables de arriba (`.env.example` listo con todas las variables; levantar `docker compose up -d --wait` lo ejecuta el usuario) Cerrada por el orquestador el 16-dic-2026 con PostgreSQL (`pruebas-reales.ps1 -Modulos plataforma`: 7 suites, 63 pasan y 9 omitidas de outbox e inbox, que M0 no usa): el script levanta `docker compose up -d --wait` y crea las bases.

---

## Phase 2: Foundational (Prerrequisitos Bloqueantes)

**CRÍTICO**: ninguna feature empieza antes de completar esta fase.

- [x] T005 Firma de tokens RS256 y JWKS (es la base de M0-001): `scripts/generar-claves.ts` y `scripts/token-dev.ts` para que los otros equipos no esperen a M0
- [x] T006 Autenticación: `JwtGuard` con Passport-JWT que valida RS256 con `PLATAFORMA_JWKS_URL` (o la clave PEM local), `@Roles()`, `RolesGuard` y `SedeGuard` (`X-Sede-Id` ∈ claim `sedes`) — en M0 con su propia clave pública
- [x] T007 Contexto de petición con `clinicaId`, `usuarioId`, `roles`, `sedes`, `zonaHoraria` y `correlacionId` (generado si no llega `X-Correlacion-Id`)
- [x] T008 [P] `ErrorApi` y `ExceptionFilter` global: errores de dominio tipados → 400 (datos inválidos o faltantes), 401 (sin token, token inválido o credenciales/usuario no válidos), 403 (rol o sede no permitidos), 404 (recurso inexistente en la clínica), 409 (conflicto con el estado actual, incluida `VERSION_EN_CONFLICTO`); fallas de dependencia → 424 (el módulo consultado no respondió a tiempo, respondió 5xx o su circuito está abierto); el resto → 422 `ERROR_INESPERADO`; nunca 5xx
- [x] T009 [P] Prisma: `PrismaService`, `prisma/schema.prisma`, Prisma Migrate y helper de transacciones; middleware de prueba que verifica el filtro por `clinica_id`
- [x] T010 Migración base con `clinica`, `sede`, `usuario`, `usuario_sede` (migración `prisma/migrations/20261126000000_base` escrita; pendiente de aplicarla y probarla en PostgreSQL real, ver `test/integration/identidad/`) Cerrada por el orquestador el 16-dic-2026 con PostgreSQL (`pruebas-reales.ps1 -Modulos plataforma`: 7 suites, 63 pasan y 9 omitidas de outbox e inbox, que M0 no usa): la migración base se aplica y sus restricciones las ejercen las pruebas de integración.
- [x] T011 [P] Health checks (`@nestjs/terminus`) de base de datos; OpenAPI en `/docs`
- [x] T012 [P] Pruebas de arquitectura en `test/architecture/` (reglas 1 a 5 y marca `Feature MN-NNN`)
- [x] T013 [P] Frontend base: SSO con M0 (`sso.ts`), barra superior con sede activa (`GET /api/sedes` de M0), cliente HTTP con `X-Sede-Id` y manejo de `ErrorApi` (la barra de sede activa se completó con M0-005: `frontend/src/components/layout/SedeActiva.tsx`, en la barra lateral de M0)

**Checkpoint Base**: el servicio arranca, valida tokens de M0 (o de `token-dev`), responde `ErrorApi` y, si aplica, publica y consume eventos de prueba.

---

## Phase 3: Fase global 0 — Repos, entorno local, plataforma técnica de cada servicio (auth, errores, Prisma, RabbitMQ, outbox, inbox) y M0

- [x] T014 [M0-001 Iniciar sesión](../features/001-iniciar-sesion/2-technical/plan.md) (M0-001 lista salvo T001, T002, T010 y T018 del plan de la feature) M0-001 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T015 [M0-002 Registrar clínica y suscripción](../features/002-registrar-clinica-y-suscripcion/2-technical/plan.md) (depende de M0-001) (M0-002 lista salvo T001 y T006 del plan de la feature; ninguna tarea pendiente de la base se completó con ella) M0-002 completa salvo T001, que no aplica (pendiente 18); T006 pasó con PostgreSQL. Cerrada por el orquestador el 16-dic-2026.
- [x] T016 [M0-003 Gestionar sedes y datos de la clínica](../features/003-gestionar-sedes-y-datos-de-la-clinica/2-technical/plan.md) (depende de M0-002) (M0-003 lista salvo T001 y T006 del plan de la feature; ninguna tarea pendiente de la base se completó con ella) M0-003 completa salvo T001, que no aplica (pendiente 18); T006 pasó con PostgreSQL. Cerrada por el orquestador el 16-dic-2026.
- [x] T017 [M0-004 Gestionar usuarios y roles](../features/004-gestionar-usuarios-y-roles/2-technical/plan.md) (depende de M0-003) (M0-004 lista salvo T001 y T006 del plan de la feature; ninguna tarea pendiente de la base se completó con ella) M0-004 completa salvo T001, que no aplica (pendiente 18); T006 pasó con PostgreSQL. Cerrada por el orquestador el 16-dic-2026.
- [x] T018 [M0-005 Consultar datos de plataforma](../features/005-consultar-datos-de-plataforma/2-technical/plan.md) (depende de M0-004) (pendiente) M0-005 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.

**Checkpoint**: Login único y token aceptado por los cinco servicios.

---

## Dependencies & Execution Order

```mermaid
flowchart TD
  M0_001["M0-001 Iniciar sesión"]
  M0_002["M0-002 Registrar clínica y suscripción"]
  M0_001 --> M0_002
  M0_003["M0-003 Gestionar sedes y datos de la clínica"]
  M0_002 --> M0_003
  M0_004["M0-004 Gestionar usuarios y roles"]
  M0_003 --> M0_004
  M0_005["M0-005 Consultar datos de plataforma"]
  M0_004 --> M0_005
```

- La Phase 1 y la Phase 2 bloquean todo.
- Dentro de cada fase global, el orden de la lista respeta las dependencias; las features sin dependencia entre sí se pueden hacer en paralelo.
- Una feature que consume un evento o un servicio de otro módulo se prueba con el ejemplo del contrato mientras ese módulo no lo tenga.

## Notes

### Tramo de cierre 3

- `test/integration/mensajeria/reconexion-rabbit.integracion.spec.ts` identifica su conexión por UUID, elimina solo la cola principal de prueba y fuerza el cierre desde la API de gestión. Exige un canal nuevo, la cola redeclarada y una entrega confirmada por su enlace. Requiere `TEST_RABBITMQ_URL`. M0 usa una configuración de prueba para ejercitar la conexión común. Omite el relevo porque el módulo real carece de outbox.
- Ruptura: sin la llamada a `programarReconexion()` en `alPerderConexion()`, la espera del canal nuevo falla con «No hubo reconexión». El orquestador la corrió el 17-dic-2026 en M4 (el archivo BASE es idéntico en los 5 módulos): fallan las 2 pruebas de reconexión; restaurado con el SHA-256 igual. En M0 la prueba de reconexión pasa con `pruebas-reales.ps1` (64 de 74, 10 omitidas: outbox e inbox, que M0 no usa).

- Ante un conflicto entre este plan y una spec, gana la spec; entre módulos, gana `contratos-integracion.md`.
- Tablero de casos de uso: https://claude.ai/artifact/CfjfFFt4w7aV6uHshnMhE3
