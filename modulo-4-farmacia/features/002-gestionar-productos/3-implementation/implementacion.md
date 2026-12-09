<!-- // Feature M4-002 -->
<!-- // Feature M4-012 -->
# Implementación: Gestionar productos (M4-002)

**Spec**: [gestionar_productos.md](../1-functional/gestionar_productos.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-002-gestionar-productos.md](../4-testing/TC-002-gestionar-productos.md)
**Rama**: `feature/M4-002-gestionar-productos` (la crea el usuario)

Mapa de dónde está el código de M4-002, por capas hexagonales en `src/`, `test/`, `prisma/` y `frontend/`. La feature vive en el contexto `catalogo`, junto a M4-001 (proveedores), y reutiliza de ella el puerto de proveedores, el reloj, el generador de identificadores, `@UsuarioActual()` y la app de pruebas `test/support/app-catalogo.ts`.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M4-002`. Archivos compartidos que esta feature tocó (cambios aditivos, llevan la marca de M4-001 y debajo `// Feature M4-002`): `src/infrastructure/config/catalogo.module.ts`, `test/support/app-catalogo.ts`, `prisma/schema.prisma`, `frontend/src/lib/roles.ts` y `frontend/src/App.tsx` (estos dos con `// Feature BASE`). No se tocó ningún archivo de la base común salvo esos dos del frontend.

---

## 1. Recorrido de una petición

`PUT /admin/productos/{productoId}` con el token de un administrador que cambia el precio de 1.200 a 1.300:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('ADMIN_CLINICA'): otro rol → 403 PROHIBIDO
     ─► ParseUUIDPipe + ValidationPipe   id mal formado → 404 PRODUCTO_NO_ENCONTRADO; `version` entera → 400 DATOS_INVALIDOS
     ─► GestionarProductosController     solo traduce HTTP
     ─► GestionarProductosService        (caso de uso; la clínica sale del token)
          ├─ ProductoRepositoryPort.buscar        404 si no existe, es de otra clínica o está ARCHIVADO
          ├─ versión leída ≠ versión guardada     409 VERSION_EN_CONFLICTO
          ├─ Producto.conDatos                    valida (DATOS_INVALIDOS todas juntas; después PRECIO_INVALIDO)
          ├─ ProveedorRepositoryPort.buscar       solo si cambió el proveedor preferido: 404 PROVEEDOR_NO_ENCONTRADO
          ├─ MovimientosProductoPort              ¿cambió lote o unidad con movimientos? → 409 CAMBIO_NO_PERMITIDO
          └─ TransaccionPort.ejecutar
               ├─ ProductoRepositoryPort.guardar        UPDATE … WHERE id AND clinica_id AND version; version + 1
               └─ HistorialRepositoryPort.registrar     fila nueva si cambió el precio o la categoría de impuesto
     ─► se vuelve a leer el producto (con sus mínimos por sede) y se responde
