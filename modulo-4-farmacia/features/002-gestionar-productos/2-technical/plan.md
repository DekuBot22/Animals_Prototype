<!-- // Feature M4-002 -->
<!-- // Feature M4-012 -->
# Implementation Plan: Gestionar productos

**Date**: 2026-11-26  
**Spec**: [gestionar_productos.md](../1-functional/gestionar_productos.md)  
**Proyecto base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md) · **Plataforma**: [plan-plataforma.md](../../../../docs/plan-plataforma.md)  
**Bounded context**: `catalogo` · **Feature**: `M4-002` · **Tipo**: Caso de uso con pantalla (lo usa una persona) · **Fase global**: 1  
**Depende de**: [M4-001 Gestionar proveedores](../../001-gestionar-proveedores/1-functional/gestionar_proveedores.md)  

## Summary

El administrador mantiene el catálogo de productos: categoría, unidad, si requiere receta, si se cobra aparte cuando se usa en una atención, si maneja lote, precio base, categoría de impuesto y stock mínimo por sede. M4 es el dueño de este precio.

- Expone 6 endpoint(s) REST propios con guard de rol.
- Crea las tablas `producto`, `producto_sede`, `producto_precio_historial`.

## Requisitos y su detalle técnico

La spec describe cada requisito en lenguaje del negocio; aquí está el cómo de los que lo tienen.

- **FR-004** — El sistema DEBE permitir definir el stock mínimo de cada producto por sede (las sedes del usuario). — *técnico*: sedes del token

## Technical Context

**Language/Version**: TypeScript 5.x sobre Node.js 20 LTS (plan de plataforma)  
**Primary Dependencies**: NestJS 10.x, Prisma ORM 5, `decimal.js`, `class-validator`  
**Storage**: PostgreSQL 16, base `farmacia`; crea `producto`, `producto_sede`, `producto_precio_historial`; usa `proveedor`  
**Testing**: Jest (unitarias, contrato, arquitectura, integración con `TEST_DATABASE_URL`/`TEST_RABBITMQ_URL`) y Supertest (e2e)  
**Target Platform**: contenedor Docker del servicio `farmacia` (puerto 3004)  
**Project Type**: backend NestJS hexagonal + pantalla en `frontend/` (React 18 + Vite, puerto 5174)  
**Performance Goals**: los generales de la plataforma (pantallas p95 < 300 ms)  
**Constraints**: M4 es el único dueño del precio de los productos. M4 no factura: el precio viaja a M3 en eventos o por S-M4-01.  
**Scale/Scope**: 6 endpoint(s) propios, 0 de servicio, 3 tabla(s) nuevas, 0 evento(s) publicados, 0 consumido(s), 2 historia(s) de usuario

## Project Structure

### Documentation (this feature)

```text
features/002-gestionar-productos/
├── 1-functional/gestionar_productos.md
├── 2-technical/
│   ├── plan.md              # este archivo
├── 3-implementation/implementacion.md   # se escribe al implementar
└── 4-testing/TC-002-gestionar-productos.md      # se escribe al implementar
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── model/
│   │   └── catalogo/
│   │       ├── producto.ts
│   │       └── stock-minimo.ts
│   ├── errors/
│   │   ├── producto-no-encontrado.error.ts
│   │   ├── codigo-producto-duplicado.error.ts
│   │   ├── precio-invalido.error.ts
│   │   └── cambio-no-permitido.error.ts
│   └── ports/
│       ├── in/
│       │   └── catalogo/
│       │       └── gestionar-productos.use-case.ts
│       └── out/
│           └── catalogo/
│               ├── producto.repository.port.ts
│               ├── producto-sede.repository.port.ts
│               └── producto-precio-historial.repository.port.ts
├── application/
│   └── services/
│       └── catalogo/
│           └── gestionar-productos.service.ts
└── infrastructure/
    ├── adapters/
    │   ├── in/
    │   │   └── http/
    │   │       └── catalogo/
    │   │           └── gestionar-productos.controller.ts
    │   └── out/
    │       └── persistence/
    │           └── catalogo/
    │               ├── prisma-producto.repository.ts
    │               ├── prisma-producto-sede.repository.ts
    │               └── prisma-producto-precio-historial.repository.ts
    └── config/
        └── catalogo.module.ts   # se agrega el wiring de esta feature

prisma/
└── migrations/
    └── <fecha>_gestionar_productos/
        └── migration.sql

test/
├── unit/
│   └── catalogo/
│       └── gestionar-productos.service.spec.ts
├── e2e/
│   └── gestionar-productos.e2e-spec.ts
└── integration/
    └── catalogo/
        └── gestionar-productos.repository.spec.ts

frontend/
└── src/
    └── pages/
        └── catalogo/
            └── GestionarProductosPage.tsx
```

