# Implementation Plan: Base del M4 · Farmacia e Inventario

**Date**: 2026-11-26  
**Plataforma**: [plan-plataforma.md](../../docs/plan-plataforma.md) · [contratos-integracion.md](../../docs/contratos-integracion.md) · [mapa-de-features.md](../../docs/mapa-de-features.md)  
**Alcance**: base técnica del servicio `farmacia` y orden de implementación de sus 12 features. Cada feature tiene su spec y su plan en `features/`.

## Summary

M4 · Farmacia e Inventario es dueño de: Productos con precio base, proveedores, lotes, existencias, recetas por dispensar y órdenes de compra.

- Features: 12 (7 pantalla, 1 extension, 1 servicio, 3 evento).
- Contextos: `catalogo`, `inventario`, `dispensacion`, `compras`.
- Servicio en el puerto 3004, base `farmacia`, frontend en el puerto 5174.

## Technical Context

Igual al plan de plataforma (TypeScript 5 + Node 20, NestJS 10, Prisma 5, PostgreSQL 16, RabbitMQ 3.13 con `amqplib`, Jest + Supertest, React 18 + Vite).

### Variables de entorno

| Variable | Valor local | Uso |
|---|---|---|
| PORT | 3004 | Puerto HTTP |
| DATABASE_URL | postgresql://vet:vet@localhost:5432/farmacia |  |
| RABBITMQ_URL | amqp://vet:vet@localhost:5672 |  |
| CORS_ORIGIN | http://localhost:5174 |  |
| PLATAFORMA_JWKS_URL | http://localhost:3000/.well-known/jwks.json | O `PLATAFORMA_PUBLIC_KEY_PEM` en local |
| SMTP_URL | smtp://localhost:1025 | Órdenes de compra |

## Comunicación entre módulos

### Matriz de integración

| Dirección | Contrato | Con | Feature de este módulo |
|---|---|---|---|
| Publica | `PRODUCTOS_DISPENSADOS` | M3-006 | M4-009 |
| Consume | `ATENCION_FINALIZADA` | M1-009 | M4-007 |
| Consume | `RECETA_EMITIDA` | M1-011 | M4-008 |
| Consume | `VENTA_MOSTRADOR_REGISTRADA` | M3-008 | M4-010 |
| Expone REST | `S-M4-01` Consultar productos y existencias | M1-008, M3-007 | M4-006 |

### Mensajería de este servicio

- Declara al arrancar el exchange común `veterinaria.events` (topic, durable) y su exchange `farmacia.direct` para reintentos y DLQ.
- Publica `PRODUCTOS_DISPENSADOS` con routing `farmacia.productos.dispensados` desde el relevo del outbox.
- Cola `farmacia.atencion-finalizada` (+ `farmacia.atencion-finalizada.retry.30s` y `farmacia.atencion-finalizada.dlq`) enlazada a `pacientes.atencion.finalizada` — M4-007.
- Cola `farmacia.receta-emitida` (+ `farmacia.receta-emitida.retry.30s` y `farmacia.receta-emitida.dlq`) enlazada a `pacientes.receta.emitida` — M4-008.
- Cola `farmacia.venta-mostrador-registrada` (+ `farmacia.venta-mostrador-registrada.retry.30s` y `farmacia.venta-mostrador-registrada.dlq`) enlazada a `facturacion.venta-mostrador.registrada` — M4-010.

## Contratos REST

Los esquemas están en [contratos-integracion.md](../../docs/contratos-integracion.md). Resumen de endpoints por feature:

