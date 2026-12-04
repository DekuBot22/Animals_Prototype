# Implementación: Consultar existencias y kardex (M4-004)

**Spec**: [consultar_existencias_y_kardex.md](../1-functional/consultar_existencias_y_kardex.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-004-consultar-existencias-y-kardex.md](../4-testing/TC-004-consultar-existencias-y-kardex.md)
**Rama**: `feature/M4-004-consultar-existencias-y-kardex` (la crea el usuario)

Mapa de dónde está el código de M4-004. Es solo lectura: no crea tablas ni migración y reutiliza el contexto `inventario` de M4-003 (lotes y kardex) y el catálogo de M4-002 (productos y stock mínimo). Además, por corrección del orquestador, hace que esta pantalla y la de entradas reaccionen al cambio de sede activa sin recargar (sección 5).

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M4-004`.

---

## 1. Recorrido de una petición

`GET /api/existencias?soloBajoMinimo=true` con el token de un auxiliar de farmacia y `X-Sede-Id` de su sede:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('AUX_FARMACIA','ADMIN_CLINICA'): otro rol → 403 PROHIBIDO
     ─► SedeGuard (@RequiereSede)    X-Sede-Id debe estar en el claim `sedes` → 403 SEDE_NO_PERMITIDA
     ─► ConsultarExistenciasYKardexController   solo traduce HTTP (@SedeActiva() entrega la sede)
     ─► ConsultarExistenciasYKardexService.existencias(actor, sedeId, consulta)
          ├─ filtroDe                      q, categoria, soloBajoMinimo; mal formados → 400 DATOS_INVALIDOS (todos juntos)
          ├─ hoy = fechaLocal(reloj.ahora(), actor.zonaHoraria)      día local de la clínica
          ├─ ExistenciasRepositoryPort.listar | listarTodos          productos ACTIVOS + lotes de la sede + mínimo de la sede
          └─ consolidarExistencia (dominio) por producto             suma de no vencidos, FEFO, vencidos al final
◄─── 200 { items: [ { productoId, codigo, nombre, unidad, stockMinimo, existencia, bajoMinimo, lotes: [...] } ], pagina, tamanoPagina, total }
```

`GET /api/kardex?productoId=…&desde=2026-12-01&hasta=2026-12-31[&loteId=…]`: forma y rango (400) → producto (404 `PRODUCTO_NO_ENCONTRADO` si no existe, es de otra clínica o está archivado) → `KardexRepositoryPort.listar` (clínica, sede, producto, rango, lote) → movimientos del más antiguo al más reciente.

- **Existencia disponible (decisión de diseño de la spec, FR-001).** Es la suma de los lotes NO vencidos de la sede, incluidos los negativos y el lote técnico `SIN-LOTE`. Los vencidos no suman. La regla vive en `consolidarExistencia` (dominio, sin NestJS ni Prisma) y la usan igual la lista y el filtro «bajo el mínimo».
- **Vencido.** `Lote.estaVencidoEl(hoy)` (M4-003): fecha de vencimiento anterior a hoy en la zona de la clínica; el día del vencimiento todavía sirve. `hoy` sale del puerto de reloj y de `actor.zonaHoraria`, nunca de la hora del navegador ni de UTC.
- **Lotes en la respuesta (FR-001, FR-003).** Un solo arreglo `lotes`: primero los vigentes en orden FEFO (vence antes, primero; `SIN-LOTE`, que no vence, al final de los vigentes; desempate por código) y después los vencidos, con `vencido: true`. Cada lote lleva `negativo: true` si su saldo es menor que 0. La pantalla muestra los vencidos en una sección aparte («Vencidos (no suman)»).
- **Bajo el mínimo.** `existencia < stockMinimo` de la sede. Como depende de los lotes vigentes de hoy, el filtro se calcula sobre todos los productos que cumplen q y categoría y después se pagina en el servicio.
- **Kardex (FR-002).** Un rango de como máximo 365 días de diferencia entre `desde` y `hasta` (ambos días locales, incluidos); más es 400 `DATOS_INVALIDOS` con el campo `hasta`. El rango se traduce a instantes con el inicio del día local de la clínica (`desde` incluido, día siguiente a `hasta` excluido). Cada línea trae tipo, origen (`origenTipo`, `origenId` y `referencia`, por ejemplo `RX-000045`), lote, cantidad con signo, saldo del lote, costo (solo entradas), autor y hora con el offset de la zona de la clínica.
- **Importes.** Cantidades, mínimos y saldos viajan como texto decimal con 2 decimales; las sumas usan `decimal.js`.
- **Sin migración.** No se crean tablas; las consultas usan los índices de M4-003 (`idx_movimiento_kardex`, `uq_lote_clinica_sede_producto_codigo`). Los lotes en 0 no se listan.

