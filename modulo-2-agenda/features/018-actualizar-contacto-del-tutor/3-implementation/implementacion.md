<!-- Feature M2-018 -->

# Implementación de M2-018 · Actualizar contacto del tutor

La feature aplica los cambios de contacto y autorización publicados por Pacientes a las citas futuras y los avisos de vacuna pendientes. Usa la topología existente, el reloj de Agenda y las tablas `cita`, `aviso_vacuna` y `evento_procesado`.

## Archivos por capa

Rutas relativas a `modulo-2-agenda`.

| Capa | Archivo | Cobertura |
|---|---|---|
| Dominio | `src/domain/model/recordatorios/contacto-copiado.ts` | Invariantes, normalización y estado del aviso según autorización y fecha local (FR-002 a FR-004). |
| Puertos | `src/domain/ports/in/recordatorios/actualizar-contacto-del-tutor.use-case.ts` y `src/domain/ports/out/recordatorios/contacto-copiado.repository.port.ts` | Selección por tutor o mascota y acceso a las copias bajo una transacción. |
| Aplicación | `src/application/services/recordatorios/actualizar-contacto-del-tutor.service.ts` | Captura la hora de proceso, toma los bloqueos en orden y aplica el contacto y los estados (FR-002 a FR-005). |
| Consumo | `src/infrastructure/adapters/in/messaging/recordatorios/tutor-actualizado.consumer.ts` | Traduce el contrato y usa el inbox transaccional. Confirma el mensaje tras la transacción o tras confirmar la publicación del reintento o de la DLQ (FR-001, FR-006). |
| Acceso a datos | `src/infrastructure/adapters/out/persistence/recordatorios/prisma-contacto-copiado.repository.ts` | Filtros por clínica, alcance, estado, inicio y hora del contacto. Bloqueos por id y actualización de las copias bloqueadas (FR-002 a FR-006). |
| Coordinación de bloqueos | `src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository.ts` | M2-011 bloquea los avisos por id antes de cancelarlos para que ambos flujos compartan el orden. |
| Configuración | `src/infrastructure/config/recordatorios.module.ts` | Registro del consumidor, el caso de uso y el acceso a datos. El consumidor inyecta `PROCESAR_EVENTO_USE_CASE` del núcleo. |
| Pruebas | `test/unit/recordatorios/actualizar-contacto-del-tutor.service.spec.ts`, `test/contract/tutor-actualizado.consumo.contract.spec.ts`, `test/integration/recordatorios/actualizar-contacto-del-tutor.consumer.spec.ts` y `test/support/tutor-actualizado.ts` | Dominio, puertos, contrato común, topología, espera de bloqueo y orden SQL, efecto en PostgreSQL y RabbitMQ y coordinación con M2-016 y M2-017. |

## Recorrido y decisiones

1. La cola recibe el sobre y el servicio de inbox valida la envoltura. Reclama el `eventoId` dentro de la transacción. Una entrega ya procesada termina sin invocar el efecto.
2. El consumidor valida los datos del tutor, el motivo, el alcance y el instante del cambio. Una fecha sin offset, un campo obligatorio ausente o un valor inválido revierte la transacción y se registra como `RECHAZADO` antes de enviarse a la DLQ.
3. El caso de uso bloquea por id las citas de la clínica que cumplen el filtro, luego los avisos pendientes. Ambos conjuntos se actualizan dentro de la misma transacción que el inbox. Cada copia admite el primer evento cuando `contacto_actualizado_en` es nulo y los cambios con hora igual o posterior a la guardada. El inbox descarta las entregas repetidas del mismo `eventoId`.
4. La revocación guarda la autorización en citas y suspende avisos programados. Una nueva autorización reactiva desde hoy en la zona del aviso. El contacto se puede actualizar en avisos suspendidos de fecha pasada, que siguen suspendidos.
5. El caso de uso finaliza correctamente cuando el tutor o la mascota no tiene copias. M2-017 respetará el cambio al releer su origen antes del envío. Las colas de vacunas y de tutor son independientes. Si M2-016 crea un aviso después de que M2-018 procese el cambio, el aviso conserva el contacto anterior hasta el siguiente cambio.