**Structure Decision**: Caso de uso con pantalla: controller → caso de uso → dominio → acceso a datos, más su página en `frontend/`. Todo archivo nuevo empieza con `// Feature M4-002`.

## Modelo de datos

### `producto` — Productos de farmacia y tienda

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK = `productoId` |
| clinica_id | uuid |  |
| codigo | text | UNIQUE(clinica_id, codigo) |
| nombre, presentacion | text |  |
| categoria | text | `MEDICAMENTO` \| `VACUNA` \| `INSUMO` \| `ALIMENTO` \| `ACCESORIO` |
| unidad | text | `UNIDAD` \| `TABLETA` \| `CAPSULA` \| `AMPOLLA` \| `FRASCO` \| `ML` \| `BOLSA` \| `CAJA` \| `SOBRE` \| `PIPETA` \| `DOSIS` |
| requiere_receta | bool |  |
| facturable_en_atencion | bool | Si es `false`, va incluido en el precio del servicio |
| maneja_lote | bool | Siempre `true` en `MEDICAMENTO` y `VACUNA` |
| precio_base | numeric(12,2) | >= 0 |
| categoria_impuesto | text | `GENERAL` \| `REDUCIDA` \| `EXENTO` \| `EXCLUIDO` |
| proveedor_preferido_id | uuid | Opcional |
| estado | text | `ACTIVO` \| `ARCHIVADO` |
| version | int |  |
| auditoría |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `producto_sede` — Stock mínimo por sede

| Columna | Tipo | Regla |
|---|---|---|
| producto_id, sede_id | uuid | PK compuesta |
| clinica_id | uuid |  |
| stock_minimo | numeric(12,2) | >= 0 |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

### `producto_precio_historial` — Cambios de precio

| Columna | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| producto_id | uuid | FK |
| precio_anterior, precio_nuevo | numeric(12,2) |  |
| categoria_anterior, categoria_nueva | text |  |
| cambiado_por, cambiado_en |  |  |

Toda tabla de negocio lleva `clinica_id` y sus índices únicos lo incluyen (plataforma).

**Tablas que usa sin crearlas**: `proveedor` (de M4-001)

## Contrato HTTP

### Autorización

| Endpoint | Roles | Sede activa |
|---|---|---|
| `GET /admin/productos` | ADMIN_CLINICA | No |
| `POST /admin/productos` | ADMIN_CLINICA | No |
| `PUT /admin/productos/{productoId}` | ADMIN_CLINICA | No |
| `PATCH /admin/productos/{productoId}/archivar` | ADMIN_CLINICA | No |
| `GET /admin/productos/{productoId}/historial-precios` | ADMIN_CLINICA | No |
| `PUT /admin/productos/{productoId}/stock-minimo` | ADMIN_CLINICA | No |

El guard valida rol y sede; las reglas que dependen de datos (autor, clínica, estado) se validan en el caso de uso (regla 6 de la plataforma).

### `GET /admin/productos` — Catálogo completo

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| q, categoria, incluirArchivados, pagina, tamanoPagina | query | No |  |

**Respuesta**: 200 página con `version`

### `POST /admin/productos` — Crea producto

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| codigo, nombre, presentacion | string | Sí |  |
| categoria, unidad | enum | Sí |  |
| requiereReceta, facturableEnAtencion, manejaLote | bool | Sí | Con las reglas por categoría |
| precioBase | decimal | Sí |  |
| categoriaImpuesto | enum | Sí |  |
| proveedorPreferidoId | uuid | No |  |

