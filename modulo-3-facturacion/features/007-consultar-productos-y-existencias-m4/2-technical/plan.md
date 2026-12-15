<!-- Feature M3-007 -->
# Implementation Plan: Consultar productos y existencias (M4)

**Date**: 2026-11-26  
**Spec**: [consultar_productos_y_existencias_m4.md](../1-functional/consultar_productos_y_existencias_m4.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `caja` · **Feature**: `M3-007` · **Tipo**: Cliente REST: consulta que este módulo hace a otro módulo · **Fase global**: 2  
**Depende de**: solo la base del módulo (Phase 1 y 2 de `plan-tecnico-base.md`)  

## Summary

Consulta que hace M3 a M4 (S-M4-01) para buscar productos, su precio base, su categoría de impuesto, si requieren receta y su existencia en la sede, al registrar una venta de mostrador.

- Expone 2 endpoint(s) REST propios con guard de rol y de sede.
- Consulta `S-M4-01` con un cliente HTTP con timeout de 500 ms y circuit breaker (`opossum`).

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-001** — El sistema DEBE consultar a M4 (S-M4-01) en nombre del usuario y de la sede activa, con espera limitada y protección ante caídas repetidas. — *técnico*: reenviando el token, `X-Sede-Id`, `X-Modulo-Cliente: FACTURACION` y `X-Correlacion-Id`, con timeout (`FARMACIA_TIMEOUT_MS`, 500 ms) y circuit breaker

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`, `@nestjs/axios`, `opossum`  
**Storage**: PostgreSQL 16, base `facturacion`; no crea tablas  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `facturacion` (puerto 3003)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: Resiliencia: el circuito se abre tras 5 fallos seguidos y prueba a los 30 s.  
**Constraints**: M3 no guarda copia del catálogo de M4.  
**Scale/Scope**: 2 endpoint(s) propios, 0 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/007-consultar-productos-y-existencias-m4/
├── 1-functional/consultar_productos_y_existencias_m4.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── S-M4-01-consultar-productos-y-existencias.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-007-consultar-productos-y-existencias-m4.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── caja/
│   │       └── producto-vendible.ts
│   ├── errors/
│   │   └── producto-no-encontrado.error.ts
│   └── ports/
│       ├── in/
│       │   └── caja/
│       │       └── consultar-productos-y-existencias-m4.use-case.ts
│       └── out/
│           └── farmacia.port.ts
├── application/
│   └── services/
│       └── caja/
│           └── consultar-productos-y-existencias-m4.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── caja/
    │   │           └── consultar-productos-y-existencias-m4.controller.ts
    │   └── out/
    │       └── http/
    │           └── farmacia-http.client.ts
    └── config/
        └── caja.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── caja/
│       └── consultar-productos-y-existencias-m4.service.spec.ts
└── contract/
    └── s-m4-01.client.contract.spec.ts
```

**Structure Decision**: Cliente de otro módulo: puerto de salida en `domain/ports/out` y adaptador HTTP en `infrastructure/adapters/out/http`; el resto del módulo usa solo el puerto. Todo archivo nuevo empieza con `// Feature M3-007`.

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/farmacia/productos` | CAJERO, ADMIN_CLINICA | Sí |
| `GET /api/farmacia/productos/{productoId}` | CAJERO, ADMIN_CLINICA | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/farmacia/productos` — Busca productos en M4

**Roles**: `CAJERO`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q | query | Sí | Mín. 2 caracteres |
| soloConExistencia | query bool | No |  |

**Respuesta**: 200 con los campos de S-M4-01

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 424 | `FARMACIA_NO_DISPONIBLE` | Farmacia no respondió a tiempo. Intente de nuevo en unos segundos. |

### `GET /api/farmacia/productos/{productoId}` — Un producto

**Roles**: `CAJERO`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

**Respuesta**: 200 con los campos de S-M4-01

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en Farmacia. |
| 424 | `FARMACIA_NO_DISPONIBLE` | Farmacia no respondió a tiempo. Intente de nuevo en unos segundos. |

## Integración REST saliente

### `S-M4-01` Consultar productos y existencias (`M4-006`)

- Base: `FARMACIA_BASE_URL`; timeout `FARMACIA_TIMEOUT_MS` (500 ms); circuit breaker de 5 fallos y 30 s.
- Cabeceras: `Authorization` (token del usuario), `X-Modulo-Cliente: FACTURACION`, `X-Correlacion-Id`, `X-Sede-Id`.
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

- [ ] T001 Crear la rama `feature/M3-007-consultar-productos-y-existencias-m4` desde `develop` — a cargo de Jorge.
- [x] T002 Registrar en `src/infrastructure/config/caja.module.ts` los tokens de los puertos de esta feature y sus adaptadores
- [x] T003 Agregar `FARMACIA_BASE_URL` y `FARMACIA_TIMEOUT_MS` a `.env.example` y a la validación de configuración

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/caja/`: `ProductoVendible` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `PRODUCTO_NO_ENCONTRADO` → 404
- [x] T006 Puerto de entrada `ConsultarProductosYExistenciasM4UseCase` y puertos de salida
- [x] T007 Puerto y adaptador HTTP para `S-M4-01` con la tabla de traducción de [Integración REST saliente](#integración-rest-saliente)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — La caja consulta productos a M4 (Prioridad: P1)

**Goal**: Como cajero, quiero buscar productos con su precio y existencia, para venderlos en mostrador.

**Independent Test**: Se puede buscar con un stub de M4 y verificar la traducción de cada respuesta.

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Búsqueda»: dado M4 responde dos alimentos, cuando el cajero busca alimento, entonces ve precio, impuesto y existencia de cada uno (`test/contract/s-m4-01.client.contract.spec.ts`)
- [x] T009 [P] [US1] Prueba «No existe»: dado M4 responde `404 PRODUCTO_NO_ENCONTRADO`, cuando se consulta por id, entonces se informa `PRODUCTO_NO_ENCONTRADO` (`test/contract/s-m4-01.client.contract.spec.ts`)
- [x] T010 [P] [US1] Prueba «M4 caído»: dado M4 no responde a tiempo, cuando se busca, entonces responde `424 FARMACIA_NO_DISPONIBLE` — técnico: espera máxima de 500 ms (`test/contract/s-m4-01.client.contract.spec.ts`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/caja/consultar-productos-y-existencias-m4.service.spec.ts`)
- [x] T012 [P] [US1] Prueba de contrato del cliente de `S-M4-01` contra un stub con 200, 404, 5xx, timeout y cuerpo malformado (`test/contract/s-m4-01.client.contract.spec.ts`)

