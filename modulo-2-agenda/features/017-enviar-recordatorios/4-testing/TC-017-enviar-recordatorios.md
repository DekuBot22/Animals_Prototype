<!-- Feature M2-017 -->
# Casos de prueba de Enviar recordatorios

**Creado el 12 de diciembre de 2026** · **Estado** verificado en entorno local aislado  
**ID** TC-017 · **Producto** Agenda y Hospitalización, backend 0.1.0 · **Prioridad** P1  
**Autor** Codex · **Responsable de revisión** Orquestador

## Objetivo y referencias

Comprobar que el proceso envía el recordatorio correcto por cita o aviso elegible, registra su resultado y vuelve a validar el origen antes del envío.

| Referencia | Tipo |
|---|---|
| [Enviar recordatorios](../1-functional/enviar_recordatorios.md) | Especificación |
| [Plan M2-017](../2-technical/plan.md) | Diseño y tareas |

## Requisitos previos y entorno

- Base de prueba PostgreSQL 16 con las nueve migraciones aplicadas, indicada en `TEST_DATABASE_URL`. El reloj es fijo y los registros usan `America/Bogota` o `Asia/Tokyo` según el caso. La configuración de Jest hereda la zona del proceso.
- SMTP de Mailpit en `TEST_SMTP_URL` y API en `TEST_MAILPIT_URL`. Cada prueba usa un destinatario aleatorio en `example.test` y consulta sus mensajes por destinatario.
- La suite prepara sus propias clínicas y elimina sus datos de prueba al terminar. Las pruebas sin SMTP real usan un canal que registra envíos o devuelve un error controlado.

## Ejecución funcional

Todos los escenarios de esta tabla se ejecutan en `test/integration/recordatorios/enviar-recordatorios.job.spec.ts`.

| ID | Escenario | Datos y acción | Resultado esperado | Prueba y resultado real |
|---|---|---|---|---|
| TC-017-01 | Recordatorio | Cita autorizada para mañana a las 10:00, con correo. Ejecutar hoy a las 10:00 y repetir. | Un correo con los campos exactos y una fila `ENVIADO` de canal `EMAIL`. | «Recordatorio: envía el contenido exacto y omite motivo, notas y alertas». Pasó. |
| TC-017-02 | Sin correo | Cita autorizada con correo nulo o vacío. Ejecutar dos veces. | Una fila `SIN_CANAL` en cada variante y cero correos. | «Sin correo en cita». Pasaron ambas variantes. |
| TC-017-03 | Sin autorización | Cita programada con autorización falsa. Ejecutar. | Cero filas y cero correos. | «Sin autorización: omite la cita sin crear una fila». Pasó. |
| TC-017-04 | Cancelada | Guardar la cancelación con el acceso a datos de M2-007 y ejecutar. | Cero filas y cero correos. | «Cancelada: la cancelación de M2-007 impide el recordatorio». Pasó. |
| TC-017-05 | Agendada sobre la hora | Comparar 3 horas menos 1 ms con 3 horas exactas. | Solo se envía la cita del límite de 3 horas. | «Agendada sobre la hora: solo manda en el borde exacto de 3 horas». Pasó. |
| TC-017-06 | Horario permitido | Cita de las 21:00. Ejecutar el día anterior a las 21:00 y al día siguiente justo antes y justo al abrir la ventana. | Cero correos a las 21:00 y antes de las 08:00 locales. Un correo al abrir la ventana. | «Horario permitido: omite las 21:00 locales y envía desde las 08:00 en Bogotá». Pasó. |
| TC-017-07 | Aviso | Aviso programado para hoy. Ejecutar a las 08:00. | Texto exacto. Envío y aviso `ENVIADO`, con clave a la medianoche de Bogotá. | «Aviso: a las 08:00 locales envía el texto y registra la medianoche de Bogotá». Pasó. |
| TC-017-08 | Falla | Hacer que el canal rechace el correo del aviso y ejecutar cinco veces. | Cuatro llamadas, envío `FALLIDO` y aviso `NO_ENVIADO`. Diagnóstico sin credenciales. | «Falla: registra hasta cuatro fallos y deja el aviso NO_ENVIADO». Pasó. |
| TC-017-09 | Sin correo | Aviso autorizado con correo en blanco. Ejecutar dos veces. | Una fila `SIN_CANAL`, aviso `NO_ENVIADO` y cero correos. | «Sin correo en vacuna: guarda SIN_CANAL y cambia a NO_ENVIADO». Pasó. |
| TC-017-10 | Aviso muy atrasado | Crear avisos de hace 30 y 31 días. Ejecutar de madrugada y a las 08:00. | El de 31 días vence de madrugada sin fila de envío. El de 30 días se envía a las 08:00. | «Aviso muy atrasado: vence al día 31 de noche y todavía envía al día 30». Pasó. |
| TC-017-11 | Reprogramada | Enviar una cita, moverla con el acceso a datos de M2-007 y ejecutar al entrar en la nueva ventana. | `agendada_en` cambia. Se envía otro correo con la nueva hora y queda una fila por inicio. | «Reprogramada: M2-007 cambia agendada_en y sale un correo con la hora nueva». Pasó. |