---

## 2. Archivos por capa

### Dominio (`src/domain/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `model/inventario/existencia-disponible.ts` | `consolidarExistencia` (suma de no vencidos, FEFO, vencidos al final, lotes en 0 fuera) y `estaBajoMinimo` | FR-001, FR-003, T003, T015 |
| `model/inventario/kardex.ts` | `validarConsultaDeKardex` (producto, fechas, lote, rango máximo de 365 días), `LineaDeKardex`, `diasEntre`, `diaSiguiente` | FR-002, T003, T016 |
| `ports/in/inventario/consultar-existencias-y-kardex.use-case.ts` | Puerto de entrada: `existencias`, `kardex` y las vistas | T005 |
| `ports/out/inventario/existencias.repository.port.ts` | Acceso a datos de lectura: `listar`, `listarTodos` (productos activos con lotes y mínimo de la sede) | T005 |
| `ports/out/inventario/kardex.repository.port.ts` | Acceso a datos de lectura: `listar` por clínica, sede, producto, rango y lote | T005 |

No hay errores nuevos: se reutilizan `PRODUCTO_NO_ENCONTRADO` (M4-002) y `DATOS_INVALIDOS` (base) (T004).

### Aplicación

| Archivo | Qué hace | Cubre |
|---|---|---|
| `application/services/inventario/consultar-existencias-y-kardex.service.ts` | `existencias` y `kardex`: filtros, día local desde el reloj, orden de errores 400 → 404, vistas con la zona de la clínica | FR-001 a FR-003 |

### Infraestructura

| Archivo | Qué hace | Cubre |
|---|---|---|
| `adapters/in/http/inventario/consultar-existencias-y-kardex.controller.ts` | `GET /api/existencias` y `GET /api/kardex` con `@Roles`, `@RequiereSede` y OpenAPI | T011, T014, T017 |
| `adapters/in/http/inventario/existencias-kardex.dto.ts` | Consultas y respuestas (Swagger) | T011, T014 |
| `adapters/out/persistence/inventario/prisma-existencias.repository.ts` | Productos activos de la clínica + lotes con saldo distinto de 0 + mínimos de la sede, en 3 consultas por página (sin N+1), siempre con `clinicaId` | T006 |
| `adapters/out/persistence/inventario/prisma-kardex.repository.ts` | Movimientos por clínica, sede, producto, rango (límite superior excluido) y lote, orden ascendente | T006 |
| `config/inventario.module.ts` (modificado, aditivo) | Cablea los dos puertos de salida, el caso de uso y el controller; exporta el caso de uso para M4-005 y M4-006 | T002 |

### Frontend (`frontend/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `src/api/existencias.ts` | Cliente de los 2 endpoints (con `X-Sede-Id`) | T012 |
| `src/pages/inventario/ConsultarExistenciasYKardexPage.tsx` | Pantalla «Existencias y kardex» (`/inventario`): carga, vacío, error legible con reintento, búsqueda, categoría, «solo bajo el mínimo», tabla con lotes FEFO, negativo señalado («Negativo: ajustar»), vencidos aparte, paginación | T012 |
| `src/pages/inventario/KardexModal.tsx` | Kardex del producto en ventana: fechas (por defecto, del primer día del mes a hoy en la zona de la clínica), lote, tabla con tipo, origen, cantidad con signo y saldo | T012, US2 |
| `src/pages/inventario/existencias-etiquetas.ts` | Textos de los tipos de movimiento, cantidades con signo y formato colombiano, `hoyEnZona` | T012 |
| `src/pages/inventario/ConsultarExistenciasYKardex.module.css` | Estilos | T012 |
| `src/auth/sedeActiva.ts` (base, modificado) | `suscribirSedeActiva` y el hook `useSedeActiva` | corrección de sede |
| `src/pages/inventario/RegistrarEntradaDeMercanciaPage.tsx` (M4-003, modificado) | Reacciona al cambio de sede | corrección de sede |
| `src/lib/roles.ts`, `src/App.tsx` (base, modificados) | `PANTALLAS` con «Existencias y kardex» para `AUX_FARMACIA` y `ADMIN_CLINICA`; ruta `/inventario` con `RequiereRol` | T012 |

