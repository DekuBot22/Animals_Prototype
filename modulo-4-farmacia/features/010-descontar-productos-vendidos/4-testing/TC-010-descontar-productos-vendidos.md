### Especificación del caso de prueba: Descontar productos vendidos (M4-010)
**Creado**: 2026-12-04  **Enlace a spec/plan**: [spec](../1-functional/descontar_productos_vendidos.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Circuito de Farmacia con RabbitMQ pendiente.

#### Resumen de la prueba

**ID del caso**: TC-010-DescontarProductosVendidos
**Producto y versión**: M4 Farmacia e Inventario (backend NestJS) v0.1.0
**Autor**: constructor M4
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que, al recibir `VENTA_MOSTRADOR_REGISTRADA`, cada línea sale de los lotes no vencidos de la sede en orden FEFO (una salida por venta por lote); que el faltante, también cuando solo hay lotes vencidos, sale del lote técnico `SIN-LOTE` y lo deja negativo sin rechazar la venta; que un producto sin manejo de lote sale del técnico; que un producto desconocido deja el aviso completo en revisión manual sin descontar nada; y que un reenvío (por evento o por línea) no descuenta dos veces.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M4-010 | Especificación | [descontar_productos_vendidos.md](../1-functional/descontar_productos_vendidos.md) |
| Plan de M4-010 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del evento | Contrato | [evento-VENTA_MOSTRADOR_REGISTRADA.md](../2-technical/contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos y mensajería en memoria: no ejercitan PostgreSQL (candado de fila con avisos simultáneos, `uq_movimiento_origen_linea` con varios lotes por línea) ni RabbitMQ (ack, reintento de 30 s, DLQ). La integración en `test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (12 pruebas).
* La alerta «Existencia negativa» es de M4-011, que aún no existe: se comprueba el lote negativo, el movimiento en el kárdex y la marca `negativo` de la consulta de existencias.
* El publicador (M3-008) no existe: se prueba con el ejemplo del contrato.
* El tiempo de NFR-001 (menos de 5 s) se mide con el doble en memoria.
* Sede desconocida: M4 no tiene registro de sedes, así que ese caso no se puede probar. Decisión de diseño (por confirmar con el equipo): el orquestador decidió aceptar la sede como venga (los hechos no se rechazan; M3 valida la sede del cajero).

##### Precondiciones
* **Entorno automático**: `npm test` y `npm run test:e2e` en el backend. Reloj fijo (`2026-12-04T15:30:00Z`); la fecha de la venta es la del sobre (`registradaEn`).
* **Entorno manual**: PostgreSQL con migraciones aplicadas, RabbitMQ con la topología de M4 (o el ejemplo del contrato publicado a mano en `veterinaria.events` con la routing key `facturacion.venta-mostrador.registrada`).
* **Datos de prueba**: alimento con lotes de 1 y de 5 unidades con distinto vencimiento; un lote vencido; gasas (sin lote) con 20 en `SIN-LOTE`.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/descontar-productos-vendidos.e2e-spec.ts` (24), `test/unit/inventario/descontar-productos-vendidos.service.spec.ts` (35), `test/unit/inventario/descontar-productos-infraestructura.spec.ts` (19), `test/contract/venta-mostrador-registrada.consumo.spec.ts` (11) y `test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts` (12 pasan con PostgreSQL 16 real el 8-dic-2026). Conteos tomados del resumen de Jest de cada archivo. Resumen de la suite completa: `npm test` 794 pasan, 104 omitidas (integración sin base de datos), 0 fallan; `npm run test:e2e` 302 pasan.

##### Escenarios de la spec

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Descuento: alimento con un lote de 10, venta de 2 → lote en 8 con una salida por venta | e2e «Escenario «Descuento»…» (saldo 8, `SALIDA_VENTA` con origen `VENTA_MOSTRADOR` en el kárdex, existencia 8); unitaria «Escenario «Descuento»…»; contrato «procesa el ejemplo del contrato…»; integración «Escenario «Descuento»…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US1-2 Varios lotes: lotes de 1 y de 5, venta de 3 → salen 1 del primero y 2 del segundo (FEFO) | e2e y unitaria «Escenario «Varios lotes»…» (un movimiento por lote con la misma línea); integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US1-3 No alcanza: un lote con 1, venta de 3 → 1 del lote y 2 del técnico, en −2, con alerta | e2e y unitaria «Escenario «No alcanza»…» (técnico en −2, `negativo: true` en existencias, lote reportado como negativo); integración | Pasa con PostgreSQL 16 real el 8-dic-2026. La alerta se verificó en M4-011 con el consumidor real y acceso a datos en memoria. |
| US1-4 Solo vencidos: único lote vencido con existencia, venta de 2 → no se toca el vencido, 2 del técnico, en negativo, con alerta | e2e y unitaria «Escenario «Solo vencidos»…»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. La alerta se verificó en M4-011 con el consumidor real y acceso a datos en memoria. |
| US1-5 Reenvío: la misma venta otra vez no se descuenta dos veces | e2e «Reenvío» (mismo evento) y «Reenvío por línea» (otro `eventoId`, línea repartida en dos lotes); unitarias (incluida la carrera con el candado); integración con avisos simultáneos | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Caso límite: sale de los lotes no vencidos en FEFO; lo que falta, también con solo vencidos, del técnico en negativo con alerta | e2e y unitarias «FEFO entre vigentes…», «el faltante crea el lote técnico…», «Solo vencidos»; dominio `repartirVenta`. La alerta es de M4-011 | Pasa parcial (alerta: M4-011) |
| Caso límite: si la línea ya tiene movimientos, no se vuelve a repartir | Unitarias «idempotencia por línea con varios lotes…», «un aviso con una línea ya registrada…» y «segunda revisión de idempotencia…»; e2e «Reenvío por línea» | Pasa |

##### Requisitos funcionales, reglas de negocio y no funcionales

| Requisito | Prueba automática | Resultado |
|---|---|---|
| FR-001 atender cada aviso | e2e de cada escenario; contrato con el ejemplo de la raíz; la cola, la routing key y la feature en la configuración del consumidor | Pasa |
| FR-002 repartir entre lotes no vencidos (FEFO), sin tocar vencidos, una salida por lote | Dominio «toma primero el lote que vence antes…», «el día del vencimiento todavía cuenta…», «no ofrece el lote técnico ni lotes sin existencia o negativos…»; unitarias «el día del vencimiento todavía cuenta…», «hoy es el día local…» y «FEFO entre vigentes…»; e2e «día del vencimiento» | Pasa |
| FR-003 faltante al técnico (se crea si no existe), negativo | Unitarias y e2e «No alcanza», «Solo vencidos», «…técnico no existe: se crea y queda en negativo»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. La alerta está cubierta en M4-011. |
| FR-004 idempotencia por línea | Unitarias (por línea con varios lotes, segunda revisión tras el candado); e2e «Reenvío por línea»; integración con avisos simultáneos | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Producto sin manejo de lote: todo del técnico | Unitaria «producto sin manejo de lote: todo sale del lote técnico…»; e2e «producto sin manejo de lote…» y «…técnico aún no existe…» | Pasa |
| Interbloqueo: técnicos de todos los productos creados antes de cualquier candado (orden de productoId); candados de todos los lotes de todas las líneas, una sola vez, en orden ascendente, antes de mover | Unitarias «interbloqueo: los candados de TODOS los lotes de TODAS las líneas…», «ninguna creación de lote ocurre después del primer candado…» y «dos avisos con los mismos productos en orden cruzado…» (registro real de creaciones, candados y movimientos); integración con avisos simultáneos en orden distinto | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Reparto con saldos bloqueados | Unitarias «el reparto usa las existencias del candado…», «dos líneas del mismo aviso… sobre el saldo que dejó la primera» y «ninguna creación de lote ocurre después del primer candado…» (el técnico de un producto con lote se crea antes y se bloquea antes de moverlo); integración con dos ventas simultáneas | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Producto desconocido: aviso completo a revisión manual | e2e «producto desconocido en la clínica…» (`REVISION_MANUAL` con `PRODUCTO_NO_ENCONTRADO`, sin efecto) y «se puede reprocesar»; `ProcesadorConRevisionManual`; unitaria | Pasa |
| Producto archivado se descuenta igual (BR-001) | Unitaria y e2e «producto archivado…»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Datos inválidos (cantidad 0, más de 2 decimales, sin items, `lineaId` repetida) | e2e `it.each` (`RECHAZADO` con `DATOS_INVALIDOS`, sin descontar nada); unitarias del lector; contrato «el lector respeta la regla de la cantidad…» | Pasa |
| Violación permanente de la base al escribir el movimiento | Unitarias de infraestructura (P2000, P2002 de otra restricción, P2003, P2004, CHECK, fuera de rango → `MOVIMIENTO_NO_REGISTRABLE` a `REVISION_MANUAL`, nunca reintento); la violación de `uq_movimiento_origen_linea` y las fallas transitorias siguen reintentándose | Pasa |
| BR-001 los hechos no se rechazan | Unitarias y e2e de lote negativo y faltante al técnico | Pasa |
| NFR-001 se procesa de inmediato (< 5 s) | e2e «NFR-001…» (doble en memoria) | Pasa (con infraestructura real: pendiente) |
| SC-001 el 100% de lo vendido sale | e2e «SC-001…» (5 líneas, vencido sin tocar, lotes agotados, faltante al técnico, con y sin lote; la suma de salidas de alimento es −6.50) | Pasa |
| Sobre inválido, falla transitoria | e2e (sin `clinicaId` a la DLQ; falla de la base a `.retry.30s` con contador, sin efecto parcial y el reintento lo aplica); contrato | Pasa |
| Aislamiento entre clínicas y sedes | e2e «aislamiento por clínica…» y «un lote de otra sede no se toca…»; unitarias; adaptador con cliente falso; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Contrato: las líneas no traen lote; cantidad > 0 con máx. 2 decimales; ejemplo de la raíz idéntico a la copia de la feature | Contrato (8 + 3) | Pasa |

##### Reglas críticas comprobadas rompiéndolas
Ver la sección 7 de `implementacion.md`: no tocar vencidos (fallan 3 unitarias y 3 e2e), la idempotencia por línea (4 unitarias y 1 e2e), el faltante al técnico (7 unitarias y 5 e2e), el orden ascendente de candados (2 unitarias), que ningún INSERT ocurra después del primer candado (6 unitarias) y el reparto con saldos bloqueados (1 unitaria). Cada ruptura se restauró con diff limpio.

#### Pruebas manuales pendientes
1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/inventario/descontar-productos-vendidos.consumer.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (12 pruebas).
2. Con RabbitMQ y M4 vivos: publicar el ejemplo del contrato, ver las salidas en el kárdex de los lotes; publicarlo otra vez y comprobar que no cambia; publicar uno con un producto ajeno y ver el mensaje en `farmacia.venta-mostrador-registrada.dlq` con `REVISION_MANUAL` en `evento_procesado`.
3. Cuando exista M3-008, repetir 2 con el aviso real de una venta de mostrador; cuando exista M4-011, comprobar la alerta «Existencia negativa» tras un faltante.

<!-- Feature M4-010 -->
## Tramo de cierre 3

- T003 en `topologia-modulo.integracion.spec.ts` comprueba `farmacia.venta-mostrador-registrada`, sus colas `.retry.30s` y `.dlq` y los cuatro enlaces con los dos exchanges.
- T018 en `consumidores-farmacia.integracion.spec.ts` exige `PROCESADO` y una `SALIDA_VENTA` de −2 y el saldo del lote de 10 a 8 en menos de 5 s.
- T012 en la misma suite debe observar la `SALIDA_VENTA` y el saldo de 8 unidades dentro de la transacción antes del error `40001` en cada una de las seis entregas. Tras cada fallo debe comprobar saldo de 10 unidades, sin movimiento ni lote técnico nuevo. Los reintentos del 1 al 5 deben llegar sin registro confirmado en el inbox. Tras el sexto fallo, la DLQ y `evento_procesado` deben coincidir en `REVISION_MANUAL` y `REINTENTOS_AGOTADOS`.

El orquestador la ejecutó el 17-dic-2026 con PostgreSQL y RabbitMQ: pasa (farmacia 125 de 125), y con el efecto fuera de la transacción del inbox falla.