### Implementation for User Story 1

- [x] T013 [US1] `GET /api/farmacia/productos` (Busca productos en M4): controller con `@Roles(CAJERO, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `FARMACIA_NO_DISPONIBLE`
- [x] T014 [US1] `GET /api/farmacia/productos/{productoId}` (Un producto): controller con `@Roles(CAJERO, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `PRODUCTO_NO_ENCONTRADO`, `FARMACIA_NO_DISPONIBLE`
- [x] T015 [US1] Puerto `FarmaciaPort` y adaptador `FarmaciaHttpClient`; prueba de contrato contra un stub con los ejemplos de S-M4-01

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T016 Cubrir con prueba y código: Una respuesta de M4 con estructura inválida o con importes mal formados se trata como `FARMACIA_NO_DISPONIBLE`. — *técnico*: Un `200` con estructura inválida o importes como número JSON

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T017 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T018 Verificar NFR-001 — Resiliencia: el circuito se abre tras 5 fallos seguidos y prueba a los 30 s.
- [x] T019 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T020 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-007-consultar-productos-y-existencias-m4.md` con `docs/test-case-template.md`
- [x] T021 Revisar la marca `// Feature M3-007` en todos los archivos y que `npm test` y `npm run lint` pasen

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

**Decisión de diseño (por confirmar con el equipo)**

1. Se usa el 200 válido. Solo el detalle con 404, ErrorApi estructurado y `PRODUCTO_NO_ENCONTRADO` produce un 404 de negocio con «El producto no existe en Farmacia.». No cuenta como fallo. Un 404 distinto, otro 4xx (incluidos 401 y 403), 5xx, red, cuerpo malformado o timeout de 500 ms se traducen a 424 `FARMACIA_NO_DISPONIBLE`. Con el circuito abierto se devuelve el mismo error sin llamar.
2. Se comprueban campos obligatorios, tipos, UUID, enumeraciones y decimales en texto. Se descartan los campos adicionales. No se suplen datos.
3. El quinto fallo consecutivo abre el circuito. A los 30 s se admite una prueba. Se comprueba con reloj simulado.
4. Un id de ruta que no sea UUID devuelve el mismo 404 sin consultar a M4.
5. La búsqueda requiere `q` de entre dos y 100 caracteres tras recortar (se cuentan caracteres, no unidades UTF-16) y admite únicamente `soloConExistencia` opcional con `true` o `false`. El pipe rechaza los demás parámetros, incluidos categoría y paginación. M4 recibe la sede activa y devuelve `items`, `pagina`, `tamanoPagina` y `total`. Cada producto conserva todos los campos de S-M4-01, incluidos los lotes para M3-008. La existencia y las cantidades admiten cero y negativos. El precio base admite cero y positivos. El tope de 100 caracteres es de M4 (`@MaxLength(100)` en su búsqueda): si M3 lo enviara, M4 respondería 400 y M3 lo mostraría como `424 FARMACIA_NO_DISPONIBLE`, que además cuenta para el circuito (cinco búsquedas largas lo abrirían 30 s para todos). Por eso M3 lo rechaza antes con `400 DATOS_INVALIDOS` («Escriba como máximo 100 caracteres.») y sin llamar a M4. Es un hueco del contrato S-M4-01 (el contrato no fija la longitud de `q`), anotado como pendiente 15; `docs/contratos-integracion.md` no se cambia.
6. El detalle devuelve el mismo tipo de producto que la búsqueda. El mensaje del 404 lo define M3 aunque M4 use otro.
7. `CajaModule` registra los puertos y adaptadores. Se importa de forma aditiva en `AppModule` solo en M3.
8. Las consultas usan un transporte Axios propio (`consulta-externa.ts`), sin redirecciones. Exige un 200 exacto y un ErrorApi completo antes de aceptar un 404 como de negocio; `ClienteHttpBase` no cambia. Un 404 con otro código o sin ErrorApi cuenta como fallo para el circuito. M3-009 usa el mismo transporte.
