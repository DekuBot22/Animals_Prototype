# Implementation Plan: Plataforma común de Veterinaria SaaS

**Date**: 2026-11-26
**Spec**: [diccionario.md](diccionario.md), [contratos-integracion.md](contratos-integracion.md) y las specs funcionales de cada módulo (`features/NNN-.../1-functional/`).
**Alcance**: este plan no implementa una feature. Fija las decisiones que comparten los cinco servicios (M0 a M4): stack, arquitectura, multi-clínica, autenticación, comunicación entre módulos, formato de errores, datos y pruebas. Cada módulo tiene su propio `docs/plan-tecnico-base.md` y cada feature su spec y su plan en `features/`. Todos **referencian este documento** para lo que ya queda decidido aquí.

> Este archivo vive una sola vez en `docs/` de la raíz del repositorio y vale para los cinco módulos. Se cambia solo por acuerdo de los equipos, igual que en HOSPITUA se acordaban los contratos entre módulos.

---

## Summary

Veterinaria SaaS es una plataforma para clínicas veterinarias que se contratan como suscripción. Se construye con la misma receta de HOSPITUA:

- **Un servicio por módulo**, cada uno con su base de datos, su frontend y su equipo.
- **Arquitectura hexagonal** (puertos y adaptadores) dentro de cada servicio, organizada por *bounded context*.
- **REST** para las consultas síncronas que inicia un usuario y **RabbitMQ** para avisar hechos de negocio.
- **Un núcleo compartido (M0 Plataforma)** que da de alta clínicas, sedes y usuarios y emite el único token de acceso que aceptan todos los módulos.

| Módulo | Servicio | Es dueño de | Puerto local | Base de datos |
|---|---|---|---|---|
| M0 Plataforma | `plataforma` | Clínicas, sedes, usuarios, roles y el inicio de sesión | 3000 | `plataforma` |
| M1 Pacientes e Historia Clínica | `pacientes` | Tutores, mascotas, catálogo de servicios con precio base, atenciones, vacunas, recetas e historia clínica | 3001 | `pacientes` |
| M2 Agenda y Hospitalización | `agenda` | Horarios, citas, sala de espera, recordatorios, jaulas con su tarifa y estancias | 3002 | `agenda` |
| M3 Facturación y Caja | `facturacion` | Impuestos, recargos, festivos, cargos, facturas, pagos, caja y ventas de mostrador | 3003 | `facturacion` |
| M4 Farmacia e Inventario | `farmacia` | Productos con precio base, proveedores, lotes, existencias, recetas por dispensar y órdenes de compra | 3004 | `farmacia` |

Los frontends corren en `5170` (M0) a `5174` (M4).

---

## Technical Context

Mismo stack de HOSPITUA, para que el equipo reutilice lo que ya sabe:

- **Language/Version**: TypeScript 5.x sobre Node.js 20 LTS
- **Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `amqplib`, `@nestjs/axios`, `opossum`, Passport-JWT, `@nestjs/jwt`, `jose` (solo M0, para firmar con RS256 y publicar JWKS), bcrypt (solo M0), `decimal.js`, `class-validator`, `@nestjs/swagger`, `@nestjs/terminus`, `@nestjs/schedule` (procesos con reloj)
- **Architecture**: hexagonal, una sola capa `domain/`, `application/` e `infrastructure/` por servicio, con los *bounded contexts* como subcarpetas
- **Storage**: PostgreSQL 16, una base por servicio (en local, un solo servidor con cinco bases)
- **Messaging**: RabbitMQ 3.13, `amqplib` solo en `infrastructure/` (igual que HOSPITUA: no `@nestjs/microservices`)
- **Testing**: Jest (unitarias, contrato, arquitectura e integración) y Supertest (e2e). Las pruebas con infraestructura real usan el PostgreSQL y el RabbitMQ de `docker compose` con `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL`, y se omiten si faltan. Frontend: Vitest + Testing Library
- **Frontend**: React 18 + Vite 5 + TypeScript, en `frontend/` de cada módulo, con su propio `package.json`
- **Target Platform**: contenedores Docker; Docker Compose para el entorno local
- **Project Type**: cinco servicios backend independientes, cada uno en su carpeta (`modulo-0-plataforma` … `modulo-4-farmacia`) dentro de un solo repositorio
- **API**: REST/HTTP JSON documentado con OpenAPI (`/docs` en cada servicio)
- **Version Control**: Git + GitHub, un solo repositorio para los cinco módulos (`Animals_Prototype`), GitFlow (`main`, `develop`, `feature/*`, `release/*`, `hotfix/*`)
- **Performance Goals**: consultas de pantalla p95 < 300 ms; servicios REST entre módulos p95 < 200 ms; eventos procesados en menos de 5 s en condiciones normales
- **Constraints**: ningún dato de una clínica es visible para otra; los datos clínicos cerrados son inmutables; las facturas emitidas son inmutables; numeración consecutiva sin huecos; todo consumidor de eventos es idempotente
- **Scale/Scope**: 64 features (M0: 5, M1: 15, M2: 18, M3: 14, M4: 12), ver [mapa de features](mapa-de-features.md)