**Decisión de diseño (por confirmar con el equipo)**. `tipoDocumento` y `numeroDocumento` deben ser texto no vacío. Agenda guarda solo el contacto. Si Pacientes amplía su enum, Agenda puede aplicar la autorización que trae el evento. Las pruebas toman el ejemplo de la sección `TUTOR_ACTUALIZADO` del contrato común. [Contrato general](../../../../docs/contratos-integracion.md#L364)

El procesador común reintenta hasta cinco veces las fallas transitorias, incluidos `40P01` y `40001`. Al agotarse registra `REVISION_MANUAL` con `REINTENTOS_AGOTADOS` y envía el mensaje a la DLQ con `x-retry-count` igual a 5. Una entrega posterior del mismo evento puede aplicar el contacto y pasar a `PROCESADO`. Las violaciones permanentes de datos pasan directamente a `REVISION_MANUAL` y a la DLQ. El orden de bloqueos con M2-007, M2-011, M2-016 y M2-017 se detalla en las Notes del plan.

## Cómo probar

Desde `modulo-2-agenda`, ejecutar `npm test -- --runInBand`. Con `TEST_DATABASE_URL` apuntando a una base de pruebas migrada y `TEST_RABBITMQ_URL` al broker de pruebas, se ejecuta la integración. La ejecución aislada usa `npm test -- --runInBand --runTestsByPath test/integration/recordatorios/actualizar-contacto-del-tutor.consumer.spec.ts`. El plan inicial proponía `.contract-spec.ts`. Se usa `.contract.spec.ts` para que Jest la recoja.

## Rupturas comprobadas

Cada ejecución modificó el archivo indicado, falló por la aserción esperada y restauró sus bytes con el mismo SHA-256 antes de la siguiente ejecución. Las rutas son relativas a `modulo-2-agenda`.

| Regla retirada temporalmente | Prueba que falló y resultado observado | Archivo | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|---|---|
| Comparación de `contacto_actualizado_en` | T012 «Evento viejo». Se guardó `viejo@example.com` en la copia reciente. | `src/infrastructure/adapters/out/persistence/recordatorios/prisma-contacto-copiado.repository.ts` | `D289DC9DCB307188CC590D6265EED4CD8E0414FB3A50739D6C214FA9139DFC09` | `26DA15A13A080A1139FB92275B3CBD25677C5B5E24C5D387CCD8705C792782DA` | `D289DC9DCB307188CC590D6265EED4CD8E0414FB3A50739D6C214FA9139DFC09` |
| Paso a `SIN_AUTORIZACION` | T008 «Retiro de autorización». El aviso quedó `PROGRAMADO`. | `src/domain/model/recordatorios/contacto-copiado.ts` | `DEDD8309DF89CBEDDBC295DCAE879544F6D528FE71E1BFD59DD2F774EC724560` | `DD848BBECD59479D7028BAC55E6144E1B231063676DC7F24C7FA2D0522C11779` | `DEDD8309DF89CBEDDBC295DCAE879544F6D528FE71E1BFD59DD2F774EC724560` |
| Filtro de estado de la cita | T017. Cambió el contacto de una cita fuera del estado `PROGRAMADA`. | `src/infrastructure/adapters/out/persistence/recordatorios/prisma-contacto-copiado.repository.ts` | `D289DC9DCB307188CC590D6265EED4CD8E0414FB3A50739D6C214FA9139DFC09` | `5D432BA6B2D5F3DA3B6F48D7E2E27D1F049F94173B54F433062B70904E7E6323` | `D289DC9DCB307188CC590D6265EED4CD8E0414FB3A50739D6C214FA9139DFC09` |
| Filtro de inicio futuro | T017. Cambió el contacto de una cita pasada. | `src/infrastructure/adapters/out/persistence/recordatorios/prisma-contacto-copiado.repository.ts` | `D289DC9DCB307188CC590D6265EED4CD8E0414FB3A50739D6C214FA9139DFC09` | `9031A942FA11F2A548AC462D055DA01BC568B3731EF022FC6C3AE80EC5A684CA` | `D289DC9DCB307188CC590D6265EED4CD8E0414FB3A50739D6C214FA9139DFC09` |
| Reclamo de `evento_procesado` en la transacción del efecto | T013 «Reenvío». El inbox quedó `PROCESADO` tras revertirse el efecto. | `src/application/services/procesar-evento.service.ts` | `99467E662EAA99412C69D9E949A40388F2D7EFFB1DCA0BE5AA7D360099D055A7` | `A3B63661D0DA661B397DCD4A39690C9304A7621AF4573C7722E96AF077937E3C` | `99467E662EAA99412C69D9E949A40388F2D7EFFB1DCA0BE5AA7D360099D055A7` |
| `FOR UPDATE` en la consulta de citas de M2-018 | «Espera el bloqueo de la cita futura». PostgreSQL no reportó la espera del `SELECT`. | `src/infrastructure/adapters/out/persistence/recordatorios/prisma-contacto-copiado.repository.ts` | `D289DC9DCB307188CC590D6265EED4CD8E0414FB3A50739D6C214FA9139DFC09` | `805C276F4356AF517529412F6B22BCD38EDACAD3383D1B4B1DA361EED47D9A98` | `D289DC9DCB307188CC590D6265EED4CD8E0414FB3A50739D6C214FA9139DFC09` |
| `ORDER BY id` en la consulta de avisos de M2-011 | «El SELECT de avisos al cancelar en M2-011». El texto SQL carecía del orden esperado. | `src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository.ts` | `C0478839D39C2212698FF8187BD6F7ACD0B111C71AD9636EB4BB00491316060D` | `6EB3DA6AB4E8DD97146D82B7772A8FFCD2BF6FE7C056B51A2A739D5C84C3F581` | `C0478839D39C2212698FF8187BD6F7ACD0B111C71AD9636EB4BB00491316060D` |

<!-- Feature M2-018 -->
## Tramo de cierre 3

Para T011 de la base, `test/integration/mensajeria/topologia-modulo.integracion.spec.ts` inicia `MensajeriaModule` con la configuración real. Consulta de forma pasiva los exchanges y las colas del consumidor y lee los enlaces desde la API de gestión en el puerto 15672. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203).

