# Implementation Plan: Base del M2 · Agenda y Hospitalización

**Date**: 2026-11-26  
**Plataforma**: [plan-plataforma.md](../../docs/plan-plataforma.md) · [contratos-integracion.md](../../docs/contratos-integracion.md) · [mapa-de-features.md](../../docs/mapa-de-features.md)  
**Alcance**: base técnica del servicio `agenda` y orden de implementación de sus 18 features. Cada feature tiene su spec y su plan en `features/`.

## Summary

M2 · Agenda y Hospitalización es dueño de: Horarios, citas, sala de espera, recordatorios, jaulas con su tarifa y estancias.

- Features: 18 (9 pantalla, 2 cliente, 2 extension, 4 evento, 1 proceso).
- Contextos: `horarios`, `citas`, `hospitalizacion`, `recordatorios`.
- Servicio en el puerto 3002, base `agenda`, frontend en el puerto 5172.

## Technical Context

Igual al plan de plataforma (TypeScript 5 + Node 20, NestJS 10, Prisma 5, PostgreSQL 16, RabbitMQ 3.13 con `amqplib`, Jest + Supertest, React 18 + Vite).

### Variables de entorno

| Variable | Valor local | Uso |
|---|---|---|
| PORT | 3002 | Puerto HTTP |
| DATABASE_URL | postgresql://vet:vet@localhost:5432/agenda |  |
| RABBITMQ_URL | amqp://vet:vet@localhost:5672 |  |
| CORS_ORIGIN | http://localhost:5172 |  |
| PLATAFORMA_JWKS_URL | http://localhost:3000/.well-known/jwks.json | O `PLATAFORMA_PUBLIC_KEY_PEM` en local |
| PLATAFORMA_BASE_URL, PLATAFORMA_TIMEOUT_MS | http://localhost:3000, 500 | Cliente de S-M0-01 |
| PACIENTES_BASE_URL, PACIENTES_TIMEOUT_MS | http://localhost:3001, 500 | Cliente de S-M1-01, S-M1-02 |
| PACIENTES_FRONT_URL | http://localhost:5171 | Enlace a la atención (M2-009) |
| SMTP_URL | smtp://localhost:1025 | Recordatorios (Mailpit) |
| RECORDATORIOS_ACTIVOS | true | false en pruebas |

## Comunicación entre módulos

### Matriz de integración

| Dirección | Contrato | Con | Feature de este módulo |
|---|---|---|---|
| Publica | `ALTA_REGISTRADA` | M3-005 | M2-015 |
| Consume | `ATENCION_FINALIZADA` | M1-009 | M2-010 |
| Consume | `MASCOTA_INACTIVADA` | M1-005 | M2-011 |
| Consume | `TUTOR_ACTUALIZADO` | M1-003, M1-004 | M2-018 |
| Consume | `VACUNA_APLICADA` | M1-010 | M2-016 |
| Consulta REST | `S-M0-01` Consultar datos de plataforma | M0-005 | M2-001 |
| Consulta REST | `S-M1-01` Consultar paciente y tutor | M1-006 | M2-003 |
| Consulta REST | `S-M1-02` Consultar catálogo de servicios | M1-007 | M2-004 |

### Mensajería de este servicio

- Declara al arrancar el exchange común `veterinaria.events` (topic, durable) y su exchange `agenda.direct` para reintentos y DLQ.
- Publica `ALTA_REGISTRADA` con routing `agenda.alta.registrada` desde el relevo del outbox.
- Cola `agenda.atencion-finalizada` (+ `agenda.atencion-finalizada.retry.30s` y `agenda.atencion-finalizada.dlq`) enlazada a `pacientes.atencion.finalizada` — M2-010.
- Cola `agenda.mascota-inactivada` (+ `agenda.mascota-inactivada.retry.30s` y `agenda.mascota-inactivada.dlq`) enlazada a `pacientes.mascota.inactivada` — M2-011.
- Cola `agenda.tutor-actualizado` (+ `agenda.tutor-actualizado.retry.30s` y `agenda.tutor-actualizado.dlq`) enlazada a `pacientes.tutor.actualizado` — M2-018.
- Cola `agenda.vacuna-aplicada` (+ `agenda.vacuna-aplicada.retry.30s` y `agenda.vacuna-aplicada.dlq`) enlazada a `pacientes.vacuna.aplicada` — M2-016.