**Respuesta**: 201 `{ productoId, version }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 409 | `CODIGO_PRODUCTO_DUPLICADO` | Ya existe un producto con ese código. |
| 400 | `PRECIO_INVALIDO` | El precio debe ser un decimal >= 0 con máximo 2 decimales. |
| 404 | `PROVEEDOR_NO_ENCONTRADO` | El proveedor no existe en la clínica. |

### `PUT /admin/productos/{productoId}` — Edita producto (código no editable)

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| (mismos campos salvo codigo) |  |  |  |
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |
| 400 | `PRECIO_INVALIDO` | El precio debe ser un decimal >= 0 con máximo 2 decimales. |
| 409 | `CAMBIO_NO_PERMITIDO` | No se puede cambiar el manejo de lote ni la unidad de un producto con movimientos. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `PATCH /admin/productos/{productoId}/archivar` — Archiva

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| version | int | Sí |  |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

### `GET /admin/productos/{productoId}/historial-precios` — Historial de precios

**Roles**: `ADMIN_CLINICA` · **Historia**: US1

**Respuesta**: 200 `{ items }`

| HTTP | codigoError | Cuándo |
|---|---|---|
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |

### `PUT /admin/productos/{productoId}/stock-minimo` — Stock mínimo por sede

**Roles**: `ADMIN_CLINICA` · **Historia**: US2

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| items[] | array | Sí | `{ sedeId, stockMinimo }`; cada sede debe estar en el token |
| version | int | Sí | Versión del producto |

**Respuesta**: 200

| HTTP | codigoError | Cuándo |
|---|---|---|
| 400 | `DATOS_INVALIDOS` | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| 404 | `PRODUCTO_NO_ENCONTRADO` | El producto no existe en la clínica o está archivado. |
| 403 | `SEDE_NO_PERMITIDA` | No tiene acceso a la sede seleccionada. |
| 409 | `VERSION_EN_CONFLICTO` | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

## Errores de esta feature

| codigoError | HTTP | Mensaje |
|---|---|---|
| `CAMBIO_NO_PERMITIDO` | 409 | No se puede cambiar el manejo de lote ni la unidad de un producto con movimientos. |
| `CODIGO_PRODUCTO_DUPLICADO` | 409 | Ya existe un producto con ese código. |
| `DATOS_INVALIDOS` | 400 | Uno o más datos no cumplen las reglas; revise los campos marcados. |
| `PRECIO_INVALIDO` | 400 | El precio debe ser un decimal >= 0 con máximo 2 decimales. |
| `PRODUCTO_NO_ENCONTRADO` | 404 | El producto no existe en la clínica o está archivado. |
| `PROVEEDOR_NO_ENCONTRADO` | 404 | El proveedor no existe en la clínica. |
| `SEDE_NO_PERMITIDA` | 403 | No tiene acceso a la sede seleccionada. |
| `VERSION_EN_CONFLICTO` | 409 | Otra persona modificó el recurso; recárguelo y vuelva a intentar. |

Los errores de dominio se lanzan tipados y el `ExceptionFilter` global los traduce; ningún endpoint responde 5xx.

## Phase 1: Setup (específico de esta feature)

**Purpose**: dejar listos rama, esquema, wiring e infraestructura que usan todas las historias.

- [ ] T001 Crear la rama `feature/M4-002-gestionar-productos` desde `develop` (la ejecuta el usuario)
- [x] T002 Migración Prisma `<fecha>_gestionar_productos` con `producto`, `producto_sede`, `producto_precio_historial` según [Modelo de datos](#modelo-de-datos) (índices únicos con `clinica_id`; SQL manual para restricciones que Prisma no genera). Migración aplicada con `prisma migrate deploy`. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/catalogo/gestionar-productos.repository.spec.ts` («crea con auditoría, precio exacto y el alta como primera fila del historial, en una transacción», «el índice único (clínica, código) rechaza el repetido, también en una carrera; otra clínica puede repetirlo», «stock mínimo: define, actualiza sin duplicar la fila y sube la versión del producto», «los CHECK y las claves foráneas de la migración son la última defensa»).
- [x] T003 Registrar en `src/infrastructure/config/catalogo.module.ts` los tokens de los puertos de esta feature y sus adaptadores

**Checkpoint**: la migración corre en limpio y el módulo arranca con el contexto registrado.

---

## Phase 2: Foundational (prerrequisitos de las historias)

**Purpose**: dominio, errores y puertos que comparten todas las historias de esta feature.

**CRITICAL**: ninguna historia de esta feature empieza antes de completar esta fase.