<!-- Feature M2-018 -->
## Tramo de integración (17-dic-2026): un evento con la misma hora no es más viejo

El contrato (`docs/contratos-integracion.md`, `actualizadoEn`) dice que M2 «descarta un evento más viejo que el último aplicado». `prisma-contacto-copiado.repository.ts` descartaba también el de la misma hora (`<`). M1 publica `actualizadoEn` con precisión de segundos, así que el segundo de dos cambios hechos en el mismo segundo se perdía, por ejemplo un retiro de autorización.

- Corrección: el filtro de las copias usa `<=` (`contacto_actualizado_en IS NULL OR contacto_actualizado_en <= actualizadoEn`) en `src/infrastructure/adapters/out/persistence/recordatorios/prisma-contacto-copiado.repository.ts`. Las citas y los avisos usan el mismo filtro. La entrega repetida del mismo `eventoId` ya la descarta el inbox.
- Otras comparaciones revisadas en M2: `existeAplicacionPosterior` (`gt`) y `reemplazarPendientes` (`lte`) de M2-016 comparan `aplicadaEn`, la hora de la aplicación de la vacuna, no la hora del contacto, y no cambian. `vacuna-aplicada.consumer.ts` solo guarda `ocurridoEn` como marca inicial del contacto. No hay otra comparación con `actualizadoEn` o `contacto_actualizado_en`.
- Prueba nueva con PostgreSQL y RabbitMQ reales: `T022 Misma hora` en `test/integration/recordatorios/actualizar-contacto-del-tutor.consumer.spec.ts`. Publica un retiro y una autorización con la misma `actualizadoEn` y distinto `eventoId`: ambos se aplican, la copia queda con el segundo y el reenvío del primero no la deshace. En `T013 Reenvío` se quitó la aserción final que decía que el evento de igual hora se omitía: ahora se aplica y vive en T022.
- Ruptura: con `<` en lugar de `<=`, falla T022 (1 de 20). Los SHA-256 están en `_orquestacion/INFORME.md`.
- Resultado: la suite del archivo pasa 20 de 20 con una base `agenda_constructor` migrada (PostgreSQL 16) y RabbitMQ de Compose.
- Con la misma ruptura, el flujo 5 pasó en `suite-r1.log`. Entre las dos ediciones, el flujo espera la propagación a la cita y lee el aviso con Docker y psql. El reloj de M1 puede pasar al segundo siguiente. T022 fija el mismo instante para los dos eventos y verifica las dos copias y el reenvío sin depender de esa demora.
