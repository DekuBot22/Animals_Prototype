# Implementación: Dispensar receta (M4-009)

**Spec**: [dispensar_receta.md](../1-functional/dispensar_receta.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato**: [evento-PRODUCTOS_DISPENSADOS.md](../2-technical/contracts/evento-PRODUCTOS_DISPENSADOS.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-009-dispensar-receta.md](../4-testing/TC-009-dispensar-receta.md)
**Rama**: `feature/M4-009-dispensar-receta` (la crea el usuario)

Mapa de dónde está el código de M4-009: el auxiliar de farmacia lista las recetas por dispensar, abre una, ve los lotes que se sugieren (FEFO) y registra la entrega. Cada entrega descuenta el lote, deja el kardex, actualiza la receta y escribe `PRODUCTOS_DISPENSADOS` en el outbox, todo en una sola transacción. Tiene tres endpoints, una pantalla, dos tablas nuevas y publica un evento.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M4-009`.

---

## 1. Recorrido de una entrega

`POST /api/recetas-por-dispensar/{recetaId}/dispensaciones` con la receta RX-000045 (14 tabletas de amoxicilina):

```text
DispensarRecetaController (AUX_FARMACIA, X-Sede-Id)            solo traduce
 └─ DispensarRecetaService.dispensar(actor, sedeId, recetaId, comando)
      ├─ leerPedidoDeDispensacion       DATOS_INVALIDOS (forma, todas juntas) y luego CANTIDAD_INVALIDA
      └─ transaccion.ejecutar
           ├─ recetas.bloquear          SELECT … FOR UPDATE de la receta y lectura posterior con sus ítems
           │                             404 RECETA_NO_ENCONTRADA · 409 RECETA_COMPLETA · 409 RECETA_VENCIDA
           ├─ resolverLineas            ítem de la receta (404) · dispensable (409) · loteId según el producto (400)
           ├─ exigirDentroDePendiente   suma de las líneas por ítem contra lo pendiente (409)
           ├─ resolverDestinos          lote técnico SIN-LOTE de la sede para productos sin lote (se crea si falta)
           ├─ bloquearLotes             FOR UPDATE de los lotes en orden ascendente de loteId (409 LOTE_NO_VALIDO)
           ├─ dispensaciones.crear + lineas.crear
           ├─ movimientos.mover         una SALIDA_DISPENSACION por línea, sin tope: si queda negativo, advertencia
           ├─ recetas.registrarEntrega  suma lo dispensado, resta lo pendiente, estado Parcial / Dispensada
           └─ eventos.productosDispensados   escribe en outbox_evento (misma transacción)
 ─► 201 { dispensacionId, estadoReceta, advertencias[] }
```

| Situación | Resultado |
|---|---|
| Entrega completa | 201, receta «Dispensada», lote descontado, un aviso en el outbox |
| Entrega parcial | 201, receta «Parcial», pendiente actualizado |
| Lote con menos de lo entregado | 201 con `advertencias: [{ codigo: 'EXISTENCIA_INSUFICIENTE' }]`, lote negativo (FR-005) |
| Lote vencido, de otro producto, de otra sede o clínica, técnico para un producto con lote | 409 `LOTE_NO_VALIDO`, nada cambia |
| Lo entregado supera lo pendiente | 409 `CANTIDAD_EXCEDE_PENDIENTE` |
| Receta vencida / completa / ítem que se compra afuera | 409 `RECETA_VENCIDA` / `RECETA_COMPLETA` / `ITEM_NO_DISPENSABLE` |
| Falla al guardar o al escribir el aviso | Todo se deshace: sin dispensación, sin kardex, sin descuento, sin estado, sin aviso (NFR-001) |

- **Concurrencia (decisión 4).** Dos entregas simultáneas de la misma receta se serializan en el candado de la receta; la segunda lee lo que dejó pendiente la primera. Los lotes se bloquean siempre en orden ascendente de `loteId`, así dos entregas que comparten lotes no se bloquean entre sí.
- **Sin lote (decisión 1).** El producto que no maneja lote sale del lote técnico `SIN-LOTE`; el aviso manda `loteId` y `codigoLote` en `null` (contrato).
- **Identidad del ítem.** La API usa el `itemId` de M1; la línea guarda la PK de `receta_item_por_dispensar` (dejada así por M4-008).
- **Precio e impuesto.** Se congelan en la línea con el valor vigente del producto al dispensar (también si el producto se archivó después).
- **Zona horaria.** «Hoy» para el vencimiento de la receta y del lote es el día local de la clínica; el aviso y el listado llevan el offset de su zona.
- **Cantidades.** Texto decimal, `NUMERIC(10,2)`, cálculos con `decimal.js`.

---

## 2. Archivos por capa

### Dominio (`src/domain/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `model/dispensacion/dispensacion.ts` | `Dispensacion`; `leerPedidoDeDispensacion` (forma y cantidades, máximo 200 líneas); `recetaVencida`; `totalesPorItem`; `exigirDentroDePendiente`; `estadoTrasEntrega` | FR-002 a FR-004, BR, T005 |
| `model/dispensacion/linea-dispensada.ts` | `LineaDispensada` (cantidad > 0, precio, lote o `SIN-LOTE`, cantidad con signo para el kardex) | T005 |
| `model/dispensacion/productos-dispensados.ts` | Datos del evento según el contrato (`loteId` y `codigoLote` nulos para `SIN-LOTE`) | T009 |
| `model/inventario/asignador-fefo.ts` | `AsignadorFefo` y `lotesOfrecibles`: reparte por vencimiento, excluye vencidos, el técnico y los lotes sin existencia; lo reutilizará M4-010 | T021 |
| `model/inventario/existencia-disponible.ts` (modificado, aditivo) | Se exporta `fefo` | T021 |
| `model/dispensacion/receta-dispensar.ts` (M4-008, modificado, aditivo) | `estado` opcional al reconstruir la receta (por defecto `PENDIENTE`) | T005 |
| `errors/receta-no-encontrada.error.ts`, `receta-vencida`, `receta-completa`, `item-no-encontrado`, `item-no-dispensable`, `cantidad-excede-pendiente` | Errores tipados con su HTTP (404 / 409) y el mensaje de la spec | T006 |
| `ports/in/dispensacion/dispensar-receta.use-case.ts` | `listar`, `detalle`, `dispensar` y sus vistas | T007 |
| `ports/out/dispensacion/receta-para-dispensar.repository.port.ts` | `listar`, `buscar`, `bloquear`, `registrarEntrega` | T007 |
| `ports/out/dispensacion/dispensacion.repository.port.ts`, `dispensacion-item.repository.port.ts` | `crear` la dispensación y sus líneas | T007 |
| `ports/out/dispensacion/dispensacion-eventos.port.ts` | `productosDispensados` | T009 |

Reutiliza `LOTE_NO_VALIDO` y `CANTIDAD_INVALIDA` (M4-003), `bloquearLote` (M4-005), `buscarLoteTecnico` (M4-007), `mover` del kardex (M4-003) y `listarDe` lotes de la sede (M4-006).

### Aplicación

| Archivo | Qué hace | Cubre |
|---|---|---|
| `application/services/dispensacion/dispensar-receta.service.ts` | `DispensarRecetaService`: `listar`, `detalle` (con lotes sugeridos, `lotesSinExistencia` y `sinCubrir`) y `dispensar` (el flujo de la sección 1) | FR-001 a FR-005, T018 a T020 |

### Infraestructura

| Archivo | Qué hace | Cubre |
|---|---|---|
| `adapters/in/http/dispensacion/dispensar-receta.controller.ts` | `GET /api/recetas-por-dispensar` (AUX, ADMIN), `GET …/{recetaId}` (AUX, ADMIN, `X-Sede-Id`), `POST …/{recetaId}/dispensaciones` (AUX, `X-Sede-Id`); OpenAPI con roles, cabeceras y errores; un `recetaId` que no es uuid es `RECETA_NO_ENCONTRADA` | T018 a T020, T026 |
| `adapters/in/http/dispensacion/dispensar-receta.dto.ts` | Consulta del listado y cuerpo, para la documentación | T026 |
| `adapters/out/persistence/dispensacion/prisma-receta-para-dispensar.repository.ts` | `SELECT … FOR UPDATE` (única consulta cruda) y lectura con ítems; `listar` con búsqueda, estado y paginación; `registrarEntrega` con incremento y decremento; siempre con `clinicaId` | T008 |
| `adapters/out/persistence/dispensacion/prisma-dispensacion.repository.ts`, `prisma-dispensacion-item.repository.ts` | Insertan la dispensación y sus líneas (solo insertan) | T008 |
| `adapters/out/messaging/dispensacion-eventos.outbox.ts` | Arma el sobre con `FabricaSobres` y lo escribe con `OUTBOX_PORT` en la transacción de la entrega | T009 |
| `config/dispensacion.module.ts` (modificado, aditivo) | Importa `InventarioModule`; puertos, adaptadores y caso de uso de M4-009; exporta `DISPENSAR_RECETA_USE_CASE` | T003 |
| `config/inventario.module.ts` (modificado, aditivo) | Exporta los puertos de lotes, kardex, ajustes, salida y lotes de la sede que usa la dispensación | T003 |
| `config/modulo.config.ts` (base, sin cambios) | Ya declaraba `PRODUCTOS_DISPENSADOS` y su routing key `farmacia.productos.dispensados` | T004 |

### Datos (`prisma/`)

| Archivo | Qué hace |
|---|---|
| `schema.prisma` (modificado, aditivo) | Modelos `Dispensacion` y `DispensacionItem` y las relaciones inversas en `Producto`, `Lote`, `RecetaPorDispensar` y `RecetaItemPorDispensar` |
| `migrations/20261204000900_dispensar_receta/migration.sql` | Tablas `dispensacion` y `dispensacion_item` (CHECK de cantidad > 0, precio ≥ 0, código de lote no vacío y categoría de impuesto), índices con `clinica_id`, claves foráneas sin cascada y disparadores que impiden editar o borrar (solo se inserta) |

### Pantalla (`frontend/src/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `pages/dispensacion/DispensarRecetaPage.tsx` | «Recetas por dispensar» (`/farmacia/recetas`): lista con búsqueda, estado y paginación; estados de carga, vacío y error; abre la receta con lotes sugeridos editables, valida formato y tope antes de enviar, muestra los lotes sin existencia con su advertencia (no bloquea), la advertencia de existencia negativa, el mensaje del servidor tal cual, recarga la receta ante un conflicto, marca «Se compra afuera», se recarga al cambiar la sede y muestra las fechas en la zona de la clínica | T022 |
| `pages/dispensacion/DispensarReceta.module.css` | Estilos | T022 |
| `api/dispensacion.ts` | Cliente: listar, detalle y entregar, con `X-Sede-Id` | T022 |
| `lib/roles.ts` (modificado, aditivo) | Entrada de menú solo para `AUX_FARMACIA` | T022 |
| `App.tsx` (modificado, aditivo) | Ruta `/farmacia/recetas` con `RequiereRol` | T022 |

### Pruebas

| Archivo | Qué prueba |
|---|---|
| `test/unit/dispensacion/dispensar-receta.service.spec.ts` (18) | Dominio (lectura del pedido, vencimiento, tope, estado) y caso de uso en memoria: entrega completa y parcial, advertencia, orden de los errores, receta vencida y completa, producto sin lote, orden de los candados, doble entrega a la vez con candados reales en memoria, todo o nada, listado y detalle (con los lotes en 0 o negativos tras los sugeridos) |
| `test/unit/inventario/lotes-sin-existencia.spec.ts` (2) | La regla `lotesSinExistencia` (vigentes, no técnico, 0 o negativos, FEFO) y que es la misma que usa S-M4-01 |
| `test/unit/dispensacion/dispensar-receta-infraestructura.spec.ts` (9) | Adaptadores Prisma con cliente falso (clínica en el filtro, `FOR UPDATE` antes de leer, incremento y decremento, líneas) y el adaptador del outbox |
| `test/unit/inventario/asignador-fefo.spec.ts` (3) | `AsignadorFefo` y `lotesOfrecibles` |
| `test/contract/productos-dispensados.publicacion.spec.ts` (6) | El sobre real escrito en el outbox contra la tabla de campos y el ejemplo de `docs/contratos-integracion.md` de la raíz, con y sin lote (`loteId` nulo). Se llama `.spec.ts` y no `.contract-spec.ts` porque Jest solo recoge `*.spec.ts` |
| `test/e2e/dispensar-receta.e2e-spec.ts` (43) | App con catálogo, inventario y dispensación reales: escenarios, casos límite, decisiones del orquestador, errores y roles, atomicidad (NFR-001), SC-001, SC-002, listado y OpenAPI |
| `test/integration/dispensacion/dispensar-receta.repository.spec.ts` (6) | PostgreSQL real: entrega completa, doble entrega con `FOR UPDATE`, producto sin lote, atomicidad con el outbox, aislamiento y disparadores de la migración. **Se omite sin `TEST_DATABASE_URL`; no se ejecutó** |
| `frontend/src/pages/dispensacion/DispensarRecetaPage.test.tsx` (15) | La pantalla: listado, búsqueda, estados, entrega, parcial, sin lote, entrega de un lote en 0 con advertencia, advertencias, validación, errores y recarga, receta vencida, rol y cambio de sede |
| `test/support/dispensaciones-memoria.ts` (nuevo) | Dobles en memoria de la dispensación con candados, outbox con falla y bitácora de llamadas |
| `test/support/app-dispensacion.ts` (modificado, aditivo) | La app de pruebas de dispensación ahora trae los puertos de inventario y de M4-009 en memoria y expone `inventario`, `dispensaciones` y `outbox` |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Solo esta feature
npx jest test/unit/dispensacion/dispensar-receta test/unit/inventario/asignador-fefo test/contract/productos-dispensados && npm run test:e2e -- dispensar-receta
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/farmacia npx jest test/integration/dispensacion/dispensar-receta
# Frontend
cd frontend && npm run build && npm test
```

---

## 4. Decisiones de implementación (por confirmar)

Las decisiones del orquestador y las propias están en las Notes del plan como «Decisión de diseño (por confirmar con el equipo)». Resumen de las que más pesan:

- Producto sin lote: sin elegir lote, del lote técnico, `loteId` y `codigoLote` nulos en el aviso.
- Ítem «se compra afuera»: `ITEM_NO_DISPENSABLE`.
- Candados: receta primero, lotes en orden ascendente de `loteId`.
- «Dispensada» cuando los ítems dispensables quedan en 0 pendiente; los «se compra afuera» no cuentan.
- La pantalla es solo de `AUX_FARMACIA`.
- Las advertencias de la respuesta de entregar llevan `itemId` (el de M1 del ítem) y `loteId`, que puede ir `null` cuando se descontó del lote técnico `SIN-LOTE` (producto sin manejo de lote).
- Lotes en 0 o negativos (FR-005, caso límite 2): el detalle de la receta agrega a cada ítem con lote `lotesSinExistencia`, después de `lotesSugeridos`: lotes vigentes de la sede del mismo producto con existencia 0 o negativa, en FEFO, nunca vencidos ni el técnico. Es la regla de S-M4-01 de M4-006, extraída a `lotesSinExistencia` en `producto-con-existencia.ts` y usada por ambos (no duplicada). La sugerencia automática de cantidades sigue usando solo lotes con existencia; la pantalla deja poner cantidad en los otros con una advertencia visible que no bloquea.

## 5. Cambios a archivos compartidos y de la base

- Aditivos: `prisma/schema.prisma`, `src/infrastructure/config/dispensacion.module.ts`, `src/infrastructure/config/inventario.module.ts` (solo exports), `src/domain/model/inventario/existencia-disponible.ts` (se exporta `fefo`), `src/domain/model/inventario/producto-con-existencia.ts` (de M4-006: se extrae `lotesSinExistencia` y `consolidarProductoConExistencia` la usa, sin cambiar su resultado; se agregó la marca `// Feature M4-009`), `src/domain/model/dispensacion/receta-dispensar.ts` (`estado` opcional), `test/support/app-dispensacion.ts`, `frontend/src/lib/roles.ts` y `frontend/src/App.tsx` (una entrada y una ruta; se agregó la marca `// Feature M4-009`, como hicieron las features anteriores con estos dos archivos).
- Archivos de la base (`// Feature BASE`): ninguno modificado en su contenido; `roles.ts` y `App.tsx` empiezan con esa marca pero son los archivos de enrutamiento a los que cada feature con pantalla agrega la suya (M4-001 a M4-004 lo hicieron igual).
- Las pruebas de M4-008 no se tocaron y siguen en verde.

## 6. Dependencias nuevas

Ninguna.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Tope de pendiente (FR-003, escenario «Excede») | `exigirDentroDePendiente` dejó de lanzar `CantidadExcedePendienteError` | Fallaron 3 unitarias y 3 e2e («Excede», «Excede» en varias líneas, «Parcial» ya entregada entera) | Sí, diff limpio |
| Nunca de un lote vencido (BR, SC-002) | Se quitó `if (lote.estaVencidoEl(hoy)) throw …` al bloquear lotes | Falló 1 unitaria (orden de los errores) y 2 e2e (caso límite 3 y SC-002) | Sí, diff limpio |
| El aviso va en la misma transacción (NFR-001, SC-001) | El aviso se escribe después de cerrar la transacción en vez de dentro | Falló 1 unitaria («atomicidad») y 1 e2e («NFR-001: si el aviso no se puede escribir en el outbox, no se guarda nada») | Sí, diff limpio |
| Lotes en 0 o negativos del detalle (FR-005, caso límite 2) | En `lotesSinExistencia` se quitó el filtro de lote vencido; por separado, el del lote técnico | Con el primero fallaron 3 unitarias y la e2e «Caso límite 2 / FR-005…»; con el segundo, la e2e | Sí, diff limpio |
| La pantalla ofrece los lotes sin existencia | Se dejó de pintar `lotesSinExistencia` | Falló «entregar de un lote en 0 muestra la advertencia…» | Sí, diff limpio |

Cada ruptura se hizo sobre una copia en `/tmp` y se restauró copiando el original; `diff -r` de `src`, `test` y `prisma` contra la copia salió vacío, y las pruebas volvieron a pasar.

## 8. Pendiente y huecos

- La prueba de integración (6) no se ejecutó: no hay PostgreSQL aquí. Solo allí se comprueban el `FOR UPDATE` real con dos entregas a la vez, los disparadores y CHECK de la migración, el outbox SQL real y el aislamiento con el verificador de `clinicaId`. **La migración tampoco se aplicó** contra PostgreSQL real (solo `prisma validate` con motores simulados). Por eso T002, T008, T016 y T027 quedan sin marcar (T027: el rollback se comprobó en memoria; falta el outbox SQL real).
- No se probó con RabbitMQ real: el relevo del outbox y la entrega a `M3-006` no se ejercitaron; solo se verificó que el sobre del outbox cumple el contrato.
- **Hueco del contrato (lección 12), menor**: el ejemplo de `PRODUCTOS_DISPENSADOS` muestra `"cantidad": "14"` y M4 emite `"14.00"`; ambos cumplen «decimal como texto, máx. 2 decimales». No bloquea. La spec no dice cuántas líneas por entrega ni qué hacer con una receta sin ítems dispensables; se tomó el máximo de 200 y que una receta así no cambia de estado.
- T001 (crear la rama) la ejecuta el usuario.
