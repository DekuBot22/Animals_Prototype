# Implementation Plan: Consultar productos y existencias (M4)

**Date**: 2026-11-26  
**Spec**: [consultar_productos_y_existencias_m4.md](../1-functional/consultar_productos_y_existencias_m4.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `clinica` · **Feature**: `M1-008` · **Tipo**: Cliente REST: consulta que este módulo hace a otro módulo · **Fase global**: 1  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

Consulta a M4 los productos y lotes disponibles en la sede al registrar insumos y vacunas (M1-010) y al vincular medicamentos de una receta (M1-011), en nombre del veterinario que está usando la pantalla. — *técnico*: cliente HTTP hacia M4; reenvía el token del veterinario

- Expone 2 endpoint(s) REST propios con guard de rol y de sede.
- Consulta `S-M4-01` con un cliente HTTP con timeout de 500 ms y circuit breaker (`opossum`).

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE consultar a M4 los productos y existencias en nombre del usuario y para la sede en la que está trabajando. — *técnico*: contrato S-M4-01, reenviando el token del usuario, `X-Sede-Id`, `X-Modulo-Cliente: PACIENTES` y `X-Correlacion-Id`
- **FR-002** — El sistema DEBE limitar el tiempo de espera a M4 y dejar de consultarla por un momento cuando falla varias veces seguidas, para no dejar la pantalla esperando. — *técnico*: timeout (`FARMACIA_TIMEOUT_MS`, 500 ms) y circuit breaker
- **FR-003** — El sistema DEBE distinguir un producto que no existe de una falla de M4 (no responde a tiempo, error del servicio, red caída o respuesta mal formada). — *técnico*: producto inexistente (`404`) frente a falla de dependencia (timeout, `5xx`, red, respuesta malformada, otro `4xx`)
- **SC-001** — El 100% de las respuestas de M4 se interpreta como se acordó con M4. — *técnico*: según la tabla del contrato (prueba de contrato con stub)

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `@nestjs/axios`, `opossum`  
**Storage**: PostgreSQL 16, base `pacientes`; no crea tablas  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `pacientes` (puerto 3001)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: M4 es el dueño del precio de los productos; M1 lo copia en la línea al registrarla.  
**Scale/Scope**: 2 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/008-consultar-productos-y-existencias-m4/
├── 1-functional/consultar_productos_y_existencias_m4.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── S-M4-01-consultar-productos-y-existencias.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-008-consultar-productos-y-existencias-m4.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── clinica/
│   │       └── producto-disponible.ts
│   ├── errors/
│   │   └── producto-no-encontrado.error.ts
│   └── ports/
│       ├── in/
│       │   └── clinica/
│       │       └── consultar-productos-y-existencias-m4.use-case.ts
│       └── out/
│           └── farmacia.port.ts
├── application/
│   └── services/
│       └── clinica/
│           └── consultar-productos-y-existencias-m4.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── clinica/
    │   │           └── consultar-productos-y-existencias-m4.controller.ts
    │   └── out/
    │       └── http/
    │           └── farmacia-http.client.ts
    └── config/
        └── clinica.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── clinica/
│       └── consultar-productos-y-existencias-m4.service.spec.ts
└── contract/
    └── s-m4-01.client.contract-spec.ts
```

**Structure Decision**: Cliente de otro módulo: puerto de salida en `domain/ports/out` y adaptador HTTP en `infrastructure/adapters/out/http`; el resto del módulo usa solo el puerto. Todo archivo nuevo empieza con `// Feature M1-008`.

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/farmacia/productos` | VETERINARIO | Sí |
| `GET /api/farmacia/productos/{productoId}` | VETERINARIO | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/farmacia/productos` — Busca productos de M4 para la pantalla de atención (llama a S-M4-01)

**Roles**: `VETERINARIO` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q | query | Sí | Mín. 2 caracteres |
| categoria | query | No | `MEDICAMENTO` \| `VACUNA` \| `INSUMO` |
| pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página con los campos de S-M4-01

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 424 | `FARMACIA_NO_DISPONIBLE` | Farmacia no respondió a tiempo. Intente de nuevo en unos segundos. |

### `GET /api/farmacia/productos/{productoId}` — Producto con sus lotes de la sede

**Roles**: `VETERINARIO` · requiere `X-Sede-Id` · **Historia**: US1

**Respuesta**: 200 con los campos de S-M4-01

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en Farmacia. |
| 424 | `FARMACIA_NO_DISPONIBLE` | Farmacia no respondió a tiempo. Intente de nuevo en unos segundos. |

## Integración REST saliente

### `S-M4-01` Consultar productos y existencias (`M4-006`)

- Base: `FARMACIA_BASE_URL`; timeout `FARMACIA_TIMEOUT_MS` (500 ms); circuit breaker de 5 fallos y 30 s.
- Cabeceras: `Authorization` (token del usuario), `X-Modulo-Cliente: PACIENTES`, `X-Correlacion-Id`, `X-Sede-Id`.
- Endpoints: `GET /api/productos`, `GET /api/productos/{productoId}`.

| Respuesta del proveedor | Qué hace este módulo |
|---|---|
| 200 con cuerpo válido (importes como texto) | Usa los datos |
| 404 con `ErrorApi` estructurado | Error de negocio con el mismo código (no cuenta para el circuito) |
| Timeout, 5xx, error de red, cuerpo malformado u otro 4xx | `424 FARMACIA_NO_DISPONIBLE`; nunca un valor supuesto |
| Circuito abierto | `424 FARMACIA_NO_DISPONIBLE` sin llamar |

Contrato: [contracts/S-M4-01-consultar-productos-y-existencias.md](contracts/S-M4-01-consultar-productos-y-existencias.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `FARMACIA_NO_DISPONIBLE` | 424 | Farmacia no respondió a tiempo. Intente de nuevo en unos segundos. |
| `PRODUCTO_NO_ENCONTRADO` | 404 | El producto no existe en Farmacia. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M1-008-consultar-productos-y-existencias-m4` desde `develop` (la ejecuta el usuario)
- [x] T002 Registrar en `src/infrastructure/config/clinica.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Agregar `FARMACIA_BASE_URL` y `FARMACIA_TIMEOUT_MS` a `.env.example` y a la validación de configuración

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/clinica/`: `ProductoDisponible` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `PRODUCTO_NO_ENCONTRADO` → 404
- [x] T006 Puerto de entrada `ConsultarProductosYExistenciasM4UseCase` y puertos de salida
- [x] T007 Puerto y adaptador HTTP para `S-M4-01` con la tabla de traducción de [Integración REST saliente](#integración-rest-saliente)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — M1 consulta productos y lotes a M4 (Prioridad: P1)

**Goal**: Como módulo de pacientes, quiero consultar a M4 los productos y lotes disponibles en la sede, para registrar exactamente lo que se aplicó.

**Independent Test**: Se puede buscar un producto con una M4 simulada y verificar cómo se interpreta cada respuesta. — *técnico*: stub de M4 y traducción de cada respuesta

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Consulta exitosa»: dado M4 responde con el producto y dos lotes, cuando M1 busca el producto, entonces recibe precio base, categoría de impuesto, si es facturable y los lotes en orden FEFO (`test/contract/s-m4-01.client.contract-spec.ts`)
- [x] T009 [P] [US1] Prueba «Producto inexistente»: dado M4 responde `404 PRODUCTO_NO_ENCONTRADO`, cuando M1 consulta por id, entonces informa `PRODUCTO_NO_ENCONTRADO` sin reintentar (`test/contract/s-m4-01.client.contract-spec.ts`)
- [x] T010 [P] [US1] Prueba «M4 caído»: dado M4 no responde a tiempo, cuando M1 consulta, entonces responde `424 FARMACIA_NO_DISPONIBLE` y la pantalla permite seguir con los servicios — técnico: 500 ms (`FARMACIA_TIMEOUT_MS`) (`test/contract/s-m4-01.client.contract-spec.ts`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/clinica/consultar-productos-y-existencias-m4.service.spec.ts`)
- [x] T012 [P] [US1] Prueba de contrato del cliente de `S-M4-01` contra un stub con 200, 404, 5xx, timeout y cuerpo malformado (`test/contract/s-m4-01.client.contract-spec.ts`)

### Implementation for User Story 1

- [x] T013 [US1] `GET /api/farmacia/productos` (Busca productos de M4 para la pantalla de atención (llama a S-M4-01)): controller con `@Roles(VETERINARIO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `FARMACIA_NO_DISPONIBLE`
- [x] T014 [US1] `GET /api/farmacia/productos/{productoId}` (Producto con sus lotes de la sede): controller con `@Roles(VETERINARIO)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `PRODUCTO_NO_ENCONTRADO`, `FARMACIA_NO_DISPONIBLE`
- [x] T015 [US1] Puerto `FarmaciaPort` (dominio) y adaptador `FarmaciaHttpClient` con `@nestjs/axios`, timeout `FARMACIA_TIMEOUT_MS` y `opossum`; un único traductor de respuestas reutilizado por los endpoints de apoyo y por M1-010/M1-011
- [x] T016 [US1] Prueba de contrato del cliente contra un stub que responde exactamente los ejemplos de S-M4-01 (200, 404, 5xx, timeout, cuerpo malformado) — el contrato no trae ejemplos JSON: el stub (`test/support/farmacia-simulada.ts`) se arma con la tabla de campos y la prueba lo verifica contra ella
- [x] T017 [US1] El cliente reenvía el token del usuario y las cabeceras `X-Sede-Id`, `X-Modulo-Cliente: PACIENTES` y `X-Correlacion-Id`; solo el `404 PRODUCTO_NO_ENCONTRADO` es producto inexistente, y timeout, `5xx`, red, cuerpo malformado y cualquier otro `4xx` son `FARMACIA_NO_DISPONIBLE`

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T018 Cubrir con prueba y código: Si M4 responde con datos mal formados o con importes en un formato no admitido, se trata como si M4 no hubiera respondido a tiempo. — *técnico*: un `200` con estructura inválida o importes como número JSON se trata como `FARMACIA_NO_DISPONIBLE`
- [x] T019 Cubrir con prueba y código: M1 no guarda copia del catálogo de M4: solo copia en cada línea los datos del producto al registrarla.

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T020 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T021 Verificar NFR-001 — Resiliencia: si M4 falla varias veces seguidas, M1 deja de consultarla un momento y vuelve a probar más tarde. — *técnico*: el circuito se abre tras 5 fallos seguidos y prueba a los 30 s
- [x] T022 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T023 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-008-consultar-productos-y-existencias-m4.md` con `docs/test-case-template.md`
- [x] T024 Revisar la marca `// Feature M1-008` en todos los archivos y que `npm test` y `npm run lint` pasen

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

### Integración con otros módulos

- `S-M4-01` lo expone `M4-006` Consultar productos y existencias (repo `modulo-4-farmacia`); mientras no exista, se prueba con un stub del contrato.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
