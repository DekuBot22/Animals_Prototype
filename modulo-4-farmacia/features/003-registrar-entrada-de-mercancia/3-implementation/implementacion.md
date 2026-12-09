<!-- // Feature M4-003 -->
<!-- // Feature M4-012 -->
# Implementación: Registrar entrada de mercancía (M4-003)

**Spec**: [registrar_entrada_de_mercancia.md](../1-functional/registrar_entrada_de_mercancia.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-003-registrar-entrada-de-mercancia.md](../4-testing/TC-003-registrar-entrada-de-mercancia.md)
**Rama**: `feature/M4-003-registrar-entrada-de-mercancia` (la crea el usuario)

Mapa de dónde está el código de M4-003. Abre el contexto `inventario` (lotes, kardex, entradas) y deja el caso de uso `RegistrarEntradaDeMercanciaService`, que M4-012 reutilizará para recibir órdenes de compra. Reutiliza de `catalogo` los puertos de proveedores y productos, el reloj, el generador de identificadores y `@UsuarioActual()`.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M4-003`. Archivos compartidos o de la base que esta feature tocó: ver la sección 5.

---

## 1. Recorrido de una petición

`POST /api/entradas` con el token de un auxiliar de farmacia y `X-Sede-Id` de su sede, con 100 tabletas del lote AMX0925 (vence 2027-09-30):

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('AUX_FARMACIA','ADMIN_CLINICA'): otro rol → 403 PROHIBIDO
     ─► SedeGuard (@RequiereSede)    X-Sede-Id debe estar en el claim `sedes` → 403 SEDE_NO_PERMITIDA
     ─► ValidationPipe               campos desconocidos → 400 DATOS_INVALIDOS
     ─► RegistrarEntradaDeMercanciaController   solo traduce HTTP (@SedeActiva() entrega la sede)
     ─► RegistrarEntradaDeMercanciaService.registrar(actor, sedeId, comando)
          ├─ validarEntrada                  forma (400 DATOS_INVALIDOS, todas las faltas juntas) y después cantidades (400 CANTIDAD_INVALIDA)
          ├─ ProveedorRepositoryPort.buscar  404 PROVEEDOR_NO_ENCONTRADO; inactivo → 409 PROVEEDOR_INACTIVO
          ├─ ProductoRepositoryPort.buscar   por ítem: 404 PRODUCTO_NO_ENCONTRADO (no existe, otra clínica o archivado)
          ├─ loteDeItem                      sin lote → SIN-LOTE; con lote: 400 LOTE_OBLIGATORIO, 409 LOTE_VENCIDO (día local de la clínica)
          └─ TransaccionPort.ejecutar        todo o nada
               ├─ EntradaMercanciaRepositoryPort.crear
               └─ por ítem:
                    ├─ LoteRepositoryPort.asegurar      crea el lote sin existencia (ON CONFLICT DO NOTHING) o lee el existente
                    ├─ vencimiento distinto del existente → 409 LOTE_CON_OTRO_VENCIMIENTO (revierte todo)
                    ├─ EntradaItemRepositoryPort.crear
                    └─ MovimientoInventarioRepositoryPort.mover   lote.cantidad = cantidad + n y movimiento ENTRADA con el saldo devuelto
◄─── 201 { entradaId, lotes: [ { productoId, loteId, cantidadDisponible } ] }
```

