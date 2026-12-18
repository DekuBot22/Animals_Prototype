<!-- Feature M2-018 -->

### Especificación de pruebas · Actualizar contacto del tutor

| Campo | Valor |
|---|---|
| Identificador | TC-018 |
| Producto | Animals Prototype · M2 Agenda y Hospitalización |
| Creación | 2026-12-12 |
| Autor / responsable de revisión | Codex / Claude Opus |
| Prioridad | P1 |
| Estado | Ejecutado |

#### Objetivos y contexto

Verificar el procesamiento de `TUTOR_ACTUALIZADO`, el alcance y orden de cada copia y la autorización antes del envío de recordatorios.

| Referencia | Documento |
|---|---|
| Escenarios | [Especificación funcional](../1-functional/actualizar_contacto_del_tutor.md) |
| Tareas y criterios | [Plan técnico](../2-technical/plan.md) |
| Datos | [Contrato común de `TUTOR_ACTUALIZADO`](../../../../docs/contratos-integracion.md#L364) |

#### Prerrequisitos y entorno

Base de PostgreSQL aislada con las nueve migraciones existentes y RabbitMQ de prueba. Se usa el reloj fijo del caso de uso, clínicas con UUID de prueba y un canal simulado para observar el envío de M2-017. Para reproducir la integración, definir `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL` y ejecutar Jest con `--runInBand` desde `modulo-2-agenda`.

#### Flujo de ejecución

Las pruebas de los escenarios y casos límite están en `test/integration/recordatorios/actualizar-contacto-del-tutor.consumer.spec.ts`.

| Caso | Preparación y acción | Resultado esperado | Resultado real |
|---|---|---|---|
| T008 · Retiro de autorización | Publicar una revocación con cita futura y aviso programado. | La cita guarda `false` y el aviso pasa a `SIN_AUTORIZACION`. | Pasa |
| T009 · Nueva autorización | Autorizar con avisos suspendidos de hoy, futuros y pasados según su zona. | Se reactivan los avisos de hoy y futuros. El pasado conserva el estado. | Pasa |
| T010 · Cambio de correo | Publicar un correo con espacios para el tutor de dos citas y conservar una de otro tutor. | Se guarda el correo normalizado en ambas copias y la ajena queda igual. | Pasa |
| T011 · Cambio de tutor | Cambiar a Luna a un tutor que autoriza los recordatorios. Luna tiene una cita futura y un aviso futuro `SIN_AUTORIZACION`. | Se actualizan las dos copias de Luna, el aviso pasa a `PROGRAMADO` y las copias de la otra mascota siguen iguales. | Pasa |
| T012 · Evento viejo | Publicar el cambio de las 10:00 y luego el de las 09:00. | Las copias de las 10:00 quedan intactas. Una copia sin fecha acepta el aviso de las 09:00. | Pasa |
| T013 · Reenvío | Fallar tras las escrituras, volver a entregar y reenviar con el mismo id. | El fallo revierte el inbox y las copias. La entrega correcta aplica una vez y el reenvío no cambia nada. | Pasa |
| T022 · Misma hora | Publicar un retiro y una autorización con la misma `actualizadoEn` y distinto `eventoId`, y reenviar el retiro. | Se aplican los dos: la cita y el aviso quedan con la autorización (`PROGRAMADO`) y el reenvío del retiro no la deshace. Solo un evento más viejo se descarta (T012). | Pasa con PostgreSQL y RabbitMQ reales (20 de 20 en el archivo). |
| T017 · Estados y hora | Publicar el cambio con citas pasadas, en el instante actual, en sala, en atención, atendidas, canceladas o ausentes, y avisos en estado terminal. | Solo cambia la cita futura programada. | Pasa |
| T018 · Estancia | Cambiar de tutor mientras hay una estancia activa. | La estancia conserva el tutor de ingreso. | Pasa |
| T019 · Eventos fuera de orden | Publicar `DATOS_DE_CONTACTO` y luego entregar un `VACUNA_APLICADA` generado antes. | Se crea el aviso con el contacto anterior. Un `DATOS_DE_CONTACTO` posterior lo actualiza. | Pasa |
| Aislamiento | Crear duplicados de los UUID de tutor, mascota, cita y aviso en otra clínica. | Solo cambian las copias de la clínica del sobre. | Pasa |
| Tutor sin copias | Publicar un evento de un tutor cuyos datos no están copiados. | Inbox `PROCESADO`, cero copias y DLQ vacía. | Pasa |
| Rechazo | Publicar sin `clinicaId`. | Inbox `RECHAZADO`, DLQ directa y cero reintentos. | Pasa |
| Falla transitoria | Provocar cada SQLSTATE `40P01` y `40001` en PostgreSQL y devolver los mensajes de reintento con sus cabeceras. | Se programan cinco reintentos. La DLQ final lleva `x-retry-count: 5`, `x-estado: REVISION_MANUAL` y `x-codigo-error: REINTENTOS_AGOTADOS`. El inbox registra `REVISION_MANUAL` con ese código. | Pasa para ambos SQLSTATE |
| Reproceso | Registrar `REVISION_MANUAL` con `REINTENTOS_AGOTADOS` y entregar el mismo evento. | Se actualizan las copias y el inbox pasa a `PROCESADO`, con código y motivo nulos. | Pasa |
| Bloqueo de cita | Mantener `FOR UPDATE` sobre una cita futura en otra transacción y publicar el evento. | PostgreSQL registra la espera del `SELECT`. Al liberar el bloqueo, cambia la cita y el inbox pasa a `PROCESADO`. | Pasa |
| Violación permanente | Provocar una violación de la restricción de estado de la cita en PostgreSQL. | Inbox `REVISION_MANUAL`, DLQ directa y cita intacta. | Pasa |
| T020 · NFR-001 | Medir desde la publicación hasta leer el inbox y las copias actualizadas. | Menos de 5 s. | Pasa |
| T021 · SC-001 | Confirmar que cita y vacuna son elegibles, retirar la autorización y ejecutar M2-017 con un canal simulado. | Cero envíos y `mensajesFallidos: 0`. | Pasa |

#### Contrato y dominio

| Caso | Prueba | Resultado real |
|---|---|---|
| T002, T003 y T015 | `tutor-actualizado.consumo.contract.spec.ts` comprueba el registro en AppModule, el ejemplo del contrato común, la topología, el rechazo sin reintentos por campos inválidos (`moduloOrigen` distinto de `PACIENTES`, `version` distinta de 1, `zonaHoraria` con forma de offset, `numeroDocumento` o `tipoDocumento` vacíos o con solo espacios, motivo inválido, `mascotaId` incompatible, fecha sin offset y canales que no son texto) y el retiro de autorización con un tipo de documento nuevo. | Pasa |
| T014 y T016 | `actualizar-contacto-del-tutor.service.spec.ts` verifica el dominio, el reloj, los puertos, el caso sin copias y `ORDER BY id FOR UPDATE` en las citas y avisos de M2-018 y los avisos de M2-011. | Pasa |

#### Límites y severidad

Las pruebas republicaron las cinco entregas con sus cabeceras para llegar al agotamiento y verificar `REVISION_MANUAL`. La declaración de topología comprueba el TTL de 30 s y la ruta de retorno. El reproceso comprueba la transición a `PROCESADO` al volver a entregar el evento con el mismo id. Un envío posterior al retiro, un cambio en una clínica ajena o una divergencia entre el inbox y sus copias son defectos críticos.

<!-- Feature M2-018 -->
## Tramo de cierre 3

En `topologia-modulo.integracion.spec.ts`, comprobar que `veterinaria.events` dirige `pacientes.tutor.actualizado` a `agenda.tutor-actualizado`. Comprobar también que `agenda.direct` enlaza esa cola, su `.retry.30s` y su `.dlq` por sus nombres exactos. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203).

<!-- Feature M2-018 -->
## Tramo de integración (17-dic-2026)

Un evento con la misma hora que el último aplicado ya no se descarta: el contrato descarta solo el más viejo. La prueba T022 lo cubre y T013 ya no afirma lo contrario. Ruptura y SHA-256 en `implementacion.md` y en `_orquestacion/INFORME.md`.