### Lenguaje ubicuo en español

Los términos del [diccionario](diccionario.md) son los nombres del código: tablas, columnas, rutas, campos JSON, eventos, códigos de error y clases de dominio (`atencion`, `RegistrarAtencionClinicaUseCase`, `ATENCION_FINALIZADA`). Los identificadores no llevan tildes ni ñ (`tamano`, `anio`, `contrasena`). Los sufijos técnicos del framework quedan en inglés (`.controller.ts`, `.service.ts`, `UseCase`, `Repository`).

---

## Arquitectura de cada servicio

Igual al plan base de HOSPITUA (`src/domain`, `src/application`, `src/infrastructure`, `prisma/`, `test/`, `frontend/`). Reglas que se validan con pruebas Jest en `test/architecture/`:

1. **Dominio aislado**: `domain/` no importa NestJS, Prisma, `amqplib` ni nada de `application/` o `infrastructure/`.
2. **Aplicación solo contra puertos**: `application/` depende únicamente de `domain/`.
3. **Infraestructura implementa puertos**: controllers, consumers, acceso a datos con Prisma, clientes HTTP y publicadores viven en `infrastructure/`.
4. **Binding por token** en el `*.module.ts` de cada contexto (`infrastructure/config/`).
5. **Adaptadores de entrada sin lógica**: solo traducen HTTP o mensaje ↔ caso de uso.
6. **Autorización en dos niveles**: Guard por rol en el adaptador y, cuando la regla depende de datos (sede, autor, clínica), validación en el caso de uso.
7. **Errores de dominio tipados** traducidos a HTTP en un único `ExceptionFilter`.
8. **Cada archivo empieza con la marca `Feature MN-NNN`** (por ejemplo `// Feature M1-009`) para encontrarlos con una búsqueda, como en HOSPITUA.
9. **Puntos de extensión entre features del mismo módulo.** Si una feature necesita algo que construye una feature posterior, declara un puerto con un adaptador neutro y la feature posterior registra el adaptador real (por ejemplo, `CitasEnRangoPort` de M2-001 lo completa M2-005; las reglas y efectos de finalización de M1-009 los aportan M1-010, M1-011 y M1-012). Así cada feature se implementa y se prueba sola, en el orden del mapa, sin editar el código de otra.

---

## Multi-clínica y multisede