- **Existencia por lote (FR-002, NFR-001).** `mover` es el único camino para cambiar la cantidad de un lote (T019): un `update` con `where { id, clinicaId, sedeId, productoId }` y `data { cantidadDisponible: { increment } }` (Prisma lo compila a `SET cantidad = cantidad + n`, sin leer antes) y el movimiento guarda el saldo que esa misma sentencia devolvió. Si el lote no es de esa clínica, sede y producto, el `update` no encuentra fila (P2025) y se lanza `LOTE_NO_VALIDO` sin escribir el movimiento.
- **Kardex (BR-002, SC-001).** Un movimiento `ENTRADA` por ítem, con cantidad con signo, saldo del lote, costo unitario, origen (`ENTRADA`, id de la entrada, id del ítem), referencia «Entrada <documento>», hora del servidor (puerto de reloj) y autor. El índice único `(clinica_id, origen_tipo, origen_linea_id, lote_id)` lo hace idempotente. La migración agrega un disparador que rechaza `UPDATE` y `DELETE` sobre `movimiento_inventario`.
- **Lote técnico (caso límite 1).** Un producto con `manejaLote = false` entra al lote `SIN-LOTE` de la sede (sin vencimiento, `es_tecnico`); el código y la fecha que lleguen se ignoran. `SIN-LOTE` no se acepta como código de un lote real.
- **Vencido (FR-003).** Vence si su fecha es anterior al día de hoy en la zona de la clínica; el día del vencimiento todavía sirve.
- **Existencia negativa (caso límite 2).** La entrada simplemente suma; un lote en -8 que recibe 30 queda en 22.
- **Una entrada no se edita (caso límite 3).** Ningún puerto tiene cambio ni borrado y no hay rutas PUT, PATCH ni DELETE.
- **Carrera al crear un lote.** `createMany` con `skipDuplicates` no aborta la transacción de PostgreSQL; el perdedor lee el lote que creó el ganador y compara el vencimiento.
- **Importes.** Cantidades y costos entran y salen como texto decimal con 2 decimales; subtotales y total con `decimal.js` (half-up). Un número JSON es `CANTIDAD_INVALIDA` o `DATOS_INVALIDOS`.
- **Lista y detalle (FR-004).** `GET /api/entradas` (sede activa) filtra por `desde` y `hasta` (días locales de la clínica, ambos incluidos) y `proveedorId`, más recientes primero. `GET /api/entradas/{id}` no usa la sede activa pero solo muestra entradas de las sedes del token; si no, 404 `ENTRADA_NO_ENCONTRADA`.

---

## 2. Archivos por capa

### Dominio (`src/domain/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `model/inventario/lote.ts` | `Lote` (técnico y con vencimiento), `normalizarCodigoLote`, `estaVencidoEl` | FR-002, FR-003, T004 |
| `model/inventario/movimiento-inventario.ts` | `MovimientoInventario`, tipos y orígenes del kardex, `validarMovimiento` (signo, costo solo en entradas) | BR-002, T004 |
| `model/inventario/entrada-mercancia.ts` | `EntradaMercancia`, `validarEntrada`, `loteDeItem`, `subtotalDeItem`, `valorTotal` | FR-001, FR-003, BR-001, T004 |
| `errors/proveedor-inactivo`, `lote-obligatorio`, `lote-vencido`, `lote-con-otro-vencimiento`, `lote-no-valido`, `cantidad-invalida`, `entrada-no-encontrada` `.error.ts` | Errores tipados con el mensaje exacto del plan | T005 |
| `ports/in/inventario/registrar-entrada-de-mercancia.use-case.ts` | Puerto de entrada: `registrar`, `listar`, `detalle` y las vistas | T006 |
| `ports/out/inventario/lote.repository.port.ts` | `asegurar` | T006 |
| `ports/out/inventario/movimiento-inventario.repository.port.ts` | `mover` | T006, T019 |
| `ports/out/inventario/entrada-mercancia.repository.port.ts` | `crear`, `listar`, `buscar` (sin cambio ni borrado) | T006 |
| `ports/out/inventario/entrada-item.repository.port.ts` | `crear`, `listarDe` | T006 |

### Aplicación

| Archivo | Qué hace | Cubre |
|---|---|---|
| `application/services/inventario/registrar-entrada-de-mercancia.service.ts` | `RegistrarEntradaDeMercanciaService`: valida, resuelve proveedor y productos, transacción entrada + lotes + ítems + kardex, lista y detalle | FR-001 a FR-004, T018 |

### Infraestructura