- [x] T004 [P] Modelo de dominio en `src/domain/model/catalogo/`: `Producto`, `StockMinimo` con sus invariantes (sin NestJS ni Prisma)
- [x] T005 [P] Errores de dominio tipados y su traducción en el `ExceptionFilter`: `PRODUCTO_NO_ENCONTRADO` → 404, `CODIGO_PRODUCTO_DUPLICADO` → 409, `PRECIO_INVALIDO` → 400, `CAMBIO_NO_PERMITIDO` → 409. Reutiliza `PROVEEDOR_NO_ENCONTRADO` (M4-001)
- [x] T006 Puerto de entrada `GestionarProductosUseCase` y puertos de salida (acceso a datos de `producto`, `producto_sede`, `producto_precio_historial`)
- [x] T007 Adaptadores Prisma que filtran siempre por `clinica_id`, con prueba de integración de aislamiento entre clínicas. Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en `test/integration/catalogo/gestionar-productos.repository.spec.ts` («aislamiento entre clínicas: lista, búsqueda, historial y edición no cruzan; el verificador no salta»).

**Checkpoint**: dominio, errores y puertos listos; las historias pueden implementarse en orden de prioridad.

---

## Phase 3: User Story 1 — El administrador crea y edita productos (Prioridad: P1)

**Goal**: Como administrador de clínica, quiero mantener el catálogo de productos con su precio, para que atención, farmacia y caja usen los mismos datos.

**Independent Test**: Se puede crear un producto y verlo desde M1 en la consulta de productos y existencias. — *técnico*: Verificar con `GET /api/productos` (S-M4-01)

### Tests for User Story 1

- [x] T008 [P] [US1] Prueba «Medicamento»: dado un código que no existe, cuando crea amoxicilina 250 mg como medicamento, en tabletas, con precio 1.200 y categoría de impuesto excluido, entonces queda activo, con receta obligatoria y manejo de lote — técnico: categoría `MEDICAMENTO`, unidad `TABLETA`, impuesto `EXCLUIDO` (`test/e2e/gestionar-productos.e2e-spec.ts`)
- [x] T009 [P] [US1] Prueba «Insumo incluido»: dado gasas estériles, cuando se crean con `facturableEnAtencion = false`, entonces se descuentan del inventario pero no se cobran aparte en una atención (`test/e2e/gestionar-productos.e2e-spec.ts`)
- [x] T010 [P] [US1] Prueba «Cambio de precio»: dado un producto a 1.200, cuando se cambia a 1.300, entonces queda en el historial; lo ya dispensado conserva 1.200 (`test/e2e/gestionar-productos.e2e-spec.ts`)
- [x] T011 [P] [US1] Prueba «Código repetido»: dado un producto `AMX-250`, cuando se crea otro igual, entonces se rechaza con `CODIGO_PRODUCTO_DUPLICADO` (`test/e2e/gestionar-productos.e2e-spec.ts`)
- [x] T012 [P] [US1] Pruebas unitarias del dominio y del caso de uso con puertos simulados (`test/unit/catalogo/gestionar-productos.service.spec.ts`)
- [x] T013 [P] [US1] Prueba de integración del acceso a datos contra PostgreSQL, incluido el aislamiento por clínica (`test/integration/catalogo/gestionar-productos.repository.spec.ts`). Resultado verificado con PostgreSQL 16 real el 8-dic-2026 en la prueba citada («aislamiento entre clínicas: lista, búsqueda, historial y edición no cruzan; el verificador no salta»).

### Implementation for User Story 1

- [x] T014 [US1] `GET /admin/productos` (Catálogo completo): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos
- [x] T015 [US1] `POST /admin/productos` (Crea producto): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `CODIGO_PRODUCTO_DUPLICADO`, `PRECIO_INVALIDO`, `PROVEEDOR_NO_ENCONTRADO`
- [x] T016 [US1] `PUT /admin/productos/{productoId}` (Edita producto (código no editable)): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `PRODUCTO_NO_ENCONTRADO`, `PRECIO_INVALIDO`, `CAMBIO_NO_PERMITIDO`, `VERSION_EN_CONFLICTO`
- [x] T017 [US1] `PATCH /admin/productos/{productoId}/archivar` (Archiva): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `PRODUCTO_NO_ENCONTRADO`, `VERSION_EN_CONFLICTO`
- [x] T018 [US1] `GET /admin/productos/{productoId}/historial-precios` (Historial de precios): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `PRODUCTO_NO_ENCONTRADO`
- [x] T019 [US1] Agregado `Producto` con las invariantes por categoría y VO `PrecioBase` (decimal.js)
- [x] T020 [US1] Pantalla «Productos» (`/configuracion/productos`) en `frontend/src/pages/catalogo/GestionarProductosPage.tsx`: estados de carga y vacío, `ErrorApi.mensaje` legible, recarga ante `VERSION_EN_CONFLICTO`, fechas en la zona horaria de la clínica