### Pruebas

| Archivo | Qué prueba |
|---|---|
| `test/unit/inventario/consultar-existencias-y-kardex.service.spec.ts` (18) | Dominio (suma, vencido, día del vencimiento, FEFO, rango de un año) y caso de uso con acceso a datos en memoria y reloj fijo |
| `test/unit/inventario/consultas-infraestructura.spec.ts` (4) | Adaptadores Prisma con cliente falso: filtro por clínica y sede, solo activos, lotes con saldo, texto decimal, rango |
| `test/e2e/consultar-existencias-y-kardex.e2e-spec.ts` (13) | Cada escenario y caso límite de la spec, filtros, sede, roles, aislamiento, SC-001 y OpenAPI, con la app real |
| `test/integration/inventario/consultar-existencias-y-kardex.repository.spec.ts` (4) | PostgreSQL real: SC-001, rango por día local, aislamiento y rendimiento con 3.000 productos. **Se omite sin `TEST_DATABASE_URL`** |
| `test/support/consultas-inventario-memoria.ts` | Dobles en memoria de los dos puertos de lectura (leen los almacenes de M4-002 y M4-003) |
| `test/support/app-inventario.ts` (modificado, aditivo) | Registra esos dobles en la app de pruebas |
| `frontend/src/pages/inventario/ConsultarExistenciasYKardexPage.test.tsx` (8) | Pantalla con `fetch` simulado |
| `frontend/src/pages/inventario/CambioDeSede.test.tsx` (5) | Cambio de sede sin recargar (ver sección 5) |

---

## 3. Cómo probar

```bash
# Backend
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Solo esta feature
npx jest test/unit/inventario/consult && npm run test:e2e -- consultar-existencias
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/farmacia npx jest test/integration/inventario/consultar
# Frontend
cd frontend && npm run build && npm test
```

---

## 4. Decisiones de implementación (por confirmar)

- **Lotes en 0 no se listan** (ni vigentes ni vencidos): no aportan a la existencia. Para el kardex de un lote agotado hay que dejar el lote en «Todos los lotes».
- **Un solo arreglo `lotes` con `vencido`**, como dice el contrato del plan; «aparte» se resuelve poniendo los vencidos al final y mostrándolos en una sección propia en la pantalla.
- **`negativo` en cada lote**: campo extra al contrato del plan para que la pantalla señale el lote («en rojo, con la indicación de ajustar») sin comparar textos.
- **Bajo el mínimo = estrictamente menor** que el mínimo de la sede. Un producto sin mínimo definido tiene mínimo `0.00`, así que solo cae bajo el mínimo si su existencia disponible es negativa. M4-011 (alertas) puede afinarlo.
- **Rango del kardex**: «máximo 1 año» = 365 días de diferencia entre `desde` y `hasta` (366 días contando ambos extremos). Más es `DATOS_INVALIDOS` en `hasta`.
- **`desde` y `hasta` obligatorios** en el kardex (el plan los marca así); la pantalla los llena con el mes en curso.
- **Productos archivados**: no salen en existencias y su kardex responde 404 (el plan lo dice así), aunque sus movimientos se conservan.
- **Usuario del kardex**: el backend entrega `registradoPor` (id). M4 no tiene los nombres de otros usuarios, así que la pantalla muestra «Usted», «Otro usuario» o «Sistema» (movimiento de un evento).
- **El caso de uso no depende de `ProductoSedeRepositoryPort`**: el mínimo de la sede lo lee el acceso a datos de existencias en la misma consulta (`producto_sede`).
- **Sin sede activa elegida, la pantalla espera** (no consulta) hasta que la barra de sede la fije; lo mismo ahora en «Entradas de mercancía».
- **No se agregó el botón «Registrar ajuste»**: es de M4-005 (la spec lo menciona como acción que se abre desde aquí). El lote negativo solo lleva la indicación «Negativo: ajustar».
- **Paginación en Swagger**: `pagina` y `tamanoPagina` vienen del DTO base y no aparecen como parámetros documentados (igual que en M4-003); sí se validan.