◄─── 200 { productoId, codigo, …, precioBase: "1300.00", version: 3, stockMinimo: [...] }
```

- **Dueño del precio (BR-001, BR-002).** El precio vive solo en `producto.precio_base`; M4 no factura. Los nombres de la vista (`productoId`, `codigo`, `nombre`, `presentacion`, `categoria`, `unidad`, `requiereReceta`, `facturableEnAtencion`, `manejaLote`, `precioBase`, `categoriaImpuesto`) son los de `S-M4-01` en `docs/contratos-integracion.md`, para que M4-006 los exponga a M1-008 y M3-007 sin traducir.
- **Importes exactos (NFR-001).** `PrecioBase` envuelve `decimal.js`; entra como texto decimal (`"1200"`, `"1200.50"`), se guarda en `NUMERIC(12,2)` y sale con 2 decimales (`"1200.00"`). Un número JSON, 3 decimales, un negativo o más de 9.999.999.999,99 es `PRECIO_INVALIDO`. El adaptador manda y lee el precio como texto, nunca como `number`.
- **Historial (FR-003, SC-001, FR-005).** Cada alta y cada cambio de precio o de categoría de impuesto agrega una fila a `producto_precio_historial` (precio y categoría anteriores y nuevos, quién, cuándo) en la misma transacción que el cambio: si el guardado pierde la carrera de versión, no queda fila. La tabla solo se agrega: el puerto no tiene operación de cambio ni de borrado. Lo ya informado o dispensado conserva el precio de su momento porque ninguna fila anterior se toca.
- **Reglas por categoría (FR-002, caso límite 1).** Medicamento y vacuna siempre manejan lote (pedir `manejaLote: false` es `DATOS_INVALIDOS` en ese campo; el CHECK `producto_lote_por_categoria_chk` lo repite en la base). El medicamento requiere receta por defecto y es editable. Si no se envían, `requiereReceta` y `manejaLote` toman el valor de la categoría al crear y se conservan al editar.
- **Código único (FR-002).** Se guarda en mayúsculas (`amx-250` = `AMX-250`); índice único `uq_producto_clinica_codigo (clinica_id, codigo)`; la violación, también en una carrera, se traduce de `P2002` a 409 `CODIGO_PRODUCTO_DUPLICADO`. Un producto archivado conserva su código. El código no se edita: el `PUT` no lo acepta (campo desconocido, 400).
- **Archivar (caso límite 3).** `PATCH …/archivar` pone `estado = ARCHIVADO`; no hay `DELETE` ni método de borrado. Un archivado sale de la lista (salvo `incluirArchivados=true`) y responde 404 al editar, archivar, ver historial o definir mínimos.
- **Stock mínimo (FR-004).** `PUT …/stock-minimo` con `items[] { sedeId, stockMinimo }`. Orden de errores: forma (400), producto (404), sedes (403 `SEDE_NO_PERMITIDA` si alguna no está en el claim `sedes` del token; no se guarda ninguna), versión (409). Solo se tocan las sedes enviadas. Guardar sube la versión del producto, en la misma transacción.
- **Concurrencia.** `updateMany` con `clinicaId` y `version` en el `where` y `version: { increment: 1 }`; `count = 0` → `VERSION_EN_CONFLICTO` (409).
- **Auditoría.** `creado_por`, `creado_en`, `actualizado_por`, `actualizado_en`; las fechas las fija la aplicación con el puerto de reloj; las de la respuesta llevan el offset de la zona de la clínica.
- **Errores de la base.** Cualquier fallo de Prisma que no sea el índice único se reemplaza por uno con solo el código (no se filtran datos de la consulta al log).

---

## 2. Archivos por capa

### Dominio (`src/domain/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `model/catalogo/producto.ts` | Entidad inmutable `Producto` (`crear`, `conDatos`, `archivar`, `tocado`), VO `PrecioBase` (decimal.js), enumeraciones, reglas por categoría, `CambioDePrecio` | FR-001, FR-002, FR-003, T004, T019 |
| `model/catalogo/stock-minimo.ts` | VO `StockMinimo` y `listaDe` (valida la lista: sede uuid sin repetir, decimal >= 0, 2 decimales) | FR-004, T004 |
| `errors/producto-no-encontrado.error.ts`, `codigo-producto-duplicado.error.ts`, `precio-invalido.error.ts`, `cambio-no-permitido.error.ts` | Errores tipados (404, 409, 400, 409) con el mensaje exacto del plan | T005 |
| `ports/in/catalogo/gestionar-productos.use-case.ts` | Puerto de entrada: `listar`, `crear`, `editar`, `archivar`, `historialDePrecios`, `definirStockMinimo` y las vistas | T006 |
| `ports/out/catalogo/producto.repository.port.ts` | Acceso a datos de `producto`: `listar`, `buscar`, `crear`, `guardar` (sin borrado) | T006 |
| `ports/out/catalogo/producto-sede.repository.port.ts` | Acceso a datos de `producto_sede`: `listarDe`, `definir` | T006 |
| `ports/out/catalogo/producto-precio-historial.repository.port.ts` | Acceso a datos del historial: `registrar`, `listar` (solo agrega) | T006 |
| `ports/out/catalogo/movimientos-producto.port.ts` | `tieneMovimientos`: base del caso límite 2 | T006, T025 |

