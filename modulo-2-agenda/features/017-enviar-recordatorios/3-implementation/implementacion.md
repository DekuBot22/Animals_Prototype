<!-- Feature M2-017 -->
# Implementación de Enviar recordatorios

Agenda envía por correo los recordatorios de citas y los avisos de vacuna elegibles cada 15 minutos. Cada envío usa la zona guardada en su origen y los datos locales de contacto, clínica y sede.

## Archivos por capa

| Capa | Archivos relativos a `modulo-2-agenda` | Requisitos |
|---|---|---|
| Dominio | `src/domain/model/recordatorios/{elegibilidad-recordatorio,envio-recordatorio,mensaje-recordatorio}.ts` | FR-002 a FR-005, BR-001 y NFR-002/003. Ventanas y fechas locales, estados de envío, diagnóstico SMTP y texto en español. |
| Puertos | `src/domain/ports/in/recordatorios/enviar-recordatorios.use-case.ts`, `src/domain/ports/out/recordatorios/{envio-recordatorio.repository.port,canal-mensajeria.port}.ts` | FR-005/006. Resumen de ejecución, selección y operación transaccional, y contrato del canal. |
| Aplicación | `src/application/services/recordatorios/enviar-recordatorios.service.ts` | FR-002 a FR-006, BR-001/002. Usa el reloj inyectado, pagina, revalida la clave y aísla fallos por candidato. |
| Proceso programado | `src/infrastructure/adapters/in/scheduler/recordatorios/enviar-recordatorios.job.ts` | FR-001. Cron, exclusión de corridas superpuestas y registro de fallos. |
| Persistencia | `src/infrastructure/adapters/out/persistence/recordatorios/prisma-envio-recordatorio.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/20261212000400_enviar_recordatorios/migration.sql` | FR-003/005/006, BR-001/002 y NFR-001. Aislamiento por clínica, clave única, bloqueos y actualización atómica del aviso y el envío. |
| Canal de correo | `src/infrastructure/adapters/out/correo/smtp-canal-mensajeria.ts` | T021 y T025. Entrega de texto plano con `nodemailer` 6.10.1 y `@types/nodemailer` 6.4.17, instalados previamente por el orquestador. |
| Configuración | `src/infrastructure/config/{recordatorios.module,entorno,modulo.config}.ts`, `.env.example` | FR-001 y T003. Inyección de puertos y reloj, SMTP local configurable y control del cron. |
| Pruebas | `test/unit/recordatorios/{enviar-recordatorios.service,enviar-recordatorios.job}.spec.ts`, `test/integration/recordatorios/enviar-recordatorios.job.spec.ts`, `test/support/{jest-env,e2e-env}.ts` | Escenarios, cron, aislamiento, cambios concurrentes del origen, entregas SMTP y bloqueo en PostgreSQL. |

## Recorrido

1. El job se registra si `RECORDATORIOS_ACTIVOS` está activo, omite el disparo si ya hay una corrida en curso e invoca el caso de uso. El servicio recorre primero las citas y luego los avisos en lotes de 100, con cursor por clínica e ID.
2. La cita debe estar programada, autorizada y tener tres horas de anticipación al agendarse. Es elegible desde las 24 horas anteriores al inicio hasta que empieza. El aviso preparado para hoy o los treinta días anteriores sigue elegible con autorización. Al día 31 se vence incluso fuera de horario. La ventana de envío incluye las 08:00 y excluye las 20:00 locales.
3. El acceso a datos inserta la clave de envío con `ON CONFLICT DO NOTHING` y reclama la fila con `FOR UPDATE SKIP LOCKED`. La misma transacción relee la cita con `FOR SHARE` o el aviso con `FOR UPDATE`, consulta la constancia de inactivación y comprueba de nuevo la autorización, el estado, la ventana y el instante de la clave. La confirmación de un cambio entre la selección y la relectura se ve antes de invocar al canal.
4. Con correo se entrega la plantilla con la fila bloqueada y se guarda el resultado. Sin correo queda `SIN_CANAL`. Cada fallo del canal suma un intento hasta `FALLIDO` en el cuarto. El aviso termina `ENVIADO` o `NO_ENVIADO` con la transición correspondiente del envío.
5. Un fallo inesperado del candidato se cuenta y la corrida sigue. Una zona de aviso inválida produce un candidato sin clave, de modo que PostgreSQL puede devolver el resto del lote sin intentar esa conversión. El job emite un registro fijo con el total y la primera clase o código técnico. Los fallos del canal siguen el recorrido de reintentos y guardan su diagnóstico en el envío.

