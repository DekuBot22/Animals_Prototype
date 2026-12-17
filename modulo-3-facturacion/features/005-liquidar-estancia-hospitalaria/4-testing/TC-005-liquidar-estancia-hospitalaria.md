<!-- Feature M3-005 -->
# Casos de prueba de la liquidación de estancia hospitalaria

**TC-005-liquidar-estancia-hospitalaria** · 15 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Codex · Revisión de Orquestación · P1.

**En revisión.** Pasaron las 62 pruebas de la selección unitaria y de contrato y la e2e de la feature. Pendientes las ocho pruebas de integración.

## Objetivo y referencias

Comprobar que el alta de Agenda deja un cargo por tramo y permite cobrar las evoluciones una sola vez en la clínica correspondiente. Ver [especificación](../1-functional/liquidar_estancia_hospitalaria.md), [plan](../2-technical/plan.md), [contrato](../2-technical/contracts/evento-ALTA_REGISTRADA.md) e [implementación y rupturas](../3-implementation/implementacion.md).

## Prerrequisitos y entorno

El ejemplo de Ana Pérez y Luna tiene dos noches en G-03, del 2 al 4 de diciembre de 2026 en Bogotá. La selección local usa [unitarias](../../../test/unit/cargos/liquidar-estancia-hospitalaria.service.spec.ts), [contrato](../../../test/contract/alta-registrada.consumo.spec.ts) y [aplicación completa en memoria](../../../test/e2e/liquidar-estancia-hospitalaria.e2e-spec.ts) con reloj fijo, cajero y sede activa. Los cuatro escenarios tienen su nombre exacto en [integración](../../../test/integration/cargos/liquidar-estancia-hospitalaria.consumer.spec.ts). Se requiere PostgreSQL migrado y TEST_DATABASE_URL. Las entregas reales requieren además TEST_RABBITMQ_URL y colas de prueba aisladas.

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Estancia | Entregar el ejemplo y contrastar el sobre que comprueba M2. | Una estancia y un cargo de 2 × 80.000 sin recargo. | Pasan el contrato y «Estancia con un cargo por tramo». Pendiente persistencia. |
| US1.2 Con traslado | Cambiar la segunda noche a UCI-01 a 150.000. Variar también el orden de entrega. | G-03 y UCI-01 por separado con sus tarifas e impuestos. | Pasa «Con traslado» con fechas desordenadas y cantidad agrupada. Pendiente el caso de dos noches en PostgreSQL. |
| US1.3 Libera evoluciones | Consultar y tratar de facturar tres evoluciones. Entregar el alta, consultar y emitir de nuevo. | Antes, grupo sin liquidar y 409 HOSPITALIZACION_EN_CURSO. Después, cuatro cargos facturables. | Pasa «Libera evoluciones» por HTTP. La emisión da 201 y la cuenta queda vacía. Pendiente comprobar las cuatro líneas guardadas. |
| US1.4 Reenvío | Repetir el evento y reenviar otro con traslado. | Una estancia, primer lote intacto y ambos eventos procesados. | Pasa «Reenvío» con dobles. Pendiente PostgreSQL. |

## Límites, controles y errores

| Prueba | Resultado |
|---|---|
| RECHAZADO sin escribir | Pasan identificadores, zona, fechas, textos vacíos o con carácter nulo, enumeraciones, arreglo, rango, fecha duplicada, cambios de tramo y desbordamiento. Se comprueba DLQ sin escritura de negocio. |
| Bordes válidos | Pasan una noche al máximo, alta simultánea al ingreso, mil noches gratuitas, áreas, motivos, documentos e impuestos admitidos. |
| Inbox y SQL | Pasan la misma transacción, la escritura de estancia antes del lote, el reintento al fallar los cargos y las consultas con cliente falso para presencia, ausencia y conflicto. |
| Contrato y topología | Pasan el cotejo con el ejemplo común, las tres colas con canal falso y el sobre sin clínica en DLQ sin reintento. |
| Aislamiento y concurrencia | Pendiente comprobar la misma hospitalización en dos clínicas y dos altas a la vez en una clínica. Se exigen dos eventos procesados, una estancia y un cargo por tramo en la carrera. |
| NFR-001 y SC-001 | Pendiente medir menos de cinco segundos desde la publicación hasta PROCESADO y comprobar que todas las altas válidas dejan sus cargos. Falta observar la DLQ real sin filas de negocio. |

## Riesgos

El contrato común no especifica todos los límites aplicados por Facturación. [La implementación](../3-implementation/implementacion.md#decisiones-y-límites) identifica las líneas para revisión de Orquestación.

## Revisión de M3-005

Se comparte IMPUESTOS con los demás lectores y se ordenan las importaciones de CargosModule. Se conserva la cobertura de categorías válidas e inválidas sin modificar las pruebas.

<!-- Feature M3-005 -->
## Tramo de cierre 3

En `topologia-modulo.integracion.spec.ts`, comprobar que `veterinaria.events` dirige `agenda.alta.registrada` a `facturacion.alta-registrada`. Comprobar también que `facturacion.direct` enlaza esa cola, su `.retry.30s` y su `.dlq` por sus nombres exactos. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (facturación 146 de 146).