| Archivo | Qué hace | Cubre |
|---|---|---|
| `adapters/in/http/inventario/registrar-entrada-de-mercancia.controller.ts` | Las 3 rutas `/api/entradas` con `@Roles`, `@RequiereSede` y OpenAPI | T015 a T017, T024 |
| `adapters/in/http/inventario/entradas.dto.ts` | Cuerpos, consulta y respuestas (cantidades y costos como texto) | T015 |
| `adapters/in/http/contexto/sede-activa.decorator.ts` | `@SedeActiva()` (igual al de M1) | T015 |
| `adapters/out/persistence/inventario/prisma-lote.repository.ts` | `asegurar` | T007 |
| `…/prisma-movimiento-inventario.repository.ts` | `mover` (incremento en la base + movimiento) | T007, T019 |
| `…/prisma-entrada-mercancia.repository.ts`, `…/prisma-entrada-item.repository.ts` | Entradas e ítems, siempre con `clinicaId` | T007 |
| `…/prisma-movimientos-producto.adapter.ts` | `MovimientosProductoPort` real de M4-002 (T025): ¿hay movimientos del producto en la clínica? | T025 de M4-002 |
| `config/inventario.module.ts` | Cablea puertos, caso de uso y controller; importa `CatalogoModule` | T003 |
| `config/catalogo.module.ts` (modificado) | Usa el adaptador real de movimientos; exporta también el puerto de productos | T025 de M4-002 |
| `app.module.ts` (modificado) | Importa `InventarioModule` | T003 |
| `prisma/schema.prisma` (modificado) | Modelos `Lote`, `MovimientoInventario`, `EntradaMercancia`, `EntradaItem` y relaciones inversas en `Producto` y `Proveedor` | T002 |
| `prisma/migrations/20261204000300_registrar_entrada_de_mercancia/migration.sql` | 4 tablas, CHECK, índices únicos con `clinica_id`, claves foráneas sin cascada, disparador de solo inserción | T002 |

### Frontend (`frontend/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `src/api/entradas.ts` | Cliente de los 3 endpoints (con `X-Sede-Id`) y `productosParaEntrada` | T020 |
| `src/pages/inventario/RegistrarEntradaDeMercanciaPage.tsx` | Pantalla «Entradas de mercancía» (`/inventario/entradas`): carga, vacío, error con reintento, filtros por fecha, tabla, detalle | T020 |
| `src/pages/inventario/FormularioDeEntrada.tsx` | Formulario en ventana: proveedor activo, documento, ítems; lote y vencimiento solo si el producto maneja lote; validación local y errores del servidor | T020 |
| `src/pages/inventario/RegistrarEntradaDeMercancia.module.css` | Estilos | T020 |
| `src/lib/roles.ts`, `src/App.tsx` (base, modificados) | `PANTALLAS` con «Entradas de mercancía» para `AUX_FARMACIA` y `ADMIN_CLINICA`; ruta con `RequiereRol` | T020 |

### Pruebas

| Archivo | Qué prueba |
|---|---|
| `test/unit/inventario/entrada-dominio.spec.ts` (28) | Validación, lote por producto, lote técnico, kardex, importes |
| `test/unit/inventario/registrar-entrada-de-mercancia.service.spec.ts` (26) | Caso de uso con doble en memoria y reloj fijo: escenarios, casos límite, todo o nada, concurrencia, aislamiento, lista y detalle |
| `test/unit/inventario/inventario-infraestructura.spec.ts` (11) | Adaptadores Prisma con cliente falso (incremento sin leer antes, P2025, filtros por clínica, solo inserción) |
| `test/e2e/registrar-entrada-de-mercancia.e2e-spec.ts` (25) | Cada escenario y caso límite de la spec, roles, sede, errores, aislamiento, OpenAPI, T025 y T026 de M4-002 |
| `test/integration/inventario/registrar-entrada-de-mercancia.repository.spec.ts` (11) | PostgreSQL real: incremento atómico, todo o nada, CHECK, índices, disparador, aislamiento. **Se omite sin `TEST_DATABASE_URL`** |
| `test/support/inventario-memoria.ts`, `test/support/app-inventario.ts` | Dobles en memoria de los puertos de inventario y app de pruebas de `catalogo` + `inventario` (reloj fijo `2026-12-04T15:30Z`) |
| `frontend/src/pages/inventario/RegistrarEntradaDeMercanciaPage.test.tsx` (10) | Pantalla con `fetch` simulado |