- **Clínica = tenant.** Toda tabla de negocio tiene `clinica_id uuid NOT NULL` y todo índice único lo incluye. El acceso a datos recibe la `clinicaId` del contexto de la petición o del sobre del evento y **siempre** filtra por ella; una prueba de integración por cada acceso a datos comprueba que no se filtran filas de otra clínica.
- **Sede.** Lo que ocurre en un lugar físico (citas, jaulas, caja, inventario, atenciones) lleva además `sede_id`. La sede activa llega en la cabecera `X-Sede-Id` y debe estar en el claim `sedes` del token; si no, `403 SEDE_NO_PERMITIDA`. Los catálogos (servicios, productos, tutores, mascotas) son de toda la clínica.
- **Zona horaria.** Cada clínica tiene una zona IANA (por defecto `America/Bogota`). Llega en el token (`zonaHoraria`) y en el sobre de cada evento. Toda regla que dependa de la hora o del día (recargo nocturno, festivos, noches de hospitalización, recordatorios) usa la hora local de la clínica, nunca la del servidor. Un proceso programado no tiene token ni sobre: cada registro que un proceso programado va a usar (la cita, el aviso de vacuna) guarda la zona horaria de la clínica al crearse, tomada del token o del sobre, y el proceso usa esa zona. «Hoy», «vencido» y «futuro» siempre se comparan con la fecha local de la clínica.
- **Plan de suscripción.** M0 guarda el plan (`BASICO`, `PRO`) y sus límites (sedes y usuarios). Los demás módulos no conocen el plan.

---

## Autenticación y autorización

### Token único emitido por M0

- `POST /auth/login` en M0 emite un JWT **RS256**. M0 publica su clave pública en `GET /.well-known/jwks.json`; cada módulo la carga al arrancar (variable `PLATAFORMA_JWKS_URL`, o `PLATAFORMA_PUBLIC_KEY_PEM` en local) y valida los tokens sin llamar a M0.
- Claims: `sub` (usuarioId), `clinicaId`, `nombre`, `roles` (lista), `sedes` (lista de sedeId), `zonaHoraria`, `tarjetaProfesional` (solo veterinarios), `exp` (60 min).
- **Mientras M0 no exista**, cada equipo usa el script `scripts/token-dev.ts` (descrito en el plan de M0-001) que firma tokens con una clave de desarrollo y los mismos claims. Así nadie queda bloqueado.

### Roles

| Rol | Quién es | Módulos donde actúa |
|---|---|---|
| `SUPERADMIN` | Operador del SaaS (sin clínica) | M0 |
| `ADMIN_CLINICA` | Administrador de una clínica | M0, M1, M2, M3, M4 |
| `RECEPCIONISTA` | Atiende tutores, agenda y recepción | M1, M2 |
| `VETERINARIO` | Atiende pacientes y hospitalizados | M1, M2 (y M4 a través de M1, con su token) |
| `CAJERO` | Factura, cobra y vende en mostrador | M3 (y M1 y M4 a través de M3, con su token) |
| `AUX_FARMACIA` | Recibe mercancía, dispensa recetas, controla inventario | M4 |

Un usuario puede tener varios roles (en una clínica pequeña la recepcionista también es cajera). Cada endpoint declara sus roles con `@Roles(...)`.

### Llamadas entre módulos

Todas las llamadas REST entre módulos ocurren **dentro de una acción de un usuario** (agendar, facturar, registrar insumos). El módulo que llama **reenvía el JWT del usuario** en `Authorization` y agrega `X-Modulo-Cliente` (por ejemplo `AGENDA`) y `X-Correlacion-Id`. El módulo que responde valida el token igual que en cualquier petición y aplica sus roles y su clínica. No hay claves compartidas por dirección porque no hay llamadas sin usuario (ver regla 3 de la sección siguiente).

---

## Comunicación entre módulos

Regla del proyecto (la misma de HOSPITUA):

- **Proactiva → cola RabbitMQ.** Un módulo avisa que ocurrió un hecho de negocio y no espera respuesta.
- **Reactiva → REST.** Un módulo necesita un dato de otro en el momento y lo consulta.

Reglas que mantienen todo coherente:

1. **Cada dato tiene un solo dueño.** Los demás lo consultan por REST o lo reciben en un evento, nunca lo escriben.
2. **El REST va en un solo sentido, sin ciclos:** M2→M1, M3→M1, M1→M4, M3→M4 y M2→M0. Lo que vuelve en sentido contrario viaja por cola.
3. **Ningún consumidor de eventos ni proceso con reloj llama por REST a otro módulo.** El evento trae todo lo necesario para reaccionar (incluido el precio base congelado y los datos de contacto del tutor).
4. **El precio lo da su dueño y viaja congelado en el evento:** servicios clínicos (M1), estancias (M2), productos (M4). M3 solo suma recargos e IVA.
5. **M3 nunca toca existencias y M4 nunca factura.**
6. **Los hechos no se rechazan:** si M4 recibe una salida de un producto sin existencia suficiente, la registra igual y genera una alerta para ajustar.

El catálogo completo de servicios REST y eventos, con sus esquemas, está en [contratos-integracion.md](contratos-integracion.md). Es la **única fuente de verdad** de la integración.

---

## Mensajería (RabbitMQ)

### Topología

- **Exchange común**: `veterinaria.events`, tipo `topic`, durable. Todos los servicios lo declaran al arrancar con los mismos parámetros (`assertExchange` es idempotente), así no importa el orden de arranque.
- **Routing key**: `<servicio-publicador>.<entidad>.<hecho>`, por ejemplo `pacientes.atencion.finalizada`.
- **Una cola por consumidor y evento**: `<servicio-consumidor>.<evento-en-kebab>`, por ejemplo `facturacion.atencion-finalizada`, durable y enlazada solo a su routing key.
- **Reintento y revisión manual** (igual que la feature 010 de HOSPITUA): cada servicio consumidor declara su exchange `<servicio>.direct`, la cola `<cola>.retry.30s` (TTL 30 s, vuelve a la cola principal) y la cola `<cola>.dlq`. Fallas transitorias: hasta 5 reintentos con `x-retry-count`; agotados, a la DLQ. Errores de datos o de negocio no recuperables: directo a la DLQ.
  - Decisión de diseño (por confirmar con el equipo): en el inbox de la base, una violación permanente de la base dentro del efecto (Prisma `P2000`, `P2003`, `P2004`, `P2011` o CHECK `23514`) va directo a `REVISION_MANUAL` con `ERROR_PERMANENTE_DE_DATOS`, sin reintentos y sin el mensaje interno en el motivo. Una violación de única (`P2002`) sí se reintenta: suele ser una carrera entre dos avisos del mismo hecho y el reintento la resuelve como reenvío. `P2003` cuenta como permanente porque ningún efecto inserta hoy filas con clave foránea hacia datos que lleguen por otro evento; si una feature lo hace, debe revisar esta regla.

### Sobre estándar (`SobreEvento<T>`)

```json
{
  "eventoId": "uuid v4",
  "tipoEvento": "ATENCION_FINALIZADA",
  "version": 1,
  "ocurridoEn": "2026-12-01T15:30:00-05:00",
  "moduloOrigen": "PACIENTES",
  "clinicaId": "uuid",
  "zonaHoraria": "America/Bogota",
  "correlacionId": "uuid",
  "datos": { }
}
```

- `version` permite evolucionar un evento sin romper a los consumidores: un cambio incompatible publica `version: 2` en paralelo hasta que todos migren.
- `datos` usa siempre importes como texto decimal (`"60000.00"`), fechas `YYYY-MM-DD` y fechas-hora ISO 8601 con offset.

### Publicación confiable (outbox)

Quien publica escribe el evento en su tabla `outbox_evento` **en la misma transacción** que el cambio de negocio. Un relevo (`@nestjs/schedule`, cada segundo) publica los pendientes con *publisher confirms* y los marca como publicados. Si RabbitMQ no está, el cambio de negocio igual se guarda y el evento sale cuando vuelve. Entrega *al menos una vez*.

| Columna | Tipo | Regla |
|---|---|---|
| `id` | uuid | PK |
| `evento_id` | uuid | Único; es el `eventoId` del sobre |
| `tipo_evento`, `routing_key` | text | |
| `sobre` | jsonb | Sobre completo |
| `creado_en` | timestamptz | `now()` |
| `publicado_en` | timestamptz | Nulo mientras está pendiente |
| `intentos`, `ultimo_error` | int, text | Diagnóstico |

