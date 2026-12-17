<!-- Feature M2-011 -->
# Implementación de Cancelar citas de mascota inactiva

Agenda consume `MASCOTA_INACTIVADA` de Pacientes. Una transacción registra el inbox y la constancia, cancela citas y avisos pendientes, y marca la estancia activa cuando procede.

## Archivos por capa

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/citas/cancelacion-inactivacion.ts` | FR-002. Estados de cita elegibles y registro de cancelación del sistema. |
| Puertos | `src/domain/ports/in/citas/cancelar-citas-de-mascota-inactiva.use-case.ts`, `src/domain/ports/out/citas/{bloqueos-agenda.port,mascota-inactivada.repository.port}.ts` | FR-001 a FR-005. Entrada y operaciones transaccionales. |
| Aplicación | `src/application/services/citas/cancelar-citas-de-mascota-inactiva.service.ts`, `src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service.ts` | FR-002 a FR-005, BR-001. Efectos de inactivación y bloqueo de avisos tardíos. |
| Persistencia | `src/infrastructure/adapters/out/persistence/citas/{prisma-bloqueos-agenda,prisma-mascota-inactivada.repository,prisma-cita.repository,prisma-cita-cambio.repository}.ts` | Filtros por clínica y mascota, bloqueo por fila y reutilización de la actualización versionada y el historial. Bloqueos de veterinario y mascota compartidos con M2-005 y M2-007. |
| Esquema | `prisma/schema.prisma`, `prisma/migrations/20261212000300_cancelar_citas_de_mascota_inactiva/migration.sql` | FR-005. Constancia por clínica, mascota y motivo con el ID de la primera entrega. La migración incluye el índice parcial `idx_cita_mascota_pendiente` para FR-002. |
| Mensajería y configuración | `src/infrastructure/adapters/in/messaging/citas/mascota-inactivada.consumer.ts`, `src/infrastructure/config/{citas,citas-eventos,recordatorios}.module.ts` | FR-001 y FR-005. Validación, transacción del inbox y registro del consumidor. |
| Pruebas | `test/unit/citas/cancelar-citas-de-mascota-inactiva.service.spec.ts`, `test/contract/mascota-inactivada.consumo.contract.spec.ts`, `test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts`, `test/support/{mascota-inactivada,bloqueos-postgres}.ts` | Casos funcionales, topología, aislamiento, concurrencia y latencia. Las pruebas leen el contrato común y observan las esperas con `pg_locks` y `pg_blocking_pids`. |

## Recorrido

1. RabbitMQ entrega el aviso en `agenda.mascota-inactivada`. El procesador estándar valida el sobre y reclama el ID. Un sobre o contenido inválido queda `RECHAZADO` y va directo a la DLQ. El procesador conserva su clasificación técnica para fallos permanentes de persistencia y reintentos agotados.
2. El caso de uso bloquea por ID las citas `PROGRAMADA` y `EN_SALA` de la mascota en la clínica. Después toma el bloqueo de mascota y registra la constancia. `ON CONFLICT DO NOTHING` conserva la primera fila.
3. Actualiza cada cita con su versión y su autor previo, y registra la cancelación del sistema. Cancela los avisos `PROGRAMADO` y `SIN_AUTORIZACION`. Marca la estancia activa y conserva su estado. La misma hora inyectada queda en las actualizaciones.
4. El broker recibe ack después de confirmar la transacción. Si más tarde llega otra vacuna, M2-016 toma el mismo bloqueo, conserva el reemplazo de pendientes según sus reglas y omite crear el aviso al encontrar la constancia.

## Decisiones de implementación por confirmar

- El valor histórico `NULL` de `hospitalizacion.requiere_alta` equivale a una estancia aún sin marcar. La integración prueba `NULL`, `false` y una estancia ya marcada.
- Se reutiliza `RELOJ_HORARIOS` y se registra el consumidor en `CitasEventosModule`, ya importado por `AppModule`. El plan recoge las decisiones del encargo. La copia del contrato coincide con la raíz.

## Cómo probar

Con las migraciones aplicadas y las URL de prueba apuntando a PostgreSQL y a un host virtual de RabbitMQ para pruebas, ejecutar desde `modulo-2-agenda`:

```powershell
npm test -- --runInBand --runTestsByPath test/integration/citas/cancelar-citas-de-mascota-inactiva.consumer.spec.ts test/integration/citas/agendar-cita.repository.spec.ts test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts
```

La suite purga sus colas en el host virtual de prueba y borra solo las filas de sus clínicas y eventos. [Casos de prueba y resultados](../4-testing/TC-011-cancelar-citas-de-mascota-inactiva.md)

## Rupturas controladas

Las rupturas de integración se ejecutaron con PostgreSQL 16.15 y RabbitMQ 3.13.7. Las dos unitarias de M2-016 se comprobaron con Jest. Cada corrida devolvió código 1 y falló en la aserción prevista. La restauración de los bytes conservó el SHA-256.

M2-018 cambió `cancelarAvisos` para bloquear los avisos por id antes de cancelarlos. El comportamiento de la cancelación se conserva. La ruptura de `cancelarAvisos` registrada aquí se hizo sobre la versión anterior del archivo. <!-- Feature M2-018 -->

| Regla alterada | Prueba y fallo observado | Archivo | SHA-256 antes y después |
|---|---|---|---|
| Incluir `EN_ATENCION` en los estados cancelables | «Conserva una cita EN_ATENCION». Recibió `CANCELADA` y versión 4 donde esperaba `EN_ATENCION` y versión 3. | `src/domain/model/citas/cancelacion-inactivacion.ts` | `180C9C32D4C959D11C170C9231D6E8F559C2254E47779E466FF0AF63BCF6B02A` |
| Omitir los avisos `SIN_AUTORIZACION` | «Aviso sin autorización». El aviso siguió en `SIN_AUTORIZACION`. | `src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository.ts` | `14F34CFAC710772B2DD673776D25F5FE724797D8AE0FCC7CCD7E9BBE24485CE9` |
| Quitar el filtro por `clinica_id` de las citas | «Aislamiento entre clínicas y mascotas». Seleccionó una cita ajena, produjo conflicto de versión y el inbox quedó `RECHAZADO`. | `src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository.ts` | `14F34CFAC710772B2DD673776D25F5FE724797D8AE0FCC7CCD7E9BBE24485CE9` |
| Saltar la consulta de la constancia en M2-016 | «Vacuna tardía». Apareció un aviso adicional `PROGRAMADO`. | `src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service.ts` | `B985568FF525C547ECBB5EE6B046C53E4E0F92374F9B3ACC0151ECC77271E881` |
| Quitar el bloqueo de mascota en M2-016 | «Vacuna e inactivación simultáneas». Con la constancia escrita y sin confirmar, PostgreSQL no observó una espera `advisory` de la vacuna. | `src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service.ts` | `B985568FF525C547ECBB5EE6B046C53E4E0F92374F9B3ACC0151ECC77271E881` |
| Quitar los bloqueos de `insertar` en M2-005 | «Agendar concurrente espera en advisory». PostgreSQL reportó espera `transactionid`. | `src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository.ts` | `8AADA1D92B4BBA8CF96E6E8CCF63413C1C85B063C547C2A87FD3CFF898028B34` |
| Tomar el bloqueo de M2-016 después de leer las aplicaciones | La unitaria «Bloquea a la mascota antes de leer las aplicaciones y la constancia» detectó que el bloqueo fue la tercera llamada y la primera lectura lo precedió. | `src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service.ts` | `B985568FF525C547ECBB5EE6B046C53E4E0F92374F9B3ACC0151ECC77271E881` |
| Omitir la consulta de la constancia en M2-016 | La unitaria «Con constancia de fallecimiento reemplaza los pendientes y omite el aviso nuevo» detectó una llamada a `insertar`. | `src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service.ts` | `B985568FF525C547ECBB5EE6B046C53E4E0F92374F9B3ACC0151ECC77271E881` |

## Verificación pendiente entre features

La integración de M2-013 comprobó `requiereAlta: true` en el tablero después del ingreso de M2-012 y el procesamiento de `MASCOTA_INACTIVADA`. La corrida del orquestador aplicó las ocho migraciones con `prisma migrate deploy` y verificó la cancelación de una urgencia en sala y su historial. El alta y el cobro de M2-015 y la tasa de envíos de M2-017 quedan pendientes.

<!-- Feature M2-011 -->
## Tramo de cierre 3

Para T011 de la base, `test/integration/mensajeria/topologia-modulo.integracion.spec.ts` inicia `MensajeriaModule` con la configuración real. Consulta de forma pasiva los exchanges y las colas del consumidor y lee los enlaces desde la API de gestión en el puerto 15672. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203).