## Contratos REST

Los esquemas están en [contratos-integracion.md](../../docs/contratos-integracion.md). Resumen de endpoints por feature:

| Feature | Endpoint | Roles | X-Sede-Id |
|---|---|---|---|
| `M2-001` | `GET /admin/veterinarios` | ADMIN_CLINICA |  |
| `M2-001` | `PUT /admin/veterinarios/{veterinarioId}/franjas` | ADMIN_CLINICA |  |
| `M2-001` | `GET /admin/bloqueos` | ADMIN_CLINICA |  |
| `M2-001` | `POST /admin/bloqueos` | ADMIN_CLINICA |  |
| `M2-001` | `DELETE /admin/bloqueos/{bloqueoId}` | ADMIN_CLINICA |  |
| `M2-001` | `POST /admin/plataforma/sincronizar` | ADMIN_CLINICA |  |
| `M2-001` | `GET /api/veterinarios` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | Sí |
| `M2-002` | `GET /admin/jaulas` | ADMIN_CLINICA |  |
| `M2-002` | `POST /admin/jaulas` | ADMIN_CLINICA |  |
| `M2-002` | `PUT /admin/jaulas/{jaulaId}` | ADMIN_CLINICA |  |
| `M2-002` | `PATCH /admin/jaulas/{jaulaId}/estado` | ADMIN_CLINICA |  |
| `M2-002` | `GET /admin/jaulas/{jaulaId}/historial-tarifas` | ADMIN_CLINICA |  |
| `M2-002` | `GET /api/jaulas` | VETERINARIO, ADMIN_CLINICA | Sí |
| `M2-003` | `GET /api/pacientes/mascotas` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M2-003` | `GET /api/pacientes/mascotas/{mascotaId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M2-004` | `GET /api/pacientes/servicios` | RECEPCIONISTA, ADMIN_CLINICA |  |
| `M2-005` | `GET /api/disponibilidad` | RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `M2-005` | `POST /api/citas` | RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `M2-005` | `POST /api/citas/urgencias` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | Sí |
| `M2-006` | `GET /api/citas` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA | Sí |
| `M2-006` | `GET /api/citas/{citaId}` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M2-007` | `PATCH /api/citas/{citaId}/reprogramar` | RECEPCIONISTA, ADMIN_CLINICA |  |
| `M2-007` | `PATCH /api/citas/{citaId}/cancelar` | RECEPCIONISTA, ADMIN_CLINICA |  |
| `M2-007` | `GET /api/citas/{citaId}/cambios` | RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA |  |
| `M2-008` | `PATCH /api/citas/{citaId}/llegada` | RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `M2-008` | `PATCH /api/citas/{citaId}/inasistencia` | RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `M2-009` | `GET /api/sala-espera` | VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `M2-009` | `PATCH /api/citas/{citaId}/atender` | VETERINARIO | Sí |
| `M2-009` | `PATCH /api/citas/{citaId}/devolver-a-sala` | VETERINARIO | Sí |
| `M2-012` | `POST /api/hospitalizaciones` | VETERINARIO | Sí |
| `M2-013` | `GET /api/hospitalizacion/tablero` | VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA | Sí |
| `M2-013` | `GET /api/hospitalizaciones/{hospitalizacionId}` | VETERINARIO, RECEPCIONISTA, ADMIN_CLINICA |  |
| `M2-013` | `GET /api/hospitalizaciones` | VETERINARIO, ADMIN_CLINICA |  |
| `M2-014` | `POST /api/hospitalizaciones/{hospitalizacionId}/traslados` | VETERINARIO | Sí |
| `M2-015` | `GET /api/hospitalizaciones/{hospitalizacionId}/liquidacion-previa` | VETERINARIO, ADMIN_CLINICA |  |
| `M2-015` | `POST /api/hospitalizaciones/{hospitalizacionId}/alta` | VETERINARIO | Sí |

### Autorización por rol

| Rol | Features donde actúa |
|---|---|
| `ADMIN_CLINICA` | M2-001, M2-002, M2-003, M2-004, M2-005, M2-006, M2-007, M2-008, M2-009, M2-013, M2-015 |
| `RECEPCIONISTA` | M2-001, M2-003, M2-004, M2-005, M2-006, M2-007, M2-008, M2-009, M2-013 |
| `VETERINARIO` | M2-001, M2-002, M2-003, M2-005, M2-006, M2-007, M2-009, M2-012, M2-013, M2-014, M2-015 |

## Project Structure

### Documentation

```text
docs/                           # raíz del repositorio: común a los cinco módulos
├── plan-plataforma.md, contratos-integracion.md, mapa-de-features.md, diccionario.md, verificacion-coherencia.md
├── spec-template.md, plan-template.md, test-case-template.md, sdd-guide.MD
└── entorno-local/init-dbs.sql   # lo usa el docker-compose.yml de la raíz
modulo-2-agenda/docs/
└── plan-tecnico-base.md          # este archivo
modulo-2-agenda/features/
├── 001-gestionar-horarios-de-veterinarios/
├── 002-gestionar-jaulas-y-tarifas-de-estancia/
├── 003-consultar-paciente-y-tutor-m1/
├── 004-consultar-catalogo-de-servicios-m1/
├── 005-agendar-cita/
├── 006-consultar-agenda/
├── 007-reprogramar-o-cancelar-cita/
├── 008-registrar-llegada-del-paciente/
├── 009-consultar-sala-de-espera/
├── 010-marcar-cita-como-atendida/
├── 011-cancelar-citas-de-mascota-inactiva/
├── 012-registrar-ingreso-a-hospitalizacion/
├── 013-consultar-tablero-de-hospitalizacion/
├── 014-trasladar-de-jaula/
├── 015-registrar-alta-hospitalaria/
├── 016-programar-aviso-de-proxima-vacuna/
├── 017-enviar-recordatorios/
├── 018-actualizar-contacto-del-tutor/
```

### Source Code (Arquitectura Hexagonal — Puertos y Adaptadores)

```text
src/
├── main.ts
├── app.module.ts
├── domain/
│   ├── model/{horarios,citas,hospitalizacion,recordatorios,shared}/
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
| `horarios` | Franjas y bloqueos de los veterinarios; copia mínima de veterinarios, clínica y sedes tomada de M0 | M2-001 |
| `citas` | Citas, urgencias, llegada y sala de espera | M2-003, M2-004, M2-005, M2-006, M2-007, M2-008, M2-009, M2-010, M2-011 |
| `hospitalizacion` | Jaulas con su tarifa por noche, hospitalizaciones, tramos y traslados | M2-002, M2-012, M2-013, M2-014, M2-015 |
| `recordatorios` | Avisos de vacuna, envío de recordatorios y datos de contacto copiados del tutor | M2-016, M2-017, M2-018 |

### Modelo de datos

| Tabla | Contexto | La crea | Descripción |
|---|---|---|---|
| `outbox_evento` | hospitalizacion | BASE | Eventos pendientes de publicar (plataforma) |
| `evento_procesado` | citas | BASE | Inbox de eventos consumidos (plataforma) |
| `veterinario_agenda` | horarios | M2-001 | Copia mínima de cada veterinario de M0 que tiene agenda |
| `horario_franja` | horarios | M2-001 | Franjas semanales de atención |
| `bloqueo_agenda` | horarios | M2-001 | Vacaciones, permisos y otros bloqueos |
| `datos_clinica` | horarios | M2-001 | Copia de datos de la clínica (M0) para los mensajes |
| `datos_sede` | horarios | M2-001 | Copia de las sedes (M0) para validar y para los mensajes |
| `jaula` | hospitalizacion | M2-002 | Jaulas con su tarifa por noche |
| `jaula_tarifa_historial` | hospitalizacion | M2-002 | Cambios de tarifa de una jaula |
| `cita` | citas | M2-005 | Citas y urgencias |
| `cita_cambio` | citas | M2-007 | Historial de reprogramaciones, cancelaciones e inasistencias |
| `hospitalizacion` | hospitalizacion | M2-012 | Estancias |
| `tramo_hospitalizacion` | hospitalizacion | M2-012 | Tramos de una estancia (una jaula y una tarifa) |
| `aviso_vacuna` | recordatorios | M2-016 | Avisos de próxima dosis |
| `envio_recordatorio` | recordatorios | M2-017 | Un registro por mensaje enviado o intentado |

Las columnas de cada tabla están en el plan de la feature que la crea. Las tablas `BASE` las crea la Phase 2 de este plan.

#### `outbox_evento` (base)

| Columna | Tipo | Regla |
|---|---|---|
| id, evento_id, tipo_evento, routing_key, sobre, creado_en, publicado_en, intentos, ultimo_error |  | Ver plan de plataforma |

#### `evento_procesado` (base)

| Columna | Tipo | Regla |
|---|---|---|
| evento_id, tipo_evento, cola, estado, codigo_error, motivo, procesado_en |  | Ver plan de plataforma |

### Reglas transversales

Las reglas 1 a 9 de arquitectura, la comunicación entre módulos, los errores y los datos están en el plan de plataforma; aquí no se repiten.

Recurso de una sede que el usuario no puede ver (decidido el 12-dic-2026, aplicado en M2-006 a M2-009):
- Si la operación exige `X-Sede-Id`, una sede ausente o que no está en el token da `403 SEDE_NO_PERMITIDA` (guard común).
- Si la operación trabaja sobre la sede activa (por ejemplo, registrar la llegada o tomar un paciente de la sala), una cita u hospitalización de otra sede responde `404 <RECURSO>_NO_ENCONTRADA`, como si no existiera, aunque esa otra sede esté en el token. Así no se revela qué hay en sedes ajenas.
- Si la operación no lleva sede activa (por ejemplo, consultar el detalle de una cita, reprogramarla o cancelarla), se busca por clínica. Un recurso de cualquier sede del token se atiende, y uno cuya sede no está en el token da 404.

## Estrategia de Testing Base

- `test/unit`: dominio y casos de uso con puertos simulados.
- `test/contract`: servicios expuestos, clientes y eventos contra el contrato.
- `test/integration`: acceso a datos, outbox, inbox y consumidores con PostgreSQL y RabbitMQ de `docker compose`.
- `test/architecture`: reglas de capas y aislamiento por clínica.
- `test/e2e`: endpoints con Supertest.

## Phase 1: Setup (Infraestructura Compartida)

<!-- Feature BASE -->

- [x] T001 Crear la carpeta `modulo-2-agenda` dentro del repositorio (ramas `main` y `develop` del repositorio) con su `package.json`; los documentos comunes y las plantillas están en `docs/` de la raíz. Carpeta y paquete presentes. Las ramas las gestiona Jorge. Comprobado por el orquestador el 16-dic-2026: la carpeta y su `package.json` existen, y el repositorio tiene `main` y `develop` (locales y en `origin`).
- [x] T002 [P] Scaffolding NestJS 10 con la estructura de [Project Structure](#project-structure) y el frontend React + Vite en `frontend/` (puerto 5172). Estructura y manifiestos verificados, `npm run build` del backend correcto y puerto confirmado en `frontend/vite.config.ts`.
- [x] T003 [P] ESLint + Prettier, `tsconfig` estricto y scripts `start:dev`, `test`, `test:e2e`, `lint`. `tsconfig.json` y `package.json` revisados. Typecheck, lint, Prettier y Jest correctos.
- [x] T004 [P] Levantar el `docker-compose.yml` de la raíz con `docker compose up -d --wait` (PostgreSQL con las cinco bases, RabbitMQ y Mailpit) y crear `.env.example` con las variables de arriba. Verificado por el orquestador el 8-dic-2026: `docker compose up -d --wait` deja PostgreSQL, RabbitMQ y Mailpit en `Healthy` (corrida de `pruebas-reales.ps1`) y `pg_database` tiene las cinco bases (`plataforma`, `pacientes`, `agenda`, `facturacion`, `farmacia`); `.env.example` del backend y del frontend completos.

---

## Phase 2: Foundational (Prerrequisitos Bloqueantes)

**CRÍTICO**: ninguna feature empieza antes de completar esta fase.

- [x] T005 Autenticación: `JwtGuard` con Passport-JWT que valida RS256 con `PLATAFORMA_JWKS_URL` (o la clave PEM local), `@Roles()`, `RolesGuard` y `SedeGuard` (`X-Sede-Id` ∈ claim `sedes`); en desarrollo, tokens de `scripts/token-dev.ts` de M0. Verificado con `jwks.e2e-spec.ts`, `plataforma-http.e2e-spec.ts` y `token-dev.spec.ts`.
- [x] T006 Contexto de petición con `clinicaId`, `usuarioId`, `roles`, `sedes`, `zonaHoraria` y `correlacionId` (generado si no llega `X-Correlacion-Id`). Verificado con `contexto-y-filtro.spec.ts` y `plataforma-http.e2e-spec.ts`.
- [x] T007 [P] `ErrorApi` y `ExceptionFilter` global: errores de dominio tipados → 400 (datos inválidos o faltantes), 401 (sin token, token inválido o credenciales/usuario no válidos), 403 (rol o sede no permitidos), 404 (recurso inexistente en la clínica), 409 (conflicto con el estado actual, incluida `VERSION_EN_CONFLICTO`); fallas de dependencia → 424 (el módulo consultado no respondió a tiempo, respondió 5xx o su circuito está abierto); el resto → 422 `ERROR_INESPERADO`; nunca 5xx. Verificado con `contexto-y-filtro.spec.ts` y `plataforma-http.e2e-spec.ts`.
- [x] T008 [P] Prisma: `PrismaService`, `prisma/schema.prisma`, Prisma Migrate y helper de transacciones; middleware de prueba que verifica el filtro por `clinica_id`. Verificado con `sql.spec.ts`, `verificador-filtro-clinica.spec.ts` y la integración de persistencia del 8-dic-2026.
- [x] T009 Migración base con `outbox_evento`, `evento_procesado`. El orquestador la aplicó con `prisma migrate deploy` y verificó las tablas y sus restricciones con PostgreSQL 16 en `outbox-inbox-consecutivo.integracion.spec.ts` el 8-dic-2026.
- [x] T010 Outbox: adaptador de acceso a datos `OutboxRepository.agregar(sobre)` dentro de la transacción y relevo `@nestjs/schedule` cada segundo con *publisher confirms*, reintentos y registro de `ultimo_error`. El 8-dic-2026 se verificó el relevo, incluidos reintento y `ultimo_error`, en PostgreSQL 16 con un publicador simulado, y la publicación con confirmación por separado en RabbitMQ 3.13. Falta verificar el relevo conectado al broker real y su recuperación tras una caída. Cierre 3: `test/integration/mensajeria/reconexion-rabbit.integracion.spec.ts` (BASE) prueba el relevo real con PostgreSQL y RabbitMQ después de una caída del broker: una sola entrega y `publicado_en`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203).
- [x] T011 Conexión RabbitMQ con `amqplib` (reconexión, `assertExchange` de `veterinaria.events` y `agenda.direct`). `topologia-modulo.integracion.spec.ts` inicia `MensajeriaModule` con el `MODULO` real de `modulo.config.ts`, sin `AppModule`. `reconexion-rabbit.integracion.spec.ts` fuerza el cierre de la conexión desde la API de gestión y comprueba la reconexión. Marcada por el orquestador: las dos pruebas pasan con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203), y sin `programarReconexion()` la reconexión falla con «No hubo reconexión».
- [x] T012 Inbox: `ConsumidorBase` con ack manual, validación de `SobreEvento`, `evento_procesado` en la misma transacción, reintento 30 s × 5 y DLQ, más la clasificación `PROCESADO` / `RECHAZADO` / `REVISION_MANUAL`. El 8-dic-2026 se verificaron por separado la transacción y los estados en PostgreSQL 16, y el ack, el primer reintento y la DLQ en RabbitMQ 3.13 con persistencia en memoria. Falta probar el flujo con el inbox SQL y el agotamiento de los cinco reintentos en el broker real. Cerrada por el orquestador el 16-dic-2026: `actualizar-contacto-del-tutor.consumer.spec.ts` prueba con el inbox SQL y RabbitMQ reales los 5 reintentos y la DLQ con `REVISION_MANUAL` (SQLSTATE 40P01 y 40001, agenda 199 de 199).
- [x] T013 Cliente HTTP base (`@nestjs/axios` + `opossum`) que reenvía `Authorization`, `X-Modulo-Cliente: AGENDA`, `X-Correlacion-Id` y `X-Sede-Id`, y traduce fallas a `424 <MODULO>_NO_DISPONIBLE`. Verificado con `cliente-http-base.spec.ts` y la configuración de clientes M0 y M1 en `modulo.config.ts`.
- [x] T014 [P] Health checks (`@nestjs/terminus`) de base de datos y RabbitMQ; OpenAPI en `/docs`. Verificado con `app-completa.e2e-spec.ts` y `plataforma-http.e2e-spec.ts`.
- [x] T015 [P] Pruebas de arquitectura en `test/architecture/` (reglas 1 a 5 y marca `Feature MN-NNN`). Verificado con `capas.spec.ts` y `marca-y-aislamiento.spec.ts`.
- [x] T016 [P] Frontend base: SSO con M0 (`sso.ts`), barra superior con sede activa (`GET /api/sedes` de M0), cliente HTTP con `X-Sede-Id` y manejo de `ErrorApi` — verificado el 8-dic-2026: `npm ci`, `npm run build` y `npm test` del frontend (7 archivos, 35 pruebas) en verde.

**Checkpoint Base**: el servicio arranca, valida tokens de M0 (o de `token-dev`), responde `ErrorApi` y, si aplica, publica y consume eventos de prueba.

---

## Phase 3: Fase global 1 — Catálogos, datos maestros y servicios REST

- [x] T017 [M2-001 Gestionar horarios de veterinarios](../features/001-gestionar-horarios-de-veterinarios/2-technical/plan.md) M2-001 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T018 [M2-002 Gestionar jaulas y tarifas de estancia](../features/002-gestionar-jaulas-y-tarifas-de-estancia/2-technical/plan.md) (depende de M2-001) M2-002 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 17-dic-2026.
- [x] T019 [M2-003 Consultar paciente y tutor (M1)](../features/003-consultar-paciente-y-tutor-m1/2-technical/plan.md) M2-003 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T020 [M2-004 Consultar catálogo de servicios (M1)](../features/004-consultar-catalogo-de-servicios-m1/2-technical/plan.md) M2-004 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.

**Checkpoint**: Cada módulo administra sus catálogos y expone sus servicios REST.

---

## Phase 4: Fase global 2 — Flujo de consulta, receta y venta de mostrador

- [x] T021 [M2-005 Agendar cita](../features/005-agendar-cita/2-technical/plan.md) (depende de M2-001, M2-003, M2-004) M2-005 completa salvo T001, que no aplica (pendiente 18) y T039, la medición con los servicios desplegados (categoría D). Cerrada por el orquestador el 16-dic-2026.
- [x] T022 [M2-006 Consultar agenda](../features/006-consultar-agenda/2-technical/plan.md) (depende de M2-005) M2-006 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T023 [M2-007 Reprogramar o cancelar cita](../features/007-reprogramar-o-cancelar-cita/2-technical/plan.md) (depende de M2-006) M2-007 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T024 [M2-008 Registrar llegada del paciente](../features/008-registrar-llegada-del-paciente/2-technical/plan.md) (depende de M2-007) M2-008 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T025 [M2-009 Consultar sala de espera](../features/009-consultar-sala-de-espera/2-technical/plan.md) (depende de M2-008) M2-009 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T026 [M2-010 Marcar cita como atendida](../features/010-marcar-cita-como-atendida/2-technical/plan.md) (depende de M2-009) M2-010 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.

**Checkpoint**: Flujos 1, 3 y 4 de punta a punta.

---

## Phase 5: Fase global 3 — Hospitalización, recordatorios, contacto del tutor y cierre

- [x] T027 [M2-012 Registrar ingreso a hospitalización](../features/012-registrar-ingreso-a-hospitalizacion/2-technical/plan.md) (depende de M2-002, M2-003) M2-012 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T028 [M2-016 Programar aviso de próxima vacuna](../features/016-programar-aviso-de-proxima-vacuna/2-technical/plan.md) M2-016 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T029 [M2-011 Cancelar citas de mascota inactiva](../features/011-cancelar-citas-de-mascota-inactiva/2-technical/plan.md) (depende de M2-007, M2-012, M2-016) M2-011 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T030 [M2-013 Consultar tablero de hospitalización](../features/013-consultar-tablero-de-hospitalizacion/2-technical/plan.md) (depende de M2-012) M2-013 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T031 [M2-014 Trasladar de jaula](../features/014-trasladar-de-jaula/2-technical/plan.md) (depende de M2-013) M2-014 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T032 [M2-015 Registrar alta hospitalaria](../features/015-registrar-alta-hospitalaria/2-technical/plan.md) (depende de M2-014) M2-015 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T033 [M2-017 Enviar recordatorios (citas y vacunas)](../features/017-enviar-recordatorios/2-technical/plan.md) (depende de M2-001, M2-005, M2-016) M2-017 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T034 [M2-018 Actualizar contacto del tutor](../features/018-actualizar-contacto-del-tutor/2-technical/plan.md) (depende de M2-005, M2-016) M2-018 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.

**Checkpoint**: Flujos 2 y 5 de punta a punta.

---

## Dependencies & Execution Order

```mermaid
flowchart TD
  M2_001["M2-001 Gestionar horarios de veterinarios"]
  M2_002["M2-002 Gestionar jaulas y tarifas de estancia"]
  M2_001 --> M2_002
  M2_003["M2-003 Consultar paciente y tutor (M1)"]
  M2_004["M2-004 Consultar catálogo de servicios (M1)"]
  M2_005["M2-005 Agendar cita"]
  M2_001 --> M2_005
  M2_003 --> M2_005
  M2_004 --> M2_005
  M2_006["M2-006 Consultar agenda"]
  M2_005 --> M2_006
  M2_007["M2-007 Reprogramar o cancelar cita"]
  M2_006 --> M2_007
  M2_008["M2-008 Registrar llegada del paciente"]
  M2_007 --> M2_008
  M2_009["M2-009 Consultar sala de espera"]
  M2_008 --> M2_009
  M2_010["M2-010 Marcar cita como atendida"]
  M2_009 --> M2_010
  M2_011["M2-011 Cancelar citas de mascota inactiva"]
  M2_007 --> M2_011
  M2_012 --> M2_011
  M2_016 --> M2_011
  M2_012["M2-012 Registrar ingreso a hospitalización"]
  M2_002 --> M2_012
  M2_003 --> M2_012
  M2_013["M2-013 Consultar tablero de hospitalización"]
  M2_012 --> M2_013
  M2_014["M2-014 Trasladar de jaula"]
  M2_013 --> M2_014
  M2_015["M2-015 Registrar alta hospitalaria"]
  M2_014 --> M2_015
  M2_016["M2-016 Programar aviso de próxima vacuna"]
  M2_017["M2-017 Enviar recordatorios (citas y vacunas)"]
  M2_001 --> M2_017
  M2_005 --> M2_017
  M2_016 --> M2_017
  M2_018["M2-018 Actualizar contacto del tutor"]
  M2_005 --> M2_018
  M2_016 --> M2_018
```

- La Phase 1 y la Phase 2 bloquean todo.
- Dentro de cada fase global, el orden de la lista respeta las dependencias; las features sin dependencia entre sí se pueden hacer en paralelo.
- Una feature que consume un evento o un servicio de otro módulo se prueba con el ejemplo del contrato mientras ese módulo no lo tenga.

## Notes

### Tramo de cierre 3

- T011. `test/integration/mensajeria/reconexion-rabbit.integracion.spec.ts` identifica su conexión por UUID, elimina solo la cola principal de prueba y fuerza el cierre desde la API de gestión. Exige un canal nuevo, la cola redeclarada y una entrega confirmada por su enlace. Requiere `TEST_RABBITMQ_URL`. Marcada por el orquestador el 17-dic-2026.
- T010. Con `TEST_DATABASE_URL` adicional, el segundo caso agrega el evento después de la caída, ejecuta dos ciclos del relevo con PostgreSQL y RabbitMQ y exige una sola entrega, un intento y `publicado_en`. Marcada por el orquestador el 17-dic-2026.
- T011. `test/integration/mensajeria/topologia-modulo.integracion.spec.ts` elimina en el broker de pruebas cada cola principal, su `.retry.30s` y su `.dlq` antes de iniciar `MensajeriaModule`. Comprueba `veterinaria.events`, `agenda.direct`, las colas principales, sus reintentos y sus DLQ. Consulta los cuatro enlaces por grupo en la API de gestión. El programador del outbox y Prisma se sustituyen para poder ejecutar este caso solo con RabbitMQ.
- Ruptura: sin la llamada a `programarReconexion()` en `alPerderConexion()`, la espera del canal nuevo falla con «No hubo reconexión». El orquestador la corrió el 17-dic-2026 en M4 (el archivo BASE es idéntico en los 5 módulos): fallan las 2 pruebas de reconexión; restaurado con el SHA-256 igual.

- Ante un conflicto entre este plan y una spec, gana la spec; entre módulos, gana `contratos-integracion.md`.
- Tablero de casos de uso: https://claude.ai/artifact/1Sd4PqHsk299L5CtLCp6HT