| Feature | Endpoint | Roles | X-Sede-Id |
|---|---|---|---|
| `M4-001` | `GET /api/proveedores` | AUX_FARMACIA, ADMIN_CLINICA |  |
| `M4-001` | `POST /admin/proveedores` | ADMIN_CLINICA |  |
| `M4-001` | `PUT /admin/proveedores/{proveedorId}` | ADMIN_CLINICA |  |
| `M4-002` | `GET /admin/productos` | ADMIN_CLINICA |  |
| `M4-002` | `POST /admin/productos` | ADMIN_CLINICA |  |
| `M4-002` | `PUT /admin/productos/{productoId}` | ADMIN_CLINICA |  |
| `M4-002` | `PATCH /admin/productos/{productoId}/archivar` | ADMIN_CLINICA |  |
| `M4-002` | `GET /admin/productos/{productoId}/historial-precios` | ADMIN_CLINICA |  |
| `M4-002` | `PUT /admin/productos/{productoId}/stock-minimo` | ADMIN_CLINICA |  |
| `M4-003` | `POST /api/entradas` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-003` | `GET /api/entradas` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-003` | `GET /api/entradas/{entradaId}` | AUX_FARMACIA, ADMIN_CLINICA |  |
| `M4-004` | `GET /api/existencias` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-004` | `GET /api/kardex` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-005` | `POST /api/ajustes` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-006` | `GET /api/productos` | VETERINARIO, CAJERO, AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-006` | `GET /api/productos/{productoId}` | VETERINARIO, CAJERO, AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-009` | `GET /api/recetas-por-dispensar` | AUX_FARMACIA, ADMIN_CLINICA |  |
| `M4-009` | `GET /api/recetas-por-dispensar/{recetaId}` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-009` | `POST /api/recetas-por-dispensar/{recetaId}/dispensaciones` | AUX_FARMACIA | Sí |
| `M4-011` | `GET /api/alertas` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-011` | `GET /api/alertas/resumen` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-011` | `GET /admin/configuracion-alertas` | ADMIN_CLINICA |  |
| `M4-011` | `PUT /admin/configuracion-alertas` | ADMIN_CLINICA |  |
| `M4-012` | `GET /api/ordenes-compra/sugerencia` | ADMIN_CLINICA |  |
| `M4-012` | `POST /api/ordenes-compra` | ADMIN_CLINICA |  |
| `M4-012` | `PUT /api/ordenes-compra/{ordenId}` | ADMIN_CLINICA |  |
| `M4-012` | `POST /api/ordenes-compra/{ordenId}/envio` | ADMIN_CLINICA |  |
| `M4-012` | `POST /api/ordenes-compra/{ordenId}/cancelacion` | ADMIN_CLINICA |  |
| `M4-012` | `POST /api/ordenes-compra/{ordenId}/recepciones` | AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `M4-012` | `GET /api/ordenes-compra` | ADMIN_CLINICA, AUX_FARMACIA |  |

### Autorización por rol

| Rol | Features donde actúa |
|---|---|
| `ADMIN_CLINICA` | M4-001, M4-002, M4-003, M4-004, M4-005, M4-006, M4-009, M4-011, M4-012 |
| `AUX_FARMACIA` | M4-001, M4-003, M4-004, M4-005, M4-006, M4-009, M4-011, M4-012 |
| `CAJERO` | M4-006 |
| `VETERINARIO` | M4-006 |

## Project Structure

### Documentation

```text
docs/                           # raíz del repositorio: común a los cinco módulos
├── plan-plataforma.md, contratos-integracion.md, mapa-de-features.md, diccionario.md, verificacion-coherencia.md
├── spec-template.md, plan-template.md, test-case-template.md, sdd-guide.MD
└── entorno-local/init-dbs.sql   # lo usa el docker-compose.yml de la raíz
modulo-4-farmacia/docs/
└── plan-tecnico-base.md          # este archivo
modulo-4-farmacia/features/
├── 001-gestionar-proveedores/
├── 002-gestionar-productos/
├── 003-registrar-entrada-de-mercancia/
├── 004-consultar-existencias-y-kardex/
├── 005-registrar-ajuste-de-inventario/
├── 006-consultar-productos-y-existencias/
├── 007-descontar-insumos-aplicados/
├── 008-registrar-receta-por-dispensar/
├── 009-dispensar-receta/
├── 010-descontar-productos-vendidos/
├── 011-consultar-alertas-de-stock-y-vencimiento/
├── 012-generar-orden-de-compra/
```

### Source Code (Arquitectura Hexagonal — Puertos y Adaptadores)