### Aplicación

| Archivo | Qué hace | Cubre |
|---|---|---|
| `application/services/catalogo/gestionar-productos.service.ts` | Caso de uso: clínica y sedes del token, proveedor preferido, caso límite 2, transacción producto + historial, vistas con la zona de la clínica | FR-001 a FR-005, SC-001 |

### Infraestructura

| Archivo | Qué hace | Cubre |
|---|---|---|
| `infrastructure/adapters/in/http/catalogo/gestionar-productos.controller.ts` | Las 6 rutas bajo `/admin/productos` con `@Roles('ADMIN_CLINICA')` y OpenAPI | T014 a T018, T023, T027 |
| `infrastructure/adapters/in/http/catalogo/productos.dto.ts` | Cuerpos, consulta y respuestas (las reglas son del dominio; precio y mínimos como texto) | T015, T016 |
| `infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository.ts` | Acceso a datos con Prisma Client tipado y `clinicaId` siempre; precio como texto; `P2002` → código duplicado | T007 |
| `…/prisma-producto-sede.repository.ts` | Mínimos por sede: `updateMany` con `clinicaId` y, si no había fila, `create` | T007 |
| `…/prisma-producto-precio-historial.repository.ts` | Historial: solo `create` y `findMany` | T007 |
| `…/movimientos-producto-pendiente.adapter.ts` | **Reemplazado en M4-003** por `inventario/prisma-movimientos-producto.adapter.ts`, que consulta `movimiento_inventario` con `clinicaId` | T025 |
| `…/traduccion-errores-prisma.ts` | Traducción común de errores de Prisma sin datos de la consulta | T007 |
| `infrastructure/config/catalogo.module.ts` (modificado) | Cablea puertos, caso de uso y controller de productos | T003 |
| `prisma/schema.prisma` (modificado) | Modelos `Producto`, `ProductoSede`, `ProductoPrecioHistorial` y la relación inversa en `Proveedor` | T002 |
| `prisma/migrations/20261204000200_gestionar_productos/migration.sql` | Tres tablas, CHECK (enumeraciones, precio >= 0, lote por categoría, código), índice único `(clinica_id, codigo)`, índices de lista e historial, claves foráneas sin cascada | T002 |

### Frontend (`frontend/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `src/api/productos.ts` | Cliente de los 6 endpoints, listas de enumeraciones | T020 |
| `src/lib/importes.ts` (+ `.test.ts`) | Validación y formato de importes como texto (punto de miles, coma decimal) sin pasar por `number` | NFR-001 |
| `src/pages/catalogo/GestionarProductosPage.tsx` | Pantalla «Productos» (`/configuracion/productos`): carga, vacío, error legible con reintento, búsqueda, categoría, archivados, tabla, archivar con confirmación, recarga ante `VERSION_EN_CONFLICTO` | T020 |
| `src/pages/catalogo/FormularioDeProducto.tsx` | Formulario en ventana (nuevo y edición): validación local, lote bloqueado en medicamento y vacuna, proveedor preferido de la lista de M4-001, errores del servidor junto a su campo | T020 |
| `src/pages/catalogo/StockMinimoModal.tsx` | Mínimo por sede: solo las sedes activas del usuario (`GET /api/sedes` de M0 ∩ `sesion.sedes`) | T020, US2 |
| `src/pages/catalogo/HistorialDePreciosModal.tsx` | Historial con precios con formato, el alta y la fecha en la zona de la clínica | T020, SC-001 |
| `src/pages/catalogo/productos-etiquetas.ts`, `GestionarProductos.module.css` | Textos en español y estilos | T020 |
| `src/lib/roles.ts` (base, modificado) | `PANTALLAS` con «Productos» para `ADMIN_CLINICA` (la spec nombra solo al administrador) | T020 |
| `src/App.tsx` (base, modificado) | Ruta `/configuracion/productos` con `RequiereRol` | T020 |

