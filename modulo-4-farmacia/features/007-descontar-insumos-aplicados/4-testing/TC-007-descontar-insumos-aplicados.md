### Especificación del caso de prueba: Descontar insumos aplicados (M4-007)
**Creado**: 2026-12-04  **Enlace a spec/plan**: [spec](../1-functional/descontar_insumos_aplicados.md) · [plan](../2-technical/plan.md)  **Estado**: Integración aprobada con PostgreSQL 16 real el 8-dic-2026. Circuito de Farmacia con RabbitMQ pendiente.

#### Resumen de la prueba

**ID del caso**: TC-007-DescontarInsumosAplicados
**Producto y versión**: M4 Farmacia e Inventario (backend NestJS) v0.1.0
**Autor**: constructor M4
**Responsable actual**: por asignar (QA)
**Prioridad**: P1 - Crítica

--------------------------------------------------------------------------------

#### Objetivos y contexto

##### Objetivo
Verificar que, al recibir `ATENCION_FINALIZADA`, cada insumo sale del lote que eligió el veterinario (o del lote técnico `SIN-LOTE` si el producto no maneja lote), también si no es facturable, si el lote está vencido o si la existencia no alcanza (queda negativa); que un aviso cuyo lote o producto no se puede resolver no descuenta nada y queda en revisión manual; y que un reenvío no descuenta dos veces.

##### Referencias
| Referencia | Tipo | Ubicación |
| ------ | ------ | ------ |
| Spec de M4-007 | Especificación | [descontar_insumos_aplicados.md](../1-functional/descontar_insumos_aplicados.md) |
| Plan de M4-007 | Plan técnico | [plan.md](../2-technical/plan.md) |
| Contrato del evento | Contrato | [evento-ATENCION_FINALIZADA.md](../2-technical/contracts/evento-ATENCION_FINALIZADA.md) |
| Implementación | Mapa del código | [implementacion.md](../3-implementation/implementacion.md) |

--------------------------------------------------------------------------------

#### Prerrequisitos y entorno

