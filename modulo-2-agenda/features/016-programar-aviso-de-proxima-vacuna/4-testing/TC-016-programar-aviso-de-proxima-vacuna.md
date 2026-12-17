<!-- Feature M2-016 -->
<!-- Feature M2-011 -->
# Casos de prueba de Programar aviso de próxima vacuna

**Creado el 12 de diciembre de 2026** · **Estado** verificado en entorno local aislado  
**ID** TC-016 · **Producto** Agenda y Hospitalización, backend 0.1.0 · **Prioridad** P1  
**Autor** Codex · **Responsable de revisión** Orquestador

## Objetivo y referencias

Verificar que Agenda programa o reemplaza el aviso correcto al recibir una aplicación válida y que cada entrega confirma de forma consistente el inbox y su efecto.

| Referencia | Tipo |
|---|---|
| [Programar aviso de próxima vacuna](../1-functional/programar_aviso_de_proxima_vacuna.md) | Especificación |
| [Plan M2-016](../2-technical/plan.md) | Diseño y tareas |
| [VACUNA_APLICADA](../2-technical/contracts/evento-VACUNA_APLICADA.md) | Contrato del evento |

## Requisitos previos y entorno

- Suite unitaria con un reloj fijo. La prueba de contrato utiliza el ejemplo común, la topología con un canal simulado y `AppModule` con RabbitMQ desactivado.
- Suite de integración sobre PostgreSQL 16.15 con las ocho migraciones de M2 hasta M2-011 y RabbitMQ 3.13.7 en un host virtual aislado. Usa UUID de prueba nuevos por caso.
- El reloj de integración marca `2026-12-03T02:00:00Z`, día 2 de diciembre en la zona de Bogotá. La integración se omite si falta una de las dos URL de prueba.

## Ejecución funcional

Cada caso publica el aviso en RabbitMQ, espera al consumidor y comprueba el resultado en PostgreSQL. La columna de prueba identifica el nombre dentro de `test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts`.

| ID | Escenario | Datos y acción | Resultado esperado | Prueba y resultado real |
|---|---|---|---|---|
| TC-016-01 | Programar | Publicar el ejemplo con la próxima dosis el 2 de diciembre de 2027 y autorización vigente. | `PROGRAMADO` el 25 de noviembre de 2027, con sede, zona, mascota, vacuna y contacto. | «Programar: guarda la fecha, la vacuna y el contacto del contrato». Pasó. |
| TC-016-02 | Sin próxima dosis | Publicar una aplicación con fecha nula. | El inbox queda `PROCESADO` y la clínica tiene cero avisos. | «Sin próxima dosis: la fecha nula no crea aviso». Pasó. |
| TC-016-03 | Sin autorización | Publicar con autorización falsa y sin correo ni teléfono. | `SIN_AUTORIZACION` con ambos contactos nulos. M2-017 cubre la exclusión del envío (SC-002). | «Sin autorización: guarda SIN_AUTORIZACION incluso si faltan correo y teléfono». Pasó para el estado. |
| TC-016-04 | Próxima dosis muy cercana | Publicar una aplicación con próxima dosis a tres días. | `PROGRAMADO` para el 2 de diciembre en Bogotá. | «Próxima dosis muy cercana: con tres días programa para hoy en Bogotá». Pasó. |
| TC-016-05 | Reemplazo | Publicar una aplicación de rabia de Luna tras una pendiente de igual fecha. Mantener además otra mascota y otra dosis. | El previo queda `REEMPLAZADO`, se programa el nuevo y permanecen los dos avisos ajenos. | «Reemplazo: coincide por mascota y dosis, incluye SIN_AUTORIZACION y permite aplicadaEn igual». Pasó. |
| TC-016-06 | Reemplazo sin nueva dosis | Publicar una aplicación posterior sin próxima dosis con un pendiente y otro aviso enviado. | El pendiente queda `REEMPLAZADO`, se conserva el enviado y el total sigue en dos. | «Reemplazo sin nueva dosis: reemplaza el pendiente y conserva un aviso enviado». Pasó. |
| TC-016-07 | Reenvío | Publicar dos veces el mismo sobre. Reenviar la misma `aplicacionId` con otro `eventoId`, una próxima dosis distinta, `aplicadaEn` posterior y otro correo y teléfono. | El registro del primer ID y la fila completa del aviso conservan sus valores. El nuevo ID queda `PROCESADO` tras su primera entrega y la clínica sigue teniendo un solo aviso. | «Reenvío: conserva el aviso con el mismo eventoId y con otro eventoId». Pasó con PostgreSQL y RabbitMQ. |

