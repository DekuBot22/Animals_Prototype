<!-- Feature M2-016 -->
<!-- Feature M2-011 -->
# Implementación de Programar aviso de próxima vacuna

Agenda guarda el próximo aviso del tutor al recibir `VACUNA_APLICADA` de Pacientes. La autorización determina el estado inicial. Una nueva aplicación de la misma dosis puede reemplazar el aviso pendiente incluso si el esquema termina con esa aplicación.

## Archivos por capa

| Capa | Archivos | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/recordatorios/aviso-vacuna.ts` | FR-002 y BR-001. Fecha de envío, fecha local y estado inicial. |
| Puertos | `src/domain/ports/in/recordatorios/programar-aviso-de-proxima-vacuna.use-case.ts`, `src/domain/ports/out/recordatorios/aviso-vacuna.repository.port.ts` | FR-001 a FR-004. Datos de la aplicación y operaciones dentro de la transacción. |
| Aplicación | `src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service.ts` | FR-002 a FR-004. Comprueba idempotencia y orden, reemplaza y crea el aviso cuando procede. |
| Persistencia | `src/infrastructure/adapters/out/persistence/recordatorios/prisma-aviso-vacuna.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/20261212000200_programar_aviso_de_proxima_vacuna/migration.sql` | FR-002 a FR-004. Operaciones por clínica, restricciones e índices. |
| Mensajería | `src/infrastructure/adapters/in/messaging/recordatorios/vacuna-aplicada.consumer.ts` | FR-001 y FR-004. Valida y traduce la versión 1, con ack, inbox y DLQ de la base. |
| Configuración | `src/infrastructure/config/recordatorios.module.ts`, `src/app.module.ts` | T003 y T004. Inyecta el reloj, el caso de uso y el acceso a datos. El consumidor toma la cola de la topología existente. |
| Pruebas | `test/unit/recordatorios/programar-aviso-de-proxima-vacuna.service.spec.ts`, `test/contract/vacuna-aplicada.consumo.contract.spec.ts`, `test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts`, `test/support/vacuna-aplicada.ts` | Escenarios, bordes de calendario, contrato, aislamiento, concurrencia y NFR-001. El apoyo lee el ejemplo del contrato común. |

## Recorrido

1. RabbitMQ entrega `pacientes.vacuna.aplicada` en `agenda.vacuna-aplicada`. El procesador estándar valida el sobre y reclama `eventoId` en `evento_procesado`. Una entrega duplicada termina con ack.
2. El consumidor valida la versión 1 y los campos obligatorios del contrato. Traduce los datos del aviso y pasa al caso de uso la misma transacción. Una entrega inválida produce `RECHAZADO` y va a DLQ sin reintentos.
3. El caso de uso toma el bloqueo de mascota de M2-011 antes de leer los avisos. Después comprueba la aplicación y la existencia de avisos posteriores de la misma clínica, mascota y código de dosis. Si procede, reemplaza los pendientes de otras aplicaciones anteriores o iguales, y crea el aviso si hay próxima dosis y la mascota carece de constancia de inactivación. La fecha de envío es el máximo entre hoy en la zona del sobre y la próxima dosis menos siete días.
4. La transacción confirma el inbox y el efecto antes del ack. El índice parcial conserva la protección de unicidad y devuelve `P2002` ante un segundo pendiente. El bloqueo compartido serializa las entregas de una mascota antes de decidir qué aviso prevalece.

## Decisiones de implementación por confirmar

- Se reutiliza `RELOJ_HORARIOS`. La auditoría usa el valor por defecto de PostgreSQL al crear y `@updatedAt` de Prisma al modificar. `contacto_actualizado_en` guarda el instante `ocurridoEn` del sobre para M2-018. Las dos fechas de calendario se convierten a medianoche UTC solo al persistirlas como `DATE`.
- Una próxima dosis o un contacto ausente se normaliza a `null`. Pacientes ya usa ese valor para el contacto ausente. La frase sobre autorización del contrato común se interpreta como exclusión del estado `PROGRAMADO`. La spec y el encargo disponen guardar el aviso en `SIN_AUTORIZACION` para M2-018.
- La identidad del inbox requiere un `eventoId` UUID válido. Con ese campo ausente o mal formado, la DLQ recibe `RECHAZADO` y la base carece de una clave para persistir esa entrega. La prueba de contrato cubre ambos casos.
- Una aplicación sin próxima dosis puede reemplazar el pendiente y queda registrada en el inbox. Si llega luego una aplicación antigua y no existe un aviso posterior, puede programarse. Es el límite acordado del modelo.
- Se conserva la topología de la base y se prueba la declaración. Jest recoge el contrato bajo el sufijo `.contract.spec.ts`. El envío de los avisos se verifica en M2-017.

## Cómo probar

- En `modulo-2-agenda`, `npm test -- --runInBand` ejecuta las suites. La corrida aislada con PostgreSQL 16.15 y RabbitMQ 3.13.7 aplicó siete migraciones desde cero. Pasaron las pruebas de la feature, incluida NFR-001 con el límite de 5 s.
- Con migraciones aplicadas y `TEST_DATABASE_URL` y `TEST_RABBITMQ_URL` apuntando a un esquema y un host virtual de prueba, ejecutar `npm test -- --runInBand --runTestsByPath test/integration/recordatorios/programar-aviso-de-proxima-vacuna.consumer.spec.ts`. La prueba concurrente usa `pg_blocking_pids` para verificar la espera en el bloqueo de mascota. La suite purga las tres colas de la feature en el host virtual de pruebas.
- [Casos de prueba y resultados](../4-testing/TC-016-programar-aviso-de-proxima-vacuna.md).

## Correcciones de la vuelta 1

- El consumidor convierte el correo y el teléfono ausentes, nulos, vacíos o compuestos solo por espacios en `null`. Recorta los espacios de los extremos si hay texto y conserva `RECHAZADO` para otros tipos. El contrato verifica los valores entregados al caso de uso.
- La integración reenvía la misma `aplicacionId` con otro `eventoId`, una próxima dosis distinta, una fecha de aplicación posterior y otro correo y teléfono. Comprueba el estado `PROCESADO` del nuevo ID al concluir la primera entrega, antes del reintento de RabbitMQ. Compara la fila original completa tras cada reenvío y exige que siga habiendo un solo aviso.

## Vacuna tardía tras el fallecimiento

El acceso a datos de M2-011 consulta la constancia por clínica y mascota dentro de la transacción. La entrega tardía conserva la regla de reemplazo de la dosis y queda `PROCESADO` sin generar un aviso nuevo. La integración publica los dos eventos por RabbitMQ. La prueba concurrente detiene la inactivación con la constancia escrita y verifica que la aplicación espera el bloqueo de mascota hasta la confirmación. [TC de M2-011](../../011-cancelar-citas-de-mascota-inactiva/4-testing/TC-011-cancelar-citas-de-mascota-inactiva.md)

## Rupturas controladas

Se ejecutó la prueba indicada por cada ruptura. Jest devolvió código 1 y una aserción fallida en cada corrida. El SHA-256 se comparó antes de alterar el archivo y después de restaurar sus bytes exactos.

| Regla alterada | Prueba que falló y resultado | SHA-256 antes y después |
|---|---|---|
| Restar seis días | «Programar». Obtuvo `2027-11-26` y esperaba `2027-11-25`. | `8017528c7955093845293ae14a6e8c9e68b2c6a131c1aa9b320634d96f4922c1` |
| Calcular hoy en UTC | «Borde de medianoche». Obtuvo `2026-12-03` en Bogotá y esperaba `2026-12-02`. | `8017528c7955093845293ae14a6e8c9e68b2c6a131c1aa9b320634d96f4922c1` |
| Omitir el reemplazo sin próxima dosis | «Reemplazo sin nueva dosis». La operación de reemplazo tuvo cero llamadas. | `d3a83ecfc7114534844fd146516c2694254dd3b3a111bf4e98f5fd9377e240b4` |
| Quitar la comprobación de orden | «Llegada fuera de orden». La entrega antigua llamó al reemplazo. | `d3a83ecfc7114534844fd146516c2694254dd3b3a111bf4e98f5fd9377e240b4` |
| Quitar la comprobación de aplicación repetida | «Reenvío con otro eventoId». La entrega repetida consultó el orden y avanzó hacia el reemplazo. | `d3a83ecfc7114534844fd146516c2694254dd3b3a111bf4e98f5fd9377e240b4` |
| Quitar la comprobación de aplicación repetida en la integración | «Reenvío» con PostgreSQL y RabbitMQ. El inbox del segundo evento devolvió `null` cuando la prueba esperaba `PROCESADO`. Falló en 95 ms, tras la primera entrega. | `d3a83ecfc7114534844fd146516c2694254dd3b3a111bf4e98f5fd9377e240b4` |
| Devolver el contacto sin normalizar | «Contacto del tutor». Fallaron las tres aserciones del caso de uso al recibir `""`, `"   "` y los valores con espacios en los extremos. | `6282d12253bde4a1c7abfdb08be64d297927ecdb39ab34b2c4ede91e6f8c2ed9` |

<!-- Feature M2-016 -->
## Tramo de cierre 3

Para T011 de la base, `test/integration/mensajeria/topologia-modulo.integracion.spec.ts` inicia `MensajeriaModule` con la configuración real. Consulta de forma pasiva los exchanges y las colas del consumidor y lee los enlaces desde la API de gestión en el puerto 15672. Caso omitido sin `TEST_RABBITMQ_URL`. T011 de la base quedó marcada por el orquestador: pasa con `pruebas-reales.ps1` el 17-dic-2026 (agenda 203 de 203).