##### Limitaciones
* Las pruebas automáticas usan acceso a datos y mensajería en memoria: no ejercitan PostgreSQL (candado de fila con avisos simultáneos, `uq_movimiento_origen_linea`) ni RabbitMQ (ack, reintento de 30 s, DLQ). La integración en `test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (10 pruebas).
* La alerta «Existencia negativa» es de M4-011, que aún no existe: se comprueba el lote negativo y el movimiento en el kárdex.
* El tiempo de NFR-001 (menos de 5 s) se mide con el doble en memoria.

##### Precondiciones
* **Entorno automático**: `npm test` y `npm run test:e2e` en el backend. Reloj fijo (`2026-12-04T15:30:00Z`).
* **Entorno manual**: PostgreSQL con migraciones aplicadas, RabbitMQ con la topología de M4 y M1 (o el ejemplo del contrato publicado a mano en `veterinaria.events` con la routing key `pacientes.atencion.finalizada`).
* **Datos de prueba**: lote `L2309A` de meloxicam con 10 ampollas; gasas (sin lote) con 20 en `SIN-LOTE`; un lote de otro producto y uno de otra sede.

--------------------------------------------------------------------------------

#### Flujo de ejecución

Pruebas en `test/e2e/descontar-insumos-aplicados.e2e-spec.ts` (25), `test/unit/inventario/descontar-insumos-aplicados.service.spec.ts` (35), `test/unit/inventario/descontar-insumos-infraestructura.spec.ts` (8), `test/contract/atencion-finalizada.consumo.spec.ts` (11) y `test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts` (10, omitida). Conteos tomados del resumen de Jest de cada archivo.

##### Escenarios de la spec

| Escenario de la spec | Prueba automática | Resultado |
|---|---|---|
| US1-1 Descuento: L2309A con 10, llega 1 ampolla → queda en 9 con una salida por atención | e2e «Escenario «Descuento»…» (saldo 9, `SALIDA_ATENCION` en el kárdex); unitaria «Escenario «Descuento»…»; contrato «procesa el ejemplo del contrato…»; integración «Escenario «Descuento»…» | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US1-2 Sin existencia: lote con 0, se usó 1 → queda en −1 y alerta | e2e y unitaria «Escenario «Sin existencia»…» (−1, movimiento registrado, lote reportado como negativo); integración | Pasa con PostgreSQL 16 real el 8-dic-2026. La alerta se verificó en M4-011 con el consumidor real y acceso a datos en memoria. |
| US1-3 No facturable: gasas que no se cobran aparte también se descuentan | e2e «Escenario «No facturable»…» (sin lote, `facturable = false`, sale de `SIN-LOTE`); unitaria; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| US1-4 Sin insumos: se registra como procesado sin efecto | e2e y unitaria «Escenario «Sin insumos»…»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. El registro del evento procesado está cubierto en e2e. |
| US1-5 Lote desconocido: otro producto, otra sede → nada se descuenta, revisión manual | e2e `it.each` (lote inexistente, de otro producto, de otra sede: `REVISION_MANUAL` con `LOTE_NO_VALIDO`, sin efecto) y «tras corregir el dato… se puede reprocesar»; unitarias; `ProcesadorConRevisionManual`; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. La revisión manual está cubierta en e2e. |
| US1-6 Reenvío: la misma atención otra vez no se descuenta dos veces | e2e «Escenario «Reenvío»…» (mismo evento) y «Reenvío por línea» (otro `eventoId`); unitarias (incluida la carrera con el candado); integración con avisos simultáneos | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Caso límite: el lote lo eligió el veterinario y M4 no lo cambia | e2e y unitaria «Caso límite: el lote lo eligió el veterinario…» (otro lote que vence antes no se toca) | Pasa |
| Caso límite: lote vencido usado igual se descuenta y queda en el kárdex | e2e y unitaria «Caso límite: un lote vencido…»; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |

##### Requisitos funcionales, reglas de negocio y no funcionales

| Requisito | Prueba automática | Resultado |
|---|---|---|
| FR-001 atender cada aviso | e2e de cada escenario; contrato con el ejemplo de la raíz; la cola, la routing key y la feature en la configuración del consumidor | Pasa |
| FR-002 salida por insumo aunque quede negativa | Unitarias «FR-002…» y «un lote que ya estaba negativo sigue bajando»; e2e «Sin existencia» | Pasa |
| FR-001/BR-001 producto sin lote cuyo técnico aún no existe: se crea y queda negativo | Unitarias «…lo crea en la misma transacción y la existencia queda negativa», «dos líneas del mismo producto… crean un solo lote técnico» y la carrera «si otro aviso lo crea entre la búsqueda y la creación…»; e2e «…lote técnico aún no existe… visible en el kárdex»; integración con dos avisos simultáneos | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Interbloqueo: candados en orden ascendente de `loteId` | Unitarias «interbloqueo: los candados de lote se toman en orden ascendente…» y «…el lote técnico entra en el mismo orden…» | Pasa (PostgreSQL real: pendiente) |
| Cantidad con más de 2 decimales | e2e «datos inválidos (cantidad con más de 2 decimales)» (`RECHAZADO` con `DATOS_INVALIDOS`, sin descontar nada); unitaria «lo que no cumple el contrato…» | Pasa |
| `lineaId` repetida dentro de `insumos[]` | Unitaria «la misma lineaId repetida…» (`insumos[1].lineaId`) y e2e homónima (`RECHAZADO` con `DATOS_INVALIDOS`, sin descontar nada) | Pasa |
| Producto archivado se descuenta igual (BR-001) | Unitaria «producto archivado: se descuenta igual…» y e2e «producto archivado…» (con lote y sin lote) | Pasa |
| FR-003 lote o producto desconocido a revisión manual | e2e (`LOTE_NO_VALIDO`, `LOTE_OBLIGATORIO`, `PRODUCTO_NO_ENCONTRADO` a `REVISION_MANUAL`; `DATOS_INVALIDOS` a `RECHAZADO`) | Pasa |
| FR-004 idempotencia por línea | Unitarias «FR-004…» (2); e2e «Reenvío por línea» | Pasa |
| BR-001 los hechos no se rechazan | Unitarias y e2e de lote negativo y vencido | Pasa |
| NFR-001 se procesa de inmediato (< 5 s) | e2e «NFR-001…» (doble en memoria) | Pasa (con infraestructura real: pendiente) |
| SC-001 el 100% de los insumos sale | e2e «SC-001…» (5 líneas, 3 lotes, con y sin lote: 5 movimientos) | Pasa |
| Sobre inválido, falla transitoria | e2e (sin `clinicaId` a la DLQ; falla de la base a `.retry.30s` con contador, sin efecto parcial y el reintento lo aplica); contrato | Pasa |
| Aislamiento entre clínicas | e2e «aislamiento por clínica…»; unitaria; adaptador con cliente falso; integración | Pasa con PostgreSQL 16 real el 8-dic-2026. |
| Contrato: producto sin lote con `loteId` y `codigoLote` nulos | Contrato «el lector acepta un insumo de producto sin lote…» y «procesa el ejemplo con un producto sin lote…» | Pasa |

##### Reglas críticas comprobadas rompiéndolas
Ver la sección 7 de `implementacion.md`: la idempotencia por línea (fallan pruebas unitarias, de contrato y e2e), la revisión posterior al candado (falla 1 unitaria), el uso del lote técnico `SIN-LOTE` (fallan pruebas unitarias, de contrato y e2e), el orden ascendente de candados (falla 1 unitaria), la `lineaId` repetida (falla 1 unitaria y 1 e2e) y la creación del lote técnico (fallan 4 unitarias y 1 e2e) hacen fallar sus pruebas cuando se rompen; todo se restauró con diff limpio.

#### Pruebas manuales pendientes
1. **Verificado**. Migraciones aplicadas con `prisma migrate deploy`. La integración en `test/integration/inventario/descontar-insumos-aplicados.consumer.spec.ts` pasó con PostgreSQL 16 real el 8-dic-2026 (10 pruebas).
2. Con RabbitMQ y M4 vivos: publicar el ejemplo del contrato, ver la salida en el kárdex del lote; publicarlo otra vez y comprobar que no cambia; publicar uno con un lote ajeno y ver el mensaje en `farmacia.atencion-finalizada.dlq` con `REVISION_MANUAL` en `evento_procesado`.

<!-- Feature M4-007 -->
## Tramo de cierre 3

- T003 en `topologia-modulo.integracion.spec.ts` comprueba `farmacia.atencion-finalizada`, sus colas `.retry.30s` y `.dlq` y los cuatro enlaces con los dos exchanges.
- T020 en `consumidores-farmacia.integracion.spec.ts` exige `PROCESADO` y una `SALIDA_ATENCION` de −2 y el saldo del lote de 10 a 8 en menos de 5 s.
- T012 en la misma suite debe observar la `SALIDA_ATENCION` y el saldo de 8 unidades dentro de la transacción antes del error `40001` en cada una de las seis entregas. Tras cada fallo debe comprobar saldo de 10 unidades y ningún movimiento. Los reintentos del 1 al 5 deben llegar sin registro confirmado en el inbox. Tras el sexto fallo, la DLQ y `evento_procesado` deben coincidir en `REVISION_MANUAL` y `REINTENTOS_AGOTADOS`.

El orquestador la ejecutó el 17-dic-2026 con PostgreSQL y RabbitMQ: pasa (farmacia 125 de 125), y con el efecto fuera de la transacción del inbox falla.
