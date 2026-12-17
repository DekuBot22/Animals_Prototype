# Implementation Plan: Transmitir factura electrónica

**Date**: 2026-11-26  
**Spec**: [transmitir_factura_electronica.md](../1-functional/transmitir_factura_electronica.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `facturas` · **Feature**: `M3-013` · **Tipo**: Extensión «extend» de otro caso de uso, con pantalla · **Fase global**: 3  
**Depende de**: [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md)  

## Summary

Extiende la emisión cuando la clínica tiene facturación electrónica activa: calcula el CUFE (o el CUDE de la nota crédito) y envía el documento al proveedor tecnológico en segundo plano, con reintentos; muestra el estado (pendiente, aceptada, rechazada o fallida) y, al quedar aceptada, envía la factura al correo del adquiriente.

- Expone 3 endpoint(s) REST propios con guard de rol.
- Crea las tablas `transmision_documento`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — Cuando la facturación electrónica está activa, el sistema DEBE crear junto con la emisión una transmisión `PENDIENTE` con el CUFE de la factura (o el CUDE de la nota crédito). Cuando está inactiva, no crea ninguna transmisión y la factura muestra su estado DIAN como `NO_APLICA`, valor que se calcula al consultar y no se guarda. — *técnico*: en la misma transacción de la emisión, mediante el adaptador de `EfectoEmisionDocumento` (puerto de M3-010); sin fila en `transmision_documento` la respuesta calcula `estadoDian = NO_APLICA`, sin columna ni valor guardado
- **FR-002** — Un proceso cada minuto DEBE enviar las transmisiones pendientes al proveedor y registrar la respuesta. — *técnico*: por el puerto `ProveedorFacturaElectronica`
- **FR-003** — El sistema DEBE enviar el documento una primera vez y, si falla la comunicación, reintentar hasta 5 veces con esperas crecientes de 1, 2, 4, 8 y 16 minutos; si el quinto reintento falla, la transmisión queda `FALLIDA`. — *técnico*: `intentos` cuenta los reintentos programados (0 tras el primer envío); al fallar un envío con `intentos` < 5 se hace `intentos += 1` y `proximo_intento_en = ahora + 2^(intentos-1) min` (reintento 1: 1 min, 2: 2 min, 3: 4 min, 4: 8 min, 5: 16 min); si falla con `intentos` = 5, `estado = FALLIDA`. Máximo 6 envíos en total

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `@nestjs/schedule`, `nodemailer`  
**Storage**: PostgreSQL 16, base `facturacion`; crea `transmision_documento`; usa `factura`, `configuracion_fiscal`, `resolucion_numeracion`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5173)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: Una factura rechazada no se modifica: se anula con nota crédito y se refactura (M3-014).  
**Scale/Scope**: 3 endpoint(s) propios, 0 de servicio, 1 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/013-transmitir-factura-electronica/
├── 1-functional/transmitir_factura_electronica.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-013-transmitir-factura-electronica.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── facturas/
│   │       └── transmision.ts
│   ├── errors/
│   │   └── transmision-no-permitida.error.ts
│   └── ports/
│       ├── in/
│       │   └── facturas/
│       │       └── transmitir-factura-electronica.use-case.ts
│       └── out/
│           └── facturas/
│               └── transmision-documento.repository.port.ts
├── application/
│   └── services/
│       └── facturas/
│           └── transmitir-factura-electronica.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── facturas/
    │   │           └── transmitir-factura-electronica.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── facturas/
    │               └── prisma-transmision-documento.repository.ts
    └── config/
        └── facturas.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_transmitir_factura_electronica/
        └── migration.sql

test/
├── unit/
│   └── facturas/
│       └── transmitir-factura-electronica.service.spec.ts
├── e2e/
│   └── transmitir-factura-electronica.e2e-spec.ts
└── integration/
    └── facturas/
        └── transmitir-factura-electronica.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── facturas/
            └── components/
                └── TransmitirFacturaElectronica.tsx   # dentro de FacturarCuentaPage
