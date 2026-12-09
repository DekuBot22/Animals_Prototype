<!-- // Feature M4-005 -->
<!-- // Feature M4-012 -->
# Implementación: Registrar ajuste de inventario (M4-005)

**Spec**: [registrar_ajuste_de_inventario.md](../1-functional/registrar_ajuste_de_inventario.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-005-registrar-ajuste-de-inventario.md](../4-testing/TC-005-registrar-ajuste-de-inventario.md)
**Rama**: `feature/M4-005-registrar-ajuste-de-inventario` (la crea el usuario)

Mapa de dónde está el código de M4-005. Es una acción («Ajustar») dentro de la pantalla «Existencias y kardex» de M4-004, no una pantalla nueva. Reutiliza el contexto `inventario` de M4-003 (lotes y kardex: `MovimientoInventarioRepositoryPort.mover`) y el catálogo de M4-002 (productos). Deja el caso de uso `RegistrarAjusteDeInventarioService`, que M3-014 usará con el motivo `DEVOLUCION_CLIENTE`.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M4-005`.

---

## 1. Recorrido de una petición

`POST /api/ajustes` con el token de un auxiliar de farmacia y `X-Sede-Id` de su sede, con un conteo de 8 sobre un lote que tiene 10:

```text
HTTP ─► ContextoPeticionMiddleware   correlacionId
     ─► JwtAuthGuard                 token RS256 de M0
     ─► RolesGuard                   @Roles('AUX_FARMACIA','ADMIN_CLINICA'): otro rol → 403 PROHIBIDO
     ─► SedeGuard (@RequiereSede)    X-Sede-Id debe estar en el claim `sedes` → 403 SEDE_NO_PERMITIDA
     ─► ValidationPipe               campos desconocidos → 400 DATOS_INVALIDOS
     ─► RegistrarAjusteDeInventarioController   solo traduce HTTP (@SedeActiva() entrega la sede)
     ─► RegistrarAjusteDeInventarioService.registrar(actor, sedeId, comando)
          ├─ validarAjuste (dominio)        forma (400 DATOS_INVALIDOS, todas las faltas juntas) y después cantidades (400 CANTIDAD_INVALIDA)
          ├─ ProductoRepositoryPort.buscar  404 PRODUCTO_NO_ENCONTRADO (no existe, otra clínica o archivado)
          └─ TransaccionPort.ejecutar       todo o nada
               ├─ AjusteInventarioRepositoryPort.bloquearLote   candado de fila; 404 LOTE_NO_ENCONTRADO (otra clínica, sede o producto)
               ├─ resolverAjuste (dominio)  conteo: diferencia = contado − sistema (sin diferencia → 400); negativo que deja < 0 → 409 AJUSTE_EXCEDE_EXISTENCIA
               ├─ AjusteInventarioRepositoryPort.crear          fila de `ajuste_inventario`
               └─ MovimientoInventarioRepositoryPort.mover      lote.cantidad = cantidad ± n y movimiento AJUSTE_POSITIVO / AJUSTE_NEGATIVO con el saldo devuelto