```text
src/
├── main.ts
├── app.module.ts
├── domain/
│   ├── model/{catalogo,inventario,dispensacion,compras,shared}/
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
| `catalogo` | Proveedores y productos con su precio base, su categoría de impuesto y su stock mínimo por sede | M4-001, M4-002 |
| `inventario` | Lotes, existencias, kardex, entradas, ajustes, salidas por eventos y alertas | M4-003, M4-004, M4-005, M4-006, M4-007, M4-010, M4-011 |
| `dispensacion` | Recetas por dispensar y dispensaciones | M4-008, M4-009 |
| `compras` | Órdenes de compra a proveedores y su recepción | M4-012 |

### Modelo de datos

| Tabla | Contexto | La crea | Descripción |
|---|---|---|---|
| `outbox_evento` | dispensacion | BASE | Eventos pendientes de publicar (plataforma) |
| `evento_procesado` | inventario | BASE | Inbox de eventos consumidos (plataforma) |
| `contador_consecutivo` | compras | BASE | Consecutivos legibles por clínica |
| `proveedor` | catalogo | M4-001 | Proveedores de insumos |
| `producto` | catalogo | M4-002 | Productos de farmacia y tienda |
| `producto_sede` | catalogo | M4-002 | Stock mínimo por sede |
| `producto_precio_historial` | catalogo | M4-002 | Cambios de precio |
| `lote` | inventario | M4-003 | Existencia por producto, sede y lote |
| `movimiento_inventario` | inventario | M4-003 | Kardex: cada entrada y salida (solo inserción) |
| `entrada_mercancia` | inventario | M4-003 | Recepciones de mercancía |
| `entrada_item` | inventario | M4-003 | Ítems recibidos |
| `ajuste_inventario` | inventario | M4-005 | Ajustes con su motivo |
| `receta_por_dispensar` | dispensacion | M4-008 | Recetas recibidas de M1 |
| `receta_item_por_dispensar` | dispensacion | M4-008 | Ítems de la receta |
| `dispensacion` | dispensacion | M4-009 | Entregas de farmacia |
| `dispensacion_item` | dispensacion | M4-009 | Producto y lote entregados |
| `configuracion_alertas` | inventario | M4-011 | Parámetros de las alertas |
| `orden_compra` | compras | M4-012 | Órdenes de compra |
| `orden_compra_item` | compras | M4-012 | Ítems de la orden |

Las columnas de cada tabla están en el plan de la feature que la crea. Las tablas `BASE` las crea la Phase 2 de este plan.

#### `outbox_evento` (base)

| Columna | Tipo | Regla |
|---|---|---|
| id, evento_id, tipo_evento, routing_key, sobre, creado_en, publicado_en, intentos, ultimo_error |  | Ver plan de plataforma |

#### `evento_procesado` (base)

| Columna | Tipo | Regla |
|---|---|---|
| evento_id, tipo_evento, cola, estado, codigo_error, motivo, procesado_en |  | Ver plan de plataforma |

#### `contador_consecutivo` (base)

| Columna | Tipo | Regla |
|---|---|---|
| clinica_id | uuid | PK compuesta |
| tipo | text | PK compuesta: `ORDEN_COMPRA` |
| ultimo_valor | integer | Se bloquea con FOR UPDATE |
| actualizado_en | timestamptz | Momento del último consecutivo |

### Reglas transversales

Las reglas 1 a 9 de arquitectura, la comunicación entre módulos, los errores y los datos están en el plan de plataforma; aquí no se repiten.

## Estrategia de Testing Base

- `test/unit`: dominio y casos de uso con puertos simulados.
- `test/contract`: servicios expuestos, clientes y eventos contra el contrato.
- `test/integration`: acceso a datos, outbox, inbox y consumidores con PostgreSQL y RabbitMQ de `docker compose`.
- `test/architecture`: reglas de capas y aislamiento por clínica.
- `test/e2e`: endpoints con Supertest.

## Phase 1: Setup (Infraestructura Compartida)

- [x] T001 Crear la carpeta `modulo-4-farmacia` dentro del repositorio (ramas `main` y `develop` del repositorio) con su `package.json`; los documentos comunes y las plantillas están en `docs/` de la raíz (la ejecuta el usuario) Comprobado por el orquestador el 16-dic-2026: la carpeta y su `package.json` existen, y el repositorio tiene `main` y `develop` (locales y en `origin`).
- [x] T002 [P] Scaffolding NestJS 10 con la estructura de [Project Structure](#project-structure) y el frontend React + Vite en `frontend/` (puerto 5174)
- [x] T003 [P] ESLint + Prettier, `tsconfig` estricto y scripts `start:dev`, `test`, `test:e2e`, `lint`
- [x] T004 [P] Levantar el `docker-compose.yml` de la raíz con `docker compose up -d --wait` (PostgreSQL con las cinco bases, RabbitMQ y Mailpit) y crear `.env.example` con las variables de arriba (la ejecuta el usuario) Cerrada por el orquestador el 16-dic-2026: `pruebas-reales.ps1` levanta `docker compose up -d --wait` y crea las bases; `.env.example` existe en los cinco módulos.

---

## Phase 2: Foundational (Prerrequisitos Bloqueantes)

**CRÍTICO**: ninguna feature empieza antes de completar esta fase.

- [x] T005 Autenticación: `JwtGuard` con Passport-JWT que valida RS256 con `PLATAFORMA_JWKS_URL` (o la clave PEM local), `@Roles()`, `RolesGuard` y `SedeGuard` (`X-Sede-Id` ∈ claim `sedes`); en desarrollo, tokens de `scripts/token-dev.ts` de M0
- [x] T006 Contexto de petición con `clinicaId`, `usuarioId`, `roles`, `sedes`, `zonaHoraria` y `correlacionId` (generado si no llega `X-Correlacion-Id`)
- [x] T007 [P] `ErrorApi` y `ExceptionFilter` global: errores de dominio tipados → 400 (datos inválidos o faltantes), 401 (sin token, token inválido o credenciales/usuario no válidos), 403 (rol o sede no permitidos), 404 (recurso inexistente en la clínica), 409 (conflicto con el estado actual, incluida `VERSION_EN_CONFLICTO`); fallas de dependencia → 424 (el módulo consultado no respondió a tiempo, respondió 5xx o su circuito está abierto); el resto → 422 `ERROR_INESPERADO`; nunca 5xx
- [x] T008 [P] Prisma: `PrismaService`, `prisma/schema.prisma`, Prisma Migrate y helper de transacciones; middleware de prueba que verifica el filtro por `clinica_id`
- [x] T009 Migración base con `outbox_evento`, `evento_procesado`, `contador_consecutivo`. Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/persistencia/outbox-inbox-consecutivo.integracion.spec.ts` («evento_id es único: el mismo sobre no entra dos veces», «la restricción de la base rechaza un estado inventado», «numera desde 1 por clínica y tipo, sin mezclar»).
- [x] T010 Outbox: adaptador de acceso a datos `OutboxRepository.agregar(sobre)` dentro de la transacción y relevo `@nestjs/schedule` cada segundo con *publisher confirms*, reintentos y registro de `ultimo_error`. Verificado con PostgreSQL 16 real el 8-dic-2026 el relevo, reintento y `ultimo_error` en `test/integration/persistencia/outbox-inbox-consecutivo.integracion.spec.ts` con un publicador simulado. `test/integration/mensajeria/rabbit.integracion.spec.ts` verificó por separado la publicación con confirmación con RabbitMQ 3.13 real el 8-dic-2026. Falta probar el relevo conectado al broker real, incluida su recuperación tras una falla. Cierre 3: `test/integration/mensajeria/reconexion-rabbit.integracion.spec.ts` (BASE) prueba el relevo real con PostgreSQL y RabbitMQ después de una caída del broker: una sola entrega y `publicado_en`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (farmacia 125 de 125).
- [x] T011 Conexión RabbitMQ con `amqplib` (reconexión, `assertExchange` de `veterinaria.events` y `farmacia.direct`). `topologia-modulo.integracion.spec.ts` inicia `MensajeriaModule` con el `MODULO` real de `modulo.config.ts`, sin `AppModule`. `reconexion-rabbit.integracion.spec.ts` fuerza el cierre de la conexión desde la API de gestión y comprueba la reconexión. Marcada por el orquestador: las dos pruebas pasan con `pruebas-reales.ps1` el 17-dic-2026 (farmacia 125 de 125), y sin `programarReconexion()` la reconexión falla con «No hubo reconexión».
- [x] T012 Inbox: `ConsumidorBase` con ack manual, validación de `SobreEvento`, `evento_procesado` en la misma transacción, reintento 30 s × 5 y DLQ, más la clasificación `PROCESADO` / `RECHAZADO` / `REVISION_MANUAL`. `test/integration/persistencia/outbox-inbox-consecutivo.integracion.spec.ts` verificó con PostgreSQL 16 real el 8-dic-2026 la transacción del inbox y sus estados. `test/integration/mensajeria/rabbit.integracion.spec.ts` verificó el ack, el primer reintento y la DLQ con RabbitMQ 3.13 real el 8-dic-2026, usando persistencia en memoria. Falta probar la ruta completa con el inbox SQL y el agotamiento de los cinco reintentos. Cierre 3: `consumidores-farmacia.integracion.spec.ts` agota los cinco reintentos de cada uno de los tres consumidores con el inbox SQL y RabbitMQ reales y termina en la DLQ con `REVISION_MANUAL`. Marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (farmacia 125 de 125); con el efecto fuera de la transacción del inbox, fallan las 3 variantes porque el efecto queda guardado.
- [x] T013 [P] Health checks (`@nestjs/terminus`) de base de datos y RabbitMQ; OpenAPI en `/docs`
- [x] T014 [P] Pruebas de arquitectura en `test/architecture/` (reglas 1 a 5 y marca `Feature MN-NNN`)
- [x] T015 [P] Frontend base: SSO con M0 (`sso.ts`), barra superior con sede activa (`GET /api/sedes` de M0), cliente HTTP con `X-Sede-Id` y manejo de `ErrorApi`

