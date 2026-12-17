# Implementation Plan: Base del M3 · Facturación y Caja

**Date**: 2026-11-26  
**Plataforma**: [plan-plataforma.md](../../docs/plan-plataforma.md) · [contratos-integracion.md](../../docs/contratos-integracion.md) · [mapa-de-features.md](../../docs/mapa-de-features.md)  
**Alcance**: base técnica del servicio `facturacion` y orden de implementación de sus 14 features. Cada feature tiene su spec y su plan en `features/`.

## Summary

M3 · Facturación y Caja es dueño de: Impuestos, recargos, festivos, cargos, facturas, pagos, caja y ventas de mostrador.

- Features: 14 (8 pantalla, 3 evento, 2 cliente, 1 extension).
- Contextos: `configuracion`, `cargos`, `facturas`, `caja`.
- Servicio en el puerto 3003, base `facturacion`, frontend en el puerto 5173.

## Technical Context

Igual al plan de plataforma (TypeScript 5 + Node 20, NestJS 10, Prisma 5, PostgreSQL 16, RabbitMQ 3.13 con `amqplib`, Jest + Supertest, React 18 + Vite).

### Variables de entorno

| Variable | Valor local | Uso |
|---|---|---|
| PORT | 3003 | Puerto HTTP |
| DATABASE_URL | postgresql://vet:vet@localhost:5432/facturacion |  |
| RABBITMQ_URL | amqp://vet:vet@localhost:5672 |  |
| CORS_ORIGIN | http://localhost:5173 |  |
| PLATAFORMA_JWKS_URL | http://localhost:3000/.well-known/jwks.json | O `PLATAFORMA_PUBLIC_KEY_PEM` en local |
| PACIENTES_BASE_URL, PACIENTES_TIMEOUT_MS | http://localhost:3001, 500 | Cliente de S-M1-01 |
| FARMACIA_BASE_URL, FARMACIA_TIMEOUT_MS | http://localhost:3004, 500 | Cliente de S-M4-01 |
| SMTP_URL | smtp://localhost:1025 | Facturas al adquiriente |
| FE_PROVEEDOR | SIMULADOR | Adaptador de factura electrónica |

## Comunicación entre módulos

### Matriz de integración

| Dirección | Contrato | Con | Feature de este módulo |
|---|---|---|---|
| Publica | `VENTA_MOSTRADOR_REGISTRADA` | M4-010 | M3-008 |
| Consume | `ALTA_REGISTRADA` | M2-015 | M3-005 |
| Consume | `ATENCION_FINALIZADA` | M1-009 | M3-004 |
| Consume | `PRODUCTOS_DISPENSADOS` | M4-009 | M3-006 |
| Consulta REST | `S-M1-01` Consultar paciente y tutor | M1-006 | M3-009 |
| Consulta REST | `S-M4-01` Consultar productos y existencias | M4-006 | M3-007 |

### Mensajería de este servicio

- Declara al arrancar el exchange común `veterinaria.events` (topic, durable) y su exchange `facturacion.direct` para reintentos y DLQ.
- Publica `VENTA_MOSTRADOR_REGISTRADA` con routing `facturacion.venta-mostrador.registrada` desde el relevo del outbox.
- Cola `facturacion.alta-registrada` (+ `facturacion.alta-registrada.retry.30s` y `facturacion.alta-registrada.dlq`) enlazada a `agenda.alta.registrada` — M3-005.
- Cola `facturacion.atencion-finalizada` (+ `facturacion.atencion-finalizada.retry.30s` y `facturacion.atencion-finalizada.dlq`) enlazada a `pacientes.atencion.finalizada` — M3-004.
- Cola `facturacion.productos-dispensados` (+ `facturacion.productos-dispensados.retry.30s` y `facturacion.productos-dispensados.dlq`) enlazada a `farmacia.productos.dispensados` — M3-006.

## Contratos REST

Los esquemas están en [contratos-integracion.md](../../docs/contratos-integracion.md). Resumen de endpoints por feature:

| Feature | Endpoint | Roles | X-Sede-Id |
|---|---|---|---|
| `M3-001` | `GET /admin/configuracion-fiscal` | ADMIN_CLINICA |  |
| `M3-001` | `PUT /admin/configuracion-fiscal` | ADMIN_CLINICA |  |
| `M3-001` | `GET /admin/impuestos` | ADMIN_CLINICA, CAJERO |  |
| `M3-001` | `POST /admin/impuestos` | ADMIN_CLINICA |  |
| `M3-001` | `GET /admin/numeraciones` | ADMIN_CLINICA |  |
| `M3-001` | `POST /admin/numeraciones` | ADMIN_CLINICA |  |
| `M3-002` | `GET /admin/recargos` | ADMIN_CLINICA |  |
| `M3-002` | `PUT /admin/recargos/{tipo}` | ADMIN_CLINICA |  |
| `M3-002` | `GET /admin/recargos/simulacion` | ADMIN_CLINICA |  |
| `M3-003` | `GET /admin/festivos` | ADMIN_CLINICA |  |
| `M3-003` | `POST /admin/festivos/cargar-colombia` | ADMIN_CLINICA |  |
| `M3-003` | `POST /admin/festivos` | ADMIN_CLINICA |  |
| `M3-003` | `DELETE /admin/festivos/{festivoId}` | ADMIN_CLINICA |  |
| `M3-007` | `GET /api/farmacia/productos` | CAJERO, ADMIN_CLINICA | Sí |
| `M3-007` | `GET /api/farmacia/productos/{productoId}` | CAJERO, ADMIN_CLINICA | Sí |
| `M3-008` | `POST /api/ventas-mostrador` | CAJERO | Sí |
| `M3-009` | `GET /api/pacientes/tutores/{tutorId}` | CAJERO, ADMIN_CLINICA |  |
| `M3-010` | `GET /api/cuentas` | CAJERO, ADMIN_CLINICA | Sí |
| `M3-010` | `GET /api/cuentas/{tutorId}` | CAJERO, ADMIN_CLINICA | Sí |
| `M3-010` | `POST /api/facturas` | CAJERO, ADMIN_CLINICA | Sí |
| `M3-010` | `GET /api/facturas` | CAJERO, ADMIN_CLINICA |  |
| `M3-010` | `GET /api/facturas/{facturaId}` | CAJERO, ADMIN_CLINICA |  |
| `M3-010` | `POST /api/cargos/{cargoId}/descarte` | ADMIN_CLINICA |  |
| `M3-011` | `POST /api/cajas/sesiones` | CAJERO | Sí |
| `M3-011` | `GET /api/cajas/sesiones/actual` | CAJERO |  |
| `M3-011` | `POST /api/cajas/sesiones/{sesionCajaId}/cierre` | CAJERO |  |
| `M3-011` | `GET /api/cajas/sesiones` | ADMIN_CLINICA |  |
| `M3-012` | `POST /api/facturas/{facturaId}/pagos` | CAJERO | Sí |
| `M3-012` | `GET /api/facturas/{facturaId}/pagos` | CAJERO, ADMIN_CLINICA |  |
| `M3-012` | `POST /api/pagos/{pagoId}/devolucion` | CAJERO | Sí |
| `M3-013` | `GET /api/facturas/{facturaId}/transmision` | CAJERO, ADMIN_CLINICA |  |
| `M3-013` | `POST /api/transmisiones/{transmisionId}/reintentar` | ADMIN_CLINICA |  |
| `M3-013` | `GET /api/transmisiones` | ADMIN_CLINICA |  |
| `M3-014` | `POST /api/facturas/{facturaId}/anulacion` | ADMIN_CLINICA | Sí |

### Autorización por rol

| Rol | Features donde actúa |
|---|---|
| `ADMIN_CLINICA` | M3-001, M3-002, M3-003, M3-007, M3-009, M3-010, M3-011, M3-012, M3-013, M3-014 |
| `CAJERO` | M3-001, M3-007, M3-008, M3-009, M3-010, M3-011, M3-012, M3-013 |

## Project Structure

### Documentation

```text
docs/                           # raíz del repositorio: común a los cinco módulos
├── plan-plataforma.md, contratos-integracion.md, mapa-de-features.md, diccionario.md, verificacion-coherencia.md
├── spec-template.md, plan-template.md, test-case-template.md, sdd-guide.MD
└── entorno-local/init-dbs.sql   # lo usa el docker-compose.yml de la raíz
modulo-3-facturacion/docs/
└── plan-tecnico-base.md          # este archivo
modulo-3-facturacion/features/
├── 001-configurar-impuestos-y-facturacion/
├── 002-configurar-recargos/
├── 003-gestionar-calendario-de-festivos/
├── 004-registrar-cargos-de-la-atencion/
├── 005-liquidar-estancia-hospitalaria/
├── 006-registrar-cargos-de-dispensacion/
├── 007-consultar-productos-y-existencias-m4/
├── 008-registrar-venta-de-mostrador/
├── 009-consultar-paciente-y-tutor-m1/
├── 010-facturar-cuenta/
├── 011-abrir-y-cerrar-caja/
├── 012-registrar-pago/
├── 013-transmitir-factura-electronica/
├── 014-anular-factura/
```