## Casos de borde y de error

| ID | Acción | Resultado real |
|---|---|---|
| TC-016-08 | Cambiar la zona a Tokio al borde de medianoche y probar una fecha de dosis pasada en Bogotá con reloj fijo. | Pasaron «Borde de medianoche» y «Próxima dosis ya pasada» en la suite unitaria. |
| TC-016-09 | Quitar campos obligatorios, malformar UUID, cambiar tipos o enviar fechas y zonas inválidas. | Pasaron los casos de contrato. PostgreSQL y RabbitMQ confirmaron además un sobre sin clínica como `RECHAZADO` en el inbox y en la DLQ sin reintentos. |
| TC-016-10 | Procesar la misma aplicación y mascota en clínicas distintas. | Pasó el aislamiento para idempotencia, orden y reemplazo con el verificador de filtros de Prisma activo. |
| TC-016-11 | Forzar dos pendientes de la misma vacuna y publicar dos aplicaciones a la vez. | El índice devolvió `P2002` para dos pendientes. La segunda entrega esperó en `advisory`. Ambas quedaron `PROCESADO` en su primera entrega y quedó un solo pendiente, el más reciente. |
| TC-016-12 | Reprocesar una aplicación anterior con un aviso más nuevo en `ENVIADO`. | El aviso reciente conservó todos sus datos. El evento anterior pasó de `REVISION_MANUAL` a `PROCESADO`. |
| TC-016-13 | Medir desde la publicación confirmada por el flujo hasta leer su aviso persistido. | Pasó el límite de 5 s de NFR-001. |
| TC-016-14 | Entregar ambos contactos ausentes, nulos, vacíos, con solo espacios y con texto rodeado de espacios. Probar también un correo numérico y un teléfono booleano. | Pasaron «Contacto del tutor», «procesa los campos opcionales» y los rechazos de tipos inválidos en la prueba de contrato. El caso de uso recibió `null` o el texto recortado según el dato. Los tipos inválidos quedaron `RECHAZADO`. |
| TC-016-15 | Publicar una vacuna tardía con próxima dosis para una mascota cuya inactivación ya se confirmó. | Pasó «Vacuna tardía» de M2-011. El inbox quedó `PROCESADO`, el pendiente previo quedó `REEMPLAZADO` y el total de avisos siguió en uno. |
| TC-016-16 | Publicar una vacuna mientras la transacción de inactivación está detenida con la constancia ya escrita. | Pasó «Vacuna e inactivación simultáneas» de M2-011. PostgreSQL observó la espera en `advisory`, ambos eventos quedaron `PROCESADO` y no se creó un aviso. |

## Resultados

- El orquestador aplicó las siete migraciones en una base limpia y ejecutó la integración con PostgreSQL 16 y RabbitMQ. Pasaron 99 de 99 pruebas del módulo.
- Tras la vuelta 1, el orquestador repitió la corrida real el 12-dic-2026. La suite de M2-016 pasó 13 de 13. El módulo dio 98 de 99: falló una prueba de concurrencia de M2-005 (agendar cita) por un interbloqueo de PostgreSQL que no depende de M2-016 y se corrige en el tramo.
- En la vuelta 1, se aplicaron las siete migraciones en una base temporal y pasaron las 13 pruebas de integración de M2-016 con PostgreSQL 16.15 y RabbitMQ 3.13.7. Las dos rupturas controladas fallaron en sus aserciones y se restauraron los archivos.

- En el tramo M2-011, la corrida dirigida con las ocho migraciones, PostgreSQL 16.15 y RabbitMQ 3.13.7 aprobó 41 de 41 pruebas entre M2-005, M2-011 y M2-016. La corrida completa también aprobó las tres suites.

## Severidad de defectos

| Severidad | Ejemplo |
|---|---|
| Crítica | Dos avisos pendientes para la misma dosis o modificaciones en otra clínica. |
| Mayor | Fecha local incorrecta, reemplazo omitido o reenvío que cambia el aviso. |
| Menor | Una diferencia en el formato del diagnóstico que conserva el rechazo y su causa. |

<!-- Feature M2-016 -->
## Tramo de cierre 3

En `topologia-modulo.integracion.spec.ts`, comprobar que `veterinaria.events` dirige `pacientes.vacuna.aplicada` a `agenda.vacuna-aplicada`. Comprobar también que `agenda.direct` enlaza esa cola, su `.retry.30s` y su `.dlq` por sus nombres exactos. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203).