### Pruebas

| Archivo | Qué prueba |
|---|---|
| `test/unit/catalogo/producto-dominio.spec.ts` (27) | `PrecioBase`, reglas por categoría, faltas de datos juntas, editar, archivar y `StockMinimo.listaDe` |
| `test/unit/catalogo/gestionar-productos.service.spec.ts` (17) | Caso de uso con acceso a datos en memoria y reloj fijo, incluido el deshacer de la transacción |
| `test/unit/catalogo/productos-infraestructura.spec.ts` (11) | Adaptadores Prisma con cliente falso: filtro por clínica, `P2002`, versión en el `where`, precio como texto, historial que solo agrega |
| `test/e2e/gestionar-productos.e2e-spec.ts` (29) | Cada escenario y caso límite de la spec, errores, roles, aislamiento, OpenAPI, importes e historial, con la app real y acceso a datos en memoria |
| `test/integration/catalogo/gestionar-productos.repository.spec.ts` (8) | PostgreSQL real: índice único y carrera, transacción, versión, CHECK y claves foráneas, aislamiento. **Se omite sin `TEST_DATABASE_URL`** |
| `test/support/productos-memoria.ts` | Dobles en memoria de los cuatro puertos (productos, mínimos, historial, movimientos) |
| `test/support/app-catalogo.ts` (modificado) | Registra los dobles de productos en la app de pruebas de `catalogo` |
| `frontend/src/pages/catalogo/GestionarProductosPage.test.tsx` (18) | Pantalla con `fetch` simulado |
| `frontend/src/lib/importes.test.ts` (4) | Formato y validación de importes |

---

## 3. Cómo probar

```bash
# Backend
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Solo esta feature
npx jest test/unit/catalogo/producto test/unit/catalogo/gestionar-productos && npm run test:e2e -- gestionar-productos
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/farmacia npx jest test/integration/catalogo/gestionar-productos
# Frontend
cd frontend && npm run build && npm test
```

Validar el esquema sin PostgreSQL: `prisma validate` con los motores simulados del brief y `DATABASE_URL` de ejemplo, solo en la línea de comandos.

---

## 4. Decisiones de implementación (por confirmar)

- **Historial desde el alta.** La primera fila del historial es el alta (precio y categoría anteriores nulos), para que el historial cuente toda la vida del precio. La spec pide historial de cada cambio; el alta no lo es estrictamente.
- **Archivado definitivo en esta feature.** La spec solo habla de archivar; el plan dice que un archivado responde 404 al editar. No hay endpoint para desarchivar.
- **El archivado y el historial.** El historial de un producto archivado responde 404 (el plan lo dice así), aunque las filas se conservan.
- **Código.** Se guarda en mayúsculas, sin espacios en los extremos, de 1 a 40 caracteres con letras, números, punto, guion y guion bajo. Es único por clínica también entre archivados.
- **Campos que la spec no fija.** Nombre 1 a 200 caracteres; presentación obligatoria de 1 a 100; precio máximo 9.999.999.999,99 (`NUMERIC(12,2)`); stock mínimo con el mismo máximo.
- **`requiereReceta` y `manejaLote` opcionales.** El plan los marca obligatorios «con las reglas por categoría»; se aceptaron opcionales con el valor de la categoría por defecto (al editar, se conserva el actual). Pedir `manejaLote: false` en medicamento o vacuna se rechaza (no se corrige en silencio).
- **Proveedor preferido.** Debe existir en la clínica (activo o inactivo); solo se verifica al crear o cuando cambia. `null` lo quita.
- **Stock mínimo.** El `PUT` define solo las sedes enviadas y deja las demás; no hay forma de borrar un mínimo (se define en `0`). Guardarlo sube la versión del producto, porque el plan dice que `version` es la del producto. El catálogo devuelve los mínimos de todas las sedes del producto, no solo las del usuario. Las sedes se validan contra el claim `sedes` del token, no contra la lista de sedes de M0 (el plan dice «sedes del token»).
- **Orden de errores del stock mínimo:** 400, 404, 403, 409.
- **Movimientos pendientes.** El caso límite 2 usa el puerto `MovimientosProductoPort`; hasta M4-003 su adaptador responde siempre `false`. M4-003 debe reemplazarlo por una consulta real a la tabla de movimientos.
- **Pantalla solo para `ADMIN_CLINICA`**, porque la spec nombra solo al administrador. El precio se escribe con punto decimal (`1200.50`) y se muestra con formato colombiano; la pantalla no acepta la coma.
- **Migración sin `pg_trgm` ni `unaccent`.** El plan no los pide; la búsqueda usa `ILIKE` (insensible a mayúsculas, sensible a tildes).

