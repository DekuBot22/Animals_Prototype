<!-- Feature M2-010 -->
# Implementación de Marcar cita como atendida

Agenda cierra la cita al recibir `ATENCION_FINALIZADA` de Pacientes. El cierre guarda el hecho, incluso si la cita figura como cancelada o como inasistencia.

## Archivos por capa

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `domain/model/citas/cita-atendida.ts` | FR-002/005 y BR-001. Decide si aplica el cierre, conserva el anterior o exige revisión. |
| Puertos | `marcar-cita-como-atendida.use-case.ts`, `cita-cambio.repository.port.ts` | FR-002/003/004. Describe el caso de uso y la variante `ATENDIDA` de persistencia. |
| Aplicación | `marcar-cita-como-atendida.service.ts` | FR-002/003/004/005. Usa la clínica del sobre, identifica la cita y guarda el cierre con la transacción del inbox. |
| Persistencia | `prisma-cita-cambio.repository.ts` | FR-002/004/005. Lee el ID de atención con `FOR UPDATE` y actualiza por clínica, cita y versión. |
| Mensajería | `citas/atencion-finalizada.consumer.ts`, `procesador-con-revision-manual.ts` | FR-001/003/004/005. Valida y traduce el aviso. Procesa mediante el inbox y publica el resultado que corresponda. |
| Configuración | `citas.module.ts`, `citas-eventos.module.ts`, `src/app.module.ts` | T002/T008. Inyecta el acceso a datos y el reloj. `AppModule` carga el módulo de eventos que registra el consumidor. |
| Pruebas | `test/unit/citas/marcar-cita-como-atendida.service.spec.ts`, `test/contract/atencion-finalizada.consumo.contract.spec.ts`, `test/integration/citas/marcar-cita-como-atendida.consumer.spec.ts` | Escenarios de aceptación, topología, SQL, atomicidad, concurrencia y NFR-001. [TC-010](../4-testing/TC-010-marcar-cita-como-atendida.md) |

## Recorrido

1. RabbitMQ entrega `pacientes.atencion.finalizada` en `agenda.atencion-finalizada`. La base valida el sobre y reclama el `eventoId` en `evento_procesado`. Un reenvío del mismo evento resuelto termina en ack.
2. El consumidor valida los campos que usa Agenda y entrega al caso de uso la clínica del sobre, los datos traducidos y la transacción del inbox. Una evolución o atención directa sin cita queda registrada como procesada.
3. Con cita, el caso de uso bloquea la fila por clínica e ID. `registrarAtencion()` aplica el cierre desde los cinco estados previstos. Actualiza `estado`, `atencion_id`, `atendida_en`, la versión y la auditoría. Un aviso nuevo con la misma atención queda procesado y deja intacta la fila.
4. El inbox confirma la transacción antes del ack. Los errores de datos van a `RECHAZADO` y los dos errores de negocio de esta feature van a `REVISION_MANUAL`. RabbitMQ recibe ambos en la DLQ. Las fallas transitorias siguen los cinco reintentos de la base.

## Decisiones de implementación por confirmar

- `atendida_en` usa la hora final del aviso y `actualizado_en` usa el reloj inyectado. El veterinario del aviso queda como autor de la actualización. El cierre conserva los demás datos de la cita, incluidos llegada, quién atendía y cancelación.
- La identidad de la cita se comprueba dentro de la clínica del sobre. La validación de `sedeId` comprueba su formato. Los campos de otros consumidores pasan con el resto del aviso.
- El procesador de revisión manual construye su propio `ProcesarEventoService` con `esErrorPermanentePrisma`, el mismo clasificador que usa la fábrica de `mensajeria.module.ts`. Traduce `RECHAZADO` a `REVISION_MANUAL` antes de guardar y publicar en la DLQ, así que el inbox escribe el estado definitivo una sola vez. Si cambia la fábrica, se debe actualizar también este procesador.
- Los avisos de un origen distinto de Pacientes o de una versión distinta de 1 se envían a la DLQ sin reintentos. El contrato común prevé publicar en paralelo una versión nueva ante un cambio incompatible.
- La versión se valida según el flujo manual existente. Cancelar revisa la versión primero y devolver a la sala revisa la transición primero.
- La prueba de contrato lee el ejemplo completo de `docs/contratos-integracion.md`. El sufijo `.contract.spec.ts` permite que Jest recoja el archivo.

## Cómo probar

En `modulo-2-agenda`, `npm test -- --runInBand` ejecuta las pruebas locales. Las pruebas con dobles fuerzan un fallo después de reclamar el aviso y otro después de simular el `UPDATE`. En ambos casos se revierten el estado del inbox y el de la cita, y una entrega posterior termina con ambos cambios confirmados.

