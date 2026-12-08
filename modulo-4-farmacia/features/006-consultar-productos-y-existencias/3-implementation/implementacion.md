# Implementación: Consultar productos y existencias (M4-006)

**Spec**: [consultar_productos_y_existencias.md](../1-functional/consultar_productos_y_existencias.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato**: [S-M4-01](../2-technical/contracts/S-M4-01-consultar-productos-y-existencias.md) (manda `docs/contratos-integracion.md` de la raíz)
**Caso de prueba**: [TC-006-consultar-productos-y-existencias.md](../4-testing/TC-006-consultar-productos-y-existencias.md)
**Rama**: `feature/M4-006-consultar-productos-y-existencias` (la crea el usuario)

Mapa de dónde está el código de M4-006: el servicio `S-M4-01` que consumen M1-008 (ya hecho), M3-007 y, desde esta feature, el formulario de «Entradas de mercancía». Es solo lectura: no crea tablas ni migración, no tiene pantalla propia (lección 10) y reutiliza el contexto `inventario` (M4-003 y M4-004) y el catálogo de M4-002.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M4-006`.

---

## 1. Recorrido de una petición

`GET /api/productos?q=amox` que M1 hace con el token del veterinario, `X-Sede-Id`, `X-Modulo-Cliente: PACIENTES` y `X-Correlacion-Id`:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0 (sin token: 401 NO_AUTENTICADO)
     ─► RolesGuard                   @Roles('VETERINARIO','CAJERO','AUX_FARMACIA','ADMIN_CLINICA'): otro rol → 403 PROHIBIDO
     ─► SedeGuard (@RequiereSede)    X-Sede-Id debe estar en el claim `sedes` → 403 SEDE_NO_PERMITIDA
     ─► ValidationPipe               `pagina` y `tamanoPagina` (1 a 100) → 400 DATOS_INVALIDOS
     ─► ConsultarProductosYExistenciasController   solo traduce HTTP (@SedeActiva() entrega la sede)
     ─► ConsultarProductosYExistenciasService.consultar(actor, sedeId, consulta)
          ├─ parametrosDe                  q, categoria, soloConExistencia, paginación: todas las faltas juntas → 400
          ├─ hoy = fechaLocal(reloj.ahora(), actor.zonaHoraria)    día local de la clínica
          ├─ ProductoRepositoryPort.listar productos ACTIVOS de la clínica (M4-002), por nombre
          ├─ LotesDeSedeRepositoryPort.listarDe   una consulta con los lotes de esos productos en la sede
          └─ consolidarProductoConExistencia (dominio) por producto   existencia, lotes ofrecidos
◄─── 200 { items: [ { productoId, codigo, …, precioBase: "1500.50", existenciaSede: "80.00", lotes: [...] } ], pagina, tamanoPagina, total }
```

`GET /api/productos/{productoId}`: sede (403) → id que no es uuid, inexistente, de otra clínica o archivado = 404 `PRODUCTO_NO_ENCONTRADO` → mismo cálculo para un producto.

- **Existencia disponible (FR-002).** `existenciaSede` es la «existencia disponible» de M4-004: suma de los lotes NO vencidos de la sede, incluidos los negativos y el lote técnico `SIN-LOTE`. No se reescribe la regla: el dominio llama a `consolidarExistencia` de M4-004 para la suma, y una prueba comprueba que `GET /api/productos` y `GET /api/existencias` dan la misma cifra. Vencido = fecha anterior a hoy en la zona de la clínica; el día del vencimiento todavía sirve (`Lote.estaVencidoEl`, M4-003). `hoy` sale del puerto de reloj.
- **Lotes de la respuesta (FR-002, contrato).** Solo lotes no vencidos y reales: primero los de saldo positivo en orden FEFO (vence antes, primero; desempate por código) y al final los de saldo 0 o negativo (también en FEFO entre ellos), para que M1 registre un hecho físico con advertencia. Nunca vencidos. A diferencia de `GET /api/existencias`, aquí sí aparecen los lotes en 0 (el contrato lo exige) y no hay marcas `vencido` ni `negativo` (el contrato fija exactamente `{loteId, codigoLote, fechaVencimiento, cantidadDisponible}`).
- **Filtros (FR-003).** `q` busca en código, nombre y presentación sin distinguir mayúsculas; `categoria` es una de las cinco; `soloConExistencia` (por defecto `false`) deja los productos con existencia disponible mayor que 0. Como esa existencia depende de los lotes vigentes de hoy, con `soloConExistencia=true` el caso de uso recorre todos los productos que cumplen `q` y `categoria` (páginas de 100) y después pagina; sin el filtro pagina la base de datos.
- **Archivados (caso límite).** Solo se listan productos `ACTIVO`; el detalle de un archivado es 404. Es lo que comprueba M4-002 T026.
- **Máximo 100 por página (caso límite).** `tamanoPagina` de 1 a 100 (por defecto 20); 101, 0 o un texto es 400 `DATOS_INVALIDOS` con el campo (no se recorta en silencio). Es la paginación estándar de la base.
- **Importes (FR-004).** `precioBase` y todas las cantidades salen como texto decimal con 2 decimales (`"800.00"`, `"-2.00"`), nunca como número.
- **Solo lectura (BR-001).** El puerto de lotes solo tiene `listarDe`; el caso de uso no usa `crear` ni `guardar`; no hay rutas `POST`, `PUT`, `PATCH` ni `DELETE` en `/api/productos` (404).
- **Cabeceras.** `X-Modulo-Cliente` y `X-Correlacion-Id` se aceptan; la correlación se conserva en los errores.

---

## 2. Archivos por capa

### Dominio (`src/domain/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `model/inventario/producto-con-existencia.ts` | `ProductoConExistencia`, `consolidarProductoConExistencia` (existencia con la regla de M4-004, lotes no vencidos y reales: positivos FEFO y después 0 o negativos), `tieneExistencia` | FR-002, FR-003, T003 |
| `ports/in/inventario/consultar-productos-y-existencias.use-case.ts` | Puerto de entrada: `consultar`, `detalle` y la vista exacta del contrato | T005 |
| `ports/out/inventario/lotes-de-sede.repository.port.ts` | Puerto de salida de lectura: `listarDe(clinicaId, sedeId, productoIds)` (lotes en 0 y vencidos incluidos) | T005, BR-001 |

No hay errores nuevos: se reutiliza `PRODUCTO_NO_ENCONTRADO` (M4-002) y `DATOS_INVALIDOS`, `PROHIBIDO` y `SEDE_NO_PERMITIDA` de la base (T004). Los productos se leen con el `ProductoRepositoryPort` de M4-002 (`listar` y `buscar`).

### Aplicación

| Archivo | Qué hace | Cubre |
|---|---|---|
| `application/services/inventario/consultar-productos-y-existencias.service.ts` | `consultar` y `detalle`: parámetros validados juntos, día local del reloj, orden de errores 403 → 400/404, «solo con existencia» sobre todo lo filtrado | FR-001 a FR-004, BR-001 |

### Infraestructura

| Archivo | Qué hace | Cubre |
|---|---|---|
| `adapters/in/http/inventario/consultar-productos-y-existencias.controller.ts` | `GET /api/productos` y `GET /api/productos/{productoId}` con `@Roles` de los cuatro roles, `@RequiereSede` y OpenAPI | T013, T014, T017 |
| `adapters/in/http/inventario/consultar-productos-y-existencias.dto.ts` | Consulta y respuestas (Swagger) | T013, T014 |
| `adapters/out/persistence/inventario/prisma-lotes-de-sede.repository.ts` | Una consulta con `clinicaId` y `sedeId` para todos los productos de la página (sin N+1); cantidad como texto; solo lee | T006 |
| `config/inventario.module.ts` (modificado, aditivo) | Cablea el puerto de lotes, el caso de uso y el controller; exporta el caso de uso para M4-007 a M4-010 | T002 |

### Frontend (`frontend/`): sin pantalla nueva

| Archivo | Qué hace | Cubre |
|---|---|---|
| `src/api/entradas.ts` (M4-003, modificado) | `productosParaEntrada` pasa de `GET /admin/productos` (solo administrador) a `GET /api/productos` con `X-Sede-Id`, pidiendo todas las páginas de 100; tipo `ProductoConExistenciaApi` | M4-003 T020 |
| `src/pages/inventario/FormularioDeEntrada.tsx` (M4-003, modificado) | Usa el tipo `ProductoParaEntrada` y ya no filtra por `estado` (la respuesta no lo trae; el servicio solo ofrece activos) | M4-003 T020 |

No se tocó ningún archivo de la base común (`// Feature BASE`): ni menús, ni `roles.ts`, ni `App.tsx`.

### Pruebas

| Archivo | Qué prueba |
|---|---|
| `test/unit/inventario/consultar-productos-y-existencias.service.spec.ts` (16) | Dominio (existencia, lotes, FEFO, 0 y negativos, SIN-LOTE, día del vencimiento) y caso de uso con acceso a datos en memoria y reloj fijo: escenarios, archivados, sede, clínica, zona horaria, filtros, más de 100 productos con «solo con existencia», paginación, solo lectura |
| `test/unit/inventario/lotes-de-sede-infraestructura.spec.ts` (3) | Adaptador Prisma con cliente falso: filtro por clínica y sede, una sola consulta, texto decimal, sin escrituras |
| `test/contract/s-m4-01.contract.spec.ts` (18) | Contrato del lado proveedor: lee `docs/contratos-integracion.md`, compara con la copia de la feature, campos y tipos exactos de lista y detalle, errores con sus mensajes, roles, cabeceras, y las reglas con que M1-008 valida la respuesta |
| `test/e2e/consultar-productos-y-existencias.e2e-spec.ts` (14) | Cada escenario, caso límite, FR, BR y NFR de la spec con la app real y acceso a datos en memoria; OpenAPI |
| `test/integration/inventario/consultar-productos-y-existencias.repository.spec.ts` (3) | PostgreSQL real: aislamiento entre clínicas y sedes, archivado, lotes 0 y negativos al final, rendimiento con 3.000 productos. **Se omite sin `TEST_DATABASE_URL`** |
| `test/support/escenario-s-m4-01.ts` | Escenario compartido por e2e y contrato (clínica, tokens por rol, productos por la API de M4-002, entradas por la API de M4-003, siembra de lotes) |
| `test/support/consultas-inventario-memoria.ts`, `test/support/app-inventario.ts` (modificados, aditivos) | Doble en memoria `LotesDeSedeMemoria` y su registro en la app de pruebas |
| `frontend/src/pages/inventario/RegistrarEntradaDeMercanciaPage.test.tsx` (M4-003, modificado) | +3 pruebas «productos del formulario: GET /api/productos…»; las rutas simuladas que decían `/admin/productos` pasan a `/api/productos` |

---

## 3. Cómo probar

```bash
# Backend
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Solo esta feature
npx jest test/unit/inventario/consultar-productos test/unit/inventario/lotes-de-sede test/contract/s-m4-01 && npm run test:e2e -- consultar-productos
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/farmacia npx jest test/integration/inventario/consultar-productos
# Frontend
cd frontend && npm run build && npm test
```

---

## 4. Decisiones de implementación (por confirmar)

- **El lote técnico `SIN-LOTE` no se ofrece en `lotes[]`**, pero su cantidad sí suma en `existenciaSede`. El contrato exige `{loteId, codigoLote, fechaVencimiento, cantidadDisponible}` y M1 rechaza toda la respuesta (424 `FARMACIA_NO_DISPONIBLE`) si algún lote no trae una fecha `YYYY-MM-DD`, y `SIN-LOTE` no tiene fecha. Consecuencia: un producto sin lote responde `lotes: []` (igual que el simulador de M1) y quien registre un insumo no recibe un `loteId` para él; ver el informe (hallazgo 1).
- **«Solo con existencia» = existencia disponible mayor que 0** (no cuenta vencidos ni negativos), igual que el simulador de M1.
- **Los lotes de saldo 0 o negativo van al final también en FEFO entre ellos** (la spec solo pide «al final»).
- **`GET /api/productos` devuelve además `pagina`, `tamanoPagina` y `total`** (paginación estándar de la plataforma). El contrato solo documenta `items[]`; M1 acepta su ausencia y valida `total` si viene. Falta documentarlo en `docs/contratos-integracion.md`.
- **Orden de errores:** 401, 403 de rol, 403 de sede (guards), luego 400 (lista) o 404 (detalle). Un id que no es uuid responde 404 (como `/admin/productos`), no 400.
- **`q` sin mínimo de caracteres** (M1 ya exige 2 de su lado) y de hasta 100.
- **Formulario de entradas:** si la clínica tiene más de 100 productos activos, el formulario pide todas las páginas (una consulta por cada 100); con catálogos muy grandes convendría un buscador por texto.
- **Nombre de la prueba de contrato:** `s-m4-01.contract.spec.ts` (el plan dice `.contract-spec.ts`; Jest solo recoge `*.spec.ts`).

## 5. Cambios a archivos compartidos y de la base

- Aditivos (llevan las marcas anteriores y debajo `// Feature M4-006`): `src/infrastructure/config/inventario.module.ts`, `test/support/consultas-inventario-memoria.ts`, `test/support/app-inventario.ts`.
- De M4-003 (frontend): `src/api/entradas.ts`, `src/pages/inventario/FormularioDeEntrada.tsx` y `RegistrarEntradaDeMercanciaPage.test.tsx`. Sus 10 pruebas anteriores siguen en verde; solo cambió la ruta que simulan.
- **Base común (`// Feature BASE`): ningún archivo cambió.**
- Planes: `features/002-…/plan.md` (T026 `[x]`) y `features/003-…/plan.md` (T020 `[x]`), con sus notas; en sus `implementacion.md` y `TC-003` solo se actualizaron las líneas de pendientes.

## 6. Dependencias nuevas

Ninguna.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Los lotes vencidos nunca se ofrecen (FR-002, escenario «Búsqueda») | `consolidarProductoConExistencia` deja de filtrar los vencidos de `lotes` | Fallaron 6 unitarias y de contrato, y 2 e2e («Escenario «Búsqueda»…» y «FR-002…») | Sí |
| Los productos archivados no aparecen (caso límite y M4-002 T026) | La lista pasa `incluirArchivados: true` y el detalle deja de comprobar `activo` | Fallaron 2 unitarias o de contrato y 1 e2e («Caso límite «Los productos archivados no aparecen»…») | Sí |
| El formulario de entradas usa `GET /api/productos` (M4-003 T020) | `productosParaEntrada` vuelve a pedir `/admin/productos` | Fallaron 6 de las 13 pruebas de la pantalla | Sí |

## 8. Pendiente

- La prueba de integración (aislamiento entre clínicas y sedes, archivado, orden de lotes y rendimiento con 3.000 productos, p95 < 200 ms) no se ha ejecutado contra un PostgreSQL real: T006 y T018 siguen `[ ]`. No hay migración en esta feature.
- T001 (la rama) la ejecuta el usuario.
- El formulario de entradas se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.
- M3-007 aún no existe: su cliente no se ha comparado con este servicio. M1-008 sí se comparó (informe).