◄─── 201 { ajusteId, tipo, cantidad, saldoLote }
```

- **Tres formas de pedir el ajuste (FR-001).** `tipo` (`POSITIVO` o `NEGATIVO`) con `cantidad` > 0, o `cantidadContada` (conteo físico, >= 0; el sistema calcula la diferencia con la existencia del lote en ese instante y el ajuste queda `POSITIVO` o `NEGATIVO` según el signo). Pedir las dos a la vez, o ninguna, es `DATOS_INVALIDOS`.
- **Motivo (FR-002, BR-001).** Obligatorio, uno de `CONTEO_FISICO`, `VENCIMIENTO`, `DANO`, `PERDIDA`, `DEVOLUCION_CLIENTE`, `CORRECCION`, `OTRO`; `OTRO` exige observación (hasta 500 caracteres). Un conteo solo se registra con `CONTEO_FISICO`. La migración repite las reglas con CHECK.
- **No dejar el lote por debajo de cero (FR-003).** `resolverAjuste` (dominio) compara el saldo vigente con la cantidad: un negativo que deja el lote por debajo de 0 es `AJUSTE_EXCEDE_EXISTENCIA`. Dejarlo exactamente en 0 sí se acepta. Un lote que ya está negativo solo admite ajustes positivos (o un conteo). El saldo se lee con el lote bloqueado (`bloquearLote` hace un `UPDATE ... cantidad = cantidad + 0` por Prisma, que toma el candado de fila hasta que termine la transacción), de modo que dos ajustes simultáneos del mismo lote se serializan y la regla se comprueba sobre el saldo real.
- **Kardex (FR-004, BR-001, SC-001).** Un movimiento por ajuste con tipo `AJUSTE_POSITIVO` o `AJUSTE_NEGATIVO`, cantidad con signo, saldo del lote, origen `AJUSTE` con el id del ajuste, referencia «Ajuste · <motivo en español>» (por ejemplo «Ajuste · Daño»), hora del servidor (puerto de reloj) y autor. Lo escribe `mover` (M4-003) en la misma transacción.
- **Auditoría (NFR-001).** `ajuste_inventario` guarda clínica, sede, producto, lote, tipo, cantidad, cantidad contada, motivo, observación, autor (del token) y hora (reloj).
- **Un ajuste no se edita ni se borra (caso límite).** El puerto solo escribe con `crear` (`bloquearLote` y `listarLotesDeProducto` son de lectura y candado); no hay rutas PUT, PATCH ni DELETE; la migración agrega un disparador que rechaza `UPDATE` y `DELETE` en `ajuste_inventario`. Un error se compensa con otro ajuste.
- **Baja por vencimiento.** Un lote vencido se puede ajustar: `mover` no revisa vencimiento (eso es de cada caso de uso).
- **Importes.** Cantidades y saldos entran y salen como texto decimal con 2 decimales; las sumas y la diferencia del conteo usan `decimal.js`. Un número JSON es `CANTIDAD_INVALIDA`.
- **Para M3-014.** `registrar(actor, sedeId, comando)` no lee nada de la petición HTTP: una devolución del cliente es un ajuste `POSITIVO` con motivo `DEVOLUCION_CLIENTE`. El caso de uso se exporta desde `InventarioModule`.

---

## 2. Archivos por capa

### Dominio (`src/domain/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `model/inventario/ajuste-inventario.ts` | `validarAjuste`, `resolverAjuste` (diferencia del conteo y regla de no bajar de cero), `cantidadConSigno`, `referenciaDeAjuste`, `ETIQUETA_MOTIVO`, `AjusteInventario` | FR-001 a FR-004, BR-001, T004 |
| `errors/ajuste-excede-existencia.error.ts` | `AJUSTE_EXCEDE_EXISTENCIA` (409) con el mensaje del plan | FR-003, T005 |
| `errors/lote-no-encontrado.error.ts` | `LOTE_NO_ENCONTRADO` (404) | T005 |
| `ports/in/inventario/registrar-ajuste-de-inventario.use-case.ts` | Puerto de entrada `registrar`, `lotesDelProducto` y sus vistas | T006 |
| `ports/out/inventario/ajuste-inventario.repository.port.ts` | `bloquearLote`, `crear` y `listarLotesDeProducto` (lectura, también lotes en 0); sin cambio ni borrado | T006 |

La traducción de los errores la hace el `ExceptionFilter` global de la base (hereda de `ErrorDominio`); no se tocó. Se reutilizan `PRODUCTO_NO_ENCONTRADO` (M4-002), `CANTIDAD_INVALIDA` (M4-003) y `DATOS_INVALIDOS` (base).

### Aplicación

| Archivo | Qué hace | Cubre |
|---|---|---|
| `application/services/inventario/registrar-ajuste-de-inventario.service.ts` | `RegistrarAjusteDeInventarioService`: `registrar` (valida, resuelve producto y lote, transacción ajuste + movimiento) y `lotesDelProducto` | FR-001 a FR-004, T015 |

### Infraestructura

| Archivo | Qué hace | Cubre |
|---|---|---|
| `adapters/in/http/inventario/registrar-ajuste-de-inventario.controller.ts` | `POST /api/ajustes` y `GET /api/ajustes/lotes` con `@Roles`, `@RequiereSede` y OpenAPI | T015, T019 |
| `adapters/in/http/inventario/ajustes.dto.ts` | Cuerpo y respuesta (cantidades como texto) | T015 |
| `adapters/out/persistence/inventario/prisma-ajuste-inventario.repository.ts` | `bloquearLote` (candado de fila), `listarLotesDeProducto` y `crear`, siempre con `clinicaId` | T007 |
| `config/inventario.module.ts` (modificado, aditivo) | Cablea el puerto, el caso de uso y el controller; exporta el caso de uso | T003 |
| `prisma/schema.prisma` (modificado, aditivo) | Modelo `AjusteInventario` y relaciones inversas en `Producto` y `Lote` | T002 |
| `prisma/migrations/20261204000500_registrar_ajuste_de_inventario/migration.sql` | Tabla `ajuste_inventario`, CHECK (tipo, cantidad > 0, motivo, contada solo en conteo físico, `OTRO` con observación), índices, claves foráneas sin cascada, disparador de solo inserción | T002 |