---

## 3. Cómo probar

```bash
# Backend
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Solo esta feature
npx jest test/unit/inventario && npm run test:e2e -- registrar-entrada
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/farmacia npx jest test/integration/inventario
# Frontend
cd frontend && npm run build && npm test
```

---

## 4. Decisiones de implementación (por confirmar)

- **Vencimiento como fecha completa.** `fechaVencimiento` es `AAAA-MM-DD` (la spec dice «2027-09»; el contrato es una fecha). Vencido = anterior a hoy en la zona de la clínica.
- **Código de lote.** Se guarda en mayúsculas, de 1 a 40 caracteres (letras, números, punto, guion, guion bajo y barra). `SIN-LOTE` está reservado.
- **Producto sin lote.** El código y la fecha que se envíen se ignoran (van al lote técnico) en lugar de rechazarse.
- **Código sin fecha (o al revés)** en un producto con lote es `LOTE_OBLIGATORIO`.
- **Nuevo error `ENTRADA_NO_ENCONTRADA`** (404, «La entrada no existe en la clínica.») para el detalle: el plan no lo trae. El detalle solo muestra entradas de sedes del token.
- **Campos que la spec no fija.** Documento del proveedor de 1 a 60 caracteres; observaciones hasta 500; de 1 a 200 ítems; cantidad y costo hasta 9.999.999.999,99; costo con `DATOS_INVALIDOS` (no tiene error propio). No se rechaza un documento repetido del mismo proveedor.
- **Orden de errores.** Forma (400) → cantidades (400) → proveedor (404, 409) → productos (404) → lote por ítem (400, 409) → vencimiento de un lote existente (409, dentro de la transacción).
- **`mover` vive en el puerto de movimientos** (`MovimientoInventarioRepositoryPort`), no en un `InventarioRepository` aparte; `mover` no revisa vencimiento (eso es de cada caso de uso).
- **Columna `orden` en `entrada_item`** (no está en el plan) para conservar el orden de los ítems.
- **Respuesta de `POST`.** Un lote repetido en la misma entrada aparece una vez con su saldo final.
- **Vista de lista.** Trae el nombre del proveedor, el número de ítems y el valor total (suma de cantidad × costo), calculados al leer.
- **Interbloqueos.** Los ítems se procesan en el orden recibido; dos entradas simultáneas con los mismos lotes en distinto orden podrían esperarse entre sí en PostgreSQL. No se ordenan los ítems para no cambiar la respuesta.
- **Productos para el auxiliar de farmacia (resuelto en M4-006).** `productosParaEntrada` en `src/api/entradas.ts` ahora usa `GET /api/productos` (S-M4-01), que pueden consultar el auxiliar de farmacia y el administrador; manda `X-Sede-Id`, pide todas las páginas de 100 y ya no filtra por `estado` (el servicio solo ofrece activos). Antes usaba `GET /admin/productos`.
- **Cambio de sede.** La pantalla lee la sede activa al cargar; al cambiarla en la barra hay que recargar la pantalla (cambiarla en el layout para volver a montar las pantallas rompió pruebas de M4-002 y se descartó).

## 5. Cambios a archivos compartidos y de la base