## Decisiones de implementación por confirmar

- Las decisiones de elegibilidad, clave, bloqueo y reintentos están en las Notes del plan. SMTP y PostgreSQL confirman por separado. Si se entrega el correo y falla la confirmación de la transacción, la próxima corrida elegible puede repetir el envío.
- El aislamiento incluye las zonas inválidas de avisos desde la lectura de candidatos. Se coteja la zona con `pg_timezone_names` antes de convertir la fecha. El cursor sigue incluyendo al candidato inválido y el caso de uso lo contabiliza. El resumen usa el código de Prisma si está disponible en el error, o su clase. En las consultas SQL directas ese código es siempre `P2010`: el SQLSTATE de PostgreSQL no se lee. El job omite texto del error, correos y datos del origen.
- **Cambios solo de M2 en archivos BASE.** `modulo.config.ts` define `SMTP_URL_LOCAL` como fuente del valor que lee `entorno.ts`. Los dos entornos de prueba, `jest-env.ts` y `e2e-env.ts`, desactivan el cron por defecto. Ambos cambios son exclusivos de Agenda.
- La carrera de autorización escribe directamente la copia local para comprobar el reenvío del dato leído. La prueba cubre la revalidación del envío al confirmar el retiro en PostgreSQL. M2-018 aporta su propio flujo de actualización.

## Cómo probar

- En `modulo-2-agenda`, ejecutar `npm test -- --runInBand` y `npm run test:e2e -- --runInBand`.
- Aplicar las nueve migraciones en una base exclusiva de prueba con `btree_gist`. Usar `TEST_DATABASE_URL`, `TEST_RABBITMQ_URL` y, para SMTP real, `TEST_SMTP_URL` y `TEST_MAILPIT_URL` en el entorno de la corrida. Ejecutar `npx --no-install jest test/integration --runInBand`.
- Para verificar la independencia de la zona del servidor, ejecutar `npx --no-install jest --runInBand --runTestsByPath test/integration/recordatorios/enviar-recordatorios.job.spec.ts -t 'Horario permitido en Tokio'` con `TZ=UTC`, `TZ=America/Bogota` y con `TZ` ausente. Los destinatarios de prueba son únicos y Mailpit se consulta por destinatario.
- [Casos de prueba y resultados](../4-testing/TC-017-enviar-recordatorios.md).

## Rupturas controladas

Jest devolvió código 1 en las nueve rupturas contra la base de prueba. Se guardaron los bytes antes de cada cambio y se verificó que el SHA-256 restaurado coincidiera con el original. Todas corrieron con `TZ` ausente. Node resolvió `America/Bogota` como zona del proceso. Por eso las rupturas 2 (zona del servidor) y 6 (Bogotá fija) producen aquí el mismo valor y la misma falla. Tras la restauración se repitieron las suites de M2-017 y de arquitectura, con 67 de 67 pruebas aprobadas.

