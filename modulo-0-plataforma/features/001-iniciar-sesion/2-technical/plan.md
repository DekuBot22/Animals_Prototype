# Implementation Plan: Iniciar sesión

**Date**: 2026-11-26  
**Spec**: [iniciar_sesion.md](../1-functional/iniciar_sesion.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `identidad` · **Feature**: `M0-001` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 0  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

Emite la sesión única que aceptan los cinco módulos, entrega la clave pública para que cada módulo valide la sesión sin llamar a M0 y ofrece inicio de sesión único entre las apps de cada módulo. — *técnico*: token JWT RS256; la clave pública se publica como JWKS

- Expone 7 endpoint(s) REST propios con guard de rol.
- Crea las tablas `sesion_sso`, `codigo_autorizacion`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE autenticar con correo y contraseña y entregar una sesión de 60 minutos con la identidad del usuario, su clínica, sus roles, sus sedes, la zona horaria de la clínica y, si es veterinario, su tarjeta profesional. — *técnico*: JWT RS256 con `sub`, `clinicaId`, `nombre`, `roles`, `sedes`, `zonaHoraria` y, si es veterinario, `tarjetaProfesional`
- **FR-004** — El sistema DEBE ofrecer la clave pública vigente y la anterior para que los módulos validen la sesión sin consultar a la plataforma. — *técnico*: `GET /.well-known/jwks.json` con `kid` por clave
- **FR-005** — El sistema DEBE permitir el inicio de sesión único: con sesión de navegador vigente, entregar un código de un solo uso (60 s) a una app de la lista permitida y canjearlo por la sesión de esa app. — *técnico*: el código se canjea por un token
- **FR-007** — El sistema DEBE permitir a las apps consultar los datos del usuario autenticado. — *técnico*: `GET /auth/yo`
- **SC-001** — El 100% de las sesiones emitidas se valida correctamente en los cinco módulos con la clave publicada. — *técnico*: tokens emitidos
- **Usuario** — Persona con correo, contraseña protegida, roles, sedes y estado. — *técnico*: la contraseña se guarda como hash

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `plataforma`; crea `sesion_sso`, `codigo_autorizacion`; usa `usuario`, `usuario_sede`, `clinica`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `plataforma` (puerto 3000)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5170)  
**Performance Goals**: Rendimiento: el inicio de sesión se siente inmediato para el usuario. — *técnico*: responde en menos de 500 ms p95.  
**Constraints**: Una misma sesión sirve en todos los módulos; ningún módulo emite sesiones propias. — *técnico*: un mismo token en todos los módulos. La lista de apps permitidas para el retorno la define la plataforma por configuración. — *técnico*: variable de entorno `APPS_PERMITIDAS`. Los cambios de roles o sedes se reflejan en la siguiente sesión. — *técnico*: en el siguiente token.  
**Scale/Scope**: 7 endpoint(s) propios, 0 de servicio, 2 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 4 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/001-iniciar-sesion/
├── 1-functional/iniciar_sesion.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-001-iniciar-sesion.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── identidad/
│   │       ├── usuario.ts
│   │       ├── sesion-navegador.ts
│   │       └── codigo-autorizacion.ts
│   ├── errors/
│   │   ├── credenciales-invalidas.error.ts
│   │   ├── usuario-bloqueado.error.ts
│   │   ├── usuario-inactivo.error.ts
│   │   ├── clinica-suspendida.error.ts
│   │   ├── contrasena-debil.error.ts
│   │   ├── contrasena-actual-incorrecta.error.ts
│   │   ├── volver-a-no-permitido.error.ts
│   │   └── codigo-autorizacion-invalido.error.ts
│   └── ports/
│       ├── in/
│       │   └── identidad/
│       │       └── iniciar-sesion.use-case.ts
│       └── out/
│           └── identidad/
│               ├── sesion-sso.repository.port.ts
│               └── codigo-autorizacion.repository.port.ts
├── application/
│   └── services/
│       └── identidad/
│           └── iniciar-sesion.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── identidad/
    │   │           └── iniciar-sesion.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── identidad/
    │               ├── prisma-sesion-sso.repository.ts
    │               └── prisma-codigo-autorizacion.repository.ts
    └── config/
        └── identidad.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_iniciar_sesion/
        └── migration.sql