### Frontend (`frontend/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `src/api/ajustes.ts` | Cliente de `POST /api/ajustes` y `GET /api/ajustes/lotes` (con `X-Sede-Id`), motivos y sus textos | T016 |
| `src/pages/inventario/RegistrarAjusteDeInventario.tsx` | Ventana «Ajustar lote» con selector de lote (incluidos los de 0): contar en el estante, sumar o restar; motivo; observación (obligatoria con «Otro»); validación local; errores del servidor junto al campo | T016 |
| `src/pages/inventario/ConsultarExistenciasYKardexPage.tsx` (M4-004, modificado) | Botón «Ajustar» en cada lote con existencia (vigentes y vencidos), botón «Otro lote» por producto, aviso de éxito y recarga | T016 |

### Pruebas

| Archivo | Qué prueba |
|---|---|
| `test/unit/inventario/registrar-ajuste-de-inventario.service.spec.ts` (70) | Dominio y caso de uso con doble en memoria y reloj fijo: escenarios, casos límite, FR-001 a FR-004, BR-001, NFR-001, SC-001 |
| `test/unit/inventario/ajuste-infraestructura.spec.ts` (6) | Adaptador Prisma con cliente falso: candado de fila, aislamiento, error traducido, inserción, lista de lotes sin filtro de cantidad, sin cambio ni borrado |
| `test/e2e/registrar-ajuste-de-inventario.e2e-spec.ts` (25) | Cada escenario y caso límite con la app completa, roles, sede, errores, aislamiento, concurrencia en memoria, kardex por `GET /api/kardex`, OpenAPI |
| `test/integration/inventario/registrar-ajuste-de-inventario.repository.spec.ts` (9) | PostgreSQL real: candado con ajustes simultáneos, todo o nada, CHECK, disparador, aislamiento. **Se omite sin `TEST_DATABASE_URL`** |
| `test/support/inventario-memoria.ts`, `test/support/app-inventario.ts` (compartidos, aditivos) | `AjustesInventarioMemoria` y el cableado en la app de pruebas |
| `frontend/src/pages/inventario/RegistrarAjusteDeInventario.test.tsx` (12) | Pantalla con `fetch` simulado |

---

## 3. Cómo probar

```bash
# Backend
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Solo esta feature
npx jest test/unit/inventario/registrar-ajuste test/unit/inventario/ajuste-infra && npm run test:e2e -- registrar-ajuste
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/farmacia npx jest test/integration/inventario/registrar-ajuste
# Frontend
cd frontend && npm run build && npm test
```

---

## 4. Decisiones de implementación (por confirmar)