**Checkpoint Base**: el servicio arranca, valida tokens de M0 (o de `token-dev`), responde `ErrorApi` y, si aplica, publica y consume eventos de prueba.

---

## Phase 3: Fase global 1 — Catálogos, datos maestros y servicios REST

- [x] T016 [M4-001 Gestionar proveedores](../features/001-gestionar-proveedores/2-technical/plan.md) M4-001 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T017 [M4-002 Gestionar productos](../features/002-gestionar-productos/2-technical/plan.md) (depende de M4-001) M4-002 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T018 [M4-003 Registrar entrada de mercancía](../features/003-registrar-entrada-de-mercancia/2-technical/plan.md) (depende de M4-001, M4-002) M4-003 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T019 [M4-004 Consultar existencias y kardex](../features/004-consultar-existencias-y-kardex/2-technical/plan.md) (depende de M4-003) M4-004 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T020 [M4-005 Registrar ajuste de inventario](../features/005-registrar-ajuste-de-inventario/2-technical/plan.md) (depende de M4-004) M4-005 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T021 [M4-006 Consultar productos y existencias](../features/006-consultar-productos-y-existencias/2-technical/plan.md) (depende de M4-004) M4-006 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.

**Checkpoint**: Cada módulo administra sus catálogos y expone sus servicios REST.