## 5. Reacción al cambio de sede activa (corrección del orquestador)

M4-003 dejó dicho que su pantalla leía la sede activa al cargar y que al cambiar la sede había que recargar la página. Ahora:

- `src/auth/sedeActiva.ts` (`// Feature BASE`, agrega marca de M4-004): `guardarSedeActiva` avisa a los suscritos cuando el valor guardado cambia de verdad; `suscribirSedeActiva(oyente)` devuelve la baja; `useSedeActiva()` (con `useSyncExternalStore`) entrega la sede como estado de React. `AppLayout` y `SedeActiva` no cambiaron: ya llamaban a `guardarSedeActiva` al elegir.
- Las pantallas «Existencias y kardex» y «Entradas de mercancía» usan `useSedeActiva()`: la sede es dependencia de su carga, así que al elegir otra sede piden de nuevo con la sede nueva en `X-Sede-Id`, vuelven a la primera página, descartan lo de la sede anterior y cierran el kardex, el detalle o el formulario abiertos. Una respuesta que llega tarde de la sede anterior se descarta (contador de petición), así que no pisa a la actual.
- El layout no se remonta (no hay `key` ni se recrea la ruta): la barra lateral es el mismo nodo y no vuelve a pedir la clínica ni las sedes.
- Si todavía no hay sede activa (primer ingreso, antes de que cargue `GET /api/sedes`), las pantallas no consultan; al fijarse la sede por primera vez cargan solas. Antes esa primera consulta salía sin `X-Sede-Id` y fallaba.
- Prueba: `CambioDeSede.test.tsx` (5), incluido que el nodo de la barra y el número de consultas de clínica y sedes no cambian, que el kardex abierto se cierra y que la respuesta tardía no pisa a la nueva.
- Las pruebas de M4-001 a M4-003 no se modificaron y siguen pasando.

## 6. Cambios a archivos compartidos y de la base

- `src/infrastructure/config/inventario.module.ts` y `test/support/app-inventario.ts`: aditivos (llevan la marca de M4-003 y debajo `// Feature M4-004`).
- Base común (`// Feature BASE`, aditivos): `frontend/src/auth/sedeActiva.ts` (suscripción y hook), `frontend/src/lib/roles.ts` (una pantalla más) y `frontend/src/App.tsx` (una ruta más). Ningún otro archivo de la base se cambió.
- Feature M4-003: `frontend/src/pages/inventario/RegistrarEntradaDeMercanciaPage.tsx` (reacción al cambio de sede; sus 10 pruebas siguen sin cambios y en verde).

## 7. Dependencias nuevas

Ninguna.

## 8. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Los lotes vencidos no suman a la existencia disponible (FR-001, escenario «Vencido») | `consolidarExistencia` suma todos los lotes con saldo en vez de solo los vigentes | Fallaron 5 unitarias y 3 e2e («Vencido…», «Existencia (caso límite)…», «filtros…») | Sí |
| El kardex abarca como máximo un año (caso límite) | El límite de 365 días pasó a 100.000 | Fallaron 2 unitarias y 1 e2e («Un año (caso límite)…») | Sí |
| El día del vencimiento todavía sirve (como M4-003) | `Lote.estaVencidoEl` pasó de `<` a `<=` (se restauró de inmediato; el archivo es de M4-003) | Fallaron 2 unitarias y 1 e2e | Sí |
| La pantalla reacciona al cambio de sede | `guardarSedeActiva` dejó de avisar a los suscritos | Fallaron las 5 de `CambioDeSede.test.tsx` | Sí |
| Una respuesta tardía de la sede anterior no pisa la nueva | Se quitó la comparación del contador de petición en la pantalla de existencias | Falló «una respuesta tardía…» | Sí |

## 9. Pendiente

- La prueba de integración (SC-001, aislamiento, rango por día local y rendimiento con 3.000 productos) no se ha ejecutado contra un PostgreSQL real: T006, T018 y T019 siguen `[ ]`. No hay migración en esta feature.
- La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.
- Los movimientos de salida por atención, dispensación y venta (M4-007 a M4-010) y los ajustes (M4-005) todavía no existen: las pruebas los siembran en el almacén en memoria; la pantalla los muestra sin cambios cuando existan.
- T001 (la rama) la ejecuta el usuario.
