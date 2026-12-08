# Implementation Plan: Consultar productos y existencias

**Date**: 2026-11-26  
**Spec**: [consultar_productos_y_existencias.md](../1-functional/consultar_productos_y_existencias.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `inventario` · **Feature**: `M4-006` · **Tipo**: Servicio REST que este módulo expone a otros módulos · **Fase global**: 1  
**Depende de**: [M4-004 Consultar existencias y kardex](../../004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md)  

## Summary

Servicio de solo lectura con los productos activos, su precio base, su categoría de impuesto y su existencia en la sede con los lotes vigentes en orden FEFO. Lo usan M1 al registrar insumos y recetas, M3 en la venta de mostrador y las pantallas de M4.

- Implementa el servicio `S-M4-01` exactamente como lo define el contrato de integración.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-002** — El sistema DEBE devolver la existencia disponible de la sede indicada en la consulta (suma de los lotes no vencidos) y sus lotes no vencidos en orden FEFO, con los agotados o negativos al final. — *técnico*: la sede viene en el encabezado `X-Sede-Id`

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `farmacia`; no crea tablas; usa `producto`, `lote`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal  
**Performance Goals**: Rendimiento: la consulta responde de forma casi inmediata para quien la usa. — *técnico*: p95 < 200 ms.  
**Constraints**: Este servicio es de solo lectura.  
**Scale/Scope**: 0 endpoint(s) propios, 2 de servicio, 0 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 1 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/006-consultar-productos-y-existencias/
├── 1-functional/consultar_productos_y_existencias.md
├── 2-technical/
│   ├── plan.md              # este archivo
│   └── contracts/
│       └── S-M4-01-consultar-productos-y-existencias.md
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-006-consultar-productos-y-existencias.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── inventario/
│   │       └── producto-con-existencia.ts
│   └── ports/
│       └── in/
│           └── inventario/
│               └── consultar-productos-y-existencias.use-case.ts
├── application/
│   └── services/
│       └── inventario/
│           └── consultar-productos-y-existencias.service.ts
└── infrastructure/
    ├── adapters/
    │   └── in/
    │       └── http/
    │           └── inventario/
    │               └── consultar-productos-y-existencias.controller.ts
    └── config/
        └── inventario.module.ts   # se agrega el wiring de esta feature

test/
├── unit/
│   └── inventario/
│       └── consultar-productos-y-existencias.service.spec.ts
└── contract/
    └── s-m4-01.contract-spec.ts
```

**Structure Decision**: Servicio entre módulos: controller de solo lectura que cumple el contrato al pie de la letra; los cambios de forma solo se hacen acordándolos (ver contrato). Todo archivo nuevo empieza con `// Feature M4-006`.

## Modelo de datos

**Tablas que usa sin crearlas**: `producto` (de M4-002), `lote` (de M4-003)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /api/productos` | VETERINARIO, CAJERO, AUX_FARMACIA, ADMIN_CLINICA | Sí |
| `GET /api/productos/{productoId}` | VETERINARIO, CAJERO, AUX_FARMACIA, ADMIN_CLINICA | Sí |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /api/productos` — S-M4-01: Consultar productos y existencias

**Roles**: `VETERINARIO`, `CAJERO`, `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| Parámetros | query |  | `q`, `categoria`, `soloConExistencia` (por defecto `false`), `pagina`, `tamanoPagina`; sede en `X-Sede-Id` |

**Respuesta**: 200 con `items[].productoId`, `items[].codigo`, `items[].nombre`, `items[].presentacion`, `items[].categoria`, `items[].unidad`, `items[].requiereReceta`, `items[].facturableEnAtencion`, `items[].manejaLote`, `items[].precioBase`, `items[].categoriaImpuesto`, `items[].existenciaSede`, `items[].lotes[]`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| 403 | `SEDE_NO_PERMITIDA` | No tiene acceso a la sede seleccionada. |

### `GET /api/productos/{productoId}` — S-M4-01: Consultar productos y existencias

**Roles**: `VETERINARIO`, `CAJERO`, `AUX_FARMACIA`, `ADMIN_CLINICA` · requiere `X-Sede-Id` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| Parámetros | query |  | Sede en `X-Sede-Id` |

**Respuesta**: 200 con `(mismos campos de un item)`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |
| 401 | `NO_AUTENTICADO` | Su sesión no es válida o venció; inicie sesión de nuevo. |
| 403 | `PROHIBIDO` | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| 403 | `SEDE_NO_PERMITIDA` | No tiene acceso a la sede seleccionada. |

## Servicio expuesto

`S-M4-01` Consultar productos y existencias — lo consumen `M1-008`, `M3-007` y las pantallas de la app de M4. Contrato: [contracts/S-M4-01-consultar-productos-y-existencias.md](contracts/S-M4-01-consultar-productos-y-existencias.md).

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `NO_AUTENTICADO` | 401 | Su sesión no es válida o venció; inicie sesión de nuevo. |
| `PRODUCTO_NO_ENCONTRADO` | 404 | El producto no existe en la clínica o está archivado. |
| `PROHIBIDO` | 403 | El rol del usuario no permite esta operación o el recurso no le corresponde. |
| `SEDE_NO_PERMITIDA` | 403 | No tiene acceso a la sede seleccionada. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-006-consultar-productos-y-existencias` desde `develop` (la rama la crea el usuario)
- [x] T002 Registrar en `src/infrastructure/config/inventario.module.ts` los tokens de los puertos de esta feature y sus adaptadores (hecho: tokens `LOTES_DE_SEDE_REPOSITORY_PORT` y `CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_USE_CASE`, el controller y el caso de uso en `inventario.module.ts`; el caso de uso se exporta para M4-007 a M4-010; verificado: la app e2e arranca con el módulo real)

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T003 [P] Modelo de dominio en `src/domain/model/inventario/`: `ProductoConExistencia` con sus invariantes (sin NestJS ni Prisma) (hecho: `producto-con-existencia.ts` (`consolidarProductoConExistencia`, `tieneExistencia`); reutiliza `consolidarExistencia` de M4-004 para la suma)
- [x] T004 [P] Reutiliza los errores de dominio `PRODUCTO_NO_ENCONTRADO` (M4-002); no crea errores nuevos (hecho: se reutiliza `ProductoNoEncontradoError` de M4-002; no se crean errores)
- [x] T005 Puerto de entrada `ConsultarProductosYExistenciasUseCase` y puertos de salida (hecho: puerto de entrada `ConsultarProductosYExistenciasUseCase` y puerto de salida `LotesDeSedeRepositoryPort` (solo `listarDe`); los productos se leen con el `ProductoRepositoryPort` de M4-002)
- [ ] T006 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas (hecho: `PrismaLotesDeSedeRepository` filtra siempre por `clinicaId` y `sedeId` (probado con cliente falso en `test/unit/inventario/lotes-de-sede-infraestructura.spec.ts`) y los productos salen del acceso a datos de M4-002, que filtra por `clinicaId`; la prueba de integración de aislamiento está escrita en `test/integration/inventario/consultar-productos-y-existencias.repository.spec.ts` pero se omite sin `TEST_DATABASE_URL`: falta ejecutarla contra PostgreSQL real)

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — Otros módulos consultan productos y lotes (Prioridad: P1)

**Goal**: Como módulo de la plataforma, quiero consultar productos con su precio y sus lotes en la sede, para registrar insumos y vender sin copiar el catálogo.

**Independent Test**: Se puede consultar un producto por nombre indicando la sede y comparar la respuesta con el contrato acordado. — *técnico*: llamar `GET /api/productos?q=amox` con `X-Sede-Id` y comparar con el contrato

### Tests for User Story 1

- [x] T007 [P] [US1] Prueba «Búsqueda»: dado amoxicilina con dos lotes vigentes y uno vencido, cuando M1 busca «amox», entonces recibe el producto con su existencia disponible y los dos lotes vigentes en orden FEFO; el vencido no aparece — técnico: búsqueda `q=amox` (`test/contract/s-m4-01.contract-spec.ts`) (hecho: e2e «Escenario «Búsqueda»…» y unitaria «Búsqueda…», más la de contrato)
- [x] T008 [P] [US1] Prueba «Lote agotado»: dado un lote vigente con 0, cuando se consulta el producto, entonces el lote aparece al final con cantidad 0 (`test/contract/s-m4-01.contract-spec.ts`) (hecho: e2e «Escenario «Lote agotado»…» y unitaria «Lote agotado…»)
- [x] T009 [P] [US1] Prueba «Otra sede»: dada una sede que no está entre las sedes del usuario, cuando se consulta, entonces responde que la sede no está entre las sedes del usuario — técnico: no está en el token; `403 SEDE_NO_PERMITIDA` (`test/contract/s-m4-01.contract-spec.ts`) (hecho: e2e «Escenario «Otra sede»…» (lista y detalle), unitaria y contrato `403 SEDE_NO_PERMITIDA`)
- [x] T010 [P] [US1] Prueba «No existe»: dado un `productoId` de otra clínica, cuando se consulta, entonces responde que el producto no existe — técnico: `404 PRODUCTO_NO_ENCONTRADO` (`test/contract/s-m4-01.contract-spec.ts`) (hecho: e2e «Escenario «No existe»…», unitaria «No existe…» y contrato `404 PRODUCTO_NO_ENCONTRADO`)
- [x] T011 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/inventario/consultar-productos-y-existencias.service.spec.ts`) (hecho: `test/unit/inventario/consultar-productos-y-existencias.service.spec.ts` (16) y `lotes-de-sede-infraestructura.spec.ts` (3))
- [x] T012 [P] [US1] Prueba de contrato de `S-M4-01`: cada endpoint responde los campos, tipos y errores del contrato (`test/contract/s-m4-01.contract-spec.ts`) (hecho: `test/contract/s-m4-01.contract.spec.ts` (se llama `.contract.spec.ts` porque Jest solo recoge `*.spec.ts`) (18, incluida la compatibilidad con las reglas con que M1-008 valida la respuesta))

### Implementation for User Story 1

- [x] T013 [US1] `GET /api/productos` (S-M4-01: Consultar productos y existencias): controller con `@Roles(VETERINARIO, CAJERO, AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `NO_AUTENTICADO`, `PROHIBIDO`, `SEDE_NO_PERMITIDA` (hecho: `GET /api/productos` en `consultar-productos-y-existencias.controller.ts`)
- [x] T014 [US1] `GET /api/productos/{productoId}` (S-M4-01: Consultar productos y existencias): controller con `@Roles(VETERINARIO, CAJERO, AUX_FARMACIA, ADMIN_CLINICA)` y `X-Sede-Id` → caso de uso → acceso a datos — errores: `PRODUCTO_NO_ENCONTRADO`, `NO_AUTENTICADO`, `PROHIBIDO`, `SEDE_NO_PERMITIDA` (hecho: `GET /api/productos/{productoId}` en el mismo controller; un id que no es uuid responde 404 `PRODUCTO_NO_ENCONTRADO`)

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T015 Cubrir con prueba y código: Los productos archivados no aparecen. (hecho: e2e «Caso límite «Los productos archivados no aparecen»…» y unitaria; solo se listan productos ACTIVOS)
- [x] T016 Cubrir con prueba y código: Máximo 100 resultados por página. (hecho: e2e «Caso límite «Máximo 100 resultados por página»…» y unitaria: 100 válido, 101, 0 o texto es 400 `DATOS_INVALIDOS`)

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T017 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores (hecho: e2e «T017: /docs-json documenta las 2 rutas…»)
- [ ] T018 Verificar NFR-001 — Rendimiento: la consulta responde de forma casi inmediata para quien la usa. — *técnico*: p95 < 200 ms (hecho: la lista usa una consulta de productos y una de lotes por página (sin N+1) y la prueba de integración con 3.000 productos (p95 < 200 ms) está escrita; se omite sin `TEST_DATABASE_URL`: falta medirlo sobre PostgreSQL real)
- [x] T019 Verificar NFR-002 — Compatibilidad: agregar campos no rompe el contrato. (hecho: las respuestas traen exactamente los campos del contrato (contrato y e2e «NFR-002…»); que agregar campos no rompe al consumidor se comprobó ejecutando el validador real de M1-008 contra respuestas reales de M4 y por la prueba de M1 «un campo de más que M4 agregue se ignora»)
- [x] T020 Medir los criterios de éxito SC-001 con las pruebas de esta feature (hecho: SC-001 con las 18 pruebas de contrato sobre lista, detalle, lote sin vencimiento, existencia negativa y lote en 0)
- [x] T021 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-006-consultar-productos-y-existencias.md` con `docs/test-case-template.md` (hecho: `3-implementation/implementacion.md` y `4-testing/TC-006-consultar-productos-y-existencias.md`)
- [x] T022 Revisar la marca `// Feature M4-006` en todos los archivos y que `npm test` y `npm run lint` pasen (hecho: marca `// Feature M4-006` en todos los archivos nuevos (y en los compartidos que se tocaron); `npm test` y `npm run lint` en verde)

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

### Dependencias con otras features

- [M4-004 Consultar existencias y kardex](../../004-consultar-existencias-y-kardex/1-functional/consultar_existencias_y_kardex.md).
- `producto` la crea [M4-002 Gestionar productos](../../002-gestionar-productos/1-functional/gestionar_productos.md) (dependencia indirecta).
- `lote` la crea [M4-003 Registrar entrada de mercancía](../../003-registrar-entrada-de-mercancia/1-functional/registrar_entrada_de_mercancia.md) (dependencia indirecta).

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