| N.º | Regla alterada | Archivo relativo al módulo | Prueba y línea de salida | SHA-256 original | SHA-256 alterado | SHA-256 restaurado |
|---|---|---|---|---|---|---|
| 1 | Quitar las tres horas de anticipación | `src/domain/model/recordatorios/elegibilidad-recordatorio.ts` | «Agendada sobre la hora: solo manda en el borde exacto de 3 horas». `+ Received  + 1` | `9c60e1b9d4d1450b50c4d0a1e5c21cbd349e9db5bc01a4396552493e98a708b7` | `6f60b9f46ce11bbc6fb0a4566e1e46e7d6704fe91479df57d514df2d69cd13f8` | `9c60e1b9d4d1450b50c4d0a1e5c21cbd349e9db5bc01a4396552493e98a708b7` |
| 2 | Usar la zona del servidor | `src/domain/model/recordatorios/elegibilidad-recordatorio.ts` | «Horario permitido en Tokio» a las 07:59:59, 08:00 y 19:59:59 (la línea citada es de las 08:00). `+ Received  + 0` | `9c60e1b9d4d1450b50c4d0a1e5c21cbd349e9db5bc01a4396552493e98a708b7` | `5060074091f77b676c1373abbc576e071c1b71306f97ffc8e5fca6c4b8b87f63` | `9c60e1b9d4d1450b50c4d0a1e5c21cbd349e9db5bc01a4396552493e98a708b7` |
| 3 | Quitar el bloqueo de la fila de envío | `src/infrastructure/adapters/out/persistence/recordatorios/prisma-envio-recordatorio.repository.ts` | «dos instancias simultáneas toman una sola vez un envío PENDIENTE con canal lento». `Received number of calls: 2` | `26d61226081073cec72fe28ab07283a7c5c2b71a6a5d576a6b48d35fc1c2ba5c` | `3d41fc959581e9efee57cb3618bb0af6d918f73615f913c9b397bc286c570f0b` | `26d61226081073cec72fe28ab07283a7c5c2b71a6a5d576a6b48d35fc1c2ba5c` |
| 4 | Omitir la consulta de mascota inactivada | `src/infrastructure/adapters/out/persistence/recordatorios/prisma-envio-recordatorio.repository.ts` | «mascota fallecida: omite la cita y el aviso aún vigentes (M2-011 SC-001)». `Received number of calls: 2` | `26d61226081073cec72fe28ab07283a7c5c2b71a6a5d576a6b48d35fc1c2ba5c` | `74f67c4a6fe6a5c2c2a3e1134a4996390b6497f6e35109589b67614dc14210b9` | `26d61226081073cec72fe28ab07283a7c5c2b71a6a5d576a6b48d35fc1c2ba5c` |
| 5 | Permitir un quinto intento | `src/domain/model/recordatorios/envio-recordatorio.ts` | «Falla: registra hasta cuatro fallos y deja el aviso NO_ENVIADO». `+     "estado": "PENDIENTE",` | `15d91962cc32c0a7bad1ce3a4373cb481aae47b8dfc3c3120af8cc6262cfb8b1` | `b0428811687a35b17f0fecfc25eeae94351854796bc1877a6191abaec73e4299` | `15d91962cc32c0a7bad1ce3a4373cb481aae47b8dfc3c3120af8cc6262cfb8b1` |
| 6 | Usar Bogotá para todos los registros | `src/domain/model/recordatorios/elegibilidad-recordatorio.ts` | «Horario permitido en Tokio» a las 07:59:59, 08:00 y 19:59:59 (la línea citada es de las 08:00). `+ Received  + 0` | `9c60e1b9d4d1450b50c4d0a1e5c21cbd349e9db5bc01a4396552493e98a708b7` | `683c79262c332474440b05a034d470bbbf3e4139596ff91ef704f1a89dea1904` | `9c60e1b9d4d1450b50c4d0a1e5c21cbd349e9db5bc01a4396552493e98a708b7` |
| 7 | Quitar la comparación de `programadoPara` | `src/application/services/recordatorios/enviar-recordatorios.service.ts` | «omite la clave vieja si M2-007 reprograma la cita entre la lectura y el envío». `Received number of calls: 1` | `40f77c1d10086baab57025265583b02cf97137515eebdce4a41f3305730d68d8` | `6c442dfce7bd7379a31a8c0c8b267cef56a0d392d2b95d53aebd4f066e5df317` | `40f77c1d10086baab57025265583b02cf97137515eebdce4a41f3305730d68d8` |
| 8 | Propagar el error de un candidato | `src/application/services/recordatorios/enviar-recordatorios.service.ts` | «aísla la primera cita con zona inválida y envía la cita y el aviso válidos». `Received promise rejected instead of resolved` | `40f77c1d10086baab57025265583b02cf97137515eebdce4a41f3305730d68d8` | `986a2d42e3d85ccb6b3a7f54e0d2fc29dee09d6c4ba5eb8ace358a09c5cd2ffc` | `40f77c1d10086baab57025265583b02cf97137515eebdce4a41f3305730d68d8` |
| 9 | Quitar `ON CONFLICT DO NOTHING` en la primera inserción | `src/infrastructure/adapters/out/persistence/recordatorios/prisma-envio-recordatorio.repository.ts` | «dos instancias simultáneas comparten la primera inserción por la clave única». `+   "primerError": "P2010",` | `26d61226081073cec72fe28ab07283a7c5c2b71a6a5d576a6b48d35fc1c2ba5c` | `4556b094f31c7916766f271814b3523e1246a69b4b908c3eb9ecc896b1e6322d` | `26d61226081073cec72fe28ab07283a7c5c2b71a6a5d576a6b48d35fc1c2ba5c` |