## Casos de borde y de error

| ID | Acción | Resultado real |
|---|---|---|
| TC-017-12 | Ejecutar en el límite de 24 horas, un milisegundo antes y al iniciar. Ejecutar también a las 20:00 de Bogotá con cita y aviso. | Pasaron «incluye el borde exacto de 24 horas y excluye el inicio de la cita» y «excluye las 20:00 locales tanto para cita como para vacuna». |
| TC-017-13 | Ejecutar con cita y aviso de Tokio a las 07:59:59, 08:00, 19:59:59 y 20:00 locales. | Pasaron las cuatro variantes de «Horario permitido en Tokio a las %s para cita y aviso». Enviaron a las 08:00 y 19:59:59 y la clave del aviso correspondió a medianoche de Tokio. |
| TC-017-14 | Dejar pendientes de citas canceladas, empezadas o reprogramadas y ejecutar otra vez. Rechazar además una cita vigente cinco corridas seguidas. | Pasaron «no reintenta los PENDIENTE de citas canceladas, empezadas o reprogramadas» y «Falla en cita: llega a FALLIDO con cuatro intentos y omite la quinta corrida». |
| TC-017-15 | Confirmar el fallecimiento de una mascota con cita y aviso vigentes. Probar también avisos cancelados y sin autorización. | Pasaron «mascota fallecida: omite la cita y el aviso aún vigentes (M2-011 SC-001)» y «omite los avisos SIN_AUTORIZACION y CANCELADO (M2-016 T023)». |
| TC-017-16 | Confirmar un retiro en la copia local, después de la consulta de candidatos. | Pasaron las dos variantes de «omite %s si el retiro de autorización se confirma entre la selección y el envío». Cero correos y cero filas. |
| TC-017-17 | Confirmar una cancelación o una reprogramación mediante M2-007 entre la lectura y el envío. En casos independientes, registrar el fallecimiento para un origen de cada tipo durante el mismo intervalo. | Pasaron «omite la cita cancelada por M2-007 entre la lectura y el envío», «omite la clave vieja si M2-007 reprograma la cita entre la lectura y el envío» y las dos variantes de «omite %s si registra el fallecimiento entre la lectura y el envío». Cero correos y cero filas en los cuatro casos. |
| TC-017-18 | Poner una cita de zona inválida antes de una cita válida y agregar un aviso válido. Probar por separado un aviso de zona inválida junto a uno válido. | Pasaron «aísla la primera cita con zona inválida y envía la cita y el aviso válidos» y «aísla el aviso con zona inválida durante la selección de avisos». Cada corrida contó un `RangeError` y completó los envíos válidos. |
| TC-017-19 | Compartir UUID de orígenes, sede y mascota entre clínicas. Ejecutar con y sin nombre comercial. | Pasaron «aísla clínica, sede, envío y mascota con los mismos UUID en ambas clínicas» y «usa el nombre comercial actualizado de M2-001 y el texto por defecto sin copia». |
| TC-017-20 | Ejecutar dos instancias simultáneas con un envío pendiente, y también sin fila inicial. En el segundo caso esperar el bloqueo real de la segunda inserción antes de continuar. | Pasaron «dos instancias simultáneas toman una sola vez un envío PENDIENTE con canal lento» y «dos instancias simultáneas comparten la primera inserción por la clave única». La segunda prueba comprobó una llamada al canal, una fila `ENVIADO` y un correo en Mailpit. |
| TC-017-21 | Procesar 101 avisos con fallo de correo y ejecutar dos veces con SMTP real por cada tipo de origen. | Pasó «pagina más de 100 candidatos sin volver a intentar los anteriores en la misma corrida». Pasaron ambas variantes de «entrega un solo correo de %s con dos corridas» con remitente, destinatario, asunto y cuerpo exactos. |
| TC-017-22 | Verificar el comportamiento del cron y la salida diagnóstica del job en la suite unitaria. | Pasaron las variantes de `RECORDATORIOS_ACTIVOS`, «salta la corrida superpuesta y permite la siguiente», «registra un fallo sin datos personales y libera la corrida» y «registra un solo log fijo con el total y la clase del primer error de mensaje». |

## Resultados

- La suite dirigida con PostgreSQL y Mailpit pasó 37 de 37 pruebas con `TZ` ausente. Las cuatro variantes de Tokio pasaron también con `TZ=UTC` y `TZ=America/Bogota`.
- La integración de Agenda con PostgreSQL, RabbitMQ y Mailpit pasó 180 de 180 pruebas. La ejecución de Jest sin esas conexiones aprobó 707 pruebas y omitió 181. Las pruebas e2e aprobaron las 433.
- La prueba de retiro de autorización confirma el cambio directamente en la copia local de PostgreSQL.

## Severidad de defectos

| Nivel | Cuándo aplica |
|---|---|
| Crítico | Envío sin autorización, tras confirmar una cancelación o para una mascota fallecida. Fuga entre clínicas o de datos clínicos. |
| Mayor | Correo duplicado en concurrencia normal, recordatorio elegible omitido o reintentos que exceden el límite. |
| Menor | Formato incorrecto de texto que conserva todos los datos necesarios para el tutor. |