---

## Phase 4: Fase global 2 — Flujo de consulta, receta y venta de mostrador

- [x] T022 [M4-007 Descontar insumos aplicados](../features/007-descontar-insumos-aplicados/2-technical/plan.md) (depende de M4-003) M4-007 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 17-dic-2026.
- [x] T023 [M4-008 Registrar receta por dispensar](../features/008-registrar-receta-por-dispensar/2-technical/plan.md) M4-008 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 17-dic-2026.
- [x] T024 [M4-009 Dispensar receta](../features/009-dispensar-receta/2-technical/plan.md) (depende de M4-008, M4-003) M4-009 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T025 [M4-010 Descontar productos vendidos](../features/010-descontar-productos-vendidos/2-technical/plan.md) (depende de M4-009) M4-010 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 17-dic-2026.

**Checkpoint**: Flujos 1, 3 y 4 de punta a punta.

---

## Phase 5: Fase global 3 — Hospitalización, recordatorios, contacto del tutor y cierre

- [x] T026 [M4-011 Consultar alertas de stock y vencimiento](../features/011-consultar-alertas-de-stock-y-vencimiento/2-technical/plan.md) (depende de M4-004, M4-002) M4-011 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 16-dic-2026.
- [x] T027 [M4-012 Generar orden de compra](../features/012-generar-orden-de-compra/2-technical/plan.md) (depende de M4-003, M4-011) M4-012 completa salvo T001, que no aplica (pendiente 18). Cerrada por el orquestador el 17-dic-2026.