### Consumo idempotente (inbox)

Quien consume registra cada `eventoId` en `evento_procesado` (`evento_id` PK, `tipo_evento`, `cola`, `estado` `PROCESADO | RECHAZADO | REVISION_MANUAL`, `codigo_error`, `motivo`, `procesado_en`) en la misma transacción que su efecto. Además, cada efecto tiene su propia clave natural única (por ejemplo `UNIQUE(clinica_id, origen, origen_id, origen_linea)` en los cargos de M3), de modo que un reenvío nunca duplica nada aunque llegue con otro `eventoId`. El ack es manual y se hace solo después de confirmar la transacción.

---

## Convenciones REST

- Rutas en español y plural: `/api/mascotas`, `/api/citas/{citaId}/llegada`. `/api/...` es la operación diaria y los servicios entre módulos; `/admin/...` es la configuración que hace `ADMIN_CLINICA` (o `SUPERADMIN` en M0). El prefijo ordena; los roles protegen.
- Cuando una pantalla necesita datos de otro módulo, su propio backend los expone con el nombre del dueño como prefijo (`/api/pacientes/mascotas` en M2, `/api/farmacia/productos` en M1 y M3) y los obtiene con su cliente REST (features de tipo cliente). El frontend nunca llama a otro módulo, salvo a M0.
- Paginación: `?pagina=1&tamanoPagina=20` (máximo 100) → `{ "items": [], "pagina": 1, "tamanoPagina": 20, "total": 0 }`.
- Importes como texto decimal con 2 decimales; porcentajes como texto con hasta 2 decimales; cantidades como texto con hasta 2 decimales.
- Concurrencia optimista: los recursos editables devuelven `version`; un `PUT` o `PATCH` la envía y, si no coincide, `409 VERSION_EN_CONFLICTO`.
- Los catálogos no se borran: se **archivan** (`archivado_en`) para no romper referencias históricas.
- Cabeceras: `Authorization`, `X-Sede-Id` (cuando la operación es de una sede), `X-Correlacion-Id` (si no llega, se genera), `X-Modulo-Cliente` (llamadas entre módulos).

### Formato estándar de error (`ErrorApi`)

```json
{
  "codigoError": "MASCOTA_NO_ENCONTRADA",
  "mensaje": "Descripción legible y accionable.",
  "fecha": "2026-12-01T15:30:00-05:00",
  "ruta": "/api/mascotas/…",
  "correlacionId": "uuid",
  "detalles": [ { "campo": "pesoKg", "problema": "Debe ser mayor que 0" } ]
}
```

Un código puede llevar campos adicionales propios. Por ejemplo, `CITAS_EN_BLOQUEO` de M2 lleva `citas` con las citas que hay que reprogramar. Cada uno va definido en el plan de su feature, nunca reemplaza un campo de esta lista, y un cliente que no lo conoce lo puede ignorar.

| HTTP | Cuándo | Códigos comunes |
|---|---|---|
| 400 | Datos inválidos o faltantes | `DATOS_INVALIDOS` (con `detalles`) y los específicos de cada feature |
| 401 | Sin token o token inválido | `NO_AUTENTICADO` |
| 403 | Rol no permitido, sede no permitida o recurso de otro autor | `PROHIBIDO`, `SEDE_NO_PERMITIDA` |
| 404 | Recurso inexistente en la clínica | `<RECURSO>_NO_ENCONTRADO` |
| 409 | Conflicto con el estado actual | `VERSION_EN_CONFLICTO` y los de cada feature |
| 424 | El módulo consultado no respondió a tiempo, respondió 5xx o el circuito está abierto | `PACIENTES_NO_DISPONIBLE`, `FARMACIA_NO_DISPONIBLE`, `PLATAFORMA_NO_DISPONIBLE` (reintentables) |
| 422 | Error inesperado (con correlación en el log) | `ERROR_INESPERADO` |

Como en HOSPITUA, **ningún endpoint responde 5xx**: el `ExceptionFilter` global captura todo.

### Resiliencia de las llamadas salientes