```

**Structure Decision**: Extensión de M3-010: agrega endpoints y un componente a la pantalla del caso base; no modifica el código de la feature base, se conecta por sus puertos de extensión si los hay. Todo archivo nuevo empieza con `// Feature M3-013`.

## Modelo de datos

### `transmision_documento` — Envío de facturas y notas crédito al proveedor tecnológico

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| clinica_id | uuid |  |
| tipo_documento | text | `FACTURA` \| `NOTA_CREDITO` |
| documento_id | uuid | UNIQUE(tipo_documento, documento_id) |
| cufe | text | CUFE o CUDE (SHA-384) |
| contenido | jsonb | Documento enviado |
| estado | text | `PENDIENTE` \| `ACEPTADA` \| `RECHAZADA` \| `FALLIDA` |
| intentos | int | Reintentos programados; máximo 5 (el primer envío no cuenta) |
| proximo_intento_en | timestamptz |  |
| respuesta | jsonb | Mensajes del proveedor |
| aceptada_en | timestamptz |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `factura` (de M3-010), `configuracion_fiscal` (de M3-001), `resolucion_numeracion` (de M3-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/facturas/{facturaId}/transmision` | CAJERO, ADMIN_CLINICA | No |
| `POST /api/transmisiones/{transmisionId}/reintentar` | ADMIN_CLINICA | No |
| `GET /api/transmisiones` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/facturas/{facturaId}/transmision` — Estado de la transmisión

**Roles**: `CAJERO`, `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 `{ estado, cufe, intentos, proximoIntentoEn, mensajes }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `FACTURA_NO_ENCONTRADA` | La factura no existe en la clínica. |

### `POST /api/transmisiones/{transmisionId}/reintentar` — Reintenta una transmisión fallida

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

**Respuesta**: 202

| HTTP | codigoError | Cuándo |
|---|---|---|
| 409 | `TRANSMISION_NO_PERMITIDA` | El documento no tiene una transmisión fallida que reintentar. |

### `GET /api/transmisiones` — Panel de transmisiones

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| estado, desde, hasta, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página

## Reglas de procesamiento

- Proceso `@Cron('* * * * *')` que toma transmisiones `PENDIENTE` con `proximo_intento_en <= now()` (lotes de 50, `FOR UPDATE SKIP LOCKED`).
- Llama a un sistema externo, no a otro módulo, así que no contradice la regla 3 de la plataforma.
- Correo al adquiriente por SMTP (Mailpit en local).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `FACTURA_NO_ENCONTRADA` | 404 | La factura no existe en la clínica. |
| `TRANSMISION_NO_PERMITIDA` | 409 | El documento no tiene una transmisión fallida que reintentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M3-013-transmitir-factura-electronica` desde `develop` — Rama a cargo de Jorge.
- [x] T002 Migración Prisma `<fecha>_transmitir_factura_electronica` con `transmision_documento` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera) — Migración escrita a mano, con `creada_en`, el CHECK de `aceptada_en` e índice `(estado, proximo_intento_en)`. El orquestador la aplicó en PostgreSQL el 16-dic (11 migraciones) y `prisma migrate diff` desde las migraciones contra el esquema salió vacío.
- [x] T003 Registrar en `src/infrastructure/config/facturas.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/facturas/`: `Transmision` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `TRANSMISION_NO_PERMITIDA` → 409. Reutiliza `FACTURA_NO_ENCONTRADA` (M3-010)
- [x] T006 Puerto de entrada `TransmitirFacturaElectronicaUseCase` y puertos de salida (acceso a datos de `transmision_documento`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas — Acceso a datos escrito con `clinica_id` en cada sentencia; la prueba «Aislamiento» pasó contra PostgreSQL (orquestador, 16-dic).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La factura se valida con la DIAN (Prioridad: P1)

**Goal**: Como clínica, quiero que mis facturas se transmitan solas al proveedor tecnológico, para cumplir con la facturación electrónica.

**Independent Test**: Se puede emitir una factura con el simulador del proveedor y verla `ACEPTADA` con su CUFE.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Aceptada»: dado facturación electrónica activa en ambiente de pruebas, cuando se emite una factura, entonces queda `PENDIENTE` con su CUFE, el proceso la envía y pasa a `ACEPTADA`; se envía al correo del adquiriente (`test/e2e/transmitir-factura-electronica.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Rechazada»: dado el proveedor rechaza por un dato del adquiriente, cuando se transmite, entonces queda `RECHAZADA` con el mensaje; se corrige anulando y refacturando (M3-014) (`test/e2e/transmitir-factura-electronica.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Sin conexión»: dado el proveedor no responde, cuando se transmite, entonces tras el primer envío se reintenta hasta 5 veces con esperas de 1, 2, 4, 8 y 16 minutos, y si el quinto reintento falla queda `FALLIDA` (`test/e2e/transmitir-factura-electronica.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Inactiva»: dado facturación electrónica inactiva, cuando se emite una factura, entonces no se crea ninguna transmisión y la factura muestra su estado DIAN como `NO_APLICA` — técnico: el valor se calcula al consultar, sin columna ni valor guardado (`test/e2e/transmitir-factura-electronica.e2e-spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/facturas/transmitir-factura-electronica.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/facturas/transmitir-factura-electronica.repository.spec.ts`) — Las 13 pruebas pasaron contra PostgreSQL y Mailpit (orquestador, 16-dic; 129 de 129 en la integración del módulo).

### Implementation for User Story 1

- [x] T014 [US1] `GET /api/facturas/{facturaId}/transmision` (Estado de la transmisión): controller con `@Roles(CAJERO, ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `FACTURA_NO_ENCONTRADA`
- [x] T015 [US1] Servicio de dominio `CalculadoraCufe` (SHA-384, formato de importes con 2 decimales) con prueba contra un ejemplo del anexo técnico
- [x] T016 [US1] Adaptador de `EfectoEmisionDocumento` (reemplaza el neutro de M3-010): dentro de la transacción de la emisión crea la transmisión `PENDIENTE` con el CUFE o el CUDE si `facturacion_electronica_activa`, y no crea nada si está inactiva — Adaptador `EfectoTransmision` hecho y verificado con unitarias y e2e (activa, inactiva, sin clave técnica); el SQL real de `datosFactura` y `crear` pasó en la integración con PostgreSQL («Aceptada», «Inactiva», «SC-001» y «Efecto fallido»; orquestador, 16-dic).
- [x] T017 [US1] Job de transmisión: primer envío, y por cada falla de comunicación `intentos += 1` y `proximo_intento_en = ahora + 2^(intentos-1) min` mientras `intentos` <= 5 (esperas de 1, 2, 4, 8 y 16 min); si falla con `intentos` = 5 pasa a `FALLIDA`. Pruebas de los seis envíos y de la espera de cada reintento — Proceso, seis envíos, esperas de 1, 2, 4, 8 y 16 minutos, tiempo límite de 10 s y SQL de reclamo verificados con unitarias y e2e; el reclamo contra PostgreSQL real («Sin conexión», «Reintento») y el correo en Mailpit («Aceptada») pasaron en la integración (orquestador, 16-dic).
- [x] T018 [US1] Puerto `ProveedorFacturaElectronica` con `SimuladorProveedorFe` (acepta por defecto; rechaza si el documento del adquiriente termina en `000`, para probar)
- [x] T019 [US1] Componente `TransmitirFacturaElectronica` dentro de la pantalla de M3-010 (`/caja/cuentas`), visible solo cuando aplica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador reintenta transmisiones fallidas (Prioridad: P2)

**Goal**: Como administrador, quiero reintentar una transmisión fallida, para no dejar facturas sin validar.

**Independent Test**: Se puede reintentar una `FALLIDA` y verla `ACEPTADA`.

### Tests for User Story 2

- [x] T020 [P] [US2] Prueba «Reintento»: dada una transmisión `FALLIDA`, cuando se reintenta, entonces vuelve a `PENDIENTE` con los intentos en cero (`test/e2e/transmitir-factura-electronica.e2e-spec.ts`)
- [x] T021 [P] [US2] Prueba «No permitido»: dada una transmisión `ACEPTADA`, cuando se reintenta, entonces se rechaza con `TRANSMISION_NO_PERMITIDA` (`test/e2e/transmitir-factura-electronica.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T022 [US2] `POST /api/transmisiones/{transmisionId}/reintentar` (Reintenta una transmisión fallida): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `TRANSMISION_NO_PERMITIDA`
- [x] T023 [US2] `GET /api/transmisiones` (Panel de transmisiones): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T024 Cubrir con prueba y código: En local y en pruebas se usa un simulador del proveedor que acepta o rechaza según reglas configurables; el proveedor real queda para la fase 2 del módulo. — *técnico*: adaptador `SimuladorProveedorFe`
- [x] T025 Cubrir con prueba y código: El CUFE sigue la fórmula del anexo técnico de la DIAN (SHA-384 sobre número, fecha, hora, valores, impuestos, NIT del emisor, documento del adquiriente, clave técnica y ambiente).

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T026 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T027 Verificar NFR-001 — La emisión no espera al proveedor: la transmisión es asíncrona.
- [x] T028 Verificar NFR-002 — Varias instancias no envían dos veces (`FOR UPDATE SKIP LOCKED`). — Con PostgreSQL (orquestador, 16-dic) pasan los dos reclamos y los dos procesos simultáneos sin envíos dobles. Sin el plazo de 5 minutos falla «si un proceso muere tras reclamar». Se agregó la prueba «Filas bloqueadas» (`test/integration/facturas/transmitir-factura-electronica.repository.spec.ts`), que debe fallar sin `SKIP LOCKED`, y tres pruebas de la guarda de `guardar`. Con PostgreSQL (orquestador, 16-dic) pasan las 17; sin `SKIP LOCKED` falla «Filas bloqueadas», y sin la guarda de `guardar` fallan sus 3 pruebas.
- [x] T029 Medir los criterios de éxito SC-001, SC-002 con las pruebas de esta feature — SC-001 pasó con PostgreSQL (orquestador, 16-dic). SC-002 pasó con PostgreSQL (orquestador, 16-dic) (ver T028).
- [x] T030 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-013-transmitir-factura-electronica.md` con `docs/test-case-template.md`
- [x] T031 Revisar la marca `// Feature M3-013` en todos los archivos y que `npm test` y `npm run lint` pasen

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: depende de la base del módulo y de las features de las que depende esta.
- **Foundational (Phase 2)**: depende de Setup; bloquea las historias.
- **User Stories (Phase 3+)**: dependen de Foundational; se hacen en orden de prioridad.
- **Casos límite y Polish**: después de las historias.

### User Story Dependencies

- **User Story 1 (P1)**: empieza después de Foundational.
- **User Story 2 (P2)**: empieza después de Foundational; reutiliza el dominio de la historia 1 pero se prueba sola.

### Within Each User Story

- Pruebas de la historia escritas antes de su implementación.
- Dominio → puertos → caso de uso → adaptadores → controller o consumidor → pantalla.
- Historia completa y verificada antes de pasar a la siguiente.

### Dependencias con otras features

- [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md) — aporta `factura`.
- `configuracion_fiscal` la crea [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md) (dependencia indirecta).
- `resolucion_numeracion` la crea [M3-001 Configurar impuestos y facturación](../../001-configurar-impuestos-y-facturacion/1-functional/configurar_impuestos_y_facturacion.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
- Decisión de diseño (por confirmar con el equipo): un primer envío y hasta 5 reintentos con esperas de 1, 2, 4, 8 y 16 minutos; si el quinto reintento falla, la transmisión queda `FALLIDA` (seis envíos como máximo).
- Decisión de diseño (por confirmar con el equipo): si la facturación electrónica está inactiva no se crea transmisión y la factura muestra `NO_APLICA`, valor calculado cuando no hay transmisión; no se guarda en ninguna columna.

### Decisión de diseño (por confirmar con el equipo)

- **Tabla.** `transmision_documento` agrega `creada_en timestamptz NOT NULL DEFAULT now()` (para el panel y sus filtros), `proximo_intento_en` con `now()` por defecto, `contenido` y `respuesta` como `jsonb`, `UNIQUE (clinica_id, tipo_documento, documento_id)`, CHECK de `tipo_documento`, de `estado` y de `intentos BETWEEN 0 AND 5`, CHECK de que `aceptada_en` no es nulo exactamente cuando el estado es `ACEPTADA`, e índice `(estado, proximo_intento_en)` para el proceso.
- **CUFE.** Servicio de dominio puro `CalculadoraCufe`: SHA-384 en hexadecimal minúsculo de la concatenación, sin separadores, de `NumFac`, `FecFac`, `HorFac`, `ValFac`, `01` y `ValImp1`, `04` y `ValImp2`, `03` y `ValImp3`, `ValTot`, `NitOFE`, `NumAdq`, `ClTec` y `TipoAmbiente`. `NumFac` es el prefijo y el consecutivo sin separador; `FecFac` y `HorFac` (`HH:MM:SS±HH:MM`) son de `emitida_en` en la zona de la clínica; `ValFac = subtotal + total_recargos`, `ValImp1 = total_impuestos`, `ValImp2` y `ValImp3` valen `0.00`, `ValTot = total`, todos con 2 decimales; `NitOFE` es el NIT sin dígito de verificación; `NumAdq` es el documento del adquiriente; `ClTec` es la clave técnica de la resolución; `TipoAmbiente` es `1` en `PRODUCCION` y `2` en `PRUEBAS`. La prueba usa el ejemplo del anexo técnico (resultado `8bb918b1…30bcd4c3c3f156c506ed5908f9276f5bd9b4`). El CUDE de la nota crédito lo agrega M3-014: la tabla, el proceso y el reintento ya son genéricos por `tipo_documento`.
- **Efecto de emisión.** `EfectoTransmision` reemplaza al neutro en `facturas.module.ts`. Con facturación electrónica inactiva no hace nada. Activa y sin clave técnica en la resolución lanza `CONFIGURACION_FISCAL_INCOMPLETA` (409) y la emisión se revierte. Activa y con clave calcula el CUFE, inserta la transmisión `PENDIENTE` (`intentos = 0`, `proximo_intento_en = now()`, `contenido` con emisor, adquiriente, líneas, totales y CUFE) y actualiza la factura (`cufe`, `estado_dian = 'PENDIENTE'`), todo en la transacción de la emisión y sin llamar nunca al proveedor (NFR-001). Con `NOTA_CREDITO` (M3-014) calcula el CUDE y crea la transmisión de la nota crédito.
- **Proveedor.** Puerto `ProveedorFacturaElectronica.enviar(contenido)` con dos respuestas (`ACEPTADA` o `RECHAZADA`, con `mensajes`) y la falla tipada `FallaComunicacion`. `SimuladorProveedorFe` rechaza («Documento del adquiriente no válido») si el documento termina en `000`, simula que no responde si termina en `999` y acepta en los demás casos; los dos sufijos entran por el constructor.
- **Proceso.** `@Cron('* * * * *')`, solo si `TRANSMISION_FE_ACTIVA` es verdadero (por defecto `true`; las pruebas lo ponen en `false`). Reclama el lote con una sola sentencia corta (`UPDATE ... SET proximo_intento_en = now() + interval '5 minutes' WHERE id IN (... LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING ...`): si el proceso muere, la transmisión vuelve a intentarse al vencer ese plazo. Envía fuera de toda transacción, con un tiempo límite de 10 s por envío, y guarda el resultado en una transacción que actualiza la transmisión con `WHERE estado = 'PENDIENTE'` y la factura con filtro por `clinica_id`. El correo se envía después de confirmar y su falla solo se registra como advertencia.
- **Correo.** `SmtpCorreoFactura` con `nodemailer` 6.10.1 (versión de M2), con texto y HTML (número, fecha, emisor, adquiriente, líneas, totales y CUFE) y sin PDF (fase 2). Variables `SMTP_URL` (por defecto `smtp://localhost:1025`), `SMTP_REMITENTE` (por defecto `facturacion@example.test`) y `TRANSMISION_FE_ACTIVA`, solo en archivos BASE de M3 (`modulo.config.ts`, `entorno.ts`, `.env.example`, `jest-env.ts`, `e2e-env.ts`); no se replican a otros módulos.
- **Endpoints.** `GET /api/facturas/{id}/transmision` sin transmisión responde `{ estado: 'NO_APLICA', cufe: null, intentos: 0, proximoIntentoEn: null, mensajes: [] }` (valor calculado, no guardado); un id que no es UUID o que no existe en la clínica da 404 `FACTURA_NO_ENCONTRADA`. `POST /api/transmisiones/{id}/reintentar` responde 202, solo cambia `FALLIDA` a `PENDIENTE` (con `intentos = 0`, `proximo_intento_en = now()` y la factura en `PENDIENTE`) y, como el plan no define un 404, un estado distinto, un id inexistente o un id que no es UUID dan 409 `TRANSMISION_NO_PERMITIDA`. `GET /api/transmisiones` filtra por `estado` y por `desde` y `hasta` (días locales de `creada_en`, patrón de `limite-fecha.ts`; un valor inválido da 400 `DATOS_INVALIDOS`), pagina como las demás listas de M3 y ordena por `creada_en DESC` y luego `id`.
- **Pantallas.** Componente `TransmitirFacturaElectronica` dentro de `VistaFactura`, oculto con `NO_APLICA`; la hoja de la factura muestra siempre la fila «Estado DIAN» con su etiqueta legible («No aplica», «Pendiente», «Aceptada», etc.) y el CUFE solo si existe. Pantalla «Transmisiones» (`/caja/transmisiones`, `ADMIN_CLINICA`) que pide FR-005: filtros, paginación, «Reintentar» solo en las `FALLIDA` (deshabilitado mientras su petición está en curso, así un doble clic manda una sola) y recarga posterior.
- **Estado DIAN en la emisión.** La respuesta de `POST /api/facturas` trae el `estadoDian` real (la venta de mostrador no devuelve ese campo), leído en la misma transacción después de los efectos de emisión: `PENDIENTE` con la facturación electrónica activa y `NO_APLICA` con la inactiva (corrección de M3-010 hecha con M3-014).
- **Error inesperado del proveedor.** Cualquier error que no sea `FallaComunicacion` cuenta como un envío fallido (`Transmision.sinConexion(intentos, 'Error del proveedor.')`) y se registra con `advertir`, con el id de la transmisión y sin datos del adquiriente: si se relanzara, la fila no se guardaría y volvería cada 5 minutos con los mismos intentos sin llegar a `FALLIDA`.
- **`proximoIntentoEn`.** Se devuelve solo mientras la transmisión está `PENDIENTE`; en los demás estados es `null`.
- Decisión de diseño (por confirmar con el equipo): entrega al menos una vez. Si el proveedor acepta el documento y falla la confirmación local, la transmisión se reenvía al vencer el plazo de 5 minutos. En la fase 2, el CUFE o el CUDE sirven de clave de idempotencia ante el proveedor real. Si el correo falla, no se reintenta y solo queda la advertencia.
