<!-- Feature M2-011 -->
# Casos de prueba de Cancelar citas de mascota inactiva

**Creado el 12 de diciembre de 2026** · **Estado** verificado en entorno local aislado  
**ID** TC-011 · **Producto** Agenda y Hospitalización, backend 0.1.0 · **Prioridad** P1  
**Autor** Codex · **Responsable de revisión** Orquestador

## Objetivo y referencias

Verificar la reacción al fallecimiento de una mascota, el alcance por clínica, la idempotencia y los cruces concurrentes con citas y vacunas.

| Referencia | Tipo |
|---|---|
| [Cancelar citas de mascota inactiva](../1-functional/cancelar_citas_de_mascota_inactiva.md) | Especificación |
| [Plan M2-011](../2-technical/plan.md) | Diseño y tareas |
| [MASCOTA_INACTIVADA](../2-technical/contracts/evento-MASCOTA_INACTIVADA.md) | Contrato del evento |

## Requisitos previos y entorno

- PostgreSQL 16.15 con las ocho migraciones aplicadas y RabbitMQ 3.13.7 en un host virtual aislado. Cada caso usa identificadores nuevos.
- Reloj fijo de integración en `2026-12-21T14:00:00Z`. El contrato se prueba también con el ejemplo de la raíz, el canal simulado y `AppModule` con RabbitMQ desactivado.
- Los casos con servicios reales se omiten si falta `TEST_DATABASE_URL` o `TEST_RABBITMQ_URL`.

## Ejecución funcional

Los casos publican en RabbitMQ y verifican inbox y efectos en PostgreSQL. Los nombres de las pruebas corresponden a `test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`.

| ID | Escenario | Datos y acción | Resultado real |
|---|---|---|---|
| TC-011-01 | Citas futuras | Publicar el fallecimiento con dos citas `PROGRAMADA` de sedes distintas y una anterior al fallecimiento. | Pasó «Citas futuras». Las tres quedaron `CANCELADA` con hora, nueva versión, motivo e historial del sistema. El envío efectivo corresponde a M2-017. |
| TC-011-02 | Cita en sala | Publicar el fallecimiento con una cita `EN_SALA`. Repetir con una cita de tipo `URGENCIA`. | Pasaron «Cita en sala» y «Urgencia en sala». Las dos quedaron `CANCELADA` con hora, nueva versión y su fila en `cita_cambio`. |
| TC-011-03 | Avisos | Publicar el fallecimiento con un aviso `PROGRAMADO` y avisos terminales. | Pasó «Avisos». El pendiente quedó `CANCELADO` y se actualizaron sus datos de auditoría. Los restantes conservaron su fila completa. |
| TC-011-04 | Aviso sin autorización | Publicar el fallecimiento con un aviso `SIN_AUTORIZACION`. | Pasó «Aviso sin autorización». Quedó `CANCELADO` con hora de actualización. |
| TC-011-05 | Hospitalizada | Publicar el fallecimiento con estancias activa y cerrada. Probar la activa desde `NULL`, `false` y una marca previa. | Pasaron «Hospitalizada» y «Conserva una hospitalización activa que ya requiere alta». La primera marca persistió con motivo y versión. Se conservó `ACTIVA`. La integración de M2-013 proyectó `requiereAlta: true` tras el ingreso y el fallecimiento. Queda pendiente el alta de M2-015. |
| TC-011-06 | Reenvío | Repetir el mismo ID. Enviar otro ID con una fecha distinta y una cita elegible añadida entre entregas. | Pasó «Reenvío». El primer ID mantuvo su registro, el segundo canceló la cita elegible y la constancia original quedó intacta. |

## Casos de borde y errores

| ID | Acción | Resultado real |
|---|---|---|
| TC-011-07 | Probar citas en `EN_ATENCION`, `ATENDIDA`, `NO_ASISTIO` y `CANCELADA`. | Pasaron los cuatro casos «Conserva una cita». Cada fila e historial quedaron intactos. |
| TC-011-08 | Preparar citas, avisos y estancias de la misma mascota en otra clínica y de otra mascota en la clínica. Aplicar además una vacuna a la mascota en la otra clínica. | Pasó «Aislamiento entre clínicas y mascotas». Solo cambió el ámbito del aviso y la vacuna de la otra clínica quedó programada. |
| TC-011-09 | Publicar el fallecimiento de una mascota sin registros. | Pasó «Una mascota sin registros». Inbox `PROCESADO` y constancia persistida. |
| TC-011-10 | Publicar una vacuna tardía tras confirmar el fallecimiento. | Pasó «Vacuna tardía». Inbox `PROCESADO`, pendiente previo `REEMPLAZADO` y cero avisos nuevos. |
| TC-011-11 | Publicar la vacuna mientras la inactivación está detenida con la constancia escrita. | Pasó «Vacuna e inactivación simultáneas». La vacuna esperó en `advisory` y al confirmar ambas entregas quedaron `PROCESADO` y sin avisos nuevos. |
| TC-011-12 | Detener una reprogramación de M2-007 con la cita bloqueada y publicar el fallecimiento. | Pasó «Reprogramación e inactivación simultáneas». Ambas operaciones concluyeron y el estado final fue `CANCELADA`, con los dos cambios en el historial. |
| TC-011-13 | Forzar una falla transitoria después de empezar a escribir. | Pasó «Ante un error transitorio». Se revirtieron inbox, constancia, cita e historial. RabbitMQ recibió un reintento. |
| TC-011-14 | Medir desde publicar hasta consultar la cita cancelada. | Pasó «NFR-001» con el límite de 5 s. |
| TC-011-15 | Entregar el ejemplo y sobres con clínica ausente, UUID inválido, nombre vacío, motivo ajeno, fecha inválida, hora sin offset, otro origen o versión. | Pasó `mascota-inactivada.consumo.contract.spec.ts`. El ejemplo quedó `PROCESADO` y cada inválido quedó `RECHAZADO` con DLQ sin reintentos. Pasaron la topología y el registro en `AppModule`. |

SC-001 requiere medir entregas de recordatorios con M2-017. Los casos TC-011-01, TC-011-03, TC-011-04, TC-011-10 y TC-011-11 comprueban las condiciones que deja M2-011 para ese envío.

## Severidad de defectos

| Severidad | Ejemplo |
|---|---|
| Crítica | Cancelación de una cita ajena, cancelación durante la atención o programación de un aviso para la mascota fallecida. |
| Mayor | Historial ausente, constancia duplicada o alta marcada con un motivo incorrecto. |
| Menor | Diferencia de formato que conserva el diagnóstico y el resultado del procesamiento. |

<!-- Feature M2-011 -->
## Tramo de cierre 3

En `topologia-modulo.integracion.spec.ts`, comprobar que `veterinaria.events` dirige `pacientes.mascota.inactivada` a `agenda.mascota-inactivada`. Comprobar también que `agenda.direct` enlaza esa cola, su `.retry.30s` y su `.dlq` por sus nombres exactos. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203).