- **Conteo sin diferencia = `DATOS_INVALIDOS` (por confirmar).** Si lo contado es igual al saldo del lote, se rechaza con 400 `DATOS_INVALIDOS` en `cantidadContada` («nada que ajustar»); ni la spec ni el plan lo dicen y un ajuste de 0 no cabe en `cantidad > 0`. Alternativa: aceptarlo sin escribir nada.
- **Conteo y motivo.** Un conteo exige el motivo `CONTEO_FISICO` (si no, `DATOS_INVALIDOS` en `motivo`); y `CONTEO_FISICO` con `tipo` y `cantidad` también se acepta como ajuste directo (el motivo solo describe). En la pantalla, «Conteo físico» solo se ofrece en «Contar en el estante».
- **`tipo`/`cantidad` junto con `cantidadContada`**: `DATOS_INVALIDOS` (no se sabe cuál vale).
- **Un lote ya negativo** no admite otro ajuste negativo (quedaría más negativo); sí un conteo (por ejemplo contar 0 en −3 es un ajuste positivo de 3).
- **Orden de errores.** Forma (400) → cantidades (400) → producto (404) → lote (404) → conteo sin diferencia (400) → exceso (409, dentro de la transacción).
- **Observación** de hasta 500 caracteres: se le quitan los espacios de los extremos y, si después pasa de 500, se rechaza con `DATOS_INVALIDOS` (no se corta); vacía se guarda como nula. Se acepta en cualquier motivo, no solo en `OTRO`.
- **Referencia del kardex** «Ajuste · <motivo>» (por ejemplo «Ajuste · Daño»): así el kardex de M4-004 muestra el motivo sin cambiar su código.
- **Candado del lote por Prisma** (sin SQL crudo): `updateMany` con `increment: '0'` y luego lectura; un `SELECT ... FOR UPDATE` exigiría SQL crudo. Solo se comprueba con PostgreSQL real (pendiente).
- **Roles.** `AUX_FARMACIA` y `ADMIN_CLINICA`, exactamente los que el plan pone en el endpoint (tabla «Autorización» y contrato de `POST /api/ajustes`); la spec nombra solo al auxiliar como actor, pero el plan manda sobre los roles del endpoint y es el criterio de M4-003 y M4-004. Lo mismo en `GET /api/ajustes/lotes`.
- **Lotes en 0 (corrección tras auditoría).** M4-004 no lista los lotes en 0 y su lista no cambia. Para poder contar en un lote que el sistema tiene en 0 se agregó una consulta propia, `GET /api/ajustes/lotes?productoId=` (mismos roles y sede activa; responde `{ items }` con todos los lotes del producto en la sede, también los de 0 y los negativos, con `vencido` y `negativo`), y el puerto `listarLotesDeProducto`. Es un endpoint más que el plan (que decía 1). La ventana «Ajustar» trae un selector «Lote» con esa lista y la pantalla un botón «Otro lote» por producto; el botón «Ajustar» de cada lote sigue igual.
- **Botón «Ajustar» por lote** en las filas de «Existencias y kardex», incluidos los lotes vencidos y los negativos, y «Otro lote» por producto para elegir cualquiera, incluso uno en 0.
- **Ruta del componente.** El plan dice `pages/inventario/components/`; se dejó en `pages/inventario/` como el resto de la feature base de M4 (no existe la carpeta `components`).
- **Fecha de la migración** `20261204000500` (la siguiente al número de la feature, como pide el brief de M4).

## 5. Cambios a archivos compartidos y de la base

- Aditivos: `prisma/schema.prisma`, `src/infrastructure/config/inventario.module.ts`, `test/support/inventario-memoria.ts`, `test/support/app-inventario.ts`.
- Pantalla de M4-004 modificada: `frontend/src/pages/inventario/ConsultarExistenciasYKardexPage.tsx` (botón, aviso y ventana; sus 8 pruebas y las de `CambioDeSede.test.tsx` siguen pasando sin cambios).
- Archivos de la base (`// Feature BASE`): ninguno modificado.
- Ninguna prueba de features anteriores se modificó.

## 6. Dependencias nuevas

Ninguna.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Un ajuste negativo no deja el lote por debajo de cero (FR-003, escenario «Excede») | En `resolverAjuste` la condición del exceso pasó a `false && ...` | Fallaron 5 unitarias («Excede», 3 de FR-003 y el cálculo de dominio) y 4 e2e («Excede», FR-003 y la de concurrencia, y BR-001) | Sí |
| El motivo `OTRO` exige observación (caso límite) | En `validarAjuste` la condición pasó a `false && ...` | Falló 1 unitaria y 1 e2e («El motivo otro exige observación») | Sí |

## 8. Pendiente

- La migración y la prueba de integración no se han ejecutado contra un PostgreSQL real (solo `prisma validate` con motores falsos). Solo allí se comprueba el candado de fila con ajustes simultáneos, el `updateMany` con filtros de clínica, sede y producto, los CHECK, el disparador y las claves foráneas. T002, T007, T014 y T017 siguen `[ ]`.
- La pantalla se probó con `fetch` simulado, no contra el backend vivo ni con M0 real.
- M3-014 (devolución del cliente) aún no existe: `DEVOLUCION_CLIENTE` se prueba como motivo de un ajuste positivo.

## 9. Cambios posteriores

- T010 quedó verificada en `test/e2e/registrar-ajuste-de-inventario.e2e-spec.ts`. El consumidor de ventas de M4-010 deja en −3 el lote técnico. La API de M4-011 devuelve `EXISTENCIA_NEGATIVA` para ese lote. Tras el ajuste +3 con motivo `CORRECCION`, el saldo vuelve a cero y la consulta de alertas devuelve una lista vacía. La e2e conserva las comprobaciones del filtro de existencias de M4-004.
- En la revalidación de auditoría, Jest aprobó 864 pruebas en 61 suites, omitió 113 de integración en 14 suites y aprobó las 340 e2e en 15 suites. Vitest aprobó 149 pruebas en 17 archivos con la configuración de Vite cargada desde Node. El cargador de configuración de esbuild falló por permisos en los comandos npm del frontend.
