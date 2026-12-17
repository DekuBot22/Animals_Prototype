# Implementación: Descontar productos vendidos (M4-010)

**Spec**: [descontar_productos_vendidos.md](../1-functional/descontar_productos_vendidos.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato**: [evento-VENTA_MOSTRADOR_REGISTRADA.md](../2-technical/contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-010-descontar-productos-vendidos.md](../4-testing/TC-010-descontar-productos-vendidos.md)
**Rama**: `feature/M4-010-descontar-productos-vendidos` (la crea el usuario)

Mapa de dónde está el código de M4-010. Es una reacción a un evento recibido por cola: no tiene endpoints, ni tablas nuevas, ni migración, ni pantalla. Reutiliza el contexto `inventario`: `MovimientoInventarioRepositoryPort.mover` (M4-003), `bloquearLote` (M4-005), `buscarLoteTecnico` (M4-007), `AsignadorFefo` (M4-009), `ProcesadorConRevisionManual` (M4-007/M4-008) y el consumidor base de la base de M4.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M4-010`.

---

## 1. Recorrido de un aviso

`VENTA_MOSTRADOR_REGISTRADA` llega a `farmacia.venta-mostrador-registrada` con una línea de 3 bolsas de un producto con dos lotes (1 y 5 unidades):

```text
RabbitMQ (facturacion.venta-mostrador.registrada)
 ─► VentaMostradorRegistradaConsumer (ConsumidorBase)   solo traduce; ack manual al terminar
     ─► ProcesadorConRevisionManual                      RECHAZADO por producto desconocido o movimiento no registrable pasa a REVISION_MANUAL
         ─► ProcesarEventoService (inbox)                valida el sobre; abre la transacción
              ├─ evento_procesado.reclamar               el mismo eventoId otra vez → duplicado, ack sin efecto
              └─ DescontarProductosVendidosService.descontar(clinicaId, zonaHoraria, datos, tx)
                   ├─ leerVentaMostrador (dominio)        una SalidaVenta por línea; DATOS_INVALIDOS con todas las faltas juntas
                   ├─ hoy = día local de registradaEn en la zona de la clínica
                   ├─ existeSalidaDeLinea (por línea)      1.ª revisión de idempotencia: ya tiene movimientos → se salta
                   ├─ productos de las líneas pendientes   PRODUCTO_NO_ENCONTRADO si no es de la clínica (archivado sí)
                   ├─ lote técnico de TODOS los productos  en orden ascendente de productoId; creado con Lote.nuevo + asegurar si falta (único INSERT, antes de cualquier candado)
                   ├─ lotes vigentes candidatos            solo de productos con manejo de lote; se listan antes del candado
                   ├─ bloquearLote de TODOS los lotes      una sola vez, en orden ascendente de loteId; devuelve la existencia vigente
                   └─ por cada línea pendiente, en el orden del aviso:
                        ├─ existeSalidaDeLinea            2.ª revisión, con los candados tomados
                        ├─ repartirVenta (AsignadorFefo)   sobre las existencias bloqueadas; lo que falta es el faltante
                        └─ MovimientoInventarioRepositoryPort.mover   una SALIDA_VENTA por lote; el faltante, al técnico (puede quedar negativo)
 ─► ack (PROCESADO)
```

| Situación | Resultado | Mensaje |
|---|---|---|
| Aviso procesado o duplicado | `PROCESADO` | ack |
| Falla transitoria (base de datos, red) | sin cambio en `evento_procesado` | `.retry.30s` hasta 5 veces; luego DLQ con `REVISION_MANUAL` (`REINTENTOS_AGOTADOS`, base) |
| Sobre o datos inválidos (`DATOS_INVALIDOS`) | `RECHAZADO` | DLQ sin reintentos |
| `PRODUCTO_NO_ENCONTRADO`, `LOTE_NO_VALIDO`, `LOTE_OBLIGATORIO` o `MOVIMIENTO_NO_REGISTRABLE` | `REVISION_MANUAL` con el `codigoError` | DLQ sin reintentos; el administrador de clínica lo revisa y se puede reprocesar |

- **Los hechos no se rechazan (BR-001).** La salida se registra aunque el lote quede negativo. El faltante sale del lote técnico `SIN-LOTE` y el consumidor deja una advertencia en el registro cuando un lote queda negativo; la alerta «Existencia negativa» es de M4-011 (aún no existe) y hoy el lote negativo se ve en el kárdex y en la consulta de existencias (`negativo: true`).
- **Reparto FEFO (FR-002).** Solo cuentan los lotes no técnicos, con existencia mayor que 0 y no vencidos; el día del vencimiento todavía cuenta (regla de M4-003/M4-006/M4-009, en `AsignadorFefo`). Un lote vencido nunca se toca, aunque sea el único con existencia (escenario «Solo vencidos»).
- **Reparto sobre saldos bloqueados.** Los lotes candidatos se leen solo para saber cuáles bloquear. El reparto se calcula con la existencia que devuelve `bloquearLote`, no con la leída antes, y las líneas siguientes del aviso reparten sobre el saldo que dejó la anterior (el servicio actualiza su copia con el `saldoLote` que devuelve `mover`).
- **Todo o nada por aviso.** Todo corre en la transacción del inbox: si algo falla no sale ninguna línea. Al reprocesarlo, la idempotencia por línea evita duplicar lo ya descontado.
- **Idempotencia (FR-004).** Por evento (`evento_procesado`) y por línea (`origen_tipo = VENTA_MOSTRADOR`, `origen_linea_id = lineaId`). Una línea puede tener varios movimientos (uno por lote): `uq_movimiento_origen_linea` ya incluye `lote_id` (M4-003), así que sirve de red de seguridad sin migración nueva. La revisión por línea se repite después de tomar los candados para que dos avisos con la misma línea y distinto `eventoId` simultáneos no repartan dos veces.
- **Dinero y cantidades.** Texto decimal, sumas con `decimal.js`, `NUMERIC(12,2)`; cantidad > 0 con máximo 2 decimales, como dice el contrato.
- **Sin migración, sin pantalla.** La spec y el plan no crean tablas ni columnas y declaran la feature «sin pantalla».

---

## 2. Archivos por capa

### Dominio (`src/domain/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `model/inventario/salida-venta.ts` | `SalidaVenta` (cantidad > 0 con 2 decimales, unidad), `leerVentaMostrador` (lee `items[]` del contrato; `items` vacío, `lineaId` repetida o cantidad inválida es `DATOS_INVALIDOS` con todas las faltas juntas), `repartirVenta` (FEFO con `AsignadorFefo`, devuelve partes por lote y faltante), `cantidadDeSalidaConSigno` | FR-001 a FR-003, BR-001, T004 |
| `ports/in/inventario/descontar-productos-vendidos.use-case.ts` | Puerto de entrada `descontar(clinicaId, zonaHoraria, datos, tx)` y su resultado | T005 |
| `ports/out/inventario/salida-venta.repository.port.ts` | `existeSalidaDeLinea` y `listarLotesVigentesConExistencia` (solo lectura: la salida se escribe con `mover`, el lote técnico se busca con `SalidaAtencionRepositoryPort.buscarLoteTecnico` y se crea con `LoteRepositoryPort.asegurar`; además el token `MOVIMIENTO_VENTA_REPOSITORY_PORT`) | FR-004, T005 |
| `errors/movimiento-no-registrable.error.ts` | `MOVIMIENTO_NO_REGISTRABLE` (409): violación permanente de la base al escribir el movimiento | T007 |

Errores reutilizados: `PRODUCTO_NO_ENCONTRADO` y `DATOS_INVALIDOS`.

### Aplicación

| Archivo | Qué hace | Cubre |
|---|---|---|
| `application/services/inventario/descontar-productos-vendidos.service.ts` | `DescontarProductosVendidosService`: idempotencia por línea (dos revisiones), técnicos de todos los productos asegurados antes de los candados (orden de productoId), candados de todos los lotes en orden ascendente, reparto FEFO con saldos bloqueados, faltante al técnico | FR-001 a FR-004, T015, T016, T017 |

### Infraestructura

| Archivo | Qué hace | Cubre |
|---|---|---|
| `adapters/in/messaging/inventario/venta-mostrador-registrada.consumer.ts` | `VentaMostradorRegistradaConsumer` y el conjunto de códigos que van a `REVISION_MANUAL` | FR-001, T007 |
| `adapters/out/persistence/inventario/prisma-salida-venta.repository.ts` | Lecturas con Prisma, siempre con `clinicaId` | T006 |
| `adapters/out/persistence/inventario/traduccion-errores-movimiento.ts` | Violación permanente de la base (P2000, P2002, P2003, P2004, CHECK) → `MOVIMIENTO_NO_REGISTRABLE`; la violación de `uq_movimiento_origen_linea` no cuenta | criterio de M4-008 |
| `adapters/out/persistence/inventario/prisma-movimiento-venta.repository.ts` | `PrismaMovimientoVentaRepository`: mismo `mover` que M4-003 pero con la traducción de arriba; solo lo usa el servicio de M4-010 (token `MOVIMIENTO_VENTA_REPOSITORY_PORT` en `salida-venta.repository.port.ts`) | criterio de M4-008 |
| `adapters/out/persistence/dispensacion/traduccion-errores-receta.ts` (modificado) | Solo se exporta `esViolacionDeCheck` | reutilización |
| `config/inventario.module.ts` (modificado, aditivo) | Puerto, adaptador y caso de uso | T002 |
| `config/inventario-eventos.module.ts` (modificado, aditivo) | Agrega el consumidor al módulo de eventos | T002 |
| `config/modulo.config.ts` (base, sin cambios) | Ya declaraba la cola `farmacia.venta-mostrador-registrada` y su routing key; la topología común crea `.retry.30s` y `.dlq` | T003 |

### Pruebas

| Archivo | Qué prueba |
|---|---|
| `test/unit/inventario/descontar-productos-vendidos.service.spec.ts` (35) | Dominio y caso de uso con doble en memoria y rollback real: escenarios, casos límite, día local, orden de candados (registro real de candados y movimientos), reparto con saldos bloqueados, segunda revisión de idempotencia, técnicos creados antes de los candados (orden cruzado), todo o nada |
| `test/unit/inventario/descontar-productos-infraestructura.spec.ts` (19) | Adaptador Prisma con cliente falso, traducción de violaciones permanentes en `mover` de M4-010 (y el `mover` compartido sin cambios) y `ProcesadorConRevisionManual` con los códigos de M4-010 |
| `test/contract/venta-mostrador-registrada.consumo.spec.ts` (11) | El sobre recibido contra `docs/contratos-integracion.md` de la raíz: campos, ejemplo, regla de la cantidad, el consumidor real con el ejemplo, sobre sin `clinicaId` a la DLQ. Se llama `.spec.ts` y no `.contract-spec.ts` porque Jest solo recoge `*.spec.ts` |
| `test/e2e/descontar-productos-vendidos.e2e-spec.ts` (24) | App completa con el doble de mensajería de las e2e de M4: cada escenario, caso límite, reproceso desde revisión manual, reintento, DLQ, aislamiento, NFR-001, SC-001 |
| `test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts` (12) | PostgreSQL real: candado con avisos simultáneos (reparto sobre saldo bloqueado), sin interbloqueo, clave única con varios lotes por línea, todo o nada, técnico, aislamiento. **Se omite sin `TEST_DATABASE_URL`** |
| `test/support/salida-venta-memoria.ts` (nuevo), `test/support/app-inventario.ts` y `test/support/app-dispensacion.ts` (aditivos) | Doble en memoria y cableado en las apps de pruebas (la de `dispensacion` también arma `InventarioModule`, así que necesita el override del puerto nuevo) |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Solo esta feature
npx jest test/unit/inventario/descontar-productos test/contract/venta-mostrador && npm run test:e2e -- descontar-productos
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/farmacia npx jest test/integration/inventario/descontar-productos
# Frontend (sin cambios en esta feature)
cd frontend && npm run build && npm test
```

---

## 4. Decisiones de implementación (por confirmar)

Las decisiones del orquestador están en las Notes del plan como «Decisión de diseño (por confirmar con el equipo)». Además:

- **Revisión manual = `REVISION_MANUAL` en `evento_procesado` más DLQ**, como M4-007, con `ProcesadorConRevisionManual` y un conjunto de códigos propio (`CODIGOS_DE_VENTA_PARA_REVISION_MANUAL`: los de M4-007 más `MOVIMIENTO_NO_REGISTRABLE`).
- **Todo o nada por aviso**: un producto desconocido en una línea deja sin descontar todo el aviso hasta que el administrador lo corrija y lo reprocese.
- **«Hoy» para decidir qué lotes están vencidos** es el día local de `registradaEn` en la `zonaHoraria` del sobre, no el día en que se procesa el aviso: una venta de ayer no pierde un lote que vencía ayer por procesarse hoy. Por eso el caso de uso recibe `zonaHoraria`.
- **Técnicos antes de los candados (contra el interbloqueo)**: el lote técnico de TODOS los productos de las líneas pendientes, con y sin manejo de lote, se asegura antes de tomar cualquier candado, en orden ascendente de `productoId`, con `Lote.nuevo` + `asegurar` como M4-007. Sus ids entran con los vigentes al conjunto que se bloquea en orden ascendente de `loteId`. Así ningún INSERT ocurre después del primer candado y dos avisos con productos en orden cruzado no se interbloquean. **Decisión de diseño (por confirmar con el equipo)**: pueden quedar lotes técnicos en 0 para productos con lote que nunca tuvieron faltante; M4-006 ya los excluye de lo que se ofrece.
- **Candidatos del reparto**: los lotes con existencia 0 o negativa no se bloquean ni se ofrecen (no sirven para descontar); si una entrada llega justo entre la lectura y el candado, esa venta no la ve y el resto sale del técnico. Es la misma ventana que tiene cualquier lectura previa al candado y no rompe BR-001. Dicho de otro modo: los lotes candidatos se listan antes del candado; una entrada que llegue justo antes del candado queda fuera de ese reparto y el faltante va al técnico.
- **`MOVIMIENTO_NO_REGISTRABLE`** (nuevo, 409): el acceso a datos propio de M4-010 (`PrismaMovimientoVentaRepository`, token `MOVIMIENTO_VENTA_REPOSITORY_PORT`, usado solo por `DescontarProductosVendidosService`) lanza este error de negocio ante una violación permanente de la base (valor fuera de rango, clave foránea, CHECK) para que el consumidor mande el aviso a `REVISION_MANUAL` en vez de reintentarse cinco veces, con el mismo criterio de `traduccion-errores-receta.ts` (M4-008). La violación de `uq_movimiento_origen_linea` no cuenta como permanente: es una carrera entre dos avisos de la misma línea y el reintento ve la línea registrada. El `mover` compartido de M4-003 NO se tocó (se revirtió el cambio inicial); este acceso a datos repite a propósito las dos sentencias de `mover` para no cambiar el comportamiento de otras features. La solución general para todo el módulo queda pendiente.
- **Sede desconocida**: la decisión 4 del encargo no se puede cumplir, porque M4 no tiene registro de sedes ni llama a otros módulos. **Decisión de diseño (por confirmar con el equipo)**: el orquestador decidió aceptar la sede tal como venga (los hechos no se rechazan; M3 valida la sede del cajero). Una sede sin lotes se trata como cualquier otra: todo el faltante va al técnico de esa sede.
- **Referencia del kárdex**: «Venta de mostrador». **`registradoPor` nulo**: lo origina un evento. **Fecha del hecho** = `registradaEn` de la venta.
- **`unidad` del contrato**: se exige como texto no vacío y no se compara con la unidad del producto (el contrato no pide esa validación).

## 5. Cambios a archivos compartidos y de la base

- Aditivos: `src/infrastructure/config/inventario.module.ts`, `src/infrastructure/config/inventario-eventos.module.ts`, `test/support/app-inventario.ts`, `test/support/app-dispensacion.ts`.
- Con efecto en otras features: solo `traduccion-errores-receta.ts` (solo exporta una función; aditivo). `prisma-movimiento-inventario.repository.ts` (M4-003) quedó exactamente como antes de M4-010; sus pruebas y las de M4-005, M4-007 y M4-009 pasan sin modificarlas.
- Archivos de la base (`// Feature BASE`): ninguno modificado.
- Migraciones: ninguna (`uq_movimiento_origen_linea` ya admite varios lotes por línea). `prisma/schema.prisma` sin cambios.

## 6. Dependencias nuevas

Ninguna.

## 7. Reglas críticas verificadas rompiéndolas a propósito

Se copió el archivo a `/tmp`, se rompió la regla, se corrieron las pruebas de la feature (unitarias, de contrato y e2e), se restauró y se comprobó con `diff` que quedó idéntico.

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| No tocar lotes vencidos (FR-002, «Solo vencidos») | `hoy` fijo en `0000-01-01`: el reparto ofrece vencidos | Fallaron 3 unitarias («Solo vencidos», FEFO entre vigentes, día local) y 3 e2e («Solo vencidos», día del vencimiento, SC-001) | Sí, diff limpio |
| Idempotencia por línea (FR-004, «Reenvío») | Las dos revisiones `existeSalidaDeLinea` pasaron a `false && …` | Fallaron 4 unitarias (Reenvío, varios lotes, línea ya registrada, segunda revisión) y 1 e2e («Reenvío» por línea con `eventoId` nuevo) | Sí, diff limpio |
| Faltante al lote técnico (FR-003, «No alcanza») | La condición `faltante > 0` pasó a `false && …` | Fallaron 7 unitarias y 5 e2e («No alcanza», «Solo vencidos», sin manejo de lote, técnico creado, SC-001) | Sí, diff limpio |
| Orden ascendente de candados | `[...candidatos.keys()].sort()` pasó a `[...candidatos.keys()].reverse()` | Fallaron 2 unitarias («interbloqueo: los candados de TODOS los lotes…» y «ninguna creación de lote ocurre después del primer candado…») | Sí, diff limpio |
| Ningún INSERT después del primer candado | El técnico de los productos con lote vuelve a crearse al hacer falta, ya con candados | Fallaron 6 unitarias, entre ellas «ninguna creación de lote ocurre después del primer candado…» y «dos avisos… en orden cruzado» | Sí, diff limpio |
| Orden ascendente de productoId al crear técnicos | Los técnicos se crean en el orden de las líneas | Fallaron las 2 unitarias de creación (orden cruzado) | Sí, diff limpio |
| Reparto con saldos bloqueados | Tras el candado se usa la copia del lote leída antes | Falló 1 unitaria («el reparto usa las existencias del candado…») | Sí, diff limpio |

La ruptura del orden de candados y la de saldos bloqueados no las detecta ninguna e2e: solo se comprueban con la unitaria que registra el orden real de `bloquearLote` y `mover` (y con la integración contra PostgreSQL real, que aquí no corrió).

## 8. Pendiente y huecos

- La prueba de integración (12) no se ejecutó: no hay PostgreSQL aquí. Solo allí se comprueban el candado de fila con avisos simultáneos (reparto sobre saldo bloqueado, sin interbloqueo), `uq_movimiento_origen_linea` con varios lotes por línea y el aislamiento con el verificador de `clinicaId`.
- No se probó con RabbitMQ real (ack, reintento con TTL de 30 s, DLQ): se usó el doble de mensajería de las e2e.
- La alerta «Existencia negativa» de la spec es de M4-011 (aún no existe): hoy el lote negativo se ve en el kárdex y en la consulta de existencias.
- El publicador (M3-008) no existe: se trabajó contra el contrato y su ejemplo.
- Sede desconocida: sin catálogo de sedes en M4 no hay forma de detectarla (hueco del contrato, reportado).

<!-- Feature M4-010 -->
## Tramo de cierre 3

`test/integration/mensajeria/topologia-modulo.integracion.spec.ts` comprueba T003 con la configuración de Farmacia y la API de gestión. `test/integration/mensajeria/consumidores-farmacia.integracion.spec.ts` inicia los módulos de eventos con Prisma, un reloj fijo y una clínica nueva por caso. En T018 mide desde que se inicia la publicación con confirmación de `VENTA_MOSTRADOR_REGISTRADA` en `veterinaria.events` hasta comprobar en PostgreSQL el registro del inbox, una `SALIDA_VENTA` de −2 y la reducción del saldo de 10 a 8.

En T012, la prueba envuelve el efecto de `procesar` y espera a que termine. Solo para el evento de prueba, lee la `SALIDA_VENTA` y el saldo de 8 unidades con `clienteDe(tx)` y provoca SQLSTATE `40001` en esa misma transacción. Tras cada fallo compara lo leído con el estado persistido, que debe mostrar saldo de 10 unidades, sin movimiento ni lote técnico nuevo. Reinyecta cada reintento por `farmacia.direct` con sus cabeceras, sin esperar el TTL.

Ruptura de T012. En una copia de la prueba, sustituir `await efecto(evento, tx)` por `await efecto(evento, evento.eventoId === sobre.eventoId ? (prisma as unknown as typeof tx) : tx)`. Conservar la lectura y el fallo en `tx`. Al primer reintento, `comprobarReversion` debe fallar porque persisten la salida, el descuento y el lote técnico. Restaurar la llamada original y repetir con los dos servicios.

El orquestador la corrió el 17-dic-2026 con PostgreSQL y RabbitMQ. Con la ruptura fallan en `comprobarReversion` las 3 variantes de T012, una por consumidor, porque el efecto queda guardado. Restaurada con el SHA-256 igual, pasan (farmacia 125 de 125). T012 de la base quedó marcada.