**Checkpoint**: Flujos 2 y 5 de punta a punta.

---

## Dependencies & Execution Order

```mermaid
flowchart TD
  M4_001["M4-001 Gestionar proveedores"]
  M4_002["M4-002 Gestionar productos"]
  M4_001 --> M4_002
  M4_003["M4-003 Registrar entrada de mercancía"]
  M4_001 --> M4_003
  M4_002 --> M4_003
  M4_004["M4-004 Consultar existencias y kardex"]
  M4_003 --> M4_004
  M4_005["M4-005 Registrar ajuste de inventario"]
  M4_004 --> M4_005
  M4_006["M4-006 Consultar productos y existencias"]
  M4_004 --> M4_006
  M4_007["M4-007 Descontar insumos aplicados"]
  M4_003 --> M4_007
  M4_008["M4-008 Registrar receta por dispensar"]
  M4_009["M4-009 Dispensar receta"]
  M4_008 --> M4_009
  M4_003 --> M4_009
  M4_010["M4-010 Descontar productos vendidos"]
  M4_009 --> M4_010
  M4_011["M4-011 Consultar alertas de stock y vencimiento"]
  M4_004 --> M4_011
  M4_002 --> M4_011
  M4_012["M4-012 Generar orden de compra"]
  M4_003 --> M4_012
  M4_011 --> M4_012
```

- La Phase 1 y la Phase 2 bloquean todo.
- Dentro de cada fase global, el orden de la lista respeta las dependencias; las features sin dependencia entre sí se pueden hacer en paralelo.
- Una feature que consume un evento o un servicio de otro módulo se prueba con el ejemplo del contrato mientras ese módulo no lo tenga.

## Notes

### Tramo de cierre 3

- T011. `test/integration/mensajeria/reconexion-rabbit.integracion.spec.ts` identifica su conexión por UUID, elimina solo la cola principal de prueba y fuerza el cierre desde la API de gestión. Exige un canal nuevo, la cola redeclarada y una entrega confirmada por su enlace. Requiere `TEST_RABBITMQ_URL`. Marcada por el orquestador el 17-dic-2026.
- T010. Con `TEST_DATABASE_URL` adicional, el segundo caso agrega el evento después de la caída, ejecuta dos ciclos del relevo con PostgreSQL y RabbitMQ y exige una sola entrega, un intento y `publicado_en`. Marcada por el orquestador el 17-dic-2026.
- T011. `test/integration/mensajeria/topologia-modulo.integracion.spec.ts` elimina en el broker de pruebas cada cola principal, su `.retry.30s` y su `.dlq` antes de iniciar `MensajeriaModule`. Comprueba `veterinaria.events`, `farmacia.direct`, las colas principales, sus reintentos y sus DLQ. Consulta los cuatro enlaces por grupo en la API de gestión. El programador del outbox y Prisma se sustituyen para poder ejecutar este caso solo con RabbitMQ.
- T012. `test/integration/mensajeria/consumidores-farmacia.integracion.spec.ts` provoca SQLSTATE 40001 dentro de la transacción de cada uno de los tres consumidores. Reinyecta las cinco entregas desde la cola de reintento y exige `REVISION_MANUAL` y `REINTENTOS_AGOTADOS` en SQL y en la DLQ. Marcada por el orquestador el 17-dic-2026.
- Ruptura: sin la llamada a `programarReconexion()` en `alPerderConexion()`, la espera del canal nuevo falla con «No hubo reconexión». El orquestador la corrió el 17-dic-2026 en este módulo: fallan las 2 pruebas de reconexión; restaurado con el SHA-256 igual.

- Ante un conflicto entre este plan y una spec, gana la spec; entre módulos, gana `contratos-integracion.md`.
- Tablero de casos de uso: https://claude.ai/artifact/3oLirqVY4NwvYSt8L9adQY