**Checkpoint**: la historia 1 funciona y se puede demostrar sola.

---

## Phase 4: User Story 2 — El administrador define el stock mínimo por sede (Prioridad: P2)

**Goal**: Como administrador, quiero definir el stock mínimo de cada producto en cada sede, para recibir alertas a tiempo.

**Independent Test**: Se puede definir un mínimo y ver la alerta cuando la existencia baja de él.

### Tests for User Story 2

- [x] T021 [P] [US2] Prueba «Mínimo»: dado amoxicilina en la sede A, cuando se define mínimo 50, entonces si la existencia baja de 50 aparece `STOCK_BAJO` (`test/e2e/gestionar-productos.e2e-spec.ts`, con el módulo de alertas de M4-011)
- [x] T022 [P] [US2] Prueba «Otra sede»: dada una sede que no está entre las sedes del usuario, cuando se define su mínimo, entonces se rechaza porque la sede no está entre las sedes del usuario — técnico: no está en el token; `SEDE_NO_PERMITIDA` (`test/e2e/gestionar-productos.e2e-spec.ts`)

### Implementation for User Story 2

- [x] T023 [US2] `PUT /admin/productos/{productoId}/stock-minimo` (Stock mínimo por sede): controller con `@Roles(ADMIN_CLINICA)` → caso de uso → acceso a datos — errores: `DATOS_INVALIDOS`, `PRODUCTO_NO_ENCONTRADO`, `SEDE_NO_PERMITIDA`, `VERSION_EN_CONFLICTO`

**Checkpoint**: la historia 2 funciona y se puede demostrar sola.

---

## Phase 5: Casos límite

**Purpose**: cubrir los casos límite de la spec que no son el camino feliz.

- [x] T024 Cubrir con prueba y código: `MEDICAMENTO` y `VACUNA` siempre manejan lote; `MEDICAMENTO` requiere receta por defecto (editable).
- [x] T025 Cubrir con prueba y código: No se cambia el manejo de lote ni la unidad de un producto con movimientos (`CAMBIO_NO_PERMITIDO`). (completada en M4-003: el adaptador provisional se reemplazó por `PrismaMovimientosProductoAdapter`, que consulta `movimiento_inventario` con `clinicaId`; probado con cliente falso, con e2e de punta a punta tras registrar una entrada real y con la prueba de integración de M4-003, que se omite sin PostgreSQL)
- [x] T026 Cubrir con prueba y código: Archivar no borra: el producto deja de ofrecerse y su kardex se conserva. (hecho: archivar no borra nada, el producto sale del catálogo activo y el código sigue ocupado; con las tablas de M4-003 el kardex y los lotes se conservan al archivar (e2e y claves foráneas sin cascada) y las entradas siguen consultables; M4-004 ya consulta el kardex y ahora M4-006 comprueba que un archivado deja de ofrecerse en `GET /api/productos` (lista, con o sin `q`, categoría o «solo con existencia») y que su detalle es 404 `PRODUCTO_NO_ENCONTRADO`: e2e «Caso límite «Los productos archivados no aparecen» (y M4-002 T026)…» en `test/e2e/consultar-productos-y-existencias.e2e-spec.ts`, que además comprueba que el lote y el kardex siguen en el almacén)

**Checkpoint**: todos los casos límite de la spec están representados en código y pruebas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T027 Documentar en OpenAPI (`/docs`) los endpoints con roles, cabeceras, ejemplos y errores
- [x] T028 Verificar NFR-001 — Los importes se manejan como decimales exactos.
- [x] T029 Medir los criterios de éxito SC-001 con las pruebas de esta feature
- [x] T030 Escribir `3-implementation/implementacion.md` (archivos por capa) y `4-testing/TC-002-gestionar-productos.md` con `docs/test-case-template.md`
- [x] T031 Revisar la marca `// Feature M4-002` en todos los archivos y que `npm test` y `npm run lint` pasen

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

- [M4-001 Gestionar proveedores](../../001-gestionar-proveedores/1-functional/gestionar_proveedores.md) — aporta `proveedor`.

## Notes

- [Story] mapea cada tarea a su historia de usuario para trazabilidad con la spec.
- Ante un conflicto entre este plan y la spec, gana la spec; entre módulos, gana `docs/contratos-integracion.md` de la raíz del repositorio.
- Las decisiones técnicas que no vienen de la spec (nombres de clases, índices, puertos de extensión) se pueden cambiar sin tocar la spec.