- Reemplazo pedido por M4-002: se **borró** `src/infrastructure/adapters/out/persistence/catalogo/movimientos-producto-pendiente.adapter.ts` (el provisional) y se cambió `catalogo.module.ts` al adaptador real. Pruebas de M4-002 ajustadas solo en esa referencia: `test/unit/catalogo/productos-infraestructura.spec.ts` (se quitó el bloque del adaptador provisional, que ahora prueba `inventario-infraestructura.spec.ts`) y `test/integration/catalogo/gestionar-productos.repository.spec.ts` (usa el adaptador real). `catalogo.module.ts` también exporta `PRODUCTO_REPOSITORY_PORT`.
- Aditivos: `src/app.module.ts`, `prisma/schema.prisma`.
- Base común (`// Feature BASE`): `frontend/src/lib/roles.ts` y `frontend/src/App.tsx` (una pantalla y una ruta más). Además, `npx prettier --write` sobre `frontend/src` reformateó archivos del frontend de la base y de M4-001 y M4-002 (solo formato, sin cambio de lógica; sus pruebas siguen pasando).
- Ninguna otra prueba de M4-001 ni M4-002 se modificó.

## 6. Dependencias nuevas

Ninguna (`decimal.js` ya estaba en la base).

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Un código de lote existente con otro vencimiento se rechaza (FR-003, escenario «Otro vencimiento»; también «todo o nada») | En el servicio la comparación del vencimiento pasó a `false` | Fallaron 2 unitarias («Otro vencimiento…» y «NFR-001: todo o nada…») y 2 e2e («Otro vencimiento…» y «NFR-001: todo o nada…») | Sí |
| Un lote vencido se rechaza (FR-003, escenario «Vencido») | En `loteDeItem` la comparación con `hoy` pasó a comparar con `0000-00-00` | Fallaron 3 unitarias (dominio y caso de uso, incluida la de la zona horaria) y 1 e2e («Vencido…») | Sí |

## 8. Pendiente

- La migración y la prueba de integración no se han ejecutado contra un PostgreSQL real (solo `prisma validate` con motores falsos). Solo allí se comprueba: el incremento atómico con entradas simultáneas, `createMany` con `skipDuplicates`, el `update` con filtros extra en `where`, los CHECK, el disparador del kardex y las claves foráneas (T002, T007, T014, T019 y T025 siguen `[ ]`).
- La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real. T020 quedó `[x]` en M4-006: el auxiliar de farmacia ya elige productos con `GET /api/productos`.
- La consulta de existencias y del kardex es de M4-004: aquí las existencias se comprueban leyendo las tablas (o el doble en memoria).

## 9. Cambios posteriores

- En M4-012 se corrigió el orden de acceso a lotes en `registrar-entrada-de-mercancia.service.ts`. El servicio asegura los lotes y guarda los ítems antes del primer candado de stock. Las entradas directas y las recepciones aseguran y actualizan lotes en orden ascendente de `productoId` y `codigoLote`. La validación convierte los UUID de producto a minúsculas y la comparación de claves es independiente de la configuración regional del servidor. Los ítems conservan su posición original y el resultado devuelve el saldo final de cada lote en el orden de la entrada.
- M4-007, M4-009 y M4-010 también resuelven los lotes antes de tomar candados. Esas features ordenan sus candados por `loteId`. Queda por verificar en PostgreSQL la concurrencia entre esas operaciones y las entradas o recepciones, cuyas claves de ordenación son el producto y el código de lote.
- La unitaria «asegura todos los lotes y luego toma los candados en orden de producto y código de lote» mezcla mayúsculas y minúsculas en el UUID de un producto. Comprueba el orden de ambas operaciones y verifica que se guardan los ítems antes de mover existencias. Al quitar la ordenación falló por la secuencia de lotes, con la vacuna antes que la amoxicilina. Se restauró el servicio byte por byte y se verificó su SHA-256.
- En la revalidación de auditoría, Jest aprobó 864 pruebas en 61 suites, omitió 113 de integración en 14 suites y aprobó las 340 e2e en 15 suites. Vitest aprobó 149 pruebas en 17 archivos con la configuración de Vite cargada desde Node. El cargador de configuración de esbuild falló por permisos en los comandos npm del frontend.