Timeout por defecto de 500 ms (`<MODULO>_TIMEOUT_MS`), circuit breaker con `opossum` (se abre tras 5 fallos seguidos y prueba de nuevo a los 30 s). Un `404` con `ErrorApi` estructurado es un resultado de negocio (no cuenta para el circuito); timeout, `5xx`, error de red, respuesta malformada u otro `4xx` se traducen a `424 <MODULO>_NO_DISPONIBLE`. Nunca se sustituye un dato que falta por un valor supuesto.

---

## Datos

- Cada servicio tiene su base y sus migraciones Prisma (`prisma/migrations/`). Nadie lee la base de otro módulo.
- IDs `uuid` generados por el dueño del dato. Las referencias a datos de otro módulo son columnas `uuid` sin clave foránea, acompañadas del **dato mínimo copiado** que se necesita mostrar (por ejemplo `mascota_nombre`), que se toma del evento o de la consulta en el momento.
- Columnas de auditoría en toda tabla editable: `creado_en`, `creado_por`, `actualizado_en`, `actualizado_por`, `version`. La hora la fija la base de datos (`now()`).
- Dinero: `numeric(12,2)` y `decimal.js` en el dominio, redondeo *half-up* a 2 decimales. Moneda `COP`.
- Consecutivos legibles (historia clínica, recetas, facturas, notas crédito, órdenes de compra): contador transaccional en una fila por clínica y tipo, bloqueada con `FOR UPDATE` dentro de la misma transacción (no secuencias nativas, que dejan huecos), como el consecutivo de facturas de HOSPITUA.

### Categorías de impuesto (compartidas)

Los servicios de M1, las jaulas de M2 y los productos de M4 se clasifican con uno de estos códigos. M3 define el porcentaje de cada uno por clínica (M3-001).

| Código | Uso | Porcentaje |
|---|---|---|
| `GENERAL` | Tarifa general | Lo configura la clínica |
| `REDUCIDA` | Tarifa reducida | Lo configura la clínica |
| `EXENTO` | Exento | Siempre 0 |
| `EXCLUIDO` | No causa IVA | Siempre 0 |

---

## Frontend

- Cada módulo tiene su app en `frontend/` con las pantallas de sus casos de uso, igual que HOSPITUA M3.
- **Inicio de sesión único con M0** (M0-001): la app redirige a la pantalla de login de M0 y vuelve con un código que cambia por el token. Así, al ir de la sala de espera (M2) a la atención (M1) no se vuelve a pedir la clave.
- Cada app llama solo a su propio backend y a M0 (inicio de sesión, y `GET /api/sedes` y `GET /api/clinica` de S-M0-01 para la barra superior).
- La sede activa se elige en la barra superior y viaja en `X-Sede-Id`.
- Las fechas se muestran en la zona horaria de la clínica (claim `zonaHoraria`), no en la del navegador.
- Navegación entre módulos con enlaces y parámetros (`/atenciones/nueva?mascotaId=…&citaId=…`), nunca compartiendo bases de datos.

---

## Estrategia de testing (común)