Con las migraciones ya aplicadas y `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL` apuntando a servicios de prueba aislados, ejecutar `npm test -- --runInBand --runTestsByPath test/integration/citas/marcar-cita-como-atendida.consumer.spec.ts`. La suite limpia las tres colas de prueba antes de cada caso y mide la latencia de publicación a `ATENDIDA`. El orquestador verificó 76 de 76 pruebas con PostgreSQL y RabbitMQ el 12 de diciembre de 2026, incluidas las 12 de M2-010. El cierre tardó menos de 5 s.

`AppModule` importa `CitasEventosModule` en el arranque habitual de Agenda. La prueba de contrato arma solo `AppModule` con RabbitMQ desactivado y comprueba que resuelve `AtencionFinalizadaConsumer` y su caso de uso.

## Rupturas controladas

Cada alteración se ejecutó con Jest en serie y produjo el fallo indicado. Se restauraron los bytes y se comprobó el SHA-256.

| Regla alterada | Prueba que falló | SHA-256 restaurado |
|---|---|---|
| Aceptar `CANCELADA` | «aplica el hecho desde CANCELADA» | `352b606e35051703ec6293ddc705e175c8de086012c32013061950890b878b3a` |
| Aceptar `NO_ASISTIO` | «aplica el hecho desde NO_ASISTIO» | `352b606e35051703ec6293ddc705e175c8de086012c32013061950890b878b3a` |
| Ignorar la misma atención | «Reenvío de la misma atención deja intacta la cita» | `352b606e35051703ec6293ddc705e175c8de086012c32013061950890b878b3a` |
| Enviar otra atención a revisión manual | «TRANSICION_NO_PERMITIDA deja el aviso en REVISION_MANUAL y la cita intacta» | `2b1b0ba49074e57048bcb86ca90f478cf294772c29b2e404b9d93e63abcba25a` |
| Enviar cita inexistente a revisión manual | «CITA_NO_ENCONTRADA deja el aviso en REVISION_MANUAL y la cita intacta» | `2b1b0ba49074e57048bcb86ca90f478cf294772c29b2e404b9d93e63abcba25a` |
| Guardar la hora del aviso | «Cierre desde EN_ATENCION con la hora y el autor del aviso» | `1904bc8c3dd5611f622fb4227af6c25294e7a2f30f217bb64f163182442347cd` |
| Filtrar por clínica al bloquear | «ATENDIDA bloquea por clínica y UUID y actualiza solo atención, estado, versión y auditoría» | `99e611fa2c98fd6c688cd1dd6144dbef482ddc0bda7e1f1d48e5228fff251447` |
| Filtrar por clínica al actualizar | «ATENDIDA bloquea por clínica y UUID y actualiza solo atención, estado, versión y auditoría» | `99e611fa2c98fd6c688cd1dd6144dbef482ddc0bda7e1f1d48e5228fff251447` |
| Tomar `FOR UPDATE` | «ATENDIDA bloquea por clínica y UUID y actualiza solo atención, estado, versión y auditoría» | `99e611fa2c98fd6c688cd1dd6144dbef482ddc0bda7e1f1d48e5228fff251447` |
| Conservar las demás columnas | «ATENDIDA bloquea por clínica y UUID y actualiza solo atención, estado, versión y auditoría» | `99e611fa2c98fd6c688cd1dd6144dbef482ddc0bda7e1f1d48e5228fff251447` |
| Quitar `CitasEventosModule` de `AppModule.imports` | «resuelve AtencionFinalizadaConsumer desde AppModule con RabbitMQ desactivado». Nest dejó de resolver el consumidor. | `8d939585748092f33f28ee3c2308255f2137c118f4d61e2de24de1ff1d9bbab7` |
| Quitar la condición de origen y versión | Fallaron «rechaza el sobre con moduloOrigen distinto de PACIENTES sin reintentar ni tocar la agenda» y «rechaza el sobre con version distinta de 1 sin reintentar ni tocar la agenda». Ambos avisos siguieron sin publicación en la DLQ. | `578e903a1c94026212b08cdf2e442146bdf74bbdb6ad77ea03776e8eae5df66c` |

<!-- Feature M2-010 -->
## Tramo de cierre 3

Para T011 de la base, `test/integration/mensajeria/topologia-modulo.integracion.spec.ts` inicia `MensajeriaModule` con la configuración real. Consulta de forma pasiva los exchanges y las colas del consumidor y lee los enlaces desde la API de gestión en el puerto 15672. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203).