### Source Code (Arquitectura Hexagonal — Puertos y Adaptadores)

```text
src/
├── main.ts
├── app.module.ts
├── domain/
│   ├── model/{configuracion,cargos,facturas,caja,shared}/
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
| `configuracion` | Datos del emisor, numeración autorizada, tarifas de impuesto, recargos y festivos | M3-001, M3-002, M3-003 |
| `cargos` | Cargos que llegan por eventos (atenciones, estancias, dispensaciones) y cuentas pendientes por tutor | M3-004, M3-005, M3-006 |
| `facturas` | Facturas, notas crédito, cálculo de impuestos y transmisión electrónica | M3-009, M3-010, M3-013, M3-014 |
| `caja` | Sesiones de caja, pagos, devoluciones y ventas de mostrador | M3-007, M3-008, M3-011, M3-012 |

### Modelo de datos

| Tabla | Contexto | La crea | Descripción |
|---|---|---|---|
| `outbox_evento` | caja | BASE | Eventos pendientes de publicar (plataforma) |
| `evento_procesado` | cargos | BASE | Inbox de eventos consumidos (plataforma) |
| `configuracion_fiscal` | configuracion | M3-001 | Datos del emisor tal como están en el RUT |
| `tarifa_impuesto` | configuracion | M3-001 | Porcentaje de IVA por categoría y fecha de vigencia |
| `resolucion_numeracion` | configuracion | M3-001 | Numeración autorizada y su consecutivo |
| `regla_recargo` | configuracion | M3-002 | Recargos nocturno y festivo |
| `festivo` | configuracion | M3-003 | Calendario de festivos de la clínica |
| `cargo` | cargos | M3-004 | Línea cobrable pendiente o ya facturada |
| `estancia` | cargos | M3-005 | Hospitalizaciones con alta recibida |
| `factura` | facturas | M3-010 | Facturas emitidas (inmutables) |
| `factura_linea` | facturas | M3-010 | Líneas con el cálculo congelado |
| `venta_mostrador` | caja | M3-008 | Ventas de mostrador |
| `sesion_caja` | caja | M3-011 | Apertura y cierre de caja |
| `pago` | caja | M3-012 | Pagos y devoluciones |
| `transmision_documento` | facturas | M3-013 | Envío de facturas y notas crédito al proveedor tecnológico |
| `nota_credito` | facturas | M3-014 | Anulaciones de factura |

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

## Estrategia de Testing Base

- `test/unit`: dominio y casos de uso con puertos simulados.
- `test/contract`: servicios expuestos, clientes y eventos contra el contrato.
- `test/integration`: acceso a datos, outbox, inbox y consumidores con PostgreSQL y RabbitMQ de `docker compose`.
- `test/architecture`: reglas de capas y aislamiento por clínica.
- `test/e2e`: endpoints con Supertest.

## Phase 1: Setup (Infraestructura Compartida)

<!-- Feature BASE -->

- [x] T001 Crear la carpeta `modulo-3-facturacion` dentro del repositorio (ramas `main` y `develop` del repositorio) con su `package.json`; los documentos comunes y las plantillas están en `docs/` de la raíz. Carpeta y paquete presentes. Las ramas las gestiona Jorge. Comprobado por el orquestador el 16-dic-2026: la carpeta y su `package.json` existen, y el repositorio tiene `main` y `develop` (locales y en `origin`).
- [x] T002 [P] Scaffolding NestJS 10 con la estructura de [Project Structure](#project-structure) y el frontend React + Vite en `frontend/` (puerto 5173). Estructura y manifiestos verificados. Typecheck de ambos proyectos correcto y puerto confirmado en `frontend/vite.config.ts`.
- [x] T003 [P] ESLint + Prettier, `tsconfig` estricto y scripts `start:dev`, `test`, `test:e2e`, `lint`. `tsconfig.json` y scripts de `package.json` revisados. Typecheck, lint, Prettier y Jest correctos.
- [x] T004 [P] Levantar el `docker-compose.yml` de la raíz con `docker compose up -d --wait` (PostgreSQL con las cinco bases, RabbitMQ y Mailpit) y crear `.env.example` con las variables de arriba. Variables locales en los ejemplos del backend y del frontend. Verificado por el orquestador el 14-dic-2026: `docker compose up -d --wait` deja PostgreSQL, RabbitMQ y Mailpit en `Healthy` y `pg_database` tiene las cinco bases (`plataforma`, `pacientes`, `agenda`, `facturacion`, `farmacia`).

---

## Phase 2: Foundational (Prerrequisitos Bloqueantes)

**CRÍTICO**: ninguna feature empieza antes de completar esta fase.

- [x] T005 Autenticación: `JwtGuard` con Passport-JWT que valida RS256 con `PLATAFORMA_JWKS_URL` (o la clave PEM local), `@Roles()`, `RolesGuard` y `SedeGuard` (`X-Sede-Id` ∈ claim `sedes`); en desarrollo, tokens de `scripts/token-dev.ts` de M0. Verificado con `jwks.e2e-spec.ts`, `plataforma-http.e2e-spec.ts` y `token-dev.spec.ts`.
- [x] T006 Contexto de petición con `clinicaId`, `usuarioId`, `roles`, `sedes`, `zonaHoraria` y `correlacionId` (generado si no llega `X-Correlacion-Id`). Verificado con `contexto-y-filtro.spec.ts` y `plataforma-http.e2e-spec.ts`.
- [x] T007 [P] `ErrorApi` y `ExceptionFilter` global: errores de dominio tipados → 400 (datos inválidos o faltantes), 401 (sin token, token inválido o credenciales/usuario no válidos), 403 (rol o sede no permitidos), 404 (recurso inexistente en la clínica), 409 (conflicto con el estado actual, incluida `VERSION_EN_CONFLICTO`); fallas de dependencia → 424 (el módulo consultado no respondió a tiempo, respondió 5xx o su circuito está abierto); el resto → 422 `ERROR_INESPERADO`; nunca 5xx. Verificado con `contexto-y-filtro.spec.ts` y `plataforma-http.e2e-spec.ts`.
- [x] T008 [P] Prisma: `PrismaService`, `prisma/schema.prisma`, Prisma Migrate y helper de transacciones; middleware de prueba que verifica el filtro por `clinica_id`. Esquema y migración base presentes. Helper y filtro verificados con `sql.spec.ts` y `verificador-filtro-clinica.spec.ts`. La aplicación de la migración corresponde a T009.
- [x] T009 Migración base con `outbox_evento`, `evento_procesado`. El orquestador la aplicó con `prisma migrate deploy` en una base de prueba creada desde cero y verificó las tablas y sus restricciones con PostgreSQL 16 en `outbox-inbox-consecutivo.integracion.spec.ts` el 14-dic-2026 (integración de M3: 21 de 21).
- [x] T010 Outbox: adaptador de acceso a datos `OutboxRepository.agregar(sobre)` dentro de la transacción y relevo `@nestjs/schedule` cada segundo con *publisher confirms*, reintentos y registro de `ultimo_error`. `relevo-outbox.service.spec.ts` cubre reintentos y registro de errores con dobles. Falta verificar el relevo con PostgreSQL y RabbitMQ juntos y su recuperación tras una caída. Cierre 3: `test/integration/mensajeria/reconexion-rabbit.integracion.spec.ts` (BASE) prueba el relevo real con PostgreSQL y RabbitMQ después de una caída del broker: una sola entrega y `publicado_en`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (facturación 146 de 146).
- [x] T011 Conexión RabbitMQ con `amqplib` (reconexión, `assertExchange` de `veterinaria.events` y `facturacion.direct`). `topologia-modulo.integracion.spec.ts` inicia `MensajeriaModule` con el `MODULO` real de `modulo.config.ts`, sin `AppModule`. `reconexion-rabbit.integracion.spec.ts` fuerza el cierre de la conexión desde la API de gestión y comprueba la reconexión. Marcada por el orquestador: las dos pruebas pasan con `pruebas-reales.ps1` el 17-dic-2026 (facturación 146 de 146), y sin `programarReconexion()` la reconexión falla con «No hubo reconexión».
- [x] T012 Inbox: `ConsumidorBase` con ack manual, validación de `SobreEvento`, `evento_procesado` en la misma transacción, reintento 30 s × 5 y DLQ, más la clasificación `PROCESADO` / `RECHAZADO` / `REVISION_MANUAL`. `consumidor-base.spec.ts` y `procesar-evento.service.spec.ts` cubren ack, reintentos, DLQ y persistencia con dobles. Falta ejecutar el flujo con inbox SQL y agotar los cinco reintentos en el broker real. Cierre 3: `registrar-cargos-de-la-atencion.consumer.spec.ts` agota los cinco reintentos con el inbox SQL y RabbitMQ reales y termina en la DLQ con `REVISION_MANUAL`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (facturación 146 de 146); con el efecto fuera de la transacción del inbox, la prueba falla porque persisten los cargos.
- [x] T013 Cliente HTTP base (`@nestjs/axios` + `opossum`) que reenvía `Authorization`, `X-Modulo-Cliente: FACTURACION`, `X-Correlacion-Id` y `X-Sede-Id`, y traduce fallas a `424 <MODULO>_NO_DISPONIBLE`. `cliente-http-base.spec.ts` verifica cabeceras y traducción de fallas. `fabrica-clientes-http.ts` toma el origen FACTURACION y los clientes de M1 y M4 de `modulo.config.ts`.
- [x] T014 [P] Health checks (`@nestjs/terminus`) de base de datos y RabbitMQ; OpenAPI en `/docs`. Verificado con `app-completa.e2e-spec.ts` y `plataforma-http.e2e-spec.ts`.
- [x] T015 [P] Pruebas de arquitectura en `test/architecture/` (reglas 1 a 5 y marca `Feature MN-NNN`). Verificado con `capas.spec.ts` y `marca-y-aislamiento.spec.ts`.
- [x] T016 [P] Frontend base: SSO con M0 (`sso.ts`), barra superior con sede activa (`GET /api/sedes` de M0), cliente HTTP con `X-Sede-Id` y manejo de `ErrorApi`. Verificado por el orquestador el 14-dic-2026: `npm ci`, `npm run build` y `npm test` del frontend (8 archivos, 37 pruebas) en verde. Las rupturas de la clave de SSO y del aviso de inicio fallaron en Vitest y se restauraron.

**Checkpoint Base**: el servicio arranca, valida tokens de M0 (o de `token-dev`), responde `ErrorApi` y, si aplica, publica y consume eventos de prueba.

---

## Phase 3: Fase global 1 — Catálogos, datos maestros y servicios REST

- [x] T017 [M3-001 Configurar impuestos y facturación](../features/001-configurar-impuestos-y-facturacion/2-technical/plan.md) M3-001 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T018 [M3-002 Configurar recargos](../features/002-configurar-recargos/2-technical/plan.md) (depende de M3-001) M3-002 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T019 [M3-003 Gestionar calendario de festivos](../features/003-gestionar-calendario-de-festivos/2-technical/plan.md) (depende de M3-002) M3-003 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.

**Checkpoint**: Cada módulo administra sus catálogos y expone sus servicios REST.

---

## Phase 4: Fase global 2 — Flujo de consulta, receta y venta de mostrador

- [x] T020 [M3-004 Registrar cargos de la atención](../features/004-registrar-cargos-de-la-atencion/2-technical/plan.md) (depende de M3-002, M3-003) M3-004 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T021 [M3-006 Registrar cargos de dispensación](../features/006-registrar-cargos-de-dispensacion/2-technical/plan.md) (depende de M3-004) M3-006 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T022 [M3-007 Consultar productos y existencias (M4)](../features/007-consultar-productos-y-existencias-m4/2-technical/plan.md) M3-007 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T023 [M3-009 Consultar paciente y tutor (M1)](../features/009-consultar-paciente-y-tutor-m1/2-technical/plan.md) M3-009 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T024 [M3-010 Facturar cuenta](../features/010-facturar-cuenta/2-technical/plan.md) (depende de M3-001, M3-004, M3-009) M3-010 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T025 [M3-011 Abrir y cerrar caja](../features/011-abrir-y-cerrar-caja/2-technical/plan.md) M3-011 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T026 [M3-008 Registrar venta de mostrador](../features/008-registrar-venta-de-mostrador/2-technical/plan.md) (depende de M3-007, M3-010, M3-011) M3-008 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T027 [M3-012 Registrar pago](../features/012-registrar-pago/2-technical/plan.md) (depende de M3-010, M3-011) M3-012 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.

**Checkpoint**: Flujos 1, 3 y 4 de punta a punta.

---

## Phase 5: Fase global 3 — Hospitalización, recordatorios, contacto del tutor y cierre

- [x] T028 [M3-005 Liquidar estancia hospitalaria](../features/005-liquidar-estancia-hospitalaria/2-technical/plan.md) (depende de M3-004) M3-005 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T029 [M3-013 Transmitir factura electrónica](../features/013-transmitir-factura-electronica/2-technical/plan.md) (depende de M3-010) M3-013 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T030 [M3-014 Anular factura](../features/014-anular-factura/2-technical/plan.md) (depende de M3-010, M3-012) M3-014 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.

**Checkpoint**: Flujos 2 y 5 de punta a punta.

---

## Dependencies & Execution Order

```mermaid
flowchart TD
  M3_001["M3-001 Configurar impuestos y facturación"]
  M3_002["M3-002 Configurar recargos"]
  M3_001 --> M3_002
  M3_003["M3-003 Gestionar calendario de festivos"]
  M3_002 --> M3_003
  M3_004["M3-004 Registrar cargos de la atención"]
  M3_002 --> M3_004
  M3_003 --> M3_004
  M3_005["M3-005 Liquidar estancia hospitalaria"]
  M3_004 --> M3_005
  M3_006["M3-006 Registrar cargos de dispensación"]
  M3_004 --> M3_006
  M3_007["M3-007 Consultar productos y existencias (M4)"]
  M3_008["M3-008 Registrar venta de mostrador"]
  M3_007 --> M3_008
  M3_010 --> M3_008
  M3_011 --> M3_008
  M3_009["M3-009 Consultar paciente y tutor (M1)"]
  M3_010["M3-010 Facturar cuenta"]
  M3_001 --> M3_010
  M3_004 --> M3_010
  M3_009 --> M3_010
  M3_011["M3-011 Abrir y cerrar caja"]
  M3_012["M3-012 Registrar pago"]
  M3_010 --> M3_012
  M3_011 --> M3_012
  M3_013["M3-013 Transmitir factura electrónica"]
  M3_010 --> M3_013
  M3_014["M3-014 Anular factura"]
  M3_010 --> M3_014
  M3_012 --> M3_014