test/
├── unit/
│   └── identidad/
│       └── iniciar-sesion.service.spec.ts
├── e2e/
│   └── iniciar-sesion.e2e-spec.ts
└── integration/
    └── identidad/
        └── iniciar-sesion.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── identidad/
            └── IniciarSesionPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M0-001`.

## Modelo de datos

### `sesion_sso` — Sesión de navegador para el inicio de sesión único

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK; viaja en la cookie httpOnly `vet_sso` |
| usuario_id | uuid | FK usuario |
| creada_en | timestamptz |  |
| expira_en | timestamptz | 8 horas |
| revocada_en | timestamptz |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `codigo_autorizacion` — Código de un solo uso para entregar el token a otra app

| Columna | Tipo | Regla |
|---|---|---|
| codigo_hash | text | PK (SHA-256 del código) |
| usuario_id | uuid |  |
| volver_a | text | URL de retorno validada |
| expira_en | timestamptz | 60 segundos |
| usado_en | timestamptz | Nulo hasta que se canjea |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `usuario` (base del módulo), `usuario_sede` (base del módulo), `clinica` (base del módulo)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `POST /auth/login` | PUBLICO | No |
| `GET /auth/yo` | CUALQUIER_ROL | No |
| `GET /.well-known/jwks.json` | PUBLICO | No |
| `GET /auth/autorizar` | PUBLICO | No |
| `POST /auth/token` | PUBLICO | No |
| `POST /auth/cerrar-sesion` | CUALQUIER_ROL | No |
| `POST /auth/cambiar-contrasena` | CUALQUIER_ROL | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `POST /auth/login` — Inicia sesión

**Roles**: `PUBLICO` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| email | string | Sí | Correo |
| contrasena | string | Sí |  |

**Respuesta**: 200 `{ tokenAcceso, tipo: "Bearer", expiraEn, usuario: { usuarioId, nombre, clinicaId, roles, sedes, debeCambiarContrasena } }` y cookie `vet_sso`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `CREDENCIALES_INVALIDAS` | Correo o contraseña incorrectos (no se dice cuál de los dos). |
| 401 | `USUARIO_BLOQUEADO` | Demasiados intentos fallidos; espere 15 minutos. |
| 401 | `USUARIO_INACTIVO` | El usuario está desactivado. |
| 403 | `CLINICA_SUSPENDIDA` | La suscripción de la clínica está suspendida. |

### `GET /auth/yo` — Datos del usuario del token

**Roles**: `CUALQUIER_ROL` · **Historia**: US1

**Respuesta**: 200 `{ usuarioId, nombre, email, clinicaId, roles, sedes, zonaHoraria, debeCambiarContrasena }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |

### `GET /.well-known/jwks.json` — Claves públicas para validar tokens

**Roles**: `PUBLICO` · **Historia**: US2

**Respuesta**: 200 `{ keys: [ { kty, kid, use: "sig", alg: "RS256", n, e } ] }`

### `GET /auth/autorizar` — Inicio de sesión único: entrega un código a la app que lo pide

**Roles**: `PUBLICO` · **Historia**: US3

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| volverA | query url | Sí | Debe estar en `APPS_PERMITIDAS` |

**Respuesta**: 302 a `volverA?codigo=…` si hay sesión; si no, 302 a la pantalla de login de M0 con `volverA`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `VOLVER_A_NO_PERMITIDO` | La URL de retorno no está en la lista de apps permitidas. |

### `POST /auth/token` — Canjea el código por un token

**Roles**: `PUBLICO` · **Historia**: US3

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| codigo | string | Sí | Un solo uso, 60 s |

**Respuesta**: 200 igual a `/auth/login`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `CODIGO_AUTORIZACION_INVALIDO` | El código no existe, venció o ya se usó. |

### `POST /auth/cerrar-sesion` — Revoca la sesión de navegador

**Roles**: `CUALQUIER_ROL` · **Historia**: US3

**Respuesta**: 204

### `POST /auth/cambiar-contrasena` — Cambia la contraseña propia

**Roles**: `CUALQUIER_ROL` · **Historia**: US4

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| contrasenaActual | string | Sí |  |
| contrasenaNueva | string | Sí | 10+ caracteres, letra y número |

