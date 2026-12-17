# Implementación: Descontar insumos aplicados (M4-007)

**Spec**: [descontar_insumos_aplicados.md](../1-functional/descontar_insumos_aplicados.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato**: [evento-ATENCION_FINALIZADA.md](../2-technical/contracts/evento-ATENCION_FINALIZADA.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-007-descontar-insumos-aplicados.md](../4-testing/TC-007-descontar-insumos-aplicados.md)
**Rama**: `feature/M4-007-descontar-insumos-aplicados` (la crea el usuario)

Mapa de dónde está el código de M4-007. Es una reacción a un evento recibido por cola: no tiene endpoints, ni tablas nuevas, ni pantalla. Reutiliza el contexto `inventario` (M4-003: `MovimientoInventarioRepositoryPort.mover`; M4-005: `bloquearLote`) y el consumidor base de la base de M4.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M4-007`.

---

## 1. Recorrido de un aviso

`ATENCION_FINALIZADA` llega a `farmacia.atencion-finalizada` con un insumo de 1 ampolla del lote L2309A:

```text
RabbitMQ (pacientes.atencion.finalizada)
 ─► AtencionFinalizadaConsumer (ConsumidorBase)   solo traduce; ack manual al terminar
     ─► ProcesadorConRevisionManual                RECHAZADO por referencia desconocida pasa a REVISION_MANUAL
         ─► ProcesarEventoService (inbox)          valida el sobre; abre la transacción
              ├─ evento_procesado.reclamar         el mismo eventoId otra vez → duplicado, ack sin efecto
              └─ DescontarInsumosAplicadosService.descontar(clinicaId, datos, tx)
                   ├─ leerInsumosDeAtencion (dominio)   una SalidaAtencion por insumo; DATOS_INVALIDOS con todas las faltas juntas
                   ├─ existeSalidaDeLinea (por línea)    primera revisión de idempotencia: ya registrada → se salta
                   ├─ resolver lotes                     loteId, o lote técnico SIN-LOTE (se crea con Lote.nuevo + asegurar si falta)
                   ├─ bloquearLote por cada loteId único  en orden ascendente (contra el interbloqueo); valida clínica, sede y producto
                   └─ por cada línea pendiente, en el orden del aviso:
                        ├─ existeSalidaDeLinea          segunda revisión con el candado tomado
                        └─ MovimientoInventarioRepositoryPort.mover      SALIDA_ATENCION, sin tope de existencia
 ─► ack (PROCESADO)
```

| Situación | Resultado | Mensaje |
|---|---|---|
| Aviso procesado, duplicado o sin insumos | `PROCESADO` | ack |
| Falla transitoria (base de datos, red) | sin cambio en `evento_procesado` | `.retry.30s` hasta 5 veces; luego DLQ con `REVISION_MANUAL` (`REINTENTOS_AGOTADOS`, base) |
| Sobre o datos inválidos (`DATOS_INVALIDOS`) | `RECHAZADO` | DLQ sin reintentos |
| `LOTE_NO_VALIDO`, `LOTE_OBLIGATORIO`, `PRODUCTO_NO_ENCONTRADO` | `REVISION_MANUAL` con el `codigoError` | DLQ sin reintentos; el administrador de clínica lo revisa y se puede reprocesar |

- **Los hechos no se rechazan (BR-001, FR-002).** La salida se registra aunque el lote quede negativo y aunque esté vencido. El consumidor deja una advertencia en el registro cuando un lote queda negativo; la alerta «Existencia negativa» es de M4-011.
- **Todo o nada por aviso.** Todo corre en la transacción del inbox: si una línea no se puede resolver, no sale ninguna del aviso. Al reprocesarlo, la idempotencia por línea evita duplicar lo ya descontado.
- **Idempotencia (FR-004).** Por evento (`evento_procesado`) y por línea (`origen_tipo = ATENCION`, `origen_linea_id = lineaId`, respaldada por `uq_movimiento_origen_linea`). La revisión por línea se repite después de tomar el candado, para que dos avisos con la misma línea y distinto `eventoId` simultáneos no descuenten dos veces.
- **Producto sin lote.** El contrato manda `loteId` y `codigoLote` en `null` si el producto no maneja lote: sale del lote técnico `SIN-LOTE` de la sede (si aún no existe, se crea en la misma transacción y queda negativo). Producto que sí maneja lote con `loteId` nulo: `LOTE_OBLIGATORIO`.
- **Dinero y cantidades.** Texto decimal, sumas con `decimal.js`, `NUMERIC(12,2)`.
- **Sin migración, sin pantalla.** La spec y el plan no crean tablas ni columnas y declaran la feature «sin pantalla».

---

## 2. Archivos por capa

### Dominio (`src/domain/`)

| Archivo | Qué hace | Cubre |
|---|---|---|
| `model/inventario/salida-atencion.ts` | `SalidaAtencion` (cantidad > 0 con 2 decimales, signo negativo, `esSinLote`), `leerInsumosDeAtencion` (lee `insumos[]` del contrato; `lineaId` repetida es `DATOS_INVALIDOS`), `quedoNegativo` | FR-001, FR-002, BR-001, T004 |
| `ports/in/inventario/descontar-insumos-aplicados.use-case.ts` | Puerto de entrada `descontar(clinicaId, datos, tx)` y su resultado | T006 |
| `ports/out/inventario/salida-atencion.repository.port.ts` | `existeSalidaDeLinea` y `buscarLoteTecnico` (solo lectura: la salida se escribe con `mover` y el lote técnico se crea con `LoteRepositoryPort.asegurar` de M4-003) | FR-004, T006 |

Errores reutilizados, ninguno nuevo (T005): `LOTE_NO_VALIDO` (M4-003), `LOTE_OBLIGATORIO`, `PRODUCTO_NO_ENCONTRADO` y `DATOS_INVALIDOS`.

### Aplicación

| Archivo | Qué hace | Cubre |
|---|---|---|
| `application/services/inventario/descontar-insumos-aplicados.service.ts` | `DescontarInsumosAplicadosService`: idempotencia por línea, resuelve los lotes (crea el técnico si falta), toma los candados en orden ascendente y llama a `mover` | FR-001 a FR-004, T017 |

### Infraestructura

| Archivo | Qué hace | Cubre |
|---|---|---|
| `adapters/in/messaging/inventario/atencion-finalizada.consumer.ts` | `AtencionFinalizadaConsumer` y `ProcesadorConRevisionManual` (reclasifica a `REVISION_MANUAL` los tres códigos de referencia desconocida) | FR-001, FR-003, T008 |
| `adapters/out/persistence/inventario/prisma-salida-atencion.repository.ts` | Lecturas con Prisma, siempre con `clinicaId` | T007 |
| `config/inventario.module.ts` (modificado, aditivo) | Puerto, adaptador y caso de uso | T002 |
| `config/inventario-eventos.module.ts` | Módulo aparte del consumidor, para que las e2e de los controllers sigan sin mensajería | T002 |
| `app.module.ts` (modificado, aditivo) | Importa `InventarioEventosModule` | T002 |
| `config/modulo.config.ts` (base, sin cambios) | Ya declaraba la cola `farmacia.atencion-finalizada` y su routing key; la topología común crea `.retry.30s` y `.dlq` | T003 |

### Pruebas

| Archivo | Qué prueba |
|---|---|
| `test/unit/inventario/descontar-insumos-aplicados.service.spec.ts` (35) | Dominio y caso de uso con doble en memoria y rollback real: escenarios, casos límite, FR, BR, idempotencia con candado, orden de candados, creación del lote técnico y su carrera, producto archivado, `lineaId` repetida |
| `test/unit/inventario/descontar-insumos-infraestructura.spec.ts` (8) | Adaptador Prisma con cliente falso y `ProcesadorConRevisionManual` |
| `test/contract/atencion-finalizada.consumo.spec.ts` (11) | El sobre recibido contra `docs/contratos-integracion.md` de la raíz: campos, ejemplo, decisión del lote nulo, el consumidor real con el ejemplo, sobre sin `clinicaId` a la DLQ. Se llama `.spec.ts` y no `.contract-spec.ts` porque Jest solo recoge `*.spec.ts` |
| `test/e2e/descontar-insumos-aplicados.e2e-spec.ts` (25) | App completa con el doble de mensajería de las e2e de M4: cada escenario, caso límite, reproceso desde revisión manual, reintento, DLQ, aislamiento, NFR-001, SC-001 |
| `test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts` (10) | PostgreSQL real: candado, clave única, todo o nada, lote técnico, aislamiento. **Se omite sin `TEST_DATABASE_URL`** |
| `test/support/salida-atencion-memoria.ts`, `test/support/app-inventario.ts` (compartidos, aditivos) | Doble en memoria y cableado en la app de pruebas |

---

## 3. Cómo probar

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npx prettier --check "src/**/*.ts" "test/**/*.ts"
# Solo esta feature
npx jest test/unit/inventario/descontar test/contract/atencion-finalizada && npm run test:e2e -- descontar
# Integración (necesita PostgreSQL con las migraciones aplicadas):
TEST_DATABASE_URL=postgresql://vet:vet@localhost:5432/farmacia npx jest test/integration/inventario/descontar
# Frontend (sin cambios en esta feature)
cd frontend && npm run build && npm test
```

---

## 4. Decisiones de implementación (por confirmar)

Las decisiones del orquestador están en las Notes del plan como «Decisión de diseño (por confirmar con el equipo)». Además:

- **Revisión manual = `REVISION_MANUAL` en `evento_procesado` más DLQ** (la spec lo pide así; no crea pantalla ni tabla). El procesador de la base registra los errores de negocio como `RECHAZADO`; sin tocar la base, el consumidor los reclasifica a `REVISION_MANUAL` para los tres códigos de referencia desconocida, porque un `RECHAZADO` no se reprocesa y un `REVISION_MANUAL` sí.
- **Todo o nada por aviso**, aunque la decisión 3 del orquestador habla de «esa línea»: la spec dice «no se descuenta nada». Un aviso con una línea mala deja el resto sin descontar hasta que el administrador lo corrija y lo reprocese.
- **Decisión de diseño (por confirmar con el equipo): producto sin lote técnico en la sede** (nunca tuvo entradas). Los hechos no se rechazan (BR-001): el lote técnico se crea en la misma transacción con la regla de M4-003 (`Lote.nuevo` y `LoteRepositoryPort.asegurar`, con `INSERT … ON CONFLICT DO NOTHING` y relectura, así que dos avisos simultáneos no fallan) y la existencia queda negativa, visible en el kárdex. Antes iba a revisión manual con `LOTE_NO_VALIDO`.
- **Decisión de diseño (por confirmar con el equipo): orden de candados.** Para evitar el interbloqueo entre avisos con los mismos lotes en distinto orden, el servicio resuelve todas las líneas a su lote, ordena los ids únicos y toma `bloquearLote` en orden ascendente antes del bucle de `mover`; la doble revisión de idempotencia por línea se conserva después del candado. Los lotes técnicos faltantes se crean en orden de `productoId` (para que dos avisos que crean técnicos distintos no se crucen).
- **Decisión de diseño (por confirmar con el equipo): `lineaId` repetida** dentro de `insumos[]` del mismo aviso es `DATOS_INVALIDOS` (`insumos[i].lineaId`), validada en `leerInsumosDeAtencion`; antes se saltaba en silencio.
- **Decisión de diseño (por confirmar con el equipo): producto archivado** se descuenta igual (BR-001, el hecho ya ocurrió).
- **Decisión de implementación (por confirmar): `loteId` no nulo con producto sin manejo de lote.** Sin cambio de comportamiento: se descuenta de ese lote si es del producto y de la sede (no se revisa el producto).
- **Cantidad con máximo 2 decimales**, como el movimiento y como dice el contrato raíz («> 0, máx. 2 decimales»).
- **Segunda revisión de idempotencia después del candado** (agregada al terminar): cierra la carrera entre dos avisos con la misma línea.
- **`registradoPor` nulo** en el movimiento: lo origina un evento, no un usuario.
- **Fecha del hecho** = `finalizadaEn` de la atención.

## 5. Cambios a archivos compartidos y de la base

- Aditivos: `src/infrastructure/config/inventario.module.ts`, `src/app.module.ts`, `test/support/app-inventario.ts`.
- Archivos de la base (`// Feature BASE`): ninguno modificado.
- Ninguna prueba de features anteriores se modificó.

## 6. Dependencias nuevas

Ninguna.

## 7. Reglas críticas verificadas rompiéndolas a propósito

| Regla | Ruptura | Resultado | Restaurado |
|---|---|---|---|
| Idempotencia por línea (FR-004, escenario «Reenvío») | Las dos revisiones `existeSalidaDeLinea` del servicio pasaron a `false && ...` | Fallaron 3 de las unitarias y de contrato (48 corridas) y 1 e2e («Reenvío» por línea con eventoId nuevo) | Sí, diff limpio |
| Solo la revisión posterior al candado | Esa condición pasó a `if (false)` | Falló 1 unitaria («si otro aviso con la misma línea termina mientras se espera el candado…») | Sí, diff limpio |
| Orden ascendente de candados | `[...productoDeLote.keys()].sort()` pasó a `[...productoDeLote.keys()]` | Falló 1 unitaria («interbloqueo: los candados de lote se toman en orden ascendente…») | Sí, diff limpio |
| `lineaId` repetida es `DATOS_INVALIDOS` | La condición `vistas.has(lineaId)` dejó de llamar a `mal` | Falló 1 unitaria y 1 e2e («la misma lineaId repetida…») | Sí, diff limpio |
| Creación del lote técnico faltante | `asegurar` dejó de llamarse (lanza `LoteNoValidoError`) | Fallaron 4 unitarias y 1 e2e | Sí, diff limpio |
| Uso del lote técnico `SIN-LOTE` para productos sin lote | `buscarLoteTecnico` dejó de usarse (lote técnico siempre `null`) | Fallaron 3 unitarias o de contrato y 2 e2e («No facturable» y «SC-001») | Sí, diff limpio |

## 8. Pendiente y huecos

- La prueba de integración (10) no se ejecutó: no hay PostgreSQL aquí. Solo allí se comprueban el candado de fila con avisos simultáneos, `uq_movimiento_origen_linea` y el aislamiento con el verificador de `clinicaId`.
- La primera versión se probó solo con el doble de mensajería de las e2e; la integración con RabbitMQ real (ack, reintento con TTL de 30 s, DLQ) pasó el 8-dic-2026 (ver §9).
- La alerta «Existencia negativa» de la spec es de M4-011 (aún no existe): hoy el lote negativo se ve en el kárdex.
- Los candados ya se toman en orden ascendente de `loteId`; que dos avisos simultáneos no se interbloqueen en PostgreSQL real solo se puede confirmar allí (la prueba unitaria fija el orden con el doble en memoria).

## 9. Corrección tras la corrida con RabbitMQ real

`consumidor-base.ts` registra una advertencia si el canal impide devolver el mensaje con `nack`. RabbitMQ vuelve a entregar el mensaje pendiente cuando se cierra el canal. La prueba de integración cancela la suscripción y espera las entregas en curso antes de cerrar la conexión.

Al retirar la protección, los dos casos nuevos de `consumidor-base.spec.ts` fallaron con `IllegalOperationError: Channel closed`. Uno simula el cierre al hacer `ack` y el otro al publicar. En ambos, el `nack` también falla. Tras restaurar el archivo byte por byte, pasaron los 13 casos de la suite. La integración con RabbitMQ 3.13 real pasó el 8-dic-2026 (`test/integration/mensajeria/rabbit.integracion.spec.ts`, 6 de 6).

<!-- Feature M4-007 -->
## Tramo de cierre 3

`test/integration/mensajeria/topologia-modulo.integracion.spec.ts` comprueba T003 con la configuración de Farmacia y la API de gestión. `test/integration/mensajeria/consumidores-farmacia.integracion.spec.ts` inicia los módulos de eventos con Prisma, un reloj fijo y una clínica nueva por caso. En T020 mide desde que se inicia la publicación con confirmación de `ATENCION_FINALIZADA` en `veterinaria.events` hasta comprobar en PostgreSQL el registro del inbox, una `SALIDA_ATENCION` de −2 y la reducción del saldo de 10 a 8.

En T012, la prueba envuelve el efecto de `procesar` y espera a que termine. Solo para el evento de prueba, lee la `SALIDA_ATENCION` y el saldo de 8 unidades con `clienteDe(tx)` y provoca SQLSTATE `40001` en esa misma transacción. Tras cada fallo compara lo leído con el estado persistido, que debe mostrar saldo de 10 unidades y ningún movimiento. Reinyecta cada reintento por `farmacia.direct` con sus cabeceras, sin esperar el TTL.

Ruptura de T012. En una copia de la prueba, sustituir `await efecto(evento, tx)` por `await efecto(evento, evento.eventoId === sobre.eventoId ? (prisma as unknown as typeof tx) : tx)`. Conservar la lectura y el fallo en `tx`. Al primer reintento, `comprobarReversion` debe fallar porque persisten la salida y el descuento del lote. Restaurar la llamada original y repetir con los dos servicios.

El orquestador la corrió el 17-dic-2026 con PostgreSQL y RabbitMQ. Con la ruptura fallan en `comprobarReversion` las 3 variantes de T012, una por consumidor, porque el efecto queda guardado. Restaurada con el SHA-256 igual, pasan (farmacia 125 de 125). T012 de la base quedó marcada.