```

- La Phase 1 y la Phase 2 bloquean todo.
- Dentro de cada fase global, el orden de la lista respeta las dependencias; las features sin dependencia entre sí se pueden hacer en paralelo.
- Una feature que consume un evento o un servicio de otro módulo se prueba con el ejemplo del contrato mientras ese módulo no lo tenga.

## Notes

### Tramo de cierre 3

- T011. `test/integration/mensajeria/reconexion-rabbit.integracion.spec.ts` identifica su conexión por UUID, elimina solo la cola principal de prueba y fuerza el cierre desde la API de gestión. Exige un canal nuevo, la cola redeclarada y una entrega confirmada por su enlace. Requiere `TEST_RABBITMQ_URL`. Marcada por el orquestador el 17-dic-2026.
- T010. Con `TEST_DATABASE_URL` adicional, el segundo caso agrega el evento después de la caída, ejecuta dos ciclos del relevo con PostgreSQL y RabbitMQ y exige una sola entrega, un intento y `publicado_en`. Marcada por el orquestador el 17-dic-2026.
- T011. `test/integration/mensajeria/topologia-modulo.integracion.spec.ts` elimina en el broker de pruebas cada cola principal, su `.retry.30s` y su `.dlq` antes de iniciar `MensajeriaModule`. Comprueba `veterinaria.events`, `facturacion.direct`, las colas principales, sus reintentos y sus DLQ. Consulta los cuatro enlaces por grupo en la API de gestión. El programador del outbox y Prisma se sustituyen para poder ejecutar este caso solo con RabbitMQ.
- T012. `test/integration/cargos/registrar-cargos-de-la-atencion.consumer.spec.ts` provoca SQLSTATE 40001 dentro de la transacción de cargos de la atención. Reinyecta las cinco entregas desde la cola de reintento y exige `REVISION_MANUAL` y `REINTENTOS_AGOTADOS` en SQL y en la DLQ. Marcada por el orquestador el 17-dic-2026.
- Ruptura: sin la llamada a `programarReconexion()` en `alPerderConexion()`, la espera del canal nuevo falla con «No hubo reconexión». El orquestador la corrió el 17-dic-2026 en M4 (el archivo BASE es idéntico en los 5 módulos): fallan las 2 pruebas de reconexión; restaurado con el SHA-256 igual.

- Ante un conflicto entre este plan y una spec, gana la spec; entre módulos, gana `contratos-integracion.md`.
- Tablero de casos de uso: https://claude.ai/artifact/Y9NjAR2sggzUGCCxMayzzY