**Respuesta**: 204

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `CONTRASENA_DEBIL` | La contraseña debe tener al menos 10 caracteres, una letra y un número. |
| 400 | `CONTRASENA_ACTUAL_INCORRECTA` | La contraseña actual no coincide. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CLINICA_SUSPENDIDA` | 403 | La suscripción de la clínica está suspendida. |
| `CODIGO_AUTORIZACION_INVALIDO` | 400 | El código no existe, venció o ya se usó. |
| `CONTRASENA_ACTUAL_INCORRECTA` | 400 | La contraseña actual no coincide. |
| `CONTRASENA_DEBIL` | 400 | La contraseña debe tener al menos 10 caracteres, una letra y un número. |
| `CREDENCIALES_INVALIDAS` | 401 | Correo o contraseña incorrectos (no se dice cuál de los dos). |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `NO_AUTENTICADO` | 401 | Su sesión no es válida o venció; inicie sesión de nuevo. |
| `USUARIO_BLOQUEADO` | 401 | Demasiados intentos fallidos; espere 15 minutos. |
| `USUARIO_INACTIVO` | 401 | El usuario está desactivado. |
| `VOLVER_A_NO_PERMITIDO` | 400 | La URL de retorno no está en la lista de apps permitidas. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M0-001-iniciar-sesion` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_iniciar_sesion` con `sesion_sso`, `codigo_autorizacion` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) (migración escrita y esquema validado con `prisma validate`; pendiente de aplicarla y probar sus restricciones en PostgreSQL real) Cerrada por el orquestador el 16-dic-2026 con PostgreSQL (`pruebas-reales.ps1 -Modulos plataforma`: 7 suites, 63 pasan y 9 omitidas de outbox e inbox, que M0 no usa): la migración se aplica y sus restricciones las prueba `iniciar-sesion.repository.spec.ts`.
- [x] T003 Registrar en `src/infrastructure/config/identidad.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T004 Generar el par de claves RS256 de desarrollo (`scripts/generar-claves.ts`) y leer `JWT_PRIVATE_KEY_PEM`, `JWT_KID` y `JWT_PREVIOUS_PUBLIC_KEY_PEM` desde el entorno; la app no arranca sin clave privada
- [x] T005 Crear `scripts/token-dev.ts` (firma tokens de desarrollo con los mismos claims) y documentar su uso en el README para que M1–M4 no dependan de M0 mientras se construye
- [x] T006 Seed del `SUPERADMIN` con `SEED_SUPERADMIN_EMAIL` y `SEED_SUPERADMIN_PASSWORD`

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T007 [P] Modelo de dominio en `src/domain/model/identidad/`: `Usuario`, `SesionNavegador`, `CodigoAutorizacion` con sus invariantes (sin NestJS ni Prisma)
- [x] T008 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `CREDENCIALES_INVALIDAS` → 401, `USUARIO_BLOQUEADO` → 401, `USUARIO_INACTIVO` → 401, `CLINICA_SUSPENDIDA` → 403, `CONTRASENA_DEBIL` → 400, `CONTRASENA_ACTUAL_INCORRECTA` → 400, `VOLVER_A_NO_PERMITIDO` → 400, `CODIGO_AUTORIZACION_INVALIDO` → 400
- [x] T009 Puerto de entrada `IniciarSesionUseCase` y puertos de salida (acceso a datos de `sesion_sso`, `codigo_autorizacion`)
- [x] T010 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas (adaptadores escritos y probados con la prueba de integración de T018; pendiente de ejecutarla con PostgreSQL real) Cerrada por el orquestador el 16-dic-2026 con PostgreSQL (`pruebas-reales.ps1 -Modulos plataforma`: 7 suites, 63 pasan y 9 omitidas de outbox e inbox, que M0 no usa): aislamiento en `iniciar-sesion.repository.spec.ts` («buscarPorId solo encuentra al usuario dentro de su clínica» y «guardar … con otra clínica no modifica al usuario»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El usuario inicia sesión y obtiene su sesión única — *técnico*: recibe su token (Prioridad: P1)

**Goal**: Como usuario de una clínica, quiero iniciar sesión con mi correo y contraseña, para usar las pantallas de los módulos con mis roles y sedes.

**Independent Test**: Se puede iniciar sesión con un usuario sembrado y verificar que la sesión trae la clínica, los roles, las sedes y la zona horaria. — *técnico*: el token trae `clinicaId`, `roles`, `sedes` y `zonaHoraria`

### Tests for User Story 1

- [x] T011 [P] [US1] Prueba «Inicio de sesión exitoso»: dado un usuario activo de una clínica activa, cuando envía su correo y su contraseña correctos, entonces recibe una sesión de 60 minutos con sus roles, sus sedes y la zona horaria de su clínica — técnico: token JWT (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T012 [P] [US1] Prueba «Usuario inactivo»: dado un usuario desactivado por el administrador, cuando inicia sesión con datos correctos, entonces se rechaza con `USUARIO_INACTIVO` (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T013 [P] [US1] Prueba «Credenciales incorrectas»: dado un correo existente, cuando envía una contraseña incorrecta, entonces se rechaza con `CREDENCIALES_INVALIDAS`, sin decir cuál dato falló, y suma un intento fallido (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T014 [P] [US1] Prueba «Bloqueo temporal»: dado un usuario con 4 intentos fallidos seguidos, cuando falla por quinta vez, entonces queda bloqueado 15 minutos y cualquier intento en ese tiempo responde `USUARIO_BLOQUEADO` (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T015 [P] [US1] Prueba «Clínica suspendida»: dado un usuario de una clínica suspendida, cuando inicia sesión con datos correctos, entonces se rechaza con `CLINICA_SUSPENDIDA` (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T016 [P] [US1] Prueba «Primer ingreso»: dado un usuario creado con contraseña temporal, cuando inicia sesión, entonces recibe la sesión con cambio de contraseña obligatorio y la app lo lleva a cambiarla antes de seguir — técnico: el token trae `debeCambiarContrasena = true` (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T017 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/identidad/iniciar-sesion.service.spec.ts`)
- [x] T018 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/identidad/iniciar-sesion.repository.spec.ts`) (escrita; se omite sin `TEST_DATABASE_URL`: pendiente de ejecutarla con PostgreSQL real) Cerrada por el orquestador el 16-dic-2026 con PostgreSQL (`pruebas-reales.ps1 -Modulos plataforma`: 7 suites, 63 pasan y 9 omitidas de outbox e inbox, que M0 no usa): `iniciar-sesion.repository.spec.ts` pasa completa.

### Implementation for User Story 1

- [x] T019 [US1] `POST /auth/login` (Inicia sesión): controller con `@Roles(PUBLICO)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `CREDENCIALES_INVALIDAS`, `USUARIO_BLOQUEADO`, `USUARIO_INACTIVO`, `CLINICA_SUSPENDIDA`
- [x] T020 [US1] `GET /auth/yo` (Datos del usuario del token): controller con `@Roles(CUALQUIER_ROL)` → caso de uso → acceso a datos — errores: `NO_AUTENTICADO`
- [x] T021 [US1] Implementar `ContrasenaPolicy` y el conteo de intentos fallidos con bloqueo de 15 minutos dentro de una transacción con `SELECT … FOR UPDATE` del usuario (el bloqueo FOR UPDATE contra PostgreSQL real queda cubierto por T018, pendiente de ejecutar)
- [x] T022 [US1] Firmar el token con `jose` (RS256, `kid` en la cabecera) incluyendo la `zonaHoraria` de la clínica
- [x] T023 [US1] Emitir el JWT RS256 de 60 minutos con los claims `sub`, `clinicaId`, `nombre`, `roles`, `sedes`, `zonaHoraria` y, si es veterinario, `tarjetaProfesional`
- [x] T024 [US1] Pantalla «Inicio de sesión» (`/login`) en `frontend/src/pages/identidad/IniciarSesionPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica (login con estados de carga y errores; recarga ante VERSION_EN_CONFLICTO y fechas en zona de la clínica no aplican a esta pantalla)
- [x] T025 [US1] Pantalla de login de M0 con soporte de `volverA`, y librería `sso.ts` reutilizable por las apps de M1–M4 (redirigir, recibir `codigo`, canjearlo)

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — Los módulos validan la sesión sin llamar a M0 — *técnico*: validan el token (Prioridad: P1)

**Goal**: Como módulo de la plataforma, quiero validar la sesión con la clave pública de M0, para no depender de que M0 responda en cada petición. — *técnico*: el token se valida con la clave pública (JWKS) de M0

**Independent Test**: Se puede emitir una sesión, validarla en otro módulo con la clave pública y comprobar que una vencida o firmada con otra clave se rechaza.

### Tests for User Story 2

- [x] T026 [P] [US2] Prueba «Clave pública disponible»: dado M0 en funcionamiento, cuando un módulo pide la clave pública para validar la sesión, entonces recibe la clave pública vigente — técnico: consulta `GET /.well-known/jwks.json`; con su `kid` (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T027 [P] [US2] Prueba «Sesión vencida»: dada una sesión ya vencida, cuando llega a cualquier módulo, entonces el módulo la rechaza y pide iniciar sesión de nuevo — técnico: token con `exp` en el pasado; responde `401 NO_AUTENTICADO` (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T028 [P] [US2] Prueba «Cambio de clave»: dada una clave nueva en M0 que conserva la anterior, cuando llega una sesión firmada con la anterior antes de vencer, entonces se sigue aceptando hasta su vencimiento — técnico: rotación de clave (`test/e2e/iniciar-sesion.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T029 [US2] `GET /.well-known/jwks.json` (Claves públicas para validar tokens): controller con `@Roles(PUBLICO)` → caso de uso → acceso a datos
- [x] T030 [US2] Publicar JWKS con la clave vigente y la anterior, una entrada con su `kid` por clave; documentar en `docs/plan-plataforma.md` (raíz del repositorio) cómo los demás módulos configuran `PLATAFORMA_JWKS_URL` (el JWKS publica vigente y anterior; la configuración de `PLATAFORMA_JWKS_URL` ya está en `docs/plan-plataforma.md` de la raíz, solo lectura, y se amplía en el README del módulo)
- [x] T031 [US2] Entregar el `JwtGuard` de referencia (Passport-JWT con `jwks-rsa`) y el `SedeGuard` (`X-Sede-Id` ∈ claim `sedes`) como fragmentos copiables para los demás módulos (el `JwtAuthGuard`/`JwtEstrategia`/`proveedor-clave-jwt` y el `SedeGuard` de `src/infrastructure/auth/` son la referencia copiable, con sus pruebas)

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: User Story 3 — Inicio de sesión único entre las apps (Prioridad: P2)

**Goal**: Como usuario, quiero pasar de la app de un módulo a la de otro sin volver a escribir mi contraseña, para atender sin interrupciones.

**Independent Test**: Se puede iniciar sesión una vez y abrir la app de otro módulo comprobando que la app reconoce su sesión sin pedir la clave. — *técnico*: recibe su token sin pedir la clave

### Tests for User Story 3

- [x] T032 [P] [US3] Prueba «Paso a otra app»: dado un usuario con sesión de navegador vigente en M0, cuando la app de M1 lo manda a M0 para autorizar el acceso, entonces M0 lo devuelve con un código de un solo uso y la app lo cambia por su sesión — técnico: redirige a `/auth/autorizar?volverA=…` (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T033 [P] [US3] Prueba «URL de retorno no permitida»: dada una dirección de retorno que no está en la lista de apps permitidas, cuando se pide autorizar, entonces se rechaza con `VOLVER_A_NO_PERMITIDO` — técnico: parámetro `volverA` (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T034 [P] [US3] Prueba «Código reutilizado»: dado un código ya canjeado, cuando se intenta canjear otra vez, entonces se rechaza con `CODIGO_AUTORIZACION_INVALIDO` (`test/e2e/iniciar-sesion.e2e-spec.ts`)

### Implementation for User Story 3

- [x] T035 [US3] `GET /auth/autorizar` (Inicio de sesión único: entrega un código a la app que lo pide): controller con `@Roles(PUBLICO)` → caso de uso → acceso a datos — errores: `VOLVER_A_NO_PERMITIDO`
- [x] T036 [US3] `POST /auth/token` (Canjea el código por un token): controller con `@Roles(PUBLICO)` → caso de uso → acceso a datos — errores: `CODIGO_AUTORIZACION_INVALIDO`
- [x] T037 [US3] `POST /auth/cerrar-sesion` (Revoca la sesión de navegador): controller con `@Roles(CUALQUIER_ROL)` → caso de uso → acceso a datos
- [x] T038 [US3] Implementar `/auth/autorizar` y `/auth/token` con `codigo_autorizacion` (hash SHA-256, 60 s, un uso) y la cookie `vet_sso`

**Checkpoint**: la historia 3 funciona y se puede demostrar sola.

---

## Phase 6: User Story 4 — El usuario cambia su contraseña (Prioridad: P2)

**Goal**: Como usuario, quiero cambiar mi contraseña, para reemplazar la temporal y mantener mi cuenta segura.

**Independent Test**: Se puede cambiar la contraseña y comprobar que la anterior ya no sirve.

### Tests for User Story 4

- [x] T039 [P] [US4] Prueba «Cambio exitoso»: dado un usuario autenticado, cuando envía su contraseña actual y una nueva que cumple la política, entonces la nueva queda vigente y ya no se le pide cambiarla — técnico: `debeCambiarContrasena` pasa a `false` (`test/e2e/iniciar-sesion.e2e-spec.ts`)
- [x] T040 [P] [US4] Prueba «Contraseña débil»: dado un usuario autenticado, cuando envía una nueva de menos de 10 caracteres, entonces se rechaza con `CONTRASENA_DEBIL` (`test/e2e/iniciar-sesion.e2e-spec.ts`)

### Implementation for User Story 4

- [x] T041 [US4] `POST /auth/cambiar-contrasena` (Cambia la contraseña propia): controller con `@Roles(CUALQUIER_ROL)` → caso de uso → acceso a datos — errores: `CONTRASENA_DEBIL`, `CONTRASENA_ACTUAL_INCORRECTA`

**Checkpoint**: la historia 4 funciona y se puede demostrar sola.

---

## Phase 7: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T042 Cubrir con prueba y código: El correo se compara sin distinguir mayúsculas y sin espacios al inicio o al final.
- [x] T043 Cubrir con prueba y código: Un usuario desactivado mientras tiene una sesión vigente conserva el acceso hasta que esa sesión vence (60 min); la desactivación aplica al siguiente inicio de sesión. — *técnico*: la sesión es el token de 60 min
- [x] T044 Cubrir con prueba y código: Un superadministrador no pertenece a ninguna clínica ni tiene sedes: su sesión solo sirve para administrar las clínicas suscritas. — *técnico*: `SUPERADMIN` sin `clinicaId` ni sedes; su token solo sirve en las rutas `/admin/clinicas` de M0 (token sin `clinicaId` ni sedes; que solo sirva en `/admin/clinicas` lo impone `@Roles` de M0-002)
- [x] T045 Cubrir con prueba y código: Cerrar sesión revoca la sesión de navegador; las sesiones ya entregadas a las apps vencen solas. — *técnico*: los tokens ya entregados vencen solos

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T046 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T047 Verificar NFR-001 — Seguridad: las contraseñas se guardan protegidas, su comparación no revela información y la sesión de navegador no es accesible desde las páginas ni viaja por conexiones no seguras. — *técnico*: bcrypt con costo 10; comparación en tiempo constante; la cookie de sesión es `httpOnly`, `Secure` y `SameSite=Lax`
- [x] T048 Verificar NFR-002 — Rendimiento: el inicio de sesión se siente inmediato para el usuario. — *técnico*: responde en menos de 500 ms p95
- [x] T049 Verificar NFR-003 — Disponibilidad: si M0 se cae, las sesiones vigentes siguen funcionando en los demás módulos. — *técnico*: los tokens vigentes se validan con la clave pública ya descargada (prueba e2e: con M0 apagado un token ya emitido se sigue validando con la clave descargada)
- [x] T050 Medir los criterios de éxito SC-001, SC-002, SC-003, SC-004 con las pruebas de esta feature
- [x] T051 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-001-iniciar-sesion.md` con `docs/test-case-template.md`
- [x] T052 Revisar la marca `// Feature M0-001` en todos los archivos y que `npm test` y `npm run lint` pasen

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
- **User Story 3 (P2)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.
- **User Story 4 (P2)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features


## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