## 5. Cambios a archivos compartidos y de la base

- `src/infrastructure/config/catalogo.module.ts`, `test/support/app-catalogo.ts`, `prisma/schema.prisma`: aditivos (el modelo `Proveedor` ganó la relación inversa `productos`, sin columna nueva).
- Base común (`// Feature BASE`): solo `frontend/src/lib/roles.ts` y `frontend/src/App.tsx` (una pantalla y una ruta más, aditivo). Ningún otro archivo de la base se cambió y ninguna prueba de M4-001 se modificó.

## 6. Dependencias nuevas

Ninguna (`decimal.js` ya estaba en la base).

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Cada cambio de precio o de impuesto queda en el historial (FR-003, SC-001, escenario «Cambio de precio») | En `editar` la condición de registrar el historial pasó a `false` | Falló 1 unitaria («Cambio de precio…») y 4 e2e («Cambio de precio…», «FR-003…», «editar con versión vieja…» y «SC-001…») | Sí |
| Solo las sedes del usuario (FR-004, escenario «Otra sede») | En `definirStockMinimo` la comprobación de sedes del token pasó a `false` | Falló 1 unitaria y 1 e2e («Otra sede…») | Sí |

## 8. Pendiente

- La migración y la prueba de integración no se han ejecutado contra un PostgreSQL real (solo `prisma validate` con motores falsos). Lo que solo se comprueba allí: el índice único real y la carrera, los CHECK y las claves foráneas, la transacción producto + historial, el `NUMERIC(12,2)` y el aislamiento (T002, T007 y T013 siguen `[ ]`).
- El caso límite 2 con movimientos reales quedó completo en M4-003 (T025 `[x]`: adaptador real, e2e tras una entrada real y prueba de integración que se omite sin PostgreSQL). T026 `[x]` desde M4-006: el kardex y los lotes se conservan al archivar (M4-003) y el archivado deja de ofrecerse en `GET /api/productos` (e2e de M4-006).
- La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.
- T017 del plan base (enlace a esta feature) no se marca: queda para el cierre por el orquestador.

## 9. Cambios posteriores

- T021 quedó verificada en `test/e2e/gestionar-productos.e2e-spec.ts`. La prueba guarda un mínimo de 50 por la API de catálogo. El módulo de alertas de M4-011 devuelve una lista vacía para `STOCK_BAJO` cuando la existencia es 50. Tras reducirla a 30 mediante la API de ajustes, la alerta identifica el producto y devuelve las cantidades `30.00` y `50.00`. La suite usa el registro de movimientos en memoria de inventario, por lo que la prueba de cambio de lote y unidad registra su movimiento mediante la API de entradas.
- En la revalidación de auditoría, Jest aprobó 864 pruebas en 61 suites, omitió 113 de integración en 14 suites y aprobó las 340 e2e en 15 suites. Vitest aprobó 149 pruebas en 17 archivos con la configuración de Vite cargada desde Node. El cargador de configuración de esbuild falló por permisos en los comandos npm del frontend.
