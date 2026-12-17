<!-- Feature M2-010 -->
# Especificación de pruebas de Marcar cita como atendida

**Caso** TC-010-MarcarCitaComoAtendida  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-12  
**Autor** Constructor M2  
**Responsable actual** Orquestación  
**Prioridad** P1  
**Estado** Verificado con Jest, PostgreSQL y RabbitMQ. Sin pendientes de integración.

[Especificación funcional](../1-functional/marcar_cita_como_atendida.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar el cierre automático y el registro de cada aviso en el inbox. Jest ejecuta el dominio, el caso de uso, el SQL capturado y el consumidor con dobles. La suite de integración usa las migraciones existentes, `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL` para publicar, observar las filas y leer la DLQ.

## Escenarios de aceptación

| Escenario | Acción y resultado esperado | Prueba automática | Resultado |
|---|---|---|---|
| US1 · Cierre | Aviso sobre cita `EN_ATENCION`. Pasa a `ATENDIDA` con atención, hora final y autor. | Contractual «Cierre con el ejemplo completo del contrato y la clínica del sobre». Integración «Cierre: guarda el hecho con su fecha y autor y tarda menos de 5 s (NFR-001)». | Pasa con dobles y en integración. |
| US1 · Sin cita | Aviso de evolución sin cita. El inbox guarda `PROCESADO` y la agenda queda igual. | Contractual «Sin cita registra PROCESADO sin consultar la agenda». Integración «Sin cita: registra la evolución sin efecto». | Pasa con dobles y en integración. |
| US1 · Reenvío | Repetir el mismo aviso. La versión y los datos de la cita quedan intactos. | Contractual «Reenvío con el mismo eventoId no repite el efecto y con otro eventoId conserva la cita». Integración «Reenvío: el mismo eventoId y otro eventoId con la misma atención dejan la fila intacta». | Pasa con dobles y en integración. |
| US1 · Cita cancelada | Publicar el aviso para una cita `CANCELADA`. Queda `ATENDIDA`, conserva sus datos y respeta la cita que ya ocupa ese espacio. | Unitaria «Cierre desde CANCELADA con la hora y el autor del aviso». Integración «Cita cancelada: registra el hecho con el espacio ya ocupado». | Pasa con dobles y en integración, incluidas las exclusiones en PostgreSQL. |
| US1 · Cita que no asistió | Publicar el aviso para una cita `NO_ASISTIO`. Queda `ATENDIDA`. | Unitaria «Cierre desde NO_ASISTIO con la hora y el autor del aviso». Integración «Cita que no asistió: registra el hecho con el espacio ya ocupado». | Pasa con dobles y en integración. |
| US1 · Cita inexistente | Publicar un aviso cuya cita no existe en la clínica. El inbox y la DLQ indican `REVISION_MANUAL` y `CITA_NO_ENCONTRADA`. | Contractual «CITA_NO_ENCONTRADA deja el aviso en REVISION_MANUAL y la cita intacta». Integración «Cita inexistente: si solo existe en otra clínica va a revisión manual y conserva la otra cita». | Pasa con dobles y en integración. |

## Casos límite y adicionales

| Caso | Verificación y resultado |
|---|---|
| Resto de estados aplicables | Las unitarias recorren los cinco estados y comprueban la hora de cierre, el autor y el uso de la misma transacción. Pasa. |
| Otra atención | Respecto a la cita, el contrato comprueba que no se llama a `actualizar`. También comprueba `TRANSICION_NO_PERMITIDA` en el inbox y la DLQ. La integración «Otra atención: va a revisión manual y conserva el cierre original» comprobó el 12 de diciembre que la fila en PostgreSQL conserva la primera atención. Ambas pruebas pasan. |
| Sobre y datos inválidos | El contrato cubre clínica ausente, UUID inválido y hora sin offset o con día imposible. Pasa con dobles. El sobre sin clínica también pasa en integración. |
| Origen del aviso | La prueba de contrato «rechaza el sobre con moduloOrigen distinto de PACIENTES sin reintentar ni tocar la agenda» comprueba `RECHAZADO` con `SOBRE_EVENTO_INVALIDO` en el inbox y la DLQ, sin reintentos ni llamadas a la agenda. Pasa. |
| Versión del aviso | La prueba de contrato «rechaza el sobre con version distinta de 1 sin reintentar ni tocar la agenda» comprueba `RECHAZADO` con `SOBRE_EVENTO_INVALIDO` en el inbox y la DLQ, sin reintentos ni llamadas a la agenda. Pasa. |
| Arranque de Agenda | La prueba de contrato «resuelve AtencionFinalizadaConsumer desde AppModule con RabbitMQ desactivado» monta `AppModule` y resuelve el consumidor y el caso de uso. Pasa. |
| Topología | La prueba de contrato declara las tres colas con el TTL y las claves esperadas. Pasa con canal simulado. |
| Aislamiento | La unitaria verifica los filtros de clínica en el bloqueo y la escritura. La integración prueba dos clínicas con el mismo UUID y la cita que solo existe en la otra clínica. Ambas pasan. |
| Transacción | Las pruebas con dobles fuerzan fallos en el inbox y en el `UPDATE` y comprueban la reversión de ambos cambios y el reintento. Pasan. |
| Concurrencia | La integración enfrenta el aviso con devolver a sala y cancelar, y envía dos avisos simultáneos de una misma atención. Pasa. |
| NFR-001, SC-001 y SC-002 | La integración comprobó el cierre en menos de 5 s desde la publicación, así como el registro de la atención y la idempotencia. Pasa. |

## Corrida

- En esta vuelta, Jest aprobó 495 pruebas en 46 suites y omitió 77 pruebas en 11 suites. Las 18 pruebas del contrato pasaron.
- Jest e2e aprobó 310 de 310 pruebas en 11 suites.
- El orquestador verificó 76 de 76 pruebas con PostgreSQL y RabbitMQ el 12 de diciembre de 2026, incluidas las 12 de M2-010. Sin pendientes de integración.
- Las rupturas controladas y sus comprobaciones de SHA-256 quedan en la implementación. [Rupturas controladas](../3-implementation/implementacion.md#rupturas-controladas)

<!-- Feature M2-010 -->
## Tramo de cierre 3

En `topologia-modulo.integracion.spec.ts`, comprobar que `veterinaria.events` dirige `pacientes.atencion.finalizada` a `agenda.atencion-finalizada`. Comprobar también que `agenda.direct` enlaza esa cola, su `.retry.30s` y su `.dlq` por sus nombres exactos. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203).