- **Unitarias** (`test/unit`): dominio y casos de uso con puertos simulados.
- **Contrato** (`test/contract`): cada servicio REST expuesto, cada cliente hacia otro módulo y cada evento publicado o consumido se prueba contra [contratos-integracion.md](contratos-integracion.md). Romper un contrato rompe la build.
- **Integración** (`test/integration`): acceso a datos con Prisma, outbox, inbox y consumers contra PostgreSQL y RabbitMQ reales.
- **Arquitectura** (`test/architecture`): reglas de dependencia entre capas y aislamiento por clínica.
- **E2E** (`test/e2e`): endpoints de punta a punta con Supertest.
- **Integración entre módulos**: los cinco flujos de [mapa-de-features.md](mapa-de-features.md#flujos-de-punta-a-punta) se prueban con los cinco servicios levantados al final de cada fase.

Cada plan de feature indica qué pruebas aplica.

---

## Entorno local

`docker-compose.yml` común en la raíz del repositorio (`docker compose up -d --wait`), con nombre de proyecto `veterinaria`:

- PostgreSQL 16 con las bases `plataforma`, `pacientes`, `agenda`, `facturacion` y `farmacia` (script `init-dbs.sql`).
- RabbitMQ 3.13 con consola en `http://localhost:15672`.
- Mailpit (`http://localhost:8025`) para ver los correos de recordatorios y órdenes de compra sin enviarlos de verdad.

Variables comunes en el `.env` de cada servicio: `DATABASE_URL`, `RABBITMQ_URL`, `PLATAFORMA_JWKS_URL` o `PLATAFORMA_PUBLIC_KEY_PEM`, `PORT`, `CORS_ORIGIN` y, según el módulo, `PACIENTES_BASE_URL`, `FARMACIA_BASE_URL`, `PLATAFORMA_BASE_URL` con su `_TIMEOUT_MS`, y `SMTP_URL`.

---

## Flujo de trabajo por feature (SDD)

1. **Spec** (`1-functional/`): qué se construye. Ya está escrita.
2. **Plan** (`2-technical/plan.md`): cómo se construye, con tareas `T001…`. Ya está escrito.
3. **Implementación**: rama `feature/MN-NNN-nombre` desde `develop`; se marcan las tareas `[x]`; cada archivo con la marca `Feature MN-NNN`.
4. **Mapa de implementación** (`3-implementation/implementacion.md`) y **caso de prueba manual** (`4-testing/TC-NNN-nombre.md`, con `docs/test-case-template.md`), igual que HOSPITUA.
5. Pull request a `develop` con las pruebas en verde.

Ante un conflicto entre un plan y su spec, gana la spec. Ante un conflicto entre dos módulos, gana [contratos-integracion.md](contratos-integracion.md), y el cambio se acuerda entre los equipos.

---

## Fases globales

<!-- FASES:INICIO (lo genera el verificador a partir de las features) -->
| Fase | Qué se construye | Resultado verificable |
|---|---|---|
| 0 | Repos, entorno local, plataforma técnica de cada servicio (auth, errores, Prisma, RabbitMQ, outbox, inbox) y M0 (M0-001 a M0-005) | Login único y token aceptado por los cinco servicios |
| 1 | Catálogos, datos maestros y servicios REST (M1-001 a M1-008, M2-001 a M2-004, M3-001 a M3-003, M4-001 a M4-006) | Cada módulo administra sus catálogos y expone sus servicios REST |
| 2 | Flujo de consulta, receta y venta de mostrador (M1-009 a M1-012, M2-005 a M2-010, M3-004, M3-006 a M3-012, M4-007 a M4-010) | Flujos 1, 3 y 4 de punta a punta |
| 3 | Hospitalización, recordatorios, contacto del tutor y cierre (M1-013 a M1-015, M2-011 a M2-018, M3-005, M3-013, M3-014, M4-011, M4-012) | Flujos 2 y 5 de punta a punta |
| 4 | Endurecimiento: observabilidad, OpenAPI publicado, pruebas de carga ligeras | Demo completa |
<!-- FASES:FIN -->

El detalle por feature y sus dependencias está en [mapa-de-features.md](mapa-de-features.md).

---

## Notes

- La regla 3 de la comunicación es la que más simplifica: como ningún consumidor llama a otro módulo, un evento nunca queda bloqueado por la caída de un tercero.
- Cada cola la declara su consumidor al arrancar. En desarrollo, un evento publicado antes de que exista su feature consumidora no llega a ninguna cola y se pierde; por eso los flujos de punta a punta se prueban al final de cada fase, cuando ya existen todas sus features (ver mapa de features).
- Escalar a futuro no requiere tocar lo existente: un módulo nuevo (reportes, guardería, portal del tutor) se suscribe a los eventos que ya existen y consume los servicios REST publicados.
- Las decisiones de este documento que no vienen de una spec (RS256, outbox, nombres en español) están justificadas aquí; cambiarlas no altera ninguna spec funcional.
